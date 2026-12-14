// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0

/**
 * Persistent Storage Manager for ZAU Console 2.0.
 * Uses Photoshop UXP localFileSystem.getDataFolder() as primary store,
 * with localStorage fallback and pluggable adapter for unit testing.
 * Preserves Favorites, Recents, Bridge credentials, and ZAU Aurora Theme Studio state.
 */
'use strict';

const { getUXP } = require('../core/psEnv.js');
const { getTypedCommandById, getTypedCommandByAlias } = require('../commands/typedCommandSchema.js');
const { normalizeText } = require('../search/persianAliases.js');
const {
  createThemeFromPreset,
  sanitizeTheme,
  allocateSuffixId,
  sanitizeCustomThemes,
  validateCustomThemeList,
  DEFAULT_MAX_CUSTOM_THEMES,
  HARD_MAX_CUSTOM_THEMES,
} = require('../theme/themeSystem.js');

const MAX_PERSONAL_COMMANDS = 100;
const RESERVED_ALIAS_PREFIXES = ['@', '#', '/', ':'];
const UNSAFE_ALIAS_PATTERN = /[<>;(){}[\]=`\\]|javascript:|eval\s*\(/i;

function validatePersonalCommandEntry(entry, existingList = [], editingId = null) {
  if (!entry || typeof entry !== 'object') {
    return { ok: false, error: 'Personal command must be an object.' };
  }
  const rawAlias = typeof entry.alias === 'string' ? entry.alias.trim() : '';
  if (!rawAlias || rawAlias.length > 32) {
    return { ok: false, error: 'Alias must be between 1 and 32 characters.' };
  }
  if (RESERVED_ALIAS_PREFIXES.some((p) => rawAlias.startsWith(p))) {
    return { ok: false, error: `Alias cannot start with reserved prefix (${RESERVED_ALIAS_PREFIXES.join(', ')}).` };
  }
  if (/\s/.test(rawAlias)) {
    return { ok: false, error: 'Alias must be a single word without spaces.' };
  }
  if (UNSAFE_ALIAS_PATTERN.test(rawAlias)) {
    return { ok: false, error: 'Alias contains unsupported characters.' };
  }

  const aliasNorm = normalizeText(rawAlias);
  if (!aliasNorm) {
    return { ok: false, error: 'Alias cannot be empty after normalization.' };
  }

  // Reject aliases shadowing built-in typed command aliases
  if (getTypedCommandByAlias(aliasNorm)) {
    return { ok: false, error: `Alias "${rawAlias}" shadows a built-in command.` };
  }

  // Reject recursive references or non-allowlisted command IDs
  const cmdId = typeof entry.commandId === 'string' ? entry.commandId.trim() : '';
  if (!cmdId || cmdId.startsWith('personal.') || cmdId.startsWith('action.')) {
    return { ok: false, error: 'Personal commands can only target allowlisted built-in parameterized commands.' };
  }
  const spec = getTypedCommandById(cmdId);
  if (!spec || !spec.allowPersonalCommand || spec.destructive) {
    return { ok: false, error: `Command "${cmdId}" is not allowlisted for personal commands.` };
  }

  // Validate typed argument strictly against schema
  const rawVal = entry.typedArgs && typeof entry.typedArgs.value === 'number' ? entry.typedArgs.value : NaN;
  if (!Number.isFinite(rawVal) || rawVal < spec.min || rawVal > spec.max) {
    return { ok: false, error: spec.rangeErrorEn };
  }
  if (spec.integerOnly && !Number.isInteger(rawVal)) {
    return { ok: false, error: spec.rangeErrorEn };
  }
  const unit = entry.typedArgs && typeof entry.typedArgs.unit === 'string' && spec.units.includes(entry.typedArgs.unit)
    ? entry.typedArgs.unit
    : spec.defaultUnit;

  // Reject normalized duplicate aliases
  const duplicate = existingList.find((item) => item.aliasNorm === aliasNorm && item.id !== editingId);
  if (duplicate) {
    return { ok: false, error: `A personal command with alias "${rawAlias}" already exists.` };
  }

  const slug = aliasNorm.replace(/[^a-z0-9\u0600-\u06ff]+/g, '_').replace(/^_|_$/g, '') || 'cmd';
  const id = editingId || (typeof entry.id === 'string' && entry.id.startsWith('personal.') ? entry.id : `personal.${slug}`);

  return {
    ok: true,
    entry: {
      id,
      alias: rawAlias,
      aliasNorm,
      commandId: cmdId,
      typedArgs: { value: rawVal, unit },
      createdAt: typeof entry.createdAt === 'string' ? entry.createdAt : new Date().toISOString(),
    },
  };
}

function sanitizePersonalCommands(rawList) {
  if (!Array.isArray(rawList)) return [];
  const valid = [];
  for (const item of rawList) {
    if (valid.length >= MAX_PERSONAL_COMMANDS) break;
    const res = validatePersonalCommandEntry(item, valid, null);
    if (res.ok) valid.push(res.entry);
  }
  return valid;
}

const STATE_FILENAME = 'zau-console-state.json';
const LOCAL_STORAGE_KEY = 'zau_console_state_v1';
const MAX_RECENT = 20;
const MAX_CUSTOM_THEMES = DEFAULT_MAX_CUSTOM_THEMES;

function redactSecrets(message, secretToken = '') {
  let out = String(message || 'Unknown persistence error');
  if (secretToken && typeof secretToken === 'string' && secretToken.length >= 8) {
    out = out.split(secretToken).join('[REDACTED]');
  }
  out = out.replace(/\b[0-9a-fA-F]{32,128}\b/g, '[REDACTED]');
  return out;
}

function extractRevision(raw) {
  if (!raw || typeof raw !== 'object' || !raw._meta || typeof raw._meta !== 'object') {
    return { revision: 0, updatedAtMs: 0 };
  }
  const rev = Number(raw._meta.revision);
  const ts = typeof raw._meta.updatedAt === 'string' ? Date.parse(raw._meta.updatedAt) : 0;
  return {
    revision: Number.isFinite(rev) && rev > 0 ? rev : 0,
    updatedAtMs: Number.isFinite(ts) && ts > 0 ? ts : 0,
  };
}

const DEFAULT_SETTINGS = Object.freeze({
  theme: 'auto', // legacy appearance flag kept synchronized with auroraTheme.appearance
  confirmDestructiveActions: true,
  defaultSearchCategory: 'All',
  hotkey: 'Ctrl+Alt+Space',
  disabledCategories: [],
  bridgeEnabled: false,
  bridgePort: 47821,
  bridgeToken: '',
  firstRunDismissed: false,
  devTimingEnabled: false,
  repeatShortcut: '',
});

function createDefaultState() {
  return {
    favorites: [],
    recentCommands: [],
    personalCommands: [],
    settings: {
      ...DEFAULT_SETTINGS,
      disabledCategories: [],
    },
    auroraTheme: createThemeFromPreset('aurora'),
    savedCustomThemes: [],
  };
}

function sanitizeState(raw) {
  const def = createDefaultState();
  if (!raw || typeof raw !== 'object') return def;

  const favorites = Array.isArray(raw.favorites)
    ? [...new Set(raw.favorites.filter((id) => typeof id === 'string'))]
    : [];

  const recentCommands = Array.isArray(raw.recentCommands)
    ? [...new Set(raw.recentCommands.filter((id) => typeof id === 'string'))].slice(0, MAX_RECENT)
    : [];

  const s = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
  const legacyTheme = ['auto', 'dark', 'light'].includes(s.theme) ? s.theme : def.settings.theme;

  const auroraTheme = raw.auroraTheme
    ? sanitizeTheme(raw.auroraTheme)
    : createThemeFromPreset('aurora');

  // Preserve oversized persisted themes on load so historical user data stays recoverable (DATA-004)
  const savedCustomThemes = sanitizeCustomThemes(raw.savedCustomThemes, { preserveOversized: true });
  const personalCommands = sanitizePersonalCommands(raw.personalCommands);

  return {
    favorites,
    recentCommands,
    personalCommands,
    settings: {
      theme: legacyTheme,
      confirmDestructiveActions:
        typeof s.confirmDestructiveActions === 'boolean'
          ? s.confirmDestructiveActions
          : def.settings.confirmDestructiveActions,
      defaultSearchCategory:
        typeof s.defaultSearchCategory === 'string'
          ? s.defaultSearchCategory
          : def.settings.defaultSearchCategory,
      hotkey: typeof s.hotkey === 'string' && s.hotkey.trim() ? s.hotkey.trim() : def.settings.hotkey,
      disabledCategories: Array.isArray(s.disabledCategories)
        ? s.disabledCategories.filter((c) => typeof c === 'string')
        : [],
      bridgeEnabled: Boolean(s.bridgeEnabled),
      bridgePort: Number.isInteger(s.bridgePort) && s.bridgePort >= 1024 && s.bridgePort <= 65535
        ? s.bridgePort
        : def.settings.bridgePort,
      bridgeToken: typeof s.bridgeToken === 'string' ? s.bridgeToken.trim() : '',
      firstRunDismissed: Boolean(s.firstRunDismissed),
      devTimingEnabled: Boolean(s.devTimingEnabled),
      repeatShortcut: typeof s.repeatShortcut === 'string' ? s.repeatShortcut.trim().slice(0, 32) : '',
    },
    auroraTheme,
    savedCustomThemes,
  };
}

class StorageManager {
  constructor(adapter = null, options = {}) {
    this._adapter = adapter;
    this._onExternalPairingChanged = typeof options.onExternalPairingChanged === 'function'
      ? options.onExternalPairingChanged
      : null;
    this._onPersistenceError = typeof options.onPersistenceError === 'function'
      ? options.onPersistenceError
      : null;
    this._state = createDefaultState();
    this._loaded = false;
    this._writeQueue = Promise.resolve();
    this._loadedBridgeSnapshot = {
      bridgeEnabled: false,
      bridgePort: DEFAULT_SETTINGS.bridgePort,
      bridgeToken: '',
    };
    this._userModifiedBridge = false;
    this._customIdSeq = 0;
    this._revision = 0;
    this._lastThemeSyncWarning = null;
    this._lastSaveResult = {
      ok: true,
      durable: false,
      degraded: false,
      inMemoryOnly: false,
      backends: {},
      error: null,
      revision: 0,
    };
  }

  getLastThemeSyncWarning() {
    return this._lastThemeSyncWarning;
  }

  getLastSaveResult() {
    return {
      ...this._lastSaveResult,
      backends: { ...this._lastSaveResult.backends },
    };
  }

  async _readRaw() {
    if (this._adapter) {
      return this._adapter.read();
    }

    let primaryRaw = null;
    const uxp = getUXP();
    if (uxp && uxp.storage && uxp.storage.localFileSystem) {
      try {
        const dataFolder = await uxp.storage.localFileSystem.getDataFolder();
        const entry = await dataFolder.getEntry(STATE_FILENAME);
        const text = await entry.read();
        const parsed = JSON.parse(String(text).replace(/^\uFEFF/, ''));
        if (parsed && typeof parsed === 'object') {
          primaryRaw = parsed;
        }
      } catch (_) {
        // File may not exist yet or be unreadable/corrupt; check fallback below
      }
    }

    let fallbackRaw = null;
    if (typeof localStorage !== 'undefined') {
      try {
        const text = localStorage.getItem(LOCAL_STORAGE_KEY);
        if (text) {
          const parsed = JSON.parse(text);
          if (parsed && typeof parsed === 'object') {
            fallbackRaw = parsed;
          }
        }
      } catch (_) {
        // Ignore fallback parse/access errors
      }
    }

    if (primaryRaw && fallbackRaw) {
      const pMeta = extractRevision(primaryRaw);
      const fMeta = extractRevision(fallbackRaw);
      const fallbackIsNewer =
        fMeta.revision > pMeta.revision ||
        (fMeta.revision === pMeta.revision && fMeta.updatedAtMs > pMeta.updatedAtMs);

      if (fallbackIsNewer) {
        // Prevent stale primary file from overriding newer fallback data, while preserving
        // any newer bridgeToken/bridgeEnabled written externally into primary PluginData.
        const merged = { ...fallbackRaw };
        if (
          primaryRaw.settings &&
          typeof primaryRaw.settings === 'object' &&
          primaryRaw.settings.bridgeToken &&
          (!fallbackRaw.settings || !fallbackRaw.settings.bridgeToken)
        ) {
          merged.settings = {
            ...(fallbackRaw.settings || {}),
            bridgeToken: primaryRaw.settings.bridgeToken,
            bridgeEnabled: primaryRaw.settings.bridgeEnabled ?? true,
            bridgePort: primaryRaw.settings.bridgePort || DEFAULT_SETTINGS.bridgePort,
          };
        }
        return merged;
      }
      return primaryRaw;
    }

    return primaryRaw || fallbackRaw || null;
  }

  async _writeRaw(state, revision) {
    const payload = {
      ...state,
      _meta: {
        revision,
        updatedAt: new Date().toISOString(),
      },
    };
    const serialized = JSON.stringify(payload, null, 2);
    const activeToken = state && state.settings ? state.settings.bridgeToken : '';

    if (this._adapter) {
      try {
        await this._adapter.write(payload);
        return {
          ok: true,
          durable: true,
          degraded: false,
          inMemoryOnly: false,
          backends: { adapter: 'ok' },
          error: null,
          revision,
        };
      } catch (err) {
        return {
          ok: false,
          durable: false,
          degraded: false,
          inMemoryOnly: true,
          backends: { adapter: 'failed' },
          error: redactSecrets(err && err.message ? err.message : err, activeToken),
          revision,
        };
      }
    }

    const backends = { uxp: 'unavailable', localStorage: 'unavailable' };
    const errors = [];

    const uxp = getUXP();
    if (uxp && uxp.storage && uxp.storage.localFileSystem) {
      try {
        const dataFolder = await uxp.storage.localFileSystem.getDataFolder();
        const file = await dataFolder.createFile(STATE_FILENAME, { overwrite: true });
        await file.write(serialized);
        backends.uxp = 'ok';
      } catch (err) {
        backends.uxp = 'failed';
        const safeErr = redactSecrets(err && err.message ? err.message : err, activeToken);
        errors.push(`UXP dataFolder: ${safeErr}`);
        console.warn('[ZAU Storage] Failed to write to UXP dataFolder:', safeErr);
      }
    }

    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(LOCAL_STORAGE_KEY, serialized);
        backends.localStorage = 'ok';
      } catch (err) {
        backends.localStorage = 'failed';
        const safeErr = redactSecrets(err && err.message ? err.message : err, activeToken);
        errors.push(`localStorage: ${safeErr}`);
      }
    }

    const durable = backends.uxp === 'ok' || backends.localStorage === 'ok';
    const degraded = durable && (backends.uxp === 'failed' || backends.localStorage === 'failed');

    return {
      ok: durable,
      durable,
      degraded,
      inMemoryOnly: !durable,
      backends,
      error: errors.length > 0 ? errors.join('; ') : (!durable ? 'No persistence backend available.' : null),
      revision,
    };
  }

  _captureBridgeSnapshot() {
    this._loadedBridgeSnapshot = {
      bridgeEnabled: Boolean(this._state.settings.bridgeEnabled),
      bridgePort: this._state.settings.bridgePort,
      bridgeToken: this._state.settings.bridgeToken || '',
    };
  }

  /**
   * Checks whether companion bridge-server.js paired or rotated bridge credentials
   * on disk while Photoshop was already running, adopting external updates safely
   * without overwriting user-edited settings, favorites, recents, or custom themes.
   */
  async _reconcileExternalPairing() {
    if (!this._loaded || this._userModifiedBridge) return false;
    try {
      const diskRaw = await this._readRaw();
      if (!diskRaw || typeof diskRaw !== 'object') return false;
      const diskClean = sanitizeState(diskRaw);
      const ds = diskClean.settings;

      const diskTokenChanged = Boolean(
        ds.bridgeToken && ds.bridgeToken !== this._loadedBridgeSnapshot.bridgeToken
      );
      const diskEnabledExternally = Boolean(
        ds.bridgeToken &&
        ds.bridgeEnabled === true &&
        this._loadedBridgeSnapshot.bridgeEnabled === false &&
        this._state.settings.bridgeEnabled === false
      );

      if (diskTokenChanged || diskEnabledExternally) {
        this._state.settings.bridgeToken = ds.bridgeToken;
        this._state.settings.bridgePort = ds.bridgePort;
        if (ds.bridgeEnabled) {
          this._state.settings.bridgeEnabled = true;
        }
        this._captureBridgeSnapshot();
        return true;
      }
    } catch (_) {
      // Never block state persistence on transient read failure
    }
    return false;
  }

  async syncExternalPairing() {
    const adopted = await this._reconcileExternalPairing();
    if (adopted && this._onExternalPairingChanged) {
      try {
        this._onExternalPairingChanged(this.getSettings());
      } catch (_) {}
    }
    return adopted;
  }

  async load() {
    const raw = await this._readRaw();
    const meta = extractRevision(raw);
    this._revision = meta.revision;
    this._state = sanitizeState(raw);
    this._loaded = true;
    this._userModifiedBridge = false;
    this._captureBridgeSnapshot();
    return this.getState();
  }

  save() {
    const runSave = async () => {
      const adopted = await this._reconcileExternalPairing();
      const nextRevision = this._revision + 1;
      const snapshot = this.getState();
      const result = await this._writeRaw(snapshot, nextRevision);
      if (result.durable) {
        this._revision = nextRevision;
      }
      this._lastSaveResult = result;
      if (!result.ok && this._onPersistenceError) {
        try {
          this._onPersistenceError(this.getLastSaveResult());
        } catch (_) {}
      }
      if (adopted && this._onExternalPairingChanged) {
        try {
          this._onExternalPairingChanged(this.getSettings());
        } catch (_) {}
      }
      return this.getLastSaveResult();
    };
    const next = this._writeQueue.then(runSave, runSave);
    this._writeQueue = next.catch(() => {});
    return next;
  }

  getState() {
    return {
      favorites: [...this._state.favorites],
      recentCommands: [...this._state.recentCommands],
      personalCommands: (this._state.personalCommands || []).map((pc) => ({
        ...pc,
        typedArgs: { ...pc.typedArgs },
      })),
      settings: {
        ...this._state.settings,
        disabledCategories: [...this._state.settings.disabledCategories],
      },
      auroraTheme: { ...this._state.auroraTheme },
      savedCustomThemes: this._state.savedCustomThemes.map((t) => {
        const out = {
          id: t.id,
          name: t.name,
          theme: { ...t.theme },
        };
        if (t.savedAt) out.savedAt = t.savedAt;
        return out;
      }),
    };
  }

  getPersonalCommands() {
    return this.getState().personalCommands;
  }

  async savePersonalCommand({ alias, commandId, typedArgs, id = null }) {
    const existing = this._state.personalCommands || [];
    const editingIdx = id ? existing.findIndex((p) => p.id === id) : -1;
    if (editingIdx === -1 && existing.length >= MAX_PERSONAL_COMMANDS) {
      return { ok: false, error: `Maximum personal commands (${MAX_PERSONAL_COMMANDS}) reached.` };
    }
    const validation = validatePersonalCommandEntry(
      { alias, commandId, typedArgs, id: editingIdx >= 0 ? id : null },
      existing,
      editingIdx >= 0 ? id : null
    );
    if (!validation.ok) {
      return { ok: false, error: validation.error };
    }
    const prevList = existing.map((p) => ({ ...p, typedArgs: { ...p.typedArgs } }));
    if (editingIdx >= 0) {
      this._state.personalCommands[editingIdx] = validation.entry;
    } else {
      this._state.personalCommands.unshift(validation.entry);
    }
    const saveResult = await this.save();
    if (!saveResult.ok && saveResult.inMemoryOnly) {
      this._state.personalCommands = prevList;
      return { ok: false, error: saveResult.error || 'Failed to persist personal command.', saveResult };
    }
    return { ok: true, entry: { ...validation.entry, typedArgs: { ...validation.entry.typedArgs } }, saveResult };
  }

  async deletePersonalCommand(id) {
    const prev = this._state.personalCommands || [];
    const next = prev.filter((p) => p.id !== id);
    if (next.length === prev.length) return false;
    this._state.personalCommands = next;
    await this.save();
    return true;
  }

  getSettings() {
    return this.getState().settings;
  }

  getAuroraTheme() {
    return { ...this._state.auroraTheme };
  }

  getSavedCustomThemes() {
    return this.getState().savedCustomThemes;
  }

  async setAuroraTheme(nextTheme) {
    const clean = sanitizeTheme(nextTheme);
    this._state.auroraTheme = clean;
    this._state.settings.theme = clean.appearance;
    await this.save();
    return this.getAuroraTheme();
  }

  async resetAuroraTheme(presetId = 'aurora') {
    return this.setAuroraTheme(createThemeFromPreset(presetId));
  }

  async saveCustomTheme(name, themeConfig, explicitId = null) {
    const label = typeof name === 'string' && name.trim()
      ? name.trim().slice(0, 40)
      : `Custom ${this._state.savedCustomThemes.length + 1}`;
    const clean = sanitizeTheme({ ...themeConfig, preset: 'custom', customName: label });

    const existingIds = new Set(this._state.savedCustomThemes.map((t) => t.id));
    const hasExplicitId = typeof explicitId === 'string' && explicitId.trim().length > 0;
    let id;
    let existingIdx = -1;

    if (hasExplicitId) {
      // Intentional update (or caller-supplied ID): match exact existing ID if present
      id = explicitId.trim().slice(0, 64);
      existingIdx = this._state.savedCustomThemes.findIndex((t) => t.id === id);
    } else {
      // Creating a NEW theme: NEVER overwrite an existing theme whose slug collides (DATA-003)
      const slug = label
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, '_')
        .replace(/^_|_$/g, '');
      this._customIdSeq += 1;
      const baseId = `custom_${slug || `${Date.now()}_${this._customIdSeq}`}`.slice(0, 64);
      id = existingIds.has(baseId)
        ? allocateSuffixId(baseId, existingIds, existingIds)
        : baseId;
    }

    const entry = { id, name: label, theme: clean };
    if (existingIdx >= 0) {
      this._state.savedCustomThemes[existingIdx] = entry;
    } else {
      if (this._state.savedCustomThemes.length >= HARD_MAX_CUSTOM_THEMES) {
        throw new Error(`Maximum saved custom themes (${HARD_MAX_CUSTOM_THEMES}) reached.`);
      }
      this._state.savedCustomThemes.unshift(entry);
    }
    this._state.auroraTheme = clean;
    this._state.settings.theme = clean.appearance;
    const saveResult = await this.save();
    const out = {
      id: entry.id,
      name: entry.name,
      theme: { ...entry.theme },
      saveResult,
    };
    if (this._state.savedCustomThemes.length > MAX_CUSTOM_THEMES) {
      out.warning = `Saved ${this._state.savedCustomThemes.length} custom themes (above recommended ${MAX_CUSTOM_THEMES}-theme UI cap; all ${this._state.savedCustomThemes.length} themes preserved).`;
    }
    if (!saveResult.ok) {
      out.persistenceWarning = saveResult.error;
    }
    return out;
  }

  async applyThemeSync(nextTheme, nextSavedCustom = undefined) {
    const clean = sanitizeTheme(nextTheme);
    this._state.auroraTheme = clean;
    this._state.settings.theme = clean.appearance;
    this._lastThemeSyncWarning = null;
    if (Array.isArray(nextSavedCustom)) {
      const validation = validateCustomThemeList(nextSavedCustom);
      if (validation.ok) {
        this._state.savedCustomThemes = validation.themes;
        if (validation.warning) {
          this._lastThemeSyncWarning = validation.warning;
        }
      } else {
        // Reject oversized incoming sync cleanly without overwriting existing valid themes (DATA-004)
        this._lastThemeSyncWarning = validation.warning;
      }
    }
    await this.save();
    return this.getAuroraTheme();
  }

  async deleteCustomTheme(id) {
    const prevLen = this._state.savedCustomThemes.length;
    this._state.savedCustomThemes = this._state.savedCustomThemes.filter((t) => t.id !== id);
    if (this._state.savedCustomThemes.length !== prevLen) {
      await this.save();
      return true;
    }
    return false;
  }

  getFavorites() {
    return [...this._state.favorites];
  }

  getRecentCommands() {
    return [...this._state.recentCommands];
  }

  isFavorite(commandId) {
    return this._state.favorites.includes(commandId);
  }

  async addFavorite(commandId) {
    if (!commandId || this._state.favorites.includes(commandId)) return false;
    this._state.favorites.push(commandId);
    await this.save();
    return true;
  }

  async removeFavorite(commandId) {
    const idx = this._state.favorites.indexOf(commandId);
    if (idx === -1) return false;
    this._state.favorites.splice(idx, 1);
    await this.save();
    return true;
  }

  async toggleFavorite(commandId) {
    if (this.isFavorite(commandId)) {
      await this.removeFavorite(commandId);
      return false;
    }
    await this.addFavorite(commandId);
    return true;
  }

  async moveFavorite(commandId, direction) {
    const idx = this._state.favorites.indexOf(commandId);
    if (idx === -1) return false;
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= this._state.favorites.length) return false;
    const [item] = this._state.favorites.splice(idx, 1);
    this._state.favorites.splice(targetIdx, 0, item);
    await this.save();
    return true;
  }

  async recordRecent(commandId) {
    if (!commandId) return;
    this._state.recentCommands = [
      commandId,
      ...this._state.recentCommands.filter((id) => id !== commandId),
    ].slice(0, MAX_RECENT);
    await this.save();
  }

  async clearRecentHistory() {
    this._state.recentCommands = [];
    await this.save();
  }

  async updateSettings(patch) {
    if (
      patch &&
      typeof patch === 'object' &&
      ('bridgeToken' in patch || 'bridgeEnabled' in patch || 'bridgePort' in patch)
    ) {
      this._userModifiedBridge = true;
    }
    const merged = sanitizeState({
      ...this._state,
      settings: {
        ...this._state.settings,
        ...(patch || {}),
      },
    });
    this._state.settings = merged.settings;
    if (this._userModifiedBridge) {
      this._captureBridgeSnapshot();
    }
    if (patch && ['auto', 'dark', 'light'].includes(patch.theme)) {
      this._state.auroraTheme = sanitizeTheme({
        ...this._state.auroraTheme,
        appearance: patch.theme,
      });
    }
    await this.save();
    return this.getSettings();
  }

  async resetSettings() {
    // Preserve bridgeToken and bridgePort when resetting general settings?
    // Keep resetSettings resetting general preferences + Aurora theme cleanly.
    const keepToken = this._state.settings.bridgeToken;
    const keepPort = this._state.settings.bridgePort;
    const keepBridgeEnabled = this._state.settings.bridgeEnabled;
    this._state.settings = {
      ...createDefaultState().settings,
      bridgeToken: keepToken,
      bridgePort: keepPort,
      bridgeEnabled: keepBridgeEnabled,
    };
    this._state.auroraTheme = createThemeFromPreset('aurora');
    await this.save();
    return this.getSettings();
  }

  /**
   * Exports a portable, credential-free JSON profile containing Favorites,
   * active Aurora theme, saved custom themes, personal commands, and safe settings.
   * Never includes bridgeToken, bridgePort, bridgeEnabled, paths, document names,
   * layer indexes, raw history, or live target IDs.
   */
  exportPortableProfile() {
    const s = this._state.settings || DEFAULT_SETTINGS;
    return {
      schemaVersion: 2,
      product: 'Quiet Trigger by VAYRO',
      exportedAt: new Date().toISOString(),
      favorites: [...this._state.favorites],
      personalCommands: (this._state.personalCommands || []).map((pc) => ({
        id: pc.id,
        alias: pc.alias,
        commandId: pc.commandId,
        typedArgs: { value: pc.typedArgs.value, unit: pc.typedArgs.unit || null },
      })),
      auroraTheme: sanitizeTheme(this._state.auroraTheme),
      savedCustomThemes: sanitizeCustomThemes(this._state.savedCustomThemes, { preserveOversized: true }).map((item) => ({
        ...item,
        theme: { ...item.theme },
      })),
      settings: {
        defaultSearchCategory: s.defaultSearchCategory || 'All',
        confirmDestructiveActions: Boolean(s.confirmDestructiveActions),
        disabledCategories: Array.isArray(s.disabledCategories) ? [...s.disabledCategories] : [],
        hotkey: s.hotkey || 'Ctrl+Alt+Space',
        repeatShortcut: s.repeatShortcut || '',
      },
    };
  }

  /**
   * Validates and previews a portable JSON profile WITHOUT mutating any state.
   * Reports schema compatibility, counts, conflicts, omissions, and unbound Action refs.
   */
  previewPortableProfileImport(rawProfile, options = {}) {
    const mode = options.mode === 'replace' ? 'replace' : 'merge';
    const availableActionIds = options.availableActionIds instanceof Set
      ? options.availableActionIds
      : (Array.isArray(options.availableActionIds) ? new Set(options.availableActionIds) : null);

    let parsed = rawProfile;
    if (typeof rawProfile === 'string') {
      try {
        parsed = JSON.parse(rawProfile.replace(/^\uFEFF/, ''));
      } catch (_) {
        return { ok: false, error: 'Invalid profile JSON.' };
      }
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'Profile must be a JSON object.' };
    }

    const schemaVersion = typeof parsed.schemaVersion === 'number' ? parsed.schemaVersion : 1;
    if (schemaVersion > 2) {
      return {
        ok: false,
        schemaVersion,
        schemaCompatible: false,
        error: `Unsupported profile schema version (${schemaVersion}). Maximum supported is 2.`,
      };
    }

    const omissions = [];
    if (parsed.settings && typeof parsed.settings === 'object') {
      if ('bridgeToken' in parsed.settings || 'bridgeEnabled' in parsed.settings || 'bridgePort' in parsed.settings) {
        omissions.push('Bridge pairing credentials were ignored to protect local pairing.');
      }
    }
    if ('recentCommands' in parsed) {
      omissions.push('Raw command history is omitted from portable profiles.');
    }

    let incomingThemes = [];
    let themeWarning = null;
    if (Array.isArray(parsed.savedCustomThemes)) {
      const check = validateCustomThemeList(parsed.savedCustomThemes);
      if (!check.ok) {
        return {
          ok: false,
          error: check.warning || 'Imported custom themes exceed the maximum allowed limit.',
          overflowCount: check.overflowCount,
        };
      }
      incomingThemes = check.themes;
      themeWarning = check.warning;
    }

    const existingThemeIds = new Set(this._state.savedCustomThemes.map((t) => t.id));
    const duplicateThemeIds = incomingThemes
      .filter((t) => existingThemeIds.has(t.id))
      .map((t) => t.id);

    const incomingFavs = Array.isArray(parsed.favorites)
      ? [...new Set(parsed.favorites.filter((id) => typeof id === 'string' && id.trim().length > 0))]
      : [];

    const unboundActionRefs = incomingFavs.filter((fid) => {
      if (!fid.startsWith('action.')) return false;
      if (!availableActionIds) return true;
      return !availableActionIds.has(fid);
    });

    const incomingPersonalRaw = Array.isArray(parsed.personalCommands) ? parsed.personalCommands : [];
    const validPersonal = [];
    const rejectedPersonal = [];
    const duplicatePersonalAliases = [];
    const existingAliases = new Set((this._state.personalCommands || []).map((p) => p.aliasNorm));

    for (const item of incomingPersonalRaw) {
      const res = validatePersonalCommandEntry(item, validPersonal, null);
      if (!res.ok) {
        rejectedPersonal.push(res.error);
      } else {
        if (mode === 'merge' && existingAliases.has(res.entry.aliasNorm)) {
          duplicatePersonalAliases.push(res.entry.alias);
        } else {
          validPersonal.push(res.entry);
        }
      }
    }
    if (rejectedPersonal.length > 0) {
      omissions.push(`${rejectedPersonal.length} invalid or disallowed personal command(s) omitted.`);
    }

    const totalThemesAfter = mode === 'replace'
      ? incomingThemes.length
      : this._state.savedCustomThemes.length + incomingThemes.length;
    if (totalThemesAfter > HARD_MAX_CUSTOM_THEMES) {
      return {
        ok: false,
        error: `Merged custom themes (${totalThemesAfter}) exceed the maximum limit (${HARD_MAX_CUSTOM_THEMES}).`,
        overflowCount: totalThemesAfter - HARD_MAX_CUSTOM_THEMES,
      };
    }

    return {
      ok: true,
      mode,
      schemaVersion,
      schemaCompatible: true,
      counts: {
        favorites: incomingFavs.length,
        themes: incomingThemes.length,
        personalCommands: validPersonal.length,
        totalThemesAfter,
      },
      conflicts: {
        duplicateThemeIds,
        duplicatePersonalAliases,
      },
      omissions,
      unboundActionRefs,
      warning: themeWarning,
      _validated: {
        parsed,
        incomingFavs,
        incomingThemes,
        validPersonal,
      },
    };
  }

  /**
   * Imports a portable JSON profile (object or JSON string) safely.
   * Supports mode: 'merge' (default, non-destructive) or 'replace'.
   * Validates the entire object before mutation, preserves local bridge pairing,
   * and rolls back to prior state if persistence fails completely.
   */
  async importPortableProfile(rawProfile, options = {}) {
    const preview = this.previewPortableProfileImport(rawProfile, options);
    if (!preview.ok) {
      return {
        ok: false,
        error: preview.error,
        overflowCount: preview.overflowCount,
      };
    }

    const mode = preview.mode;
    const { parsed, incomingFavs, incomingThemes, validPersonal } = preview._validated;
    let themeWarning = preview.warning;

    // Take full rollback snapshot BEFORE mutating any state
    const priorSnapshot = this.getState();

    if (mode === 'replace') {
      this._state.favorites = [...new Set(incomingFavs)];
      this._state.savedCustomThemes = incomingThemes;
      this._state.personalCommands = validPersonal;
    } else {
      const mergedFavs = [...this._state.favorites];
      for (const fid of incomingFavs) {
        if (!mergedFavs.includes(fid)) mergedFavs.push(fid);
      }
      this._state.favorites = mergedFavs;

      if (validPersonal.length > 0) {
        const mergedPersonal = [...(this._state.personalCommands || [])];
        const existingNorms = new Set(mergedPersonal.map((p) => p.aliasNorm));
        for (const pc of validPersonal) {
          if (!existingNorms.has(pc.aliasNorm) && mergedPersonal.length < MAX_PERSONAL_COMMANDS) {
            mergedPersonal.push(pc);
            existingNorms.add(pc.aliasNorm);
          }
        }
        this._state.personalCommands = mergedPersonal;
      }

      if (incomingThemes.length > 0) {
        const combined = [...this._state.savedCustomThemes];
        const existingIds = new Set(combined.map((t) => t.id));
        for (const inc of incomingThemes) {
          let nextId = inc.id;
          if (existingIds.has(nextId)) {
            nextId = allocateSuffixId(nextId, existingIds, existingIds);
          }
          existingIds.add(nextId);
          combined.push({ ...inc, id: nextId, theme: { ...inc.theme } });
        }
        const combinedCheck = validateCustomThemeList(combined);
        if (!combinedCheck.ok) {
          this._state = priorSnapshot;
          return {
            ok: false,
            error: combinedCheck.warning || 'Merged custom themes exceed the maximum allowed limit.',
            overflowCount: combinedCheck.overflowCount,
          };
        }
        this._state.savedCustomThemes = combinedCheck.themes;
        if (combinedCheck.warning) themeWarning = combinedCheck.warning;
      }
    }

    if (parsed.auroraTheme && typeof parsed.auroraTheme === 'object') {
      this._state.auroraTheme = sanitizeTheme(parsed.auroraTheme);
    }

    if (parsed.settings && typeof parsed.settings === 'object') {
      // Explicitly allowlist non-credential preferences ONLY
      const safePatch = {};
      if (typeof parsed.settings.defaultSearchCategory === 'string') {
        safePatch.defaultSearchCategory = parsed.settings.defaultSearchCategory;
      }
      if (typeof parsed.settings.confirmDestructiveActions === 'boolean') {
        safePatch.confirmDestructiveActions = parsed.settings.confirmDestructiveActions;
      }
      if (Array.isArray(parsed.settings.disabledCategories)) {
        safePatch.disabledCategories = parsed.settings.disabledCategories;
      }
      if (typeof parsed.settings.hotkey === 'string') {
        safePatch.hotkey = parsed.settings.hotkey;
      }
      if (typeof parsed.settings.repeatShortcut === 'string') {
        safePatch.repeatShortcut = parsed.settings.repeatShortcut;
      }
      const nextSanitized = sanitizeState({
        ...this._state,
        settings: { ...this._state.settings, ...safePatch },
      });
      this._state.settings = nextSanitized.settings;
    }

    const saveResult = await this.save();
    if (!saveResult.ok && saveResult.inMemoryOnly) {
      // Roll back to prior configuration so user settings are not left in an unpersisted state
      this._state = priorSnapshot;
      return {
        ok: false,
        rolledBack: true,
        saveResult,
        error: saveResult.error || 'Persistence failed; previous configuration was restored.',
      };
    }

    return {
      ok: Boolean(saveResult.ok),
      saveResult,
      importedFavorites: incomingFavs.length,
      importedThemes: incomingThemes.length,
      importedPersonalCommands: validPersonal.length,
      unboundActionRefs: preview.unboundActionRefs,
      omissions: preview.omissions,
      warning: themeWarning || saveResult.error || null,
    };
  }
}

module.exports = {
  StorageManager,
  DEFAULT_SETTINGS,
  createDefaultState,
  sanitizeState,
  validatePersonalCommandEntry,
  MAX_PERSONAL_COMMANDS,
};
