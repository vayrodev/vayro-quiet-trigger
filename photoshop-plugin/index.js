// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0

/**
 * ZAU Console 2.0 — Adobe Photoshop UXP Plugin Entrypoint (API v2, Manifest v5)
 *
 * Lifecycle architecture:
 * 1. Singleton corePromise initializes registry, storage, Aurora theme, and optional
 *    loopback bridge at Photoshop startup (loadEvent: "startup").
 * 2. Panel UI mounts lazily via uiPromise when opened and applies Aurora CSS variables live.
 * 3. Bidirectional theme sync via the single existing authenticated BridgeClient (never triggers
 *    command execution and never spawns duplicate WebSocket connections).
 */
'use strict';

const { getUXP } = require('./src/core/psEnv.js');
const { getCurrentContext, refreshMaskStateAsync, invalidateMaskCache, subscribeContextChanges } = require('./src/core/contextDetector.js');
const { CommandExecutor } = require('./src/core/commandExecutor.js');
const { TargetIndex } = require('./src/core/targetIndex.js');
const { DevTimingRecorder } = require('./src/core/devTiming.js');
const { createDefaultRegistry } = require('./src/commands/index.js');
const { discoverUserActionCommands } = require('./src/commands/userActions.js');
const { SearchEngine } = require('./src/search/searchEngine.js');
const { StorageManager } = require('./src/storage/storageManager.js');
const { BridgeClient } = require('./src/bridge/bridgeClient.js');
const { ConsoleUI } = require('./src/ui/consoleUI.js');
const { SettingsUI } = require('./src/ui/settingsUI.js');

console.log('[VAYRO Quiet Trigger 3.0.0] index.js evaluated successfully');

let coreState = null;
let corePromise = null;
let uiState = null;
let uiPromise = null;

async function writeDiagnosticLog(line) {
  try {
    const uxp = getUXP();
    if (uxp && uxp.storage && uxp.storage.localFileSystem) {
      const folder = await uxp.storage.localFileSystem.getDataFolder();
      let existing = '';
      try {
        const entry = await folder.getEntry('zau-diagnostics.log');
        existing = await entry.read();
      } catch (_) {}
      const lines = existing ? existing.split('\n').slice(-100) : [];
      lines.push(`[${new Date().toISOString()}] ${line}`);
      const file = await folder.createFile('zau-diagnostics.log', { overwrite: true });
      await file.write(lines.join('\n') + '\n');
    }
  } catch (_) {
    // Diagnostics must never break plugin operation
  }
}

function initBackgroundCore() {
  if (coreState) return Promise.resolve(coreState);
  if (corePromise) return corePromise;
  corePromise = _doInitBackgroundCore().catch((err) => {
    corePromise = null;
    throw err;
  });
  return corePromise;
}

async function _doInitBackgroundCore() {
  const registry = createDefaultRegistry();
  const targetIndex = new TargetIndex();
  const devTiming = new DevTimingRecorder();

  function refreshUserActions() {
    try {
      const discovered = discoverUserActionCommands();
      const count = registry.replaceUserActions(discovered);
      searchEngine.setCommands(registry.getAll());
      return { ok: true, count };
    } catch (err) {
      return { ok: false, count: 0, error: err && err.message ? err.message : String(err) };
    }
  }

  const searchEngine = new SearchEngine(registry.getAll());
  // Load initial user Photoshop Actions from app.actionTree (non-fatal if unavailable)
  refreshUserActions();

  let bridgeClient = null;
  const storage = new StorageManager(null, {
    onExternalPairingChanged: (nextSettings) => {
      if (bridgeClient && nextSettings.bridgeEnabled && nextSettings.bridgeToken) {
        bridgeClient.configure({
          enabled: true,
          port: nextSettings.bridgePort,
          token: nextSettings.bridgeToken,
        });
      }
      if (uiState && uiState.settingsUI && uiState.settingsUI.isVisible()) {
        uiState.settingsUI.render();
      }
    },
    onPersistenceError: (saveResult) => {
      writeDiagnosticLog(`Storage persistence warning: ${saveResult && saveResult.error ? saveResult.error : 'in-memory only'}`);
      if (uiState && uiState.consoleUI) {
        uiState.consoleUI.setStatus('Settings could not be saved to disk (in-memory only).', 'error', 5000);
      }
    },
  });
  await storage.load();
  devTiming.setEnabled(Boolean(storage.getSettings().devTimingEnabled));

  const executor = new CommandExecutor({
    getSettings: () => storage.getSettings(),
    confirmDestructive: (cmd) => {
      if (uiState && uiState.consoleUI) {
        return uiState.consoleUI.requestDestructiveConfirm(cmd);
      }
      return Promise.resolve(false);
    },
    requestInput: (cmd, ctx) => {
      if (uiState && uiState.consoleUI) {
        return uiState.consoleUI.requestCommandInput(cmd, ctx);
      }
      return Promise.resolve(null);
    },
    onExecuted: async (cmd) => {
      await storage.recordRecent(cmd.id);
      invalidateMaskCache();
      targetIndex.invalidate();
      if (cmd && (cmd.id === 'layer.createMask' || cmd.id === 'layer.applyMask' || cmd.requiresLayerMask)) {
        await refreshMaskStateAsync();
      }
      if (bridgeClient) {
        bridgeClient.pushContext();
      }
    },
  });

  bridgeClient = new BridgeClient({
    onExecuteCommand: async (commandId, options = {}) => {
      const cmd = registry.getById(commandId);
      if (!cmd) return { ok: false, error: `Command "${commandId}" not found.` };
      let freshCtx = getCurrentContext();
      if (cmd.requiresLayerMask && freshCtx.hasDocument && freshCtx.hasActiveLayer) {
        await refreshMaskStateAsync();
        freshCtx = getCurrentContext();
      }
      if (uiState && uiState.consoleUI) {
        uiState.consoleUI.setContext(freshCtx);
        const res = await uiState.consoleUI.executeCommand(cmd, { ...options, context: freshCtx });
        uiState.consoleUI.setContext(getCurrentContext());
        return res;
      }
      return executor.execute(cmd, {
        context: freshCtx,
        ...options,
      });
    },
    onGetTargets: async ({ kind, query, filters, refresh, limit } = {}) => {
      if (kind === 'document') {
        const docs = targetIndex.searchDocuments({ normalized: String(query || '').toLowerCase() }, { limit });
        return { ok: true, kind: 'document', revision: targetIndex.getContextRevision(), documents: docs };
      }
      const idxRes = await targetIndex.ensureLayerIndex({ force: Boolean(refresh) });
      if (!idxRes.ok) {
        return { ok: false, stale: Boolean(idxRes.stale), revision: idxRes.revision, layers: [] };
      }
      const matches = targetIndex.searchLayers(
        { normalized: String(query || '').toLowerCase(), filters: filters || {} },
        { limit }
      );
      return {
        ok: true,
        kind: 'layer',
        revision: idxRes.revision,
        documentId: idxRes.documentId,
        documentName: idxRes.documentName,
        totalLayers: idxRes.layers.length,
        layers: matches,
      };
    },
    onSelectTarget: async ({ kind, documentId, layerId } = {}) => {
      if (kind === 'document') {
        const res = await executor.activateDocument(documentId);
        targetIndex.invalidate();
        return res;
      }
      return executor.selectLayer(documentId, layerId);
    },
    onRefreshActions: async () => {
      const res = refreshUserActions();
      if (uiState && uiState.consoleUI) {
        uiState.consoleUI.refreshResults();
      }
      return res;
    },
    onRepeatLast: async () => {
      return executor.repeatLastCommand(registry);
    },
    onFocusSearch: () => {
      if (uiState && uiState.settingsUI && uiState.settingsUI.isVisible()) {
        uiState.settingsUI.hide();
      }
      if (uiState && uiState.consoleUI) {
        uiState.consoleUI.focusSearch();
      }
    },
    onThemeUpdate: async (nextTheme, nextSavedCustom) => {
      const saved = await storage.applyThemeSync(nextTheme, nextSavedCustom);
      if (uiState && uiState.consoleUI) {
        uiState.consoleUI.setContext(getCurrentContext());
        uiState.consoleUI.applyAuroraTheme(saved);
      }
      if (uiState && uiState.settingsUI && uiState.settingsUI.isVisible()) {
        uiState.settingsUI.render();
      }
    },
    onToggleFavorite: async (commandId) => {
      await storage.toggleFavorite(commandId);
      if (uiState && uiState.consoleUI) {
        uiState.consoleUI.refreshResults();
      }
      return storage.getFavorites();
    },
    onGetContextSnapshot: () => ({
      favorites: storage.getFavorites(),
      recentCommands: storage.getRecentCommands(),
      context: getCurrentContext(),
    }),
    onGetCatalog: () => {
      const freshCtx = getCurrentContext();
      const s = storage.getSettings();
      return {
        commands: registry.getAll().map((c) => ({
          id: c.id,
          name: c.name,
          category: c.category,
          subcategory: c.subcategory || '',
          description: c.description,
          keywords: c.keywords || [],
          aliases: c.aliases || [],
          shortcut: c.shortcut || null,
          destructive: Boolean(c.destructive),
          nonDestructiveTip: c.nonDestructiveTip || null,
          requiresDocument: Boolean(c.requiresDocument),
          requiresLayer: Boolean(c.requiresLayer),
          requiresMultipleLayers: Boolean(c.requiresMultipleLayers),
          requiresSingleLayer: Boolean(c.requiresSingleLayer),
          requiresUnlockedLayer: Boolean(c.requiresUnlockedLayer),
          requiresPixelOrSmartObject: Boolean(c.requiresPixelOrSmartObject),
          requiresPixelLayer: Boolean(c.requiresPixelLayer),
          requiresSelection: Boolean(c.requiresSelection),
          requiresGroupLayer: Boolean(c.requiresGroupLayer),
          requiresLayerMask: Boolean(c.requiresLayerMask),
          unsupportedColorModes: Array.isArray(c.unsupportedColorModes) ? c.unsupportedColorModes : null,
          requiresInput: Boolean(c.requiresInput),
          inputPrompt: c.inputPrompt || null,
          inputPlaceholder: c.inputPlaceholder || null,
          isUserAction: Boolean(c.isUserAction),
          actionSetName: c.actionSetName || null,
          actionName: c.actionName || null,
          isTypedCommand: Boolean(c.isTypedCommand),
        })),
        favorites: storage.getFavorites(),
        recentCommands: storage.getRecentCommands(),
        personalCommands: storage.getPersonalCommands(),
        context: freshCtx,
        contextRevision: targetIndex.getContextRevision(),
        theme: storage.getAuroraTheme(),
        savedCustomThemes: storage.getSavedCustomThemes(),
        settings: {
          confirmDestructiveActions: Boolean(s.confirmDestructiveActions),
          disabledCategories: Array.isArray(s.disabledCategories) ? [...s.disabledCategories] : [],
          defaultSearchCategory: s.defaultSearchCategory || 'All',
          devTimingEnabled: Boolean(s.devTimingEnabled),
          repeatShortcut: s.repeatShortcut || '',
        },
      };
    },
    onBeforeReconnect: async () => {
      await storage.syncExternalPairing();
      const s = storage.getSettings();
      return {
        enabled: Boolean(s.bridgeEnabled),
        port: 47821,
        token: s.bridgeToken || '',
      };
    },
    onStatusChange: (status) => {
      writeDiagnosticLog(`Bridge status=${status.status} err=${status.lastError || 'none'}`);
      if (status.status === 'error') {
        storage.syncExternalPairing().catch(() => {});
      }
      if (uiState && uiState.consoleUI) {
        uiState.consoleUI.setBridgeConnected(status.status === 'connected');
      }
      if (uiState && uiState.settingsUI && uiState.settingsUI.isVisible()) {
        uiState.settingsUI.render();
      }
    },
  });

  const unsubscribeContext = subscribeContextChanges((ctx) => {
    targetIndex.invalidate();
    if (uiState && uiState.consoleUI) {
      uiState.consoleUI.setContext(ctx);
    }
    bridgeClient.pushContext();
  });

  const initialSettings = storage.getSettings();
  if (initialSettings.bridgeEnabled) {
    bridgeClient.configure({
      enabled: true,
      port: initialSettings.bridgePort,
      token: initialSettings.bridgeToken,
    });
  }

  coreState = {
    registry,
    searchEngine,
    storage,
    executor,
    targetIndex,
    devTiming,
    refreshUserActions,
    bridgeClient,
    unsubscribeContext,
  };

  await writeDiagnosticLog(`Core v3.0.0 initialized (${registry.size()} commands, PS=${getCurrentContext().photoshopVersion || 'unknown'}, theme=${storage.getAuroraTheme().preset})`);
  return coreState;
}

function mountPanelUI() {
  if (uiState) return Promise.resolve(uiState);
  if (uiPromise) return uiPromise;
  uiPromise = _doMountPanelUI().catch((err) => {
    uiPromise = null;
    throw err;
  });
  return uiPromise;
}

async function _doMountPanelUI() {
  const core = await initBackgroundCore();
  if (uiState) return uiState;

  const root = document.getElementById('zauApp');
  const settingsContainer = document.getElementById('zauSettingsPanel');
  if (!root || !settingsContainer) return null;

  let consoleUI = null;
  let settingsUI = null;

  settingsUI = new SettingsUI({
    container: settingsContainer,
    storage: core.storage,
    registry: core.registry,
    bridgeClient: core.bridgeClient,
    devTiming: core.devTiming,
    onClose: () => {
      settingsUI.hide();
      consoleUI.focusSearch();
    },
    onPreviewTheme: (draftTheme) => {
      if (consoleUI) consoleUI.applyAuroraTheme(draftTheme);
    },
    onCommitTheme: async (savedTheme) => {
      if (consoleUI) consoleUI.applyAuroraTheme(savedTheme);
      const pushRes = core.bridgeClient.pushTheme(savedTheme, core.storage.getSavedCustomThemes());
      return { bridgeDispatched: Boolean(pushRes && pushRes.dispatched) };
    },
    onStateChanged: (opts = {}) => {
      const s = core.storage.getSettings();
      core.devTiming.setEnabled(Boolean(s.devTimingEnabled));
      consoleUI.applyAuroraTheme(core.storage.getAuroraTheme());
      consoleUI.refreshResults();
      core.bridgeClient.pushCatalog();
      if (opts.reconnectBridge) {
        core.bridgeClient.configure({
          enabled: s.bridgeEnabled,
          port: s.bridgePort,
          token: s.bridgeToken,
        });
      }
    },
  });

  consoleUI = new ConsoleUI({
    root,
    registry: core.registry,
    searchEngine: core.searchEngine,
    executor: core.executor,
    storage: core.storage,
    settingsUI,
    targetIndex: core.targetIndex,
    devTiming: core.devTiming,
    onRefreshActions: () => {
      const res = core.refreshUserActions();
      core.bridgeClient.pushCatalog();
      return res;
    },
    onFavoritesChanged: () => core.bridgeClient.pushContext(),
  });

  consoleUI.initFromSettings();
  consoleUI.setContext(getCurrentContext());
  consoleUI.setBridgeConnected(core.bridgeClient.getStatus().status === 'connected');
  refreshMaskStateAsync()
    .then((res) => {
      if (res && !res.stale && uiState && uiState.consoleUI) {
        uiState.consoleUI.setContext(getCurrentContext());
      }
    })
    .catch(() => {});
  consoleUI.setStatus(`${core.registry.size()} ready`);

  // Optional development-only Real-Host QA Runner UI (strictly absent from production .ccx)
  try {
    const devMod = require('./src/dev-tests/devTestPanelUI.js');
    if (devMod && typeof devMod.mountDevTestUI === 'function') {
      devMod.mountDevTestUI({ root, registry: core.registry });
    }
  } catch (_) {
    // Expected in production packages where src/dev-tests/ is excluded
  }

  uiState = { consoleUI, settingsUI };
  await writeDiagnosticLog('Panel UI v3.0.0 mounted');
  return uiState;
}

function unmountPanelUI() {
  uiPromise = null;
  if (!uiState) return;
  if (uiState.consoleUI) uiState.consoleUI.destroy();
  uiState = null;
}

function destroyAll() {
  unmountPanelUI();
  corePromise = null;
  if (coreState) {
    coreState.unsubscribeContext();
    coreState.bridgeClient.disconnect();
    coreState = null;
  }
}

const uxp = getUXP();
if (uxp && uxp.entrypoints && typeof uxp.entrypoints.setup === 'function') {
  uxp.entrypoints.setup({
    plugin: {
      async create() {
        try {
          await initBackgroundCore();
        } catch (err) {
          await writeDiagnosticLog(`Startup error: ${err && err.message ? err.message : err}`);
        }
      },
      destroy() {
        destroyAll();
      },
    },
    panels: {
      zauConsolePanel: {
        async create() {
          try {
            await mountPanelUI();
          } catch (err) {
            await writeDiagnosticLog(`Panel create error: ${err && err.message ? err.message : err}`);
          }
        },
        async show() {
          try {
            const ui = await mountPanelUI();
            if (ui && ui.consoleUI) {
              ui.consoleUI.setContext(getCurrentContext());
              ui.consoleUI.focusSearch();
            }
          } catch (err) {
            await writeDiagnosticLog(`Panel show error: ${err && err.message ? err.message : err}`);
          }
        },
        destroy() {
          unmountPanelUI();
        },
      },
    },
  });
} else if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => mountPanelUI());
  } else {
    mountPanelUI();
  }
}
