# QUIET TRIGGER — PHASE 02: IPC SECURITY HARDENING, PAIRING ROTATION & SETTINGS PROTOCOL

**Repository**: `d:\Photoshop console (Plug-ins) by ME\vayro-quiet-trigger`  
**Active Branch**: `development/quiet-trigger-next` (`VERIFIED`)  
**Phase 0 Baseline Commit (`HEAD`)**: `e0aaae7604a87c6e40e87ae0afe8cc4aea9e8c59` (`main` untouched at `fbab544419281d891b8226385a611e53f1662bbb`)  
**Date**: `2026-12-14`

---

## 1. Summary of Implemented Phase 02 Changes (`VERIFIED`)

| Issue ID | Severity | Status | Summary of Fix |
|---|---|---|---|
| **`SEC-001`** | High | **`FIXED`** | Hardened `companion/bridge/bridge-server.js`: enforced loopback `Host` header check (`403` on non-loopback), rejected browser `Origin` headers (`http://`/`https://` → `403`) on both HTTP and WebSocket upgrade, enforced header-only token auth on HTTP routes (`401` on `?token=`), added `req.destroy()` on `>64 KB` HTTP bodies, enforced `2 MB` WebSocket frame/fragment cap (`1009`), and enforced RFC 6455 §5.5 control-frame validation (`fin === true` and `payloadLen <= 125`, `1002`). |
| **`SEC-002`** | Medium | **`PARTIALLY_FIXED`** | Added `restrictFileToCurrentUser()` in `saveSessionFile()` (Windows `icacls` current-user-only DACL / POSIX `0o600` on `bridge-session.json`). Win32 Mutex/Event DACLs and `-ExecutionPolicy Bypass` elimination remain deferred to Phase 04 / 04-B. |
| **`BUG-007` (Part 2)** | Medium | **`FIXED`** | Added `BridgeClient` `onBeforeReconnect` async hook wired in `photoshop-plugin/index.js` to `storage.syncExternalPairing()`, allowing automatic live reconnect when `--rotate-token` rotates the session token while Photoshop is open. |
| **`BUG-005`** | Medium | **`FIXED`** | Added authenticated `GET /settings` and `POST /settings` (allowlisting `Ctrl+Alt+Space`, `Ctrl+Shift+Space`, `Ctrl+Space` into `helper-settings.json`) plus WS `settingsUpdate`, `BridgeClient.pushSettings()`, and `SettingsUI` hotkey synchronization. |
| **`BUG-006`** | Low | **`FIXED`** | Locked Loopback Endpoint in `SettingsUI` to read-only `127.0.0.1:47821` (matching `manifest.json` `requiredPermissions.network.domains`) and enforced `bridgePort: 47821` in `syncBridgeSettings()`. |
| **`DATA-006`** | Medium | **`FIXED`** | Updated `ThemeStudioUI.commitSaveCustom()` to preserve `_editingCustomId` and `_editingCustomOrigName` even on `inMemoryOnly` save failures so retrying the same draft updates the pending entry idempotently without creating duplicates. |
| **`SYNC-001`** | Low | **`FIXED`** | Updated `SettingsUI` `onCommitTheme` wrapper to return `await this._onCommitTheme(savedTheme)` so `ThemeStudioUI` accurately receives `{ bridgeDispatched }`. |

---

## 2. Verification Results (`VERIFIED`)

- **System Node (`v26.12.1`)**: `npm test` → **`51 / 51 PASS`** (`0` fail, `0` skipped, `647.53 ms`).
- **Bundled Portable LTS Node (`v24.20.0`)**: **`51 / 51 PASS`** (`0` fail, `0` skipped, `622.36 ms`).
- **Gitleaks Secret Scan (`npm run security:scan`)**: `6` commits (`979.16 KB`) + working tree (`1.42 MB`) → **`0 leaks found`**.
- **Live Adobe Photoshop 2025 (`26.8.1`) Compatibility Verification**:
  - Confirmed real Photoshop UXP WebSocket connects cleanly to the `SEC-001`-hardened Phase 02 `bridge-server.js` (zero false `Origin`/`Host` rejections).
  - Re-confirmed `DOM-001` (`PASS`), `CTX-001` (`PASS`), and `7/7` Smoke commands (`PASS`), followed by exact SHA-256-verified rollback of production plugin `2.1.0` and user settings.
- **Registry Totals (`ENGINEERING/ISSUE_REGISTRY.json`)**: `41` tracked issues — **`16 FIXED`**, **`0 FIXED_RUNTIME_UNVERIFIED`**, `4 PARTIALLY_FIXED`, `21 DEFERRED`.

---

## 3. Recommendation

**`GO`** for **Phase 03 (Floating Palette Modal Independence, Context Guards & Error UX — `BUG-002`, `BUG-003`, `UX-001`, `PERF-001`)** after explicit user approval (and optional local Git commit of Phases 01–02 on `development/quiet-trigger-next`).
