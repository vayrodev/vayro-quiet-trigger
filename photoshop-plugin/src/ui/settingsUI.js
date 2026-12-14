// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0

/**
 * Settings & ZAU Theme Studio Drawer Controller for ZAU Console 2.0.
 * Clicking the gear icon opens ZAU Theme Studio by default, with a one-click
 * tab to General Settings (Hotkey, Bridge, Safety, Categories, Favorites, About).
 */
'use strict';

const { CATEGORIES } = require('../commands/index.js');
const { getUXP } = require('../core/psEnv.js');
const { ICONS } = require('./icons.js');
const { ThemeStudioUI } = require('./themeStudioUI.js');

const TOGGLEABLE_CATEGORIES = CATEGORIES.filter((c) => c !== 'All');

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

class SettingsUI {
  constructor({
    container,
    storage,
    registry,
    bridgeClient,
    devTiming = null,
    onClose,
    onStateChanged,
    onPreviewTheme,
    onCommitTheme,
  }) {
    this._container = container;
    this._storage = storage;
    this._registry = registry;
    this._bridgeClient = bridgeClient;
    this._devTiming = devTiming;
    this._onClose = onClose;
    this._onStateChanged = onStateChanged;
    this._onPreviewTheme = onPreviewTheme;
    this._onCommitTheme = onCommitTheme;
    this._visible = false;
    this._activeTab = 'studio'; // 'studio' | 'general'
    this._pendingProfileRaw = null;
    this._pendingProfileMode = 'merge';
    this._profileStatusMsg = '';
    this._guideStatusMsg = '';

    this._themeStudio = new ThemeStudioUI({
      storage,
      onPreviewTheme: (draft) => {
        if (typeof this._onPreviewTheme === 'function') this._onPreviewTheme(draft);
      },
      onCommitTheme: async (savedTheme) => {
        if (typeof this._onCommitTheme === 'function') {
          return await this._onCommitTheme(savedTheme);
        }
        return { bridgeDispatched: false };
      },
      onCancelTheme: () => {
        if (typeof this._onPreviewTheme === 'function') {
          this._onPreviewTheme(this._storage.getAuroraTheme());
        }
        this._onClose();
      },
    });
  }

  isVisible() {
    return this._visible;
  }

  show(tab = 'studio') {
    this._activeTab = tab;
    this._visible = true;
    this._guideStatusMsg = '';
    this._themeStudio.beginEdit();
    this._container.classList.remove('hidden');
    this.render();
  }

  hide() {
    this._visible = false;
    // Revert any unsaved live preview back to persisted theme on dismiss
    if (typeof this._onPreviewTheme === 'function') {
      this._onPreviewTheme(this._storage.getAuroraTheme());
    }
    this._container.classList.add('hidden');
  }

  render() {
    if (!this._visible) return;

    this._container.innerHTML = `
      <div class="settings-header">
        <div class="icon-btn" id="zauSettingsBack" role="button" tabindex="0" title="Back to Quiet Trigger">${ICONS.back}</div>
        <span class="settings-title">${this._activeTab === 'studio' ? 'VAYRO THEME STUDIO' : 'SETTINGS'}</span>
        <div class="settings-tab-switch">
          <div class="stab-pill ${this._activeTab === 'studio' ? 'active' : ''}" data-stab="studio" role="button" tabindex="0">Theme</div>
          <div class="stab-pill ${this._activeTab === 'general' ? 'active' : ''}" data-stab="general" role="button" tabindex="0">Settings</div>
        </div>
      </div>
      <div id="zauSettingsBody" class="settings-body"></div>
    `;

    const backBtn = this._container.querySelector('#zauSettingsBack');
    if (backBtn) backBtn.addEventListener('click', () => this._onClose());

    this._container.querySelectorAll('[data-stab]').forEach((el) => {
      el.addEventListener('click', () => {
        const next = el.getAttribute('data-stab');
        if (next && next !== this._activeTab) {
          this._activeTab = next;
          this.render();
        }
      });
    });

    const bodyEl = this._container.querySelector('#zauSettingsBody');
    if (this._activeTab === 'studio') {
      this._themeStudio.renderInto(bodyEl);
    } else {
      this._renderGeneralSettings(bodyEl);
    }
  }

  _renderGeneralSettings(bodyEl) {
    const state = this._storage.getState();
    const s = state.settings;
    const bridge = this._bridgeClient ? this._bridgeClient.getStatus() : { status: 'disabled' };
    const isCtrlSpace = s.hotkey.replace(/\s+/g, '').toLowerCase() === 'ctrl+space';

    const favItemsHtml =
      state.favorites.length === 0
        ? `<div class="settings-empty">No favorites yet. Click ★ on any command to pin it.</div>`
        : state.favorites
            .map((id, idx) => {
              const cmd = this._registry.getById(id);
              const label = cmd ? cmd.name : id;
              return `
                <div class="fav-manage-row" data-fav-id="${escapeHtml(id)}">
                  <span class="fav-manage-name">${escapeHtml(label)}</span>
                  <div class="fav-manage-actions">
                    <div class="btn-mini ${idx === 0 ? 'is-disabled' : ''}" data-fav-action="up" role="button" title="Move Up">↑</div>
                    <div class="btn-mini ${idx === state.favorites.length - 1 ? 'is-disabled' : ''}" data-fav-action="down" role="button" title="Move Down">↓</div>
                    <div class="btn-mini btn-danger" data-fav-action="remove" role="button" title="Remove">×</div>
                  </div>
                </div>`;
            })
            .join('');

    const categoriesHtml = TOGGLEABLE_CATEGORIES.map((cat) => {
      const enabled = !s.disabledCategories.includes(cat);
      return `
        <label class="cat-check-item">
          <input type="checkbox" data-cat-toggle="${escapeHtml(cat)}" ${enabled ? 'checked' : ''} />
          <span>${escapeHtml(cat)}</span>
        </label>`;
    }).join('');

    const statusBadgeClass =
      bridge.status === 'connected'
        ? 'badge-ok'
        : bridge.status === 'connecting'
        ? 'badge-warn'
        : bridge.status === 'error'
        ? 'badge-err'
        : 'badge-muted';

    bodyEl.innerHTML = `
      <section class="settings-section">
        <div class="settings-section-title">Search & Safety</div>
        <div class="settings-row">
          <label for="zauDefaultCat">Default Category</label>
          <select id="zauDefaultCat" class="zau-select">
            ${CATEGORIES.map(
              (c) => `<option value="${escapeHtml(c)}" ${s.defaultSearchCategory === c ? 'selected' : ''}>${escapeHtml(c)}</option>`
            ).join('')}
          </select>
        </div>
        <label class="settings-toggle-row">
          <input type="checkbox" id="zauConfirmDestructive" ${s.confirmDestructiveActions ? 'checked' : ''} />
          <span>Confirm destructive commands before executing</span>
        </label>
      </section>

      <section class="settings-section">
        <div class="settings-section-title">Windows Hotkey Helper (Loopback)</div>
        <div class="settings-row">
          <label for="zauHotkeySelect">Global Hotkey</label>
          <select id="zauHotkeySelect" class="zau-select">
            <option value="Ctrl+Alt+Space" ${s.hotkey === 'Ctrl+Alt+Space' ? 'selected' : ''}>Ctrl + Alt + Space (Recommended)</option>
            <option value="Ctrl+Shift+Space" ${s.hotkey === 'Ctrl+Shift+Space' ? 'selected' : ''}>Ctrl + Shift + Space</option>
            <option value="Ctrl+Space" ${s.hotkey === 'Ctrl+Space' ? 'selected' : ''}>Ctrl + Space (Overrides PS Zoom)</option>
          </select>
        </div>
        ${
          isCtrlSpace
            ? `<div class="settings-warning">${ICONS.warning} <span>Warning: Ctrl + Space replaces Photoshop's native temporary Zoom In shortcut while the Windows Hotkey Helper is running.</span></div>`
            : ''
        }
        <label class="settings-toggle-row">
          <input type="checkbox" id="zauBridgeEnabled" ${s.bridgeEnabled ? 'checked' : ''} />
          <span>Connect to local Hotkey Helper (127.0.0.1)</span>
        </label>
        <div class="settings-row">
          <label for="zauBridgePort">Loopback Endpoint</label>
          <span id="zauBridgePort" class="zau-readonly-val" data-port="47821">127.0.0.1:47821 (Manifest-locked)</span>
        </div>
        <div class="settings-row">
          <label for="zauBridgeToken">Session Token</label>
          <input id="zauBridgeToken" class="zau-input-sm" type="password" placeholder="Paste token from helper" value="${escapeHtml(s.bridgeToken)}" />
        </div>
        <div class="settings-bridge-status">
          <span>Status:</span>
          <span class="status-badge ${statusBadgeClass}">${escapeHtml(bridge.status.toUpperCase())}</span>
          ${bridge.lastError ? `<div class="bridge-err-msg">${escapeHtml(bridge.lastError)}</div>` : ''}
        </div>
      </section>

      <section class="settings-section">
        <div class="settings-section-title">Categories</div>
        <div class="cat-check-grid">${categoriesHtml}</div>
      </section>

      <section class="settings-section">
        <div class="settings-section-title">Favorites (${state.favorites.length})</div>
        <div class="fav-manage-list">${favItemsHtml}</div>
      </section>

      <section class="settings-section">
        <div class="settings-section-title">Personal Commands (${(state.personalCommands || []).length})</div>
        <div class="fav-manage-list">
          ${
            !state.personalCommands || state.personalCommands.length === 0
              ? `<div class="settings-empty">No personal commands yet. Run a typed command like "blur 2.5" and click Save Personal.</div>`
              : state.personalCommands
                  .map(
                    (pc) => `
                <div class="fav-manage-row" data-pc-id="${escapeHtml(pc.id)}">
                  <span class="fav-manage-name" dir="ltr"><strong>${escapeHtml(pc.alias)}</strong> → ${escapeHtml(pc.commandId)} (${escapeHtml(pc.typedArgs.value)}${escapeHtml(pc.typedArgs.unit || '')})</span>
                  <div class="fav-manage-actions">
                    <div class="btn-mini" data-pc-edit="${escapeHtml(pc.id)}" role="button" tabindex="0" title="Edit alias">Edit</div>
                    <div class="btn-mini btn-danger" data-pc-delete="${escapeHtml(pc.id)}" role="button" tabindex="0" title="Delete">×</div>
                  </div>
                </div>`
                  )
                  .join('')
          }
        </div>
        ${
          this._editingPersonalId
            ? (() => {
                const editItem = (state.personalCommands || []).find((p) => p.id === this._editingPersonalId);
                if (!editItem) return '';
                return `
                  <div class="profile-preview-box">
                    <div class="settings-row">
                      <label for="zauEditPersonalAlias">Alias</label>
                      <input id="zauEditPersonalAlias" class="zau-input-sm" type="text" value="${escapeHtml(editItem.alias)}" />
                    </div>
                    <div class="settings-row">
                      <label for="zauEditPersonalValue">Value (${escapeHtml(editItem.typedArgs.unit || '')})</label>
                      <input id="zauEditPersonalValue" class="zau-input-sm" type="text" value="${escapeHtml(editItem.typedArgs.value)}" />
                    </div>
                    <div class="settings-btn-row">
                      <div id="zauSavePersonalEdit" class="btn-primary-solid" role="button" tabindex="0">Save</div>
                      <div id="zauCancelPersonalEdit" class="btn-secondary" role="button" tabindex="0">Cancel</div>
                    </div>
                  </div>`;
              })()
            : ''
        }
        <div class="settings-row" style="margin-top:6px;">
          <label for="zauRepeatShortcut">Repeat Last Shortcut</label>
          <select id="zauRepeatShortcut" class="zau-select">
            <option value="" ${!s.repeatShortcut ? 'selected' : ''}>Disabled</option>
            <option value="Ctrl+Shift+R" ${s.repeatShortcut === 'Ctrl+Shift+R' ? 'selected' : ''}>Ctrl + Shift + R</option>
            <option value="Ctrl+Alt+R" ${s.repeatShortcut === 'Ctrl+Alt+R' ? 'selected' : ''}>Ctrl + Alt + R</option>
          </select>
        </div>
      </section>

      <section class="settings-section">
        <div class="settings-section-title">Portable Profile (No Credentials)</div>
        <div class="settings-btn-row">
          <div id="zauExportProfile" class="btn-secondary" role="button" tabindex="0">Export Profile…</div>
          <div id="zauImportProfile" class="btn-secondary" role="button" tabindex="0">Import Profile…</div>
        </div>
        ${this._profileStatusMsg ? `<div class="studio-status-msg">${escapeHtml(this._profileStatusMsg)}</div>` : ''}
        ${this._renderProfilePreviewHtml()}
      </section>

      <section class="settings-section">
        <div class="settings-section-title">Developer Diagnostics (Local Opt-In)</div>
        <label class="settings-toggle-row">
          <input type="checkbox" id="zauDevTiming" ${s.devTimingEnabled ? 'checked' : ''} />
          <span>Record local monotonic invocation timing (no queries/names/paths)</span>
        </label>
        ${this._renderTimingSummaryHtml(s.devTimingEnabled)}
      </section>

      <section class="settings-section">
        <div class="settings-section-title">History, Help &amp; Reset</div>
        <div class="settings-btn-row">
          <div id="zauShowQuickGuide" class="btn-secondary" role="button" tabindex="0">Show Quick Guide</div>
          <div id="zauClearRecent" class="btn-secondary" role="button" tabindex="0">Clear Recent (${state.recentCommands.length})</div>
          <div id="zauResetSettings" class="btn-danger-outline" role="button" tabindex="0">Reset All</div>
        </div>
        ${this._guideStatusMsg ? `<div id="zauGuideStatusMsg" class="studio-status-msg">${escapeHtml(this._guideStatusMsg)}</div>` : ''}
      </section>

      <section class="settings-section settings-about">
        <div class="settings-section-title">About Quiet Trigger</div>
        <div class="about-line"><strong>Quiet Trigger</strong> by <strong>VAYRO</strong> · v3.0.0</div>
        <div class="about-line muted">Less searching. More creating.</div>
        <div class="about-line">Adobe Photoshop UXP API v2 · Manifest v5 · 100% Local &amp; Offline</div>
        <div class="about-line muted">Registered commands: ${this._registry.size()} · Active theme: ${escapeHtml(state.auroraTheme.customName || state.auroraTheme.preset)}</div>
      </section>
    `;

    this._bindGeneralEvents(bodyEl);
  }

  _renderProfilePreviewHtml() {
    if (!this._pendingProfileRaw) return '';
    const availableActionIds = new Set(
      (typeof this._registry.getUserActions === 'function' ? this._registry.getUserActions() : []).map((a) => a.id)
    );
    const preview = this._storage.previewPortableProfileImport(this._pendingProfileRaw, {
      mode: this._pendingProfileMode,
      availableActionIds,
    });
    if (!preview.ok) {
      return `
        <div class="profile-preview-box">
          <div class="profile-preview-warn">Invalid profile: ${escapeHtml(preview.error)}</div>
          <div class="settings-btn-row" style="margin-top:5px;">
            <div id="zauCancelImportProfile" class="btn-secondary" role="button" tabindex="0">Dismiss</div>
          </div>
        </div>`;
    }
    return `
      <div class="profile-preview-box">
        <div class="profile-preview-line"><strong>Schema v${preview.schemaVersion}</strong> (Compatible) · Favorites: ${preview.counts.favorites} · Themes: ${preview.counts.themes} · Personal: ${preview.counts.personalCommands}</div>
        ${preview.conflicts.duplicateThemeIds.length > 0 ? `<div class="profile-preview-warn">Theme ID collisions (${preview.conflicts.duplicateThemeIds.length}) will be suffixed safely in merge mode.</div>` : ''}
        ${preview.conflicts.duplicatePersonalAliases.length > 0 ? `<div class="profile-preview-warn">Duplicate personal aliases (${preview.conflicts.duplicatePersonalAliases.join(', ')}) will be skipped in merge mode.</div>` : ''}
        ${preview.unboundActionRefs.length > 0 ? `<div class="profile-preview-warn">Unbound Action refs (${preview.unboundActionRefs.length}) will remain unbound until relinked.</div>` : ''}
        ${preview.omissions.map((o) => `<div class="profile-preview-warn">${escapeHtml(o)}</div>`).join('')}
        <div class="settings-row" style="margin-top:5px;">
          <label for="zauImportModeSelect">Import Mode</label>
          <select id="zauImportModeSelect" class="zau-select">
            <option value="merge" ${this._pendingProfileMode === 'merge' ? 'selected' : ''}>Merge (Keep Existing)</option>
            <option value="replace" ${this._pendingProfileMode === 'replace' ? 'selected' : ''}>Replace Existing</option>
          </select>
        </div>
        <div class="settings-btn-row" style="margin-top:5px;">
          <div id="zauConfirmImportProfile" class="btn-primary-solid" role="button" tabindex="0">Apply Import</div>
          <div id="zauCancelImportProfile" class="btn-secondary" role="button" tabindex="0">Cancel</div>
        </div>
      </div>`;
  }

  _renderTimingSummaryHtml(enabled) {
    if (!enabled || !this._devTiming) return '';
    const sum = this._devTiming.getSummary();
    return `
      <div class="profile-preview-box" dir="ltr">
        <div class="profile-preview-line">Samples: ${sum.totalSamples} (Cold: ${sum.cold.count}, Warm: ${sum.warm.count})</div>
        <div class="profile-preview-line">Warm input-ready median: ${sum.warm.inputReadyMedianMs ?? '—'} ms · p95: ${sum.warm.inputReadyP95Ms ?? '—'} ms</div>
      </div>`;
  }

  _bindGeneralEvents(bodyEl) {
    const defCatSel = bodyEl.querySelector('#zauDefaultCat');
    if (defCatSel) {
      defCatSel.addEventListener('change', async (e) => {
        await this._storage.updateSettings({ defaultSearchCategory: e.target.value });
        this._onStateChanged();
      });
    }

    const confirmChk = bodyEl.querySelector('#zauConfirmDestructive');
    if (confirmChk) {
      confirmChk.addEventListener('change', async (e) => {
        await this._storage.updateSettings({ confirmDestructiveActions: e.target.checked });
        this._onStateChanged();
      });
    }

    const hotkeySel = bodyEl.querySelector('#zauHotkeySelect');
    if (hotkeySel) {
      hotkeySel.addEventListener('change', async (e) => {
        const nextHotkey = e.target.value;
        await this._storage.updateSettings({ hotkey: nextHotkey });
        if (this._bridgeClient && typeof this._bridgeClient.pushSettings === 'function') {
          this._bridgeClient.pushSettings({ hotkey: nextHotkey });
        }
        this.render();
        this._onStateChanged();
      });
    }

    const bridgeChk = bodyEl.querySelector('#zauBridgeEnabled');
    const bridgeToken = bodyEl.querySelector('#zauBridgeToken');
    const syncBridgeSettings = async () => {
      await this._storage.updateSettings({
        bridgeEnabled: Boolean(bridgeChk && bridgeChk.checked),
        bridgePort: 47821,
        bridgeToken: bridgeToken ? bridgeToken.value.trim() : '',
      });
      this._onStateChanged({ reconnectBridge: true });
      this.render();
    };
    if (bridgeChk) bridgeChk.addEventListener('change', syncBridgeSettings);
    if (bridgeToken) bridgeToken.addEventListener('change', syncBridgeSettings);

    bodyEl.querySelectorAll('[data-cat-toggle]').forEach((input) => {
      input.addEventListener('change', async () => {
        const disabled = [];
        bodyEl.querySelectorAll('[data-cat-toggle]').forEach((el) => {
          if (!el.checked) disabled.push(el.getAttribute('data-cat-toggle'));
        });
        await this._storage.updateSettings({ disabledCategories: disabled });
        this._onStateChanged();
      });
    });

    bodyEl.querySelectorAll('[data-fav-action]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const row = btn.closest('[data-fav-id]');
        if (!row) return;
        const id = row.getAttribute('data-fav-id');
        const action = btn.getAttribute('data-fav-action');
        if (action === 'up' || action === 'down') {
          await this._storage.moveFavorite(id, action);
        } else if (action === 'remove') {
          await this._storage.removeFavorite(id);
        }
        this.render();
        this._onStateChanged();
      });
    });

    const clearRecentBtn = bodyEl.querySelector('#zauClearRecent');
    if (clearRecentBtn) {
      clearRecentBtn.addEventListener('click', async () => {
        await this._storage.clearRecentHistory();
        this.render();
        this._onStateChanged();
      });
    }

    bodyEl.querySelectorAll('[data-pc-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-pc-edit');
        const current = (this._storage.getPersonalCommands() || []).find((p) => p.id === id);
        if (!current) return;
        this._editingPersonalId = id;
        this.render();
      });
    });

    const saveEditBtn = bodyEl.querySelector('#zauSavePersonalEdit');
    if (saveEditBtn) {
      saveEditBtn.addEventListener('click', async () => {
        const aliasEl = bodyEl.querySelector('#zauEditPersonalAlias');
        const valEl = bodyEl.querySelector('#zauEditPersonalValue');
        const current = (this._storage.getPersonalCommands() || []).find((p) => p.id === this._editingPersonalId);
        if (!current || !aliasEl || !valEl) return;
        const numVal = Number(valEl.value);
        const res = await this._storage.savePersonalCommand({
          id: current.id,
          alias: aliasEl.value.trim(),
          commandId: current.commandId,
          typedArgs: { value: numVal, unit: current.typedArgs.unit },
        });
        if (res.ok) {
          this._editingPersonalId = null;
          this._profileStatusMsg = `Updated personal command "${res.entry.alias}".`;
          this._onStateChanged();
        } else {
          this._profileStatusMsg = res.error || 'Could not update personal command.';
        }
        this.render();
      });
    }

    const cancelEditBtn = bodyEl.querySelector('#zauCancelPersonalEdit');
    if (cancelEditBtn) {
      cancelEditBtn.addEventListener('click', () => {
        this._editingPersonalId = null;
        this.render();
      });
    }

    bodyEl.querySelectorAll('[data-pc-delete]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-pc-delete');
        await this._storage.deletePersonalCommand(id);
        this.render();
        this._onStateChanged();
      });
    });

    const repeatSel = bodyEl.querySelector('#zauRepeatShortcut');
    if (repeatSel) {
      repeatSel.addEventListener('change', async (e) => {
        await this._storage.updateSettings({ repeatShortcut: e.target.value });
        this._onStateChanged();
      });
    }

    const devTimingChk = bodyEl.querySelector('#zauDevTiming');
    if (devTimingChk) {
      devTimingChk.addEventListener('change', async (e) => {
        await this._storage.updateSettings({ devTimingEnabled: Boolean(e.target.checked) });
        if (this._devTiming) this._devTiming.setEnabled(Boolean(e.target.checked));
        this.render();
        this._onStateChanged();
      });
    }

    const exportBtn = bodyEl.querySelector('#zauExportProfile');
    if (exportBtn) {
      exportBtn.addEventListener('click', async () => {
        try {
          const uxp = getUXP();
          if (!uxp || !uxp.storage || !uxp.storage.localFileSystem || typeof uxp.storage.localFileSystem.getFileForSaving !== 'function') {
            this._profileStatusMsg = 'File picker is unavailable outside Photoshop UXP.';
            this.render();
            return;
          }
          const file = await uxp.storage.localFileSystem.getFileForSaving('quiet-trigger-profile.json', { types: ['json'] });
          if (!file) return;
          const payload = this._storage.exportPortableProfile();
          await file.write(JSON.stringify(payload, null, 2));
          this._profileStatusMsg = 'Exported portable profile (credentials omitted).';
          this.render();
        } catch (err) {
          this._profileStatusMsg = `Export failed: ${err && err.message ? err.message : err}`;
          this.render();
        }
      });
    }

    const importBtn = bodyEl.querySelector('#zauImportProfile');
    if (importBtn) {
      importBtn.addEventListener('click', async () => {
        try {
          const uxp = getUXP();
          if (!uxp || !uxp.storage || !uxp.storage.localFileSystem || typeof uxp.storage.localFileSystem.getFileForOpening !== 'function') {
            this._profileStatusMsg = 'File picker is unavailable outside Photoshop UXP.';
            this.render();
            return;
          }
          const file = await uxp.storage.localFileSystem.getFileForOpening({ types: ['json'] });
          if (!file) return;
          const text = await file.read();
          this._pendingProfileRaw = text;
          this._pendingProfileMode = 'merge';
          this._profileStatusMsg = '';
          this.render();
        } catch (err) {
          this._profileStatusMsg = `Import read failed: ${err && err.message ? err.message : err}`;
          this.render();
        }
      });
    }

    const modeSel = bodyEl.querySelector('#zauImportModeSelect');
    if (modeSel) {
      modeSel.addEventListener('change', (e) => {
        this._pendingProfileMode = e.target.value === 'replace' ? 'replace' : 'merge';
        this.render();
      });
    }

    const confirmImportBtn = bodyEl.querySelector('#zauConfirmImportProfile');
    if (confirmImportBtn) {
      confirmImportBtn.addEventListener('click', async () => {
        if (!this._pendingProfileRaw) return;
        const availableActionIds = new Set(
          (typeof this._registry.getUserActions === 'function' ? this._registry.getUserActions() : []).map((a) => a.id)
        );
        const res = await this._storage.importPortableProfile(this._pendingProfileRaw, {
          mode: this._pendingProfileMode,
          availableActionIds,
        });
        this._pendingProfileRaw = null;
        if (res.ok) {
          const durability = res.saveResult && res.saveResult.degraded ? ' (degraded fallback)' : ' (durable)';
          this._profileStatusMsg = `Imported ${res.importedFavorites} favorites, ${res.importedThemes} themes, ${res.importedPersonalCommands || 0} personal commands${durability}.`;
          if (typeof this._onCommitTheme === 'function') {
            await this._onCommitTheme(this._storage.getAuroraTheme());
          }
          this._onStateChanged();
        } else {
          this._profileStatusMsg = `Import rejected: ${res.error}`;
        }
        this.render();
      });
    }

    const cancelImportBtn = bodyEl.querySelector('#zauCancelImportProfile');
    if (cancelImportBtn) {
      cancelImportBtn.addEventListener('click', () => {
        this._pendingProfileRaw = null;
        this.render();
      });
    }

    const showGuideBtn = bodyEl.querySelector('#zauShowQuickGuide');
    if (showGuideBtn) {
      let guideBusy = false;
      const activateShowGuide = async () => {
        if (guideBusy) return;
        guideBusy = true;
        const prevDismissed = Boolean(this._storage.getSettings().firstRunDismissed);
        this._guideStatusMsg = '';
        try {
          await this._storage.updateSettings({ firstRunDismissed: false });
          const saveRes =
            typeof this._storage.getLastSaveResult === 'function'
              ? this._storage.getLastSaveResult()
              : { ok: true };
          if (saveRes && saveRes.ok === false) {
            if (this._storage._state && this._storage._state.settings) {
              this._storage._state.settings.firstRunDismissed = prevDismissed;
            }
            this._guideStatusMsg = 'Could not save Quick Guide setting (storage write failed).';
            this.render();
            return;
          }
          if (typeof this._onStateChanged === 'function') this._onStateChanged();
          if (typeof this._onClose === 'function') this._onClose();
          else this.hide();
        } catch (err) {
          if (this._storage._state && this._storage._state.settings) {
            this._storage._state.settings.firstRunDismissed = prevDismissed;
          }
          this._guideStatusMsg = 'Could not save Quick Guide setting (storage error).';
          this.render();
        } finally {
          guideBusy = false;
        }
      };
      showGuideBtn.addEventListener('click', activateShowGuide);
      showGuideBtn.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
          if (typeof e.preventDefault === 'function') e.preventDefault();
          return activateShowGuide();
        }
      });
    }

    const resetBtn = bodyEl.querySelector('#zauResetSettings');
    if (resetBtn) {
      resetBtn.addEventListener('click', async () => {
        await this._storage.resetSettings();
        this._themeStudio.beginEdit();
        if (typeof this._onCommitTheme === 'function') {
          await this._onCommitTheme(this._storage.getAuroraTheme());
        }
        this.render();
        this._onStateChanged({ reconnectBridge: true });
      });
    }
  }
}

module.exports = { SettingsUI };
