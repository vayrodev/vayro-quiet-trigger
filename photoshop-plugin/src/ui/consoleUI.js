// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0

/**
 * Main Command Palette UI Controller for Quiet Trigger v3.0.0 (Aurora Design System).
 * Handles live Aurora CSS variables, typed commands & target resolution (@layer / #doc),
 * Tab target pinning, ambiguity disambiguation, personal commands, Repeat Last,
 * Photoshop Actions filtering/refresh, dismissible first-run help, IME composition,
 * O(1) keyboard selection, document context bar, destructive confirmation, and inline input.
 */
'use strict';

const { CATEGORIES } = require('../commands/index.js');
const { getTypedCommandById } = require('../commands/typedCommandSchema.js');
const { isUXPEnvironment } = require('../core/psEnv.js');
const { getCurrentContext, evaluateCommandAvailability } = require('../core/contextDetector.js');
const { parseQuery } = require('../search/queryParser.js');
const { normalizeText } = require('../search/persianAliases.js');
const { computeCssVariables, sanitizeTheme } = require('../theme/themeSystem.js');
const { ICONS, getCommandIcon } = require('./icons.js');

const FILTER_TABS = Object.freeze(['All', 'Favorites', 'Recent', ...CATEGORIES.filter((c) => c !== 'All')]);

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatBreadcrumb(cmd) {
  if (cmd.isUserAction && cmd.actionSetName) {
    return `Actions / ${cmd.actionSetName}`;
  }
  const cat = cmd.category || 'General';
  if (!cmd.subcategory) return cat;
  const sub = cmd.subcategory
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
  return `${cat} / ${sub}`;
}

function isPersianQuery(str) {
  return /[\u0600-\u06FF]/.test(String(str || ''));
}

class ConsoleUI {
  constructor({
    root,
    registry,
    searchEngine,
    executor,
    storage,
    settingsUI,
    targetIndex = null,
    devTiming = null,
    onRefreshActions = null,
    onFavoritesChanged = null,
  }) {
    this._root = root;
    this._registry = registry;
    this._searchEngine = searchEngine;
    this._executor = executor;
    this._storage = storage;
    this._settingsUI = settingsUI;
    this._targetIndex = targetIndex;
    this._devTiming = devTiming;
    this._onRefreshActions = typeof onRefreshActions === 'function' ? onRefreshActions : null;
    this._onFavoritesChanged = typeof onFavoritesChanged === 'function' ? onFavoritesChanged : null;

    this._query = '';
    this._activeCategory = 'All';
    this._results = []; // unified list of { kind: 'command'|'typed_intent'|'layer'|'document'|'personal', ... }
    this._selectedIndex = 0;
    this._context = null;
    this._pinnedTarget = null; // { prefix: '@', id, name, pathDisplay, documentId, kind, opacity, fillOpacity, locked }
    this._selectedTargetId = null;
    this._explicitTargetChosen = false;
    this._isComposing = false;
    this._bridgeConnected = false;
    this._lastParsed = null;
    this._savePersonalPrompt = null; // { commandId, typedArgs, label }
    this._debounceTimer = null;
    this._statusTimer = null;
    this._confirmResolver = null;
    this._inputResolver = null;
    this._cleanups = [];

    this._els = {
      searchInput: root.querySelector('#zauSearchInput'),
      targetChip: root.querySelector('#zauTargetChip'),
      targetChipText: root.querySelector('#zauTargetChipText'),
      targetChipClear: root.querySelector('#zauTargetChipClear'),
      inlineBanner: root.querySelector('#zauInlineBanner'),
      clearBtn: root.querySelector('#zauClearSearch'),
      settingsBtn: root.querySelector('#zauSettingsBtn'),
      bridgeDot: root.querySelector('#zauBridgeDot'),
      loadingBar: root.querySelector('#zauLoadingBar'),
      navFavBtn: root.querySelector('#zauNavFavorites'),
      navRecentBtn: root.querySelector('#zauNavRecent'),
      navActionsBtn: root.querySelector('#zauNavActions'),
      refreshActionsBtn: root.querySelector('#zauRefreshActionsBtn'),
      categorySelect: root.querySelector('#zauCategorySelect'),
      resultsList: root.querySelector('#zauResultsList'),
      docInfo: root.querySelector('#zauDocInfo'),
      statusText: root.querySelector('#zauStatusText'),
      confirmOverlay: root.querySelector('#zauConfirmOverlay'),
      confirmTitle: root.querySelector('#zauConfirmTitle'),
      confirmMessage: root.querySelector('#zauConfirmMessage'),
      confirmTip: root.querySelector('#zauConfirmTip'),
      confirmCancel: root.querySelector('#zauConfirmCancel'),
      confirmOk: root.querySelector('#zauConfirmOk'),
      inputOverlay: root.querySelector('#zauInputOverlay'),
      inputTitle: root.querySelector('#zauInputTitle'),
      inputField: root.querySelector('#zauInputField'),
      inputCancel: root.querySelector('#zauInputCancel'),
      inputOk: root.querySelector('#zauInputOk'),
      logoEl: root.querySelector('#zauBrandLogo'),
      searchIconEl: root.querySelector('#zauSearchIcon'),
    };

    this._hydrateIcons();
    this._bindEvents();
  }

  _hydrateIcons() {
    if (this._els.logoEl) this._els.logoEl.innerHTML = ICONS.logo;
    if (this._els.searchIconEl) this._els.searchIconEl.innerHTML = ICONS.search;
    if (this._els.settingsBtn) this._els.settingsBtn.innerHTML = ICONS.settings;
    if (this._els.clearBtn) this._els.clearBtn.innerHTML = ICONS.clear;
  }

  _listen(target, event, handler) {
    if (!target) return;
    target.addEventListener(event, handler);
    this._cleanups.push(() => target.removeEventListener(event, handler));
  }

  _bindEvents() {
    this._listen(this._els.searchInput, 'compositionstart', () => {
      this._isComposing = true;
    });
    this._listen(this._els.searchInput, 'compositionend', (e) => {
      this._isComposing = false;
      this._query = e.target.value || '';
      this._scheduleQueryRefresh();
    });

    this._listen(this._els.searchInput, 'input', (e) => {
      this._query = e.target.value || '';
      if (this._devTiming) this._devTiming.mark('firstCharAccepted');
      this._updateClearButton();
      if (this._isComposing) return;
      this._scheduleQueryRefresh();
    });

    this._listen(this._els.clearBtn, 'click', () => {
      this.clearSearch();
      this.focusSearch();
    });

    this._listen(this._els.targetChipClear, 'click', () => {
      this.clearPinnedTarget();
      this.focusSearch();
    });

    this._listen(this._els.settingsBtn, 'click', () => {
      if (this._settingsUI.isVisible()) {
        this._settingsUI.hide();
        this.focusSearch();
      } else {
        this._settingsUI.show('studio');
      }
    });

    this._listen(this._els.navFavBtn, 'click', () => {
      this.setCategory(this._activeCategory === 'Favorites' ? 'All' : 'Favorites');
      this.focusSearch();
    });

    this._listen(this._els.navRecentBtn, 'click', () => {
      this.setCategory(this._activeCategory === 'Recent' ? 'All' : 'Recent');
      this.focusSearch();
    });

    this._listen(this._els.navActionsBtn, 'click', () => {
      this.setCategory(this._activeCategory === 'Actions' ? 'All' : 'Actions');
      this.focusSearch();
    });

    this._listen(this._els.refreshActionsBtn, 'click', () => {
      this.refreshActions();
      this.focusSearch();
    });

    this._listen(this._els.categorySelect, 'change', (e) => {
      this.setCategory(e.target.value || 'All');
      this.focusSearch();
    });

    this._listen(this._els.confirmCancel, 'click', () => this._resolveConfirm(false));
    this._listen(this._els.confirmOk, 'click', () => this._resolveConfirm(true));

    this._listen(this._els.inputCancel, 'click', () => this._resolveInput(null));
    this._listen(this._els.inputOk, 'click', () => {
      const val = this._els.inputField ? this._els.inputField.value : '';
      this._resolveInput(val);
    });

    this._listen(document, 'keydown', (e) => this._handleKeyDown(e));
  }

  _scheduleQueryRefresh() {
    if (this._debounceTimer) clearTimeout(this._debounceTimer);
    this._debounceTimer = setTimeout(() => {
      this._debounceTimer = null;
      this._explicitTargetChosen = false;
      this._selectedIndex = 0;
      this.refreshResults();
    }, 20);
  }

  refreshActions() {
    if (!this._onRefreshActions) return;
    const res = this._onRefreshActions();
    if (res && res.ok) {
      this.setStatus(`Refreshed ${res.count} Photoshop Action${res.count === 1 ? '' : 's'}`, 'ok');
    } else {
      this.setStatus((res && res.error) || 'Could not read Photoshop Actions panel.', 'error', 4000);
    }
    this.refreshResults();
  }

  pinTarget(layerRecord) {
    if (!layerRecord || typeof layerRecord.id !== 'number') return;
    this._pinnedTarget = {
      prefix: '@',
      id: layerRecord.id,
      name: layerRecord.name,
      pathDisplay: layerRecord.pathDisplay || layerRecord.name,
      documentId: layerRecord.documentId,
      kind: layerRecord.kind,
      opacity: layerRecord.opacity,
      fillOpacity: layerRecord.fillOpacity,
      locked: Boolean(layerRecord.locked),
      visible: layerRecord.visible !== false,
    };
    this._query = '';
    if (this._els.searchInput) this._els.searchInput.value = '';
    this._updateTargetChip();
    this._updateClearButton();
    this._selectedIndex = 0;
    this.refreshResults();
  }

  clearPinnedTarget() {
    this._pinnedTarget = null;
    this._selectedTargetId = null;
    this._explicitTargetChosen = false;
    this._updateTargetChip();
    this.refreshResults();
  }

  _updateTargetChip() {
    if (!this._els.targetChip || !this._els.targetChipText) return;
    if (this._pinnedTarget) {
      this._els.targetChipText.textContent = `@${this._pinnedTarget.pathDisplay}`;
      this._els.targetChip.classList.remove('hidden');
    } else {
      this._els.targetChipText.textContent = '';
      this._els.targetChip.classList.add('hidden');
    }
  }

  _handleKeyDown(e) {
    // Respect IME composition: never submit or intercept keys while composing!
    if (this._isComposing || e.isComposing || e.keyCode === 229) return;

    if (this._inputResolver) {
      if (e.key === 'Escape') {
        e.preventDefault();
        this._resolveInput(null);
      } else if (e.key === 'Enter' && !e.repeat) {
        e.preventDefault();
        const val = this._els.inputField ? this._els.inputField.value : '';
        this._resolveInput(val);
      }
      return;
    }

    if (this._confirmResolver) {
      if (e.key === 'Escape') {
        e.preventDefault();
        this._resolveConfirm(false);
      } else if (e.key === 'Enter' && !e.repeat) {
        e.preventDefault();
        this._resolveConfirm(true);
      }
      return;
    }

    if (this._settingsUI && this._settingsUI.isVisible()) {
      if (e.key === 'Escape') {
        e.preventDefault();
        this._settingsUI.hide();
        this.focusSearch();
      }
      return;
    }

    // Optional user-assigned Repeat Last Successful Command shortcut (e.g. Ctrl+Shift+R / Ctrl+Alt+R)
    const repeatShortcut = String((this._storage && this._storage.getSettings().repeatShortcut) || '').trim().toLowerCase();
    if (repeatShortcut && !e.repeat) {
      const parts = repeatShortcut.split('+').map((p) => p.trim());
      const needCtrl = parts.includes('ctrl');
      const needShift = parts.includes('shift');
      const needAlt = parts.includes('alt');
      const keyPart = parts[parts.length - 1];
      if (
        Boolean(e.ctrlKey || e.metaKey) === needCtrl &&
        Boolean(e.shiftKey) === needShift &&
        Boolean(e.altKey) === needAlt &&
        e.key &&
        e.key.toLowerCase() === keyPart
      ) {
        e.preventDefault();
        this.repeatLastCommand();
        return;
      }
    }

    // Backspace on empty input clears pinned target chip
    if (e.key === 'Backspace' && !this._query && this._pinnedTarget) {
      e.preventDefault();
      this.clearPinnedTarget();
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (this._results.length > 0) {
        const prev = this._selectedIndex;
        this._selectedIndex = (this._selectedIndex + 1) % this._results.length;
        this._syncSelectedTargetChoice();
        this._updateSelectionClasses(prev, this._selectedIndex);
        this._scrollSelectedIntoView();
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (this._results.length > 0) {
        const prev = this._selectedIndex;
        this._selectedIndex = (this._selectedIndex - 1 + this._results.length) % this._results.length;
        this._syncSelectedTargetChoice();
        this._updateSelectionClasses(prev, this._selectedIndex);
        this._scrollSelectedIntoView();
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (e.repeat) return; // Guard rapid key repeat!
      this._activateSelectedResult(false);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (this._query) {
        this.clearSearch();
      } else if (this._pinnedTarget) {
        this.clearPinnedTarget();
      } else if (this._els.searchInput) {
        this._els.searchInput.blur();
        this.setStatus('Dismissed (Esc)');
      }
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const current = this._results[this._selectedIndex];
      // Tab on a layer result pins it in the palette WITHOUT mutating Photoshop!
      if (current && (current.kind === 'layer' || (current.kind === 'typed_intent' && current.layer))) {
        this.pinTarget(current.layer);
        this.focusSearch();
        return;
      }
      const tabs = this._getVisibleTabs();
      const idx = tabs.indexOf(this._activeCategory);
      const nextIdx = e.shiftKey
        ? (idx - 1 + tabs.length) % tabs.length
        : (idx + 1) % tabs.length;
      this.setCategory(tabs[nextIdx]);
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
      if (this._els.searchInput && document.activeElement !== this._els.searchInput) {
        e.preventDefault();
        this._els.searchInput.focus();
        if (typeof this._els.searchInput.select === 'function') {
          this._els.searchInput.select();
        }
      }
    } else if (
      e.key &&
      e.key.length === 1 &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      document.activeElement !== this._els.searchInput
    ) {
      this.focusSearch();
    }
  }

  _syncSelectedTargetChoice() {
    const item = this._results[this._selectedIndex];
    if (item && item.layer && typeof item.layer.id === 'number') {
      this._selectedTargetId = item.layer.id;
      this._explicitTargetChosen = true;
    }
  }

  _getVisibleTabs() {
    const disabled = new Set(this._storage.getSettings().disabledCategories || []);
    return FILTER_TABS.filter((t) => !disabled.has(t));
  }

  applyAuroraTheme(themeConfig) {
    const clean = sanitizeTheme(themeConfig || this._storage.getAuroraTheme());
    const vars = computeCssVariables(clean);
    if (this._root) {
      this._root.setAttribute('data-theme', clean.appearance);
      this._root.setAttribute('data-surface', clean.surfaceStyle);
      this._root.setAttribute('data-glow', clean.glowIntensity);
      this._root.setAttribute('data-density', clean.density);
      for (const [k, v] of Object.entries(vars)) {
        this._root.style.setProperty(k, v);
      }
    }
    if (document.documentElement) {
      document.documentElement.setAttribute('data-theme', clean.appearance);
    }
  }

  applyTheme() {
    this.applyAuroraTheme(this._storage.getAuroraTheme());
  }

  setBridgeConnected(connected) {
    this._bridgeConnected = Boolean(connected);
    if (!this._els.bridgeDot) return;
    if (this._bridgeConnected) {
      this._els.bridgeDot.classList.remove('hidden');
    } else {
      this._els.bridgeDot.classList.add('hidden');
    }
    this._renderInlineBanner();
  }

  initFromSettings() {
    this.applyAuroraTheme(this._storage.getAuroraTheme());
    const defCat = this._storage.getSettings().defaultSearchCategory || 'All';
    const tabs = this._getVisibleTabs();
    this._activeCategory = tabs.includes(defCat) ? defCat : 'All';
    this._renderNavigation();
    this.refreshResults();
  }

  setContext(context) {
    this._context = context;
    this._renderDocInfo();
    this._renderResults();
  }

  setCategory(category) {
    this._activeCategory = category;
    this._selectedIndex = 0;
    this._renderNavigation();
    this.refreshResults();
  }

  clearSearch() {
    this._query = '';
    if (this._els.searchInput) this._els.searchInput.value = '';
    this._updateClearButton();
    this._selectedIndex = 0;
    this._explicitTargetChosen = false;
    this.refreshResults();
  }

  focusSearch() {
    if (this._devTiming) {
      this._devTiming.beginInvocation();
      this._devTiming.mark('windowVisible');
    }
    if (this._els.searchInput) {
      this._els.searchInput.focus();
      if (typeof this._els.searchInput.select === 'function') {
        this._els.searchInput.select();
      }
      if (this._devTiming) this._devTiming.mark('fieldFocusedReady');
    }
  }

  _updateClearButton() {
    if (!this._els.clearBtn) return;
    if (this._query) {
      this._els.clearBtn.classList.remove('hidden');
    } else {
      this._els.clearBtn.classList.add('hidden');
    }
  }

  _setLoading(active) {
    if (!this._els.loadingBar) return;
    if (active) {
      this._els.loadingBar.classList.remove('hidden');
    } else {
      this._els.loadingBar.classList.add('hidden');
    }
  }

  async _ensureTargetsLoadedIfNeeded(parsed) {
    if (!this._targetIndex) return;
    if (parsed.kind === 'layer_search' || (parsed.kind === 'valid_intent' && parsed.target && parsed.target.prefix === '@')) {
      if (this._targetIndex.isStale()) {
        await this._targetIndex.ensureLayerIndex();
      }
    }
  }

  refreshResults() {
    const parsed = parseQuery(this._query, { pinnedTarget: this._pinnedTarget });
    this._lastParsed = parsed;

    // Trigger lazy target index build when needed (never at startup)
    if (
      this._targetIndex &&
      this._targetIndex.isStale() &&
      (parsed.kind === 'layer_search' || (parsed.kind === 'valid_intent' && parsed.target && parsed.target.prefix === '@'))
    ) {
      this._targetIndex.ensureLayerIndex().then(() => {
        this._computeAndRenderResults(parseQuery(this._query, { pinnedTarget: this._pinnedTarget }));
      }).catch(() => {});
    }

    this._computeAndRenderResults(parsed);
  }

  _computeAndRenderResults(parsed) {
    const state = this._storage.getState();
    const prevSelectedTargetId = this._selectedTargetId;
    this._results = [];

    if (parsed.kind === 'invalid_input' || parsed.kind === 'incomplete') {
      // Zero executable results on invalid/incomplete typed input!
      this._results = [];
    } else if (parsed.kind === 'layer_search') {
      const layers = this._targetIndex ? this._targetIndex.searchLayers(parsed.target, { limit: 50 }) : [];
      this._results = layers.map((layer) => ({ kind: 'layer', layer }));
    } else if (parsed.kind === 'document_search') {
      const docs = this._targetIndex ? this._targetIndex.searchDocuments(parsed.target, { limit: 30 }) : [];
      this._results = docs.map((doc) => ({ kind: 'document', doc }));
    } else if (parsed.kind === 'valid_intent') {
      const cmd = this._registry.getById(parsed.commandSpec.id);
      if (cmd) {
        if (parsed.target && parsed.target.prefix === '@') {
          if (parsed.target.pinned && this._pinnedTarget) {
            this._results = [{
              kind: 'typed_intent',
              command: cmd,
              spec: parsed.commandSpec,
              arg: parsed.arg,
              layer: this._pinnedTarget,
              ambiguous: false,
            }];
          } else if (this._targetIndex) {
            const matches = this._targetIndex.searchLayers(parsed.target, { limit: 30 });
            const isAmbiguous = matches.length > 1;
            this._results = matches.map((layer) => ({
              kind: 'typed_intent',
              command: cmd,
              spec: parsed.commandSpec,
              arg: parsed.arg,
              layer,
              ambiguous: isAmbiguous,
            }));
          }
        } else {
          // Active layer or selection target
          this._results = [{
            kind: 'typed_intent',
            command: cmd,
            spec: parsed.commandSpec,
            arg: parsed.arg,
            layer: null,
            ambiguous: false,
          }];
        }
      }
    } else {
      // plain_search: personal commands + empty-query smart suggestions + standard search
      const qNorm = normalizeText(this._query);
      const personalList = state.personalCommands || [];
      const personalMatches = [];
      if (qNorm) {
        for (const pc of personalList) {
          if (pc.aliasNorm === qNorm || pc.aliasNorm.startsWith(qNorm)) {
            const baseCmd = this._registry.getById(pc.commandId);
            const spec = getTypedCommandById(pc.commandId);
            if (baseCmd && spec) {
              personalMatches.push({
                kind: 'personal',
                personal: pc,
                command: baseCmd,
                spec,
                arg: pc.typedArgs,
                layer: this._pinnedTarget || null,
              });
            }
          }
        }
      }

      const cmdResults = this._searchEngine.search(this._query, {
        category: this._activeCategory,
        favorites: state.favorites,
        recentCommands: state.recentCommands,
        disabledCategories: state.settings.disabledCategories,
        context: this._context,
        limit: 60,
      });

      // Empty query smart suggestions (up to 3 context-relevant available commands)
      const smartItems = [];
      const smartIds = new Set();
      if (!qNorm && this._activeCategory === 'All' && typeof this._searchEngine.getSmartSuggestions === 'function') {
        const suggestions = this._searchEngine.getSmartSuggestions(this._context, {
          favorites: state.favorites,
          recentCommands: state.recentCommands,
          disabledCategories: state.settings.disabledCategories,
          limit: 3,
        });
        for (const s of suggestions) {
          smartIds.add(s.command.id);
          smartItems.push({ kind: 'command', ...s, isSmartSuggestion: true });
        }
      }

      this._results = [
        ...personalMatches,
        ...smartItems,
        ...cmdResults
          .filter((r) => !smartIds.has(r.command.id))
          .map((r) => ({ kind: 'command', ...r })),
      ];
    }

    // Keep selection tied to layer ID during reranking if still present
    if (prevSelectedTargetId !== null) {
      const idx = this._results.findIndex((r) => r.layer && r.layer.id === prevSelectedTargetId);
      if (idx >= 0) {
        this._selectedIndex = idx;
      } else {
        this._selectedTargetId = null;
        this._explicitTargetChosen = false;
        this._selectedIndex = 0;
      }
    }
    if (this._selectedIndex >= this._results.length) {
      this._selectedIndex = Math.max(0, this._results.length - 1);
    }

    this._renderNavigation();
    this._renderInlineBanner();
    this._renderResults();
    if (this._devTiming && this._results.length > 0) {
      this._devTiming.mark('firstValidResultPainted');
    }
  }

  _renderInlineBanner() {
    const banner = this._els.inlineBanner;
    if (!banner) return;

    const parsed = this._lastParsed;
    const persian = isPersianQuery(this._query);

    // 1. Validation / incomplete query feedback
    if (parsed && (parsed.kind === 'invalid_input' || parsed.kind === 'incomplete') && parsed.error) {
      const msg = persian && parsed.error.messageFa ? parsed.error.messageFa : parsed.error.messageEn;
      banner.className = `inline-banner ${parsed.kind === 'invalid_input' ? 'tone-error' : 'tone-warn'}`;
      banner.innerHTML = `<div class="banner-row"><span dir="auto">${escapeHtml(msg)}</span></div>`;
      return;
    }

    // 2. Ambiguous target guidance
    if (
      parsed &&
      parsed.kind === 'valid_intent' &&
      this._results.length > 1 &&
      this._results[0].ambiguous &&
      !this._explicitTargetChosen
    ) {
      const msg = persian
        ? `${this._results.length} لایه با این نام پیدا شد. مسیر گروه را انتخاب کن.`
        : `${this._results.length} matching layers found. Use ↑↓ or click to select the exact group path.`;
      banner.className = 'inline-banner tone-warn';
      banner.innerHTML = `<div class="banner-row"><span dir="auto">${escapeHtml(msg)}</span></div>`;
      return;
    }

    // 3. Post-execution "Save as personal command" quick offer
    if (this._savePersonalPrompt && !this._query) {
      const p = this._savePersonalPrompt;
      banner.className = 'inline-banner tone-ok';
      banner.innerHTML = `
        <div class="banner-row">
          <span>Saved last: <span class="banner-code" dir="ltr">${escapeHtml(p.label)}</span></span>
          <div class="banner-actions">
            <div id="zauSavePersonalBtn" class="btn-mini" role="button" tabindex="0">Save Personal</div>
            <div id="zauRepeatLastBtn" class="btn-mini" role="button" tabindex="0">Repeat</div>
            <div id="zauDismissPersonalBtn" class="btn-mini" role="button" tabindex="0">×</div>
          </div>
        </div>`;
      const saveBtn = banner.querySelector('#zauSavePersonalBtn');
      const repBtn = banner.querySelector('#zauRepeatLastBtn');
      const disBtn = banner.querySelector('#zauDismissPersonalBtn');
      if (saveBtn) {
        saveBtn.addEventListener('click', () => this._promptSavePersonalCommand(p));
      }
      if (repBtn) {
        repBtn.addEventListener('click', () => this.repeatLastCommand());
      }
      if (disBtn) {
        disBtn.addEventListener('click', () => {
          this._savePersonalPrompt = null;
          this._renderInlineBanner();
        });
      }
      return;
    }

    // 4. Lightweight dismissible first-run help card
    const s = this._storage.getSettings();
    if (!s.firstRunDismissed && !this._query && !this._pinnedTarget) {
      const isCtrlSpace = String(s.hotkey || '').replace(/\s+/g, '').toLowerCase() === 'ctrl+space';
      const connLabel = this._bridgeConnected ? 'Helper Connected' : 'Panel Mode (Offline)';
      banner.className = 'inline-banner';
      banner.innerHTML = `
        <div class="banner-row">
          <span><strong>Quick tips:</strong> <span class="banner-code" dir="ltr">@logo opacity 35</span> · <span class="banner-code" dir="ltr">blur 2.5</span> · <span class="banner-code" dir="ltr">#doc</span></span>
          <div id="zauDismissHelpBtn" class="btn-mini" role="button" tabindex="0" title="Dismiss tips">Got it</div>
        </div>
        <div class="banner-row" style="margin-top:4px;opacity:0.85;">
          <span>Hotkey: <span class="banner-code" dir="ltr">${escapeHtml(s.hotkey)}</span>${isCtrlSpace ? ' (overrides PS Zoom)' : ''} · ${escapeHtml(connLabel)}</span>
          <div id="zauHelpSettingsBtn" class="btn-mini" role="button" tabindex="0">Hotkey</div>
        </div>`;
      const dismissBtn = banner.querySelector('#zauDismissHelpBtn');
      if (dismissBtn) {
        dismissBtn.addEventListener('click', async () => {
          await this._storage.updateSettings({ firstRunDismissed: true });
          this._renderInlineBanner();
        });
      }
      const hkBtn = banner.querySelector('#zauHelpSettingsBtn');
      if (hkBtn) {
        hkBtn.addEventListener('click', () => {
          if (this._settingsUI) this._settingsUI.show('general');
        });
      }
      return;
    }

    banner.className = 'inline-banner hidden';
    banner.innerHTML = '';
  }

  async _promptSavePersonalCommand(promptData) {
    const alias = await this.requestCommandInput(
      {
        name: 'Save Personal Command',
        requiresInput: {
          title: `Alias for ${promptData.label}`,
          placeholder: 'e.g. soft, fade, glow...',
        },
      },
      {}
    );
    if (!alias || !alias.trim()) return;
    const res = await this._storage.savePersonalCommand({
      alias: alias.trim(),
      commandId: promptData.commandId,
      typedArgs: promptData.typedArgs,
    });
    if (res.ok) {
      this._savePersonalPrompt = null;
      this.setStatus(`Saved personal command "${res.entry.alias}"`, 'ok', 4000);
      this._renderInlineBanner();
    } else {
      this.setStatus(res.error || 'Could not save personal command.', 'error', 5000);
    }
  }

  async repeatLastCommand() {
    if (!this._executor || typeof this._executor.repeatLastCommand !== 'function') return;
    this._setLoading(true);
    const res = await this._executor.repeatLastCommand(this._registry);
    this._setLoading(false);
    if (res.ok) {
      this.setStatus(`Repeated: ${res.commandName}`, 'ok');
      this.refreshResults();
    } else {
      this.setStatus(res.error || 'Nothing to repeat.', 'error', 4000);
    }
    return res;
  }

  _renderNavigation() {
    if (this._els.navFavBtn) {
      this._els.navFavBtn.classList.toggle('active', this._activeCategory === 'Favorites');
    }
    if (this._els.navRecentBtn) {
      this._els.navRecentBtn.classList.toggle('active', this._activeCategory === 'Recent');
    }
    if (this._els.navActionsBtn) {
      this._els.navActionsBtn.classList.toggle('active', this._activeCategory === 'Actions');
    }
    if (this._els.refreshActionsBtn) {
      if (this._activeCategory === 'Actions') {
        this._els.refreshActionsBtn.classList.remove('hidden');
      } else {
        this._els.refreshActionsBtn.classList.add('hidden');
      }
    }
    if (this._els.categorySelect) {
      const disabled = new Set(this._storage.getSettings().disabledCategories || []);
      const cats = CATEGORIES.filter((c) => !disabled.has(c));
      const selectedCat = cats.includes(this._activeCategory) ? this._activeCategory : 'All';
      this._els.categorySelect.innerHTML = cats
        .map(
          (c) => `<option value="${escapeHtml(c)}" ${c === selectedCat ? 'selected' : ''}>${escapeHtml(c === 'All' ? 'All Categories' : c)}</option>`
        )
        .join('');
    }
  }

  _renderDocInfo() {
    if (!this._els.docInfo) return;
    const ctx = this._context;
    if (!ctx || !ctx.hasDocument) {
      this._els.docInfo.innerHTML = `<span class="doc-pill muted">No open document</span>`;
      return;
    }
    const parts = [
      `<span class="doc-pill" title="${escapeHtml(ctx.documentName)}">${escapeHtml(ctx.documentName)}</span>`,
      `<span class="doc-meta">${ctx.width}×${ctx.height}px</span>`,
    ];
    if (ctx.hasActiveLayer) {
      const lockTag = ctx.isLocked ? ' · Locked' : '';
      parts.push(
        `<span class="doc-meta" title="Active Layer">${escapeHtml(ctx.layerName)} (${escapeHtml(ctx.layerKind || 'layer')}${lockTag})</span>`
      );
    } else {
      parts.push(`<span class="doc-meta warn">No layer</span>`);
    }
    if (ctx.hasSelection) {
      parts.push(`<span class="doc-tag">SEL</span>`);
    }
    this._els.docInfo.innerHTML = parts.join('');
  }

  _formatValueComparison(spec, arg, layer) {
    const nextStr = spec.formatValue ? spec.formatValue(arg.value) : `${arg.value}${arg.unit || ''}`;
    if (spec.id === 'layer.setOpacity' && layer && typeof layer.opacity === 'number') {
      return `${layer.opacity}% → ${nextStr}`;
    }
    if (spec.id === 'layer.setFillOpacity' && layer && typeof layer.fillOpacity === 'number') {
      return `${layer.fillOpacity}% → ${nextStr}`;
    }
    if (spec.id === 'layer.rename' && layer && layer.name) {
      return `${layer.name} → ${arg.value}`;
    }
    return nextStr;
  }

  _renderResults() {
    if (!this._els.resultsList) return;

    if (this._results.length === 0) {
      const parsed = this._lastParsed;
      if (parsed && (parsed.kind === 'invalid_input' || parsed.kind === 'incomplete')) {
        this._els.resultsList.innerHTML = `
          <div class="empty-state">
            <div class="empty-title">${parsed.kind === 'invalid_input' ? 'Invalid command input' : 'Finish typing value'}</div>
            <div class="empty-sub">Edit the query above or press Esc to clear.</div>
          </div>`;
        return;
      }
      if (this._activeCategory === 'Actions') {
        this._els.resultsList.innerHTML = `
          <div class="empty-state">
            <div class="empty-title">No loaded Photoshop Actions found</div>
            <div class="empty-sub">Load .atn sets in Photoshop's Actions panel, then click ↻ to refresh.</div>
          </div>`;
        return;
      }
      this._els.resultsList.innerHTML = `
        <div class="empty-state">
          <div class="empty-title">No matching results</div>
          <div class="empty-sub">Try "blur 2.5", "@logo opacity 35", "#doc", or press Tab.</div>
        </div>`;
      return;
    }

    let renderedSmartHeader = false;
    let renderedAllHeader = false;

    const html = this._results
      .map((item, idx) => {
        const isSelected = idx === this._selectedIndex;
        let prefixHeader = '';
        if (item.isSmartSuggestion && !renderedSmartHeader) {
          renderedSmartHeader = true;
          prefixHeader = `<div class="section-header-row">Suggested for Current Context</div>`;
        } else if (!item.isSmartSuggestion && renderedSmartHeader && !renderedAllHeader) {
          renderedAllHeader = true;
          prefixHeader = `<div class="section-header-row">Commands</div>`;
        }

        if (item.kind === 'layer') {
          const lyr = item.layer;
          const posSuffix = lyr.hasDuplicatePath ? ` (#${lyr.positionIndex})` : '';
          const badges = [
            `<span class="target-badge">${escapeHtml(lyr.kind || 'layer')}</span>`,
            lyr.locked ? `<span class="target-badge">Locked</span>` : '',
            !lyr.visible ? `<span class="target-badge">Hidden</span>` : '',
          ].join('');
          return `
            <div id="zau-opt-${idx}" class="result-row ${isSelected ? 'selected' : ''}" data-index="${idx}" role="option" aria-selected="${isSelected}">
              <div class="result-row-inner">
                <div class="cmd-tile">${ICONS.layers || ''}</div>
                <div class="result-main">
                  <div class="result-top">
                    <span class="result-name" dir="auto">${escapeHtml(lyr.name)}${escapeHtml(posSuffix)}</span>
                    ${badges}
                  </div>
                  <div class="result-crumb" dir="auto">${escapeHtml(lyr.documentName || '')} · ${escapeHtml(lyr.pathDisplay)}</div>
                  <div class="result-desc">Enter to select · Tab to pin target</div>
                </div>
                <div class="result-right">
                  ${typeof lyr.opacity === 'number' ? `<span class="value-diff" dir="ltr">${lyr.opacity}%</span>` : ''}
                </div>
              </div>
            </div>`;
        }

        if (item.kind === 'document') {
          const d = item.doc;
          const dupTag = d.hasDuplicateName ? ` (#${d.sessionIndex})` : '';
          return `
            <div id="zau-opt-${idx}" class="result-row ${isSelected ? 'selected' : ''}" data-index="${idx}" role="option" aria-selected="${isSelected}">
              <div class="result-row-inner">
                <div class="cmd-tile">${ICONS.document || ''}</div>
                <div class="result-main">
                  <div class="result-top">
                    <span class="result-name" dir="auto">${escapeHtml(d.name)}${escapeHtml(dupTag)}</span>
                    ${d.isActive ? `<span class="target-badge">Active</span>` : ''}
                  </div>
                  <div class="result-crumb">${d.width}×${d.height}px${d.colorMode ? ` · ${escapeHtml(d.colorMode)}` : ''}</div>
                  <div class="result-desc">Enter to switch active document</div>
                </div>
              </div>
            </div>`;
        }

        if (item.kind === 'typed_intent' || item.kind === 'personal') {
          const cmd = item.command;
          const lyr = item.layer;
          const valueDiff = this._formatValueComparison(item.spec, item.arg, lyr);
          const targetLabel = lyr
            ? `${lyr.documentName ? `${lyr.documentName} · ` : ''}${lyr.pathDisplay}${lyr.hasDuplicatePath ? ` (#${lyr.positionIndex})` : ''}`
            : (this._context && this._context.hasActiveLayer ? `Active: ${this._context.layerName}` : 'Active Document');
          const title = item.kind === 'personal'
            ? `${item.personal.alias} → ${cmd.name}`
            : cmd.name;
          const iconSvg = getCommandIcon(cmd);
          return `
            <div id="zau-opt-${idx}" class="result-row ${isSelected ? 'selected' : ''}" data-index="${idx}" data-cmd-id="${escapeHtml(cmd.id)}" role="option" aria-selected="${isSelected}">
              <div class="result-row-inner">
                <div class="cmd-tile">${iconSvg}</div>
                <div class="result-main">
                  <div class="result-top">
                    <span class="result-name" dir="auto">${escapeHtml(title)}</span>
                    ${lyr && lyr.locked ? `<span class="target-badge">Locked</span>` : ''}
                    ${lyr && !lyr.visible ? `<span class="target-badge">Hidden</span>` : ''}
                  </div>
                  <div class="result-crumb" dir="auto">${escapeHtml(targetLabel)}</div>
                  <div class="result-desc">${item.ambiguous ? 'Choose exact layer path, then press Enter' : 'Press Enter to apply (1 Undo step)'}</div>
                </div>
                <div class="result-right">
                  <span class="value-diff" dir="ltr">${escapeHtml(valueDiff)}</span>
                </div>
              </div>
            </div>`;
        }

        // Standard command row
        const cmd = item.command;
        const avail = evaluateCommandAvailability(cmd, this._context);
        const breadcrumb = formatBreadcrumb(cmd);
        const desc = avail.allowed ? cmd.description : avail.reason;
        const iconSvg = getCommandIcon(cmd);

        const rowInner = `
          <div class="result-row-inner ${avail.allowed ? '' : 'disabled'}">
            <div class="cmd-tile">${iconSvg}</div>
            <div class="result-main">
              <div class="result-top">
                <span class="result-name">${escapeHtml(cmd.name)}</span>
                ${cmd.destructive ? `<span class="tag-destructive" title="Destructive action">!</span>` : ''}
                ${item.isOptionalSuggestion ? `<span class="target-badge">Suggestion</span>` : ''}
              </div>
              <div class="result-crumb">${escapeHtml(breadcrumb)}</div>
              <div class="result-desc">${escapeHtml(desc)}</div>
            </div>
            <div class="result-right">
              ${cmd.shortcut ? `<span class="tag-shortcut">${escapeHtml(cmd.shortcut)}</span>` : ''}
              <div
                class="fav-btn ${item.isFavorite ? 'is-fav' : ''}"
                data-fav-toggle="${escapeHtml(cmd.id)}"
                role="button"
                tabindex="0"
                title="${item.isFavorite ? 'Remove from Favorites' : 'Add to Favorites'}"
              >${item.isFavorite ? ICONS.starFilled : ICONS.starOutline}</div>
            </div>
          </div>`;

        return `${prefixHeader}
          <div
            id="zau-opt-${idx}"
            class="result-row ${isSelected ? 'selected' : ''}"
            data-index="${idx}"
            data-cmd-id="${escapeHtml(cmd.id)}"
            role="option"
            aria-selected="${isSelected}"
          >${rowInner}</div>`;
      })
      .join('');

    this._els.resultsList.innerHTML = html;
    if (this._els.searchInput) {
      this._els.searchInput.setAttribute('aria-activedescendant', `zau-opt-${this._selectedIndex}`);
    }

    this._els.resultsList.querySelectorAll('.result-row').forEach((row) => {
      row.addEventListener('click', (e) => {
        if (e.target.closest('.fav-btn')) return;
        const idx = parseInt(row.getAttribute('data-index'), 10);
        const prev = this._selectedIndex;
        this._selectedIndex = idx;
        this._explicitTargetChosen = true;
        this._updateSelectionClasses(prev, idx);
        this._activateSelectedResult(true);
      });
    });

    this._els.resultsList.querySelectorAll('.fav-btn').forEach((btn) => {
      const toggleFav = async (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-fav-toggle');
        const added = await this._storage.toggleFavorite(id);
        this.setStatus(added ? 'Pinned to Favorites' : 'Removed Favorite');
        this.refreshResults();
        if (this._onFavoritesChanged) this._onFavoritesChanged();
      };
      btn.addEventListener('click', toggleFav);
      btn.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggleFav(e);
        }
      });
    });
  }

  async _activateSelectedResult(fromClick) {
    const item = this._results[this._selectedIndex];
    if (!item) return;

    if (item.kind === 'layer') {
      if (!this._executor || typeof this._executor.selectLayer !== 'function') return;
      this._setLoading(true);
      const res = await this._executor.selectLayer(item.layer.documentId, item.layer.id);
      this._setLoading(false);
      if (res.ok) {
        this.setStatus(`Selected: ${item.layer.pathDisplay}`, 'ok');
        this.clearSearch();
      } else {
        this.setStatus(res.error || 'Could not select layer.', 'error', 5000);
        if (res.stale && this._targetIndex) {
          this._targetIndex.invalidate();
          this.refreshResults();
        }
      }
      return;
    }

    if (item.kind === 'document') {
      if (!this._executor || typeof this._executor.activateDocument !== 'function') return;
      this._setLoading(true);
      const res = await this._executor.activateDocument(item.doc.id);
      this._setLoading(false);
      if (res.ok) {
        this.setStatus(`Switched to: ${item.doc.name}`, 'ok');
        this.clearPinnedTarget();
        this.clearSearch();
      } else {
        this.setStatus(res.error || 'Could not switch document.', 'error', 5000);
      }
      return;
    }

    if (item.kind === 'typed_intent' || item.kind === 'personal') {
      // Ambiguity protection: initial Enter on unresolved ambiguous target asks for explicit choice!
      if (item.ambiguous && !fromClick && !this._explicitTargetChosen) {
        this._renderInlineBanner();
        const msg = isPersianQuery(this._query)
          ? 'دو یا چند لایه با این نام پیدا شد. با کلیدهای ↑↓ مسیر گروه را انتخاب کن.'
          : 'Multiple layers matched. Use ↑↓ to select the exact group path first.';
        this.setStatus(msg, 'error', 4000);
        return;
      }

      const targetObj = item.layer
        ? {
            documentId: item.layer.documentId,
            layerId: item.layer.id,
            expectedName: item.layer.name,
            expectedPath: item.layer.pathDisplay,
          }
        : null;

      const res = await this.executeCommand(item.command, {
        typedArgs: item.arg,
        target: targetObj,
      });

      if (res && res.ok) {
        if (item.spec && item.spec.allowPersonalCommand && item.kind === 'typed_intent') {
          this._savePersonalPrompt = {
            commandId: item.command.id,
            typedArgs: { value: item.arg.value, unit: item.arg.unit || null },
            label: `${item.command.name} ${item.spec.formatValue(item.arg.value)}`,
          };
        }
        this.clearSearch();
      } else if (res && res.stale && this._targetIndex) {
        this._targetIndex.invalidate();
        this.refreshResults();
      }
      return;
    }

    // Standard command
    if (item.command) {
      await this.executeCommand(item.command);
    }
  }

  /**
   * O(1) DOM class toggle for arrow-key & click selection without innerHTML rebuild (PERF-002).
   */
  _updateSelectionClasses(prevIndex, nextIndex) {
    if (!this._els.resultsList) return;
    if (typeof prevIndex === 'number' && prevIndex >= 0) {
      const prevEl = this._els.resultsList.querySelector(`.result-row[data-index="${prevIndex}"]`);
      if (prevEl) {
        prevEl.classList.remove('selected');
        prevEl.setAttribute('aria-selected', 'false');
      }
    }
    if (typeof nextIndex === 'number' && nextIndex >= 0) {
      const nextEl = this._els.resultsList.querySelector(`.result-row[data-index="${nextIndex}"]`);
      if (nextEl) {
        nextEl.classList.add('selected');
        nextEl.setAttribute('aria-selected', 'true');
      }
      if (this._els.searchInput) {
        this._els.searchInput.setAttribute('aria-activedescendant', `zau-opt-${nextIndex}`);
      }
    }
  }

  _scrollSelectedIntoView() {
    if (!this._els.resultsList) return;
    const active = this._els.resultsList.querySelector('.result-row.selected');
    if (active && typeof active.scrollIntoView === 'function') {
      active.scrollIntoView({ block: 'nearest' });
    }
  }

  requestDestructiveConfirm(command) {
    return new Promise((resolve) => {
      this._confirmResolver = resolve;
      if (this._els.confirmTitle) {
        this._els.confirmTitle.textContent = `Confirm: ${command.name}`;
      }
      if (this._els.confirmMessage) {
        this._els.confirmMessage.textContent = command.description;
      }
      if (this._els.confirmTip) {
        this._els.confirmTip.textContent = command.nonDestructiveTip || 'This action can be undone with Ctrl+Z.';
      }
      if (this._els.confirmOverlay) {
        this._els.confirmOverlay.classList.remove('hidden');
      }
    });
  }

  _resolveConfirm(confirmed) {
    if (this._els.confirmOverlay) {
      this._els.confirmOverlay.classList.add('hidden');
    }
    const resolver = this._confirmResolver;
    this._confirmResolver = null;
    if (resolver) resolver(confirmed);
  }

  requestCommandInput(command, context) {
    return new Promise((resolve) => {
      this._inputResolver = resolve;
      const spec = command.requiresInput || {};
      if (this._els.inputTitle) {
        this._els.inputTitle.textContent = spec.title || command.name;
      }
      if (this._els.inputField) {
        this._els.inputField.placeholder = spec.placeholder || '';
        this._els.inputField.value = (context && context.layerName) || '';
      }
      if (this._els.inputOverlay) {
        this._els.inputOverlay.classList.remove('hidden');
      }
      if (this._els.inputField) {
        this._els.inputField.focus();
        if (typeof this._els.inputField.select === 'function') {
          this._els.inputField.select();
        }
      }
    });
  }

  _resolveInput(value) {
    if (this._els.inputOverlay) {
      this._els.inputOverlay.classList.add('hidden');
    }
    const resolver = this._inputResolver;
    this._inputResolver = null;
    if (resolver) resolver(value);
  }

  async executeCommand(command, overrides = {}) {
    if (this._devTiming) this._devTiming.mark('dispatchStart');
    this._setLoading(true);
    this.setStatus(`Running ${command.name}...`, 'normal', 0);
    const liveCtx = overrides.context || (isUXPEnvironment() ? getCurrentContext() : this._context);
    if (liveCtx && isUXPEnvironment()) {
      this._context = liveCtx;
    }
    const res = await this._executor.execute(command, {
      context: liveCtx,
      ...overrides,
    });
    this._setLoading(false);
    if (this._devTiming) {
      this._devTiming.mark('hostAck');
      this._devTiming.finishInvocation();
    }

    if (res.ok) {
      if (res.result && res.result.infoMessage) {
        this.setStatus(res.result.infoMessage, 'ok', 6000);
      } else {
        this.setStatus(`Done: ${command.name}`, 'ok');
      }
      this.refreshResults();
    } else if (res.cancelled) {
      this.setStatus(res.message || 'Cancelled');
    } else {
      const msg = res.suggestion ? `${res.error} ${res.suggestion}` : res.error;
      this.setStatus(msg || 'Command failed', 'error', 5000);
    }
    return res;
  }

  setStatus(message, tone = 'normal', durationMs = 3000) {
    if (!this._els.statusText) return;
    this._els.statusText.textContent = message;
    this._els.statusText.className = `status-text tone-${tone}`;
    if (this._statusTimer) clearTimeout(this._statusTimer);
    if (durationMs > 0) {
      this._statusTimer = setTimeout(() => {
        this._statusTimer = null;
        if (this._els.statusText) {
          this._els.statusText.textContent = `${this._results.length} ready`;
          this._els.statusText.className = 'status-text tone-normal';
        }
      }, durationMs);
    }
  }

  destroy() {
    if (this._debounceTimer) clearTimeout(this._debounceTimer);
    if (this._statusTimer) clearTimeout(this._statusTimer);
    if (this._confirmResolver) this._resolveConfirm(false);
    if (this._inputResolver) this._resolveInput(null);
    if (this._settingsUI && this._settingsUI.isVisible()) {
      this._settingsUI.hide();
    }
    for (const fn of this._cleanups) fn();
    this._cleanups = [];
  }
}

module.exports = { ConsoleUI };
