// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0

/**
 * Optional Local Loopback WebSocket Client for ZAU Windows Hotkey Helper.
 * Connects ONLY to 127.0.0.1 with an authenticated session token when enabled by the user.
 * Never opens a public endpoint and never runs when disabled.
 */
'use strict';

class BridgeClient {
  constructor({
    onExecuteCommand,
    onFocusSearch,
    onGetCatalog,
    onGetContextSnapshot,
    onGetTargets,
    onSelectTarget,
    onRefreshActions,
    onRepeatLast,
    onThemeUpdate,
    onToggleFavorite,
    onStatusChange,
    onBeforeReconnect,
    reconnectDelayMs,
  }) {
    this._onExecuteCommand = onExecuteCommand;
    this._onFocusSearch = onFocusSearch;
    this._onGetCatalog = onGetCatalog;
    this._onGetContextSnapshot = onGetContextSnapshot || null;
    this._onGetTargets = onGetTargets || null;
    this._onSelectTarget = onSelectTarget || null;
    this._onRefreshActions = onRefreshActions || null;
    this._onRepeatLast = onRepeatLast || null;
    this._onThemeUpdate = onThemeUpdate;
    this._onToggleFavorite = onToggleFavorite;
    this._onStatusChange = onStatusChange || (() => {});
    this._onBeforeReconnect = typeof onBeforeReconnect === 'function' ? onBeforeReconnect : null;
    this._reconnectDelayMs = typeof reconnectDelayMs === 'number' && reconnectDelayMs >= 10 ? reconnectDelayMs : 5000;
    this._ws = null;
    this._reconnectTimer = null;
    this._enabled = false;
    this._port = 47821;
    this._token = '';
    this._status = 'disabled'; // 'disabled' | 'connecting' | 'connected' | 'error'
    this._lastError = null;
  }

  getStatus() {
    return {
      status: this._status,
      enabled: this._enabled,
      port: this._port,
      lastError: this._lastError,
    };
  }

  _setStatus(status, error = null) {
    this._status = status;
    this._lastError = error;
    this._onStatusChange(this.getStatus());
  }

  configure({ enabled, port, token }) {
    const nextEnabled = Boolean(enabled);
    const nextPort = port || 47821;
    const nextToken = (token || '').trim();

    // Avoid displacing an already healthy connection when config is unchanged
    if (
      nextEnabled &&
      nextEnabled === this._enabled &&
      nextPort === this._port &&
      nextToken === this._token &&
      this._ws &&
      (this._ws.readyState === 0 || this._ws.readyState === 1)
    ) {
      return;
    }

    this._enabled = nextEnabled;
    this._port = nextPort;
    this._token = nextToken;

    this.disconnect();

    if (!this._enabled) {
      this._setStatus('disabled', null);
      return;
    }

    if (!this._token) {
      this._setStatus('error', 'Session token required (copy from Hotkey Helper).');
      return;
    }

    this._connect();
  }

  _connect() {
    if (!this._enabled) return;
    if (this._ws && (this._ws.readyState === 0 || this._ws.readyState === 1)) return;
    if (typeof WebSocket === 'undefined') {
      this._setStatus('error', 'WebSocket API is unavailable in this environment.');
      return;
    }

    if (this._reconnectTimer) {
      clearTimeout(this._reconnectTimer);
      this._reconnectTimer = null;
    }

    this._setStatus('connecting', null);

    try {
      const url = `ws://localhost:${this._port}/?token=${encodeURIComponent(this._token)}&role=photoshop`;
      const ws = new WebSocket(url);
      this._ws = ws;

      ws.onopen = () => {
        if (this._ws !== ws) return;
        if (this._reconnectTimer) {
          clearTimeout(this._reconnectTimer);
          this._reconnectTimer = null;
        }
        console.log(`[ZAU Bridge] Connected to ws://localhost:${this._port}`);
        this._setStatus('connected', null);
        // Send initial command catalog + context snapshot to the local helper
        this.pushCatalog();
      };

      ws.onmessage = async (event) => {
        if (this._ws !== ws) return;
        try {
          const msg = JSON.parse(event.data);
          await this._handleMessage(msg);
        } catch (err) {
          console.warn('[ZAU Bridge] Invalid message:', err);
        }
      };

      ws.onerror = (ev) => {
        if (this._ws !== ws) return;
        console.warn(`[ZAU Bridge] WebSocket error on localhost:${this._port}`, ev && ev.message ? ev.message : '');
        this._setStatus('error', `Cannot reach local helper on localhost:${this._port}.`);
      };

      ws.onclose = (ev) => {
        if (this._ws !== ws) return;
        console.log(`[ZAU Bridge] WebSocket closed (code=${ev && ev.code})`);
        this._ws = null;
        if (this._enabled) {
          this._setStatus('error', 'Disconnected from Hotkey Helper. Retrying...');
          this._scheduleReconnect();
        } else {
          this._setStatus('disabled', null);
        }
      };
    } catch (err) {
      this._setStatus('error', err && err.message ? err.message : 'Connection failed.');
      this._scheduleReconnect();
    }
  }

  _scheduleReconnect() {
    if (this._reconnectTimer) clearTimeout(this._reconnectTimer);
    if (!this._enabled) return;
    this._reconnectTimer = setTimeout(async () => {
      this._reconnectTimer = null;
      if (!this._enabled) return;
      if (this._onBeforeReconnect) {
        try {
          const refreshed = await this._onBeforeReconnect();
          if (refreshed && typeof refreshed === 'object') {
            if (typeof refreshed.token === 'string' && refreshed.token.trim()) {
              this._token = refreshed.token.trim();
            }
            if (typeof refreshed.port === 'number' && refreshed.port >= 1024 && refreshed.port <= 65535) {
              this._port = refreshed.port;
            }
            if (refreshed.enabled === false) {
              this._enabled = false;
              this._setStatus('disabled', null);
              return;
            }
          }
        } catch (_) {
          // Proceed with current token if pairing refresh fails transiently
        }
      }
      this._connect();
    }, this._reconnectDelayMs);
  }

  async _handleMessage(msg) {
    if (!msg || typeof msg.type !== 'string') return;

    if (msg.type === 'execute' && msg.commandId) {
      if (
        typeof msg.protocolVersion === 'number' &&
        msg.protocolVersion < 3 &&
        (msg.target || msg.typedArgs)
      ) {
        this._send({
          type: 'executeResult',
          requestId: msg.requestId || null,
          operationId: msg.operationId || null,
          commandId: msg.commandId,
          result: {
            ok: false,
            incompatibleVersion: true,
            error: `Incompatible companion protocol v${msg.protocolVersion}. Upgrade companion to v3.0.0 for targeted/typed commands.`,
          },
        });
        return;
      }
      const res = await this._onExecuteCommand(msg.commandId, {
        inputValue: msg.inputValue,
        typedArgs: msg.typedArgs || null,
        target: msg.target || null,
        operationId: msg.operationId || null,
        contextRevision: msg.contextRevision,
        protocolVersion: typeof msg.protocolVersion === 'number' ? msg.protocolVersion : null,
        skipConfirmation: Boolean(msg.skipConfirmation),
      });
      this._send({
        type: 'executeResult',
        requestId: msg.requestId || null,
        operationId: msg.operationId || null,
        commandId: msg.commandId,
        result: res,
      });
      this.pushContext();
    } else if (msg.type === 'getTargets') {
      let result = { ok: false, error: 'Target index handler unavailable.' };
      if (typeof this._onGetTargets === 'function') {
        result = await this._onGetTargets({
          kind: msg.kind || 'layer',
          query: msg.query || '',
          filters: msg.filters || null,
          refresh: Boolean(msg.refresh),
          limit: msg.limit,
        });
      }
      this._send({
        type: 'targetsResult',
        requestId: msg.requestId || null,
        result,
      });
    } else if (msg.type === 'selectTarget') {
      let result = { ok: false, error: 'Target selection handler unavailable.' };
      if (typeof this._onSelectTarget === 'function') {
        result = await this._onSelectTarget({
          kind: msg.kind,
          documentId: msg.documentId,
          layerId: msg.layerId,
        });
      }
      this._send({
        type: 'selectTargetResult',
        requestId: msg.requestId || null,
        result,
      });
      this.pushContext();
    } else if (msg.type === 'refreshActions') {
      let result = { ok: false, count: 0 };
      if (typeof this._onRefreshActions === 'function') {
        result = await this._onRefreshActions();
      }
      this._send({
        type: 'refreshActionsResult',
        requestId: msg.requestId || null,
        result,
      });
      this.pushCatalog();
    } else if (msg.type === 'repeatLast') {
      let result = { ok: false, error: 'Repeat handler unavailable.' };
      if (typeof this._onRepeatLast === 'function') {
        result = await this._onRepeatLast();
      }
      this._send({
        type: 'repeatLastResult',
        requestId: msg.requestId || null,
        result,
      });
      this.pushContext();
    } else if (msg.type === 'focusSearch') {
      if (typeof this._onFocusSearch === 'function') {
        this._onFocusSearch();
      }
      this._send({ type: 'ack', requestId: msg.requestId || null });
    } else if (msg.type === 'themeUpdate' && msg.theme) {
      if (typeof this._onThemeUpdate === 'function') {
        await this._onThemeUpdate(msg.theme, msg.savedCustomThemes);
      }
    } else if (msg.type === 'toggleFavorite' && msg.commandId) {
      let favorites = [];
      if (typeof this._onToggleFavorite === 'function') {
        favorites = await this._onToggleFavorite(msg.commandId);
      }
      this._send({
        type: 'favoriteResult',
        requestId: msg.requestId || null,
        favorites,
      });
      this.pushContext();
    } else if (msg.type === 'getCatalog') {
      this.pushCatalog(msg.requestId || null);
    }
  }

  pushSettings(settings) {
    if (!this._ws || this._ws.readyState !== 1) {
      return { dispatched: false, connected: false };
    }
    this._send({
      type: 'settingsUpdate',
      settings: settings && typeof settings === 'object' ? settings : {},
    });
    return { dispatched: true, connected: true };
  }

  pushTheme(theme, savedCustomThemes) {
    if (!this._ws || this._ws.readyState !== 1) {
      return { dispatched: false, connected: false };
    }
    this._send({
      type: 'themeUpdate',
      theme,
      savedCustomThemes,
    });
    return { dispatched: true, connected: true };
  }

  pushContext() {
    if (!this._ws || this._ws.readyState !== 1) return;
    const payload = typeof this._onGetContextSnapshot === 'function'
      ? this._onGetContextSnapshot()
      : (typeof this._onGetCatalog === 'function' ? this._onGetCatalog() : {});
    this._send({
      type: 'contextUpdate',
      favorites: payload.favorites || [],
      recentCommands: payload.recentCommands || [],
      context: payload.context || null,
    });
  }

  pushCatalog(requestId = null) {
    if (!this._ws || this._ws.readyState !== 1) return;
    const payload = typeof this._onGetCatalog === 'function' ? this._onGetCatalog() : {};
    this._send({
      type: 'catalog',
      requestId,
      ...payload,
    });
  }

  _send(obj) {
    if (!this._ws || this._ws.readyState !== 1) return;
    try {
      this._ws.send(JSON.stringify(obj));
    } catch (_) {
      // Ignore transient send errors
    }
  }

  disconnect() {
    if (this._reconnectTimer) {
      clearTimeout(this._reconnectTimer);
      this._reconnectTimer = null;
    }
    if (this._ws) {
      const ws = this._ws;
      this._ws = null;
      try {
        ws.close();
      } catch (_) {
        // Ignore close errors
      }
    }
  }
}

module.exports = { BridgeClient };
