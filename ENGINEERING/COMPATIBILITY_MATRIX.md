# QUIET TRIGGER — COMPATIBILITY MATRIX

**Scope**: Host Adobe Photoshop versions, UXP Manifest v5 / API v2 capabilities, command execution mechanisms, operating systems, companion runtimes, and user-state backward compatibility.  
**Rule Alignment**: Enforces Mandatory Engineering Rules **8, 9, 10, 11, and 14**.

---

## 1. Adobe Photoshop Host Compatibility Matrix

| Host Version | Release Year | Manifest Eligibility (`minVersion: "24.0.0"`) | Verification Status | Compatibility Notes |
|---|---|---|---|---|
| **Photoshop `< 24.0`** (`22.x`, `23.x`) | 2021–2022 | Blocked by `photoshop-plugin/manifest.json:9` (`"minVersion": "24.0.0"`) | **`VERIFIED`** (Manifest constraint) | Intentionally excluded so UXP Manifest v5, `apiVersion: 2`, `loadEvent: "startup"`, and `Remove Background` (`PS 24+`) have a consistent baseline. |
| **Photoshop `24.x`** (2023) | 2022–2023 | Permitted (`>= 24.0.0`) | **`UNVERIFIED`** (Live host run not executed) | Core UXP APIs (`executeAsModal`, `performMenuCommand`, `getMenuCommandState`, `batchPlay`, `addNotificationListener`) exist since PS `22.5`/`23.3`, **but** the 14 hardcoded numeric menu `commandID`s (`10`, `33`, `1030`, `1031`, `1036`, `1108`–`1110`, `2225`, `3443`, `3444`, `3447`, `3536`, `5614`) were recorded on PS `26.8.1` and require live validation on PS `24.x`. |
| **Photoshop `25.x`** (2024) | 2023–2024 | Permitted (`>= 24.0.0`) | **`UNVERIFIED`** (Empty `Adobe Photoshop 2024` folder on workstation; `Photoshop.exe` absent) | Same numeric menu `commandID` caveat as PS `24.x`; `bridge-server.js:611` fallback pre-seeding currently defaults to `'26'` only when `PluginsStorage\PHSP` is absent (`BUG-007`). |
| **Photoshop `26.8.x`** (2025) | 2025–2026 | Permitted (`>= 24.0.0`) | **`VERIFIED`** (Installed `26.8` binary present on host; `92/98` live-verified in `docs/COMMAND_REFERENCE.md` — **`INFERRED`** from project QA logs) | Primary reference target. 92 commands pass directly or open native dialogs cleanly; 4 GPU modal workspaces (`Lens Blur`, `Field Blur`, `Liquify`, `Camera Raw`) and 2 Sensei AI commands (`Select Subject`, `Remove Background`) have documented host constraints. |
| **Photoshop `27.x+` / Beta** | 2026+ | Permitted (`>= 24.0.0`) | **`UNVERIFIED`** | Note: `doc.activeLayers = [...]` DOM setter requires PS `26.9+` per official Adobe UXP docs (`VERIFIED`) — **do not** rely on `26.9+`-only DOM setters while `minVersion` remains `"24.0.0"` without feature detection! |

---

## 2. Official Adobe UXP & Photoshop API Surface Matrix (`VERIFIED`)

| API / Manifest Feature | Minimum PS / UXP Spec | Where Used in Quiet Trigger | Official Spec Status | Constraints & Rules |
|---|---|---|---|---|
| `manifestVersion: 5` + `host.data.apiVersion: 2` | PS `23.0+` (UXP `6.0+`) | `photoshop-plugin/manifest.json:6-13` | **`VERIFIED`** (Adobe UXP Manifest v5 docs) | Enforces `executeAsModal` for all host mutations and explicit `requiredPermissions` allowlists. |
| `host.data.loadEvent: "startup"` | PS `23.3+` (Manifest v4/v5) | `photoshop-plugin/manifest.json:12`; `index.js:291-303` | **`VERIFIED`** (Adobe UXP `loadEvent` docs) | Loads `index.js` at PS launch while docked panel DOM is **unmounted** (`uiState === null`); background handlers must **never** depend on panel DOM overlays (`BUG-002`, `BUG-003`). |
| `requiredPermissions.localFileSystem: "plugin"` | Manifest v5 | `photoshop-plugin/manifest.json:16`; `storageManager.js:129-138` | **`VERIFIED`** | Grants `uxp.storage.localFileSystem.getDataFolder()` (`PluginData`) without user file-picker prompts. |
| `requiredPermissions.network.domains` | Manifest v5 | `photoshop-plugin/manifest.json:17-24`; `bridgeClient.js:95` | **`VERIFIED`** | Permits **only** `ws://localhost:47821`, `http://localhost:47821`, `ws://127.0.0.1:47821`, `http://127.0.0.1:47821`. Custom ports fail sandbox checks (`BUG-006`). |
| `core.executeAsModal(fn, { commandName, interactive })` | PS `23.0+` (`apiVersion: 2`) | `photoshop-plugin/src/core/commandExecutor.js:17-38` | **`VERIFIED`** (Adobe `executeAsModal` docs) | Mandatory wrapper for every DOM mutation, `batchPlay`, and `performMenuCommand`. `interactive: true` required when opening native dialogs or Sensei progress UI. |
| `core.performMenuCommand({ commandID })` & `core.getMenuCommandState({ commandID })` | PS `22.5+` | `commandExecutor.js:101-119` (15 commands across `document.js`, `export.js`, `filters.js`, `selections.js`, `view.js`) | **`VERIFIED`** (Adobe `photoshopCore` docs) | Invokes built-in menu items by integer ID (`10`, `33`, `1030`, `1031`, `1036`, `1108`, `1109`, `1110`, `2225`, `3443`, `3444`, `3447`, `3536`, `5614`). Pre-checked via `getMenuCommandState`. |
| `menuBarInfo` title walk (`performMenuByTitle`) | `action.batchPlay` (`get menuBarInfo`) | `commandExecutor.js:125-171` (`filter.reduceNoise`) | **`VERIFIED` (Locale Hazard)** | `menuBarInfo` `submenu[].title` values are **localized** to Photoshop's UI language; matching `'Reduce Noise...'` works in English PS only (`BUG-010`). |
| Documented Photoshop DOM APIs (`app.activeDocument`, `createLayer`, `rotate`, `layer.delete`, `layer.name`, `layer.allLocked`, `layer.layerMaskDensity`, `selection.selectAll/deselect/inverse`) | PS `23.0+` (`apiVersion: 2`) | `contextDetector.js:67-153`, `layers.js`, `document.js`, `selections.js` | **`VERIFIED` (Docs) / `RUNTIME-UNVERIFIED` (`layerMaskDensity` live check pending)** | Preferred over `batchPlay` per **Rule 10**. Phase 01 fixed `CTX-001` (`layer.hasMask` does not exist on UXP `Layer`; replaced with documented `layer.layerMaskDensity` check with safe `try/catch`). |
| `action.batchPlay(descriptors, { synchronousExecution: false })` | PS `22.0+` | `commandExecutor.js:43-68`, `document.js:14-64` (tools, filters, adjustments, masks, smart objects, canvas flip) | **`VERIFIED` (Docs & Unit Tests) / `RUNTIME-UNVERIFIED` (Live multi-doc PS flip pending)** | Required where DOM lacks coverage. Phase 01 updated `doc.flipHorizontal`/`Vertical` (`DOM-001`) to target `{ _ref: 'document', _id: doc.id }` with `expectedDocId` revalidation inside `executeAsModal`. |
| Unpacked Manifest v5 Icons (`assets/icons/*.png`) | Manifest v5 (UXP Developer Tool & `.ccx`) | `photoshop-plugin/manifest.json:50-78`, `photoshop-plugin/assets/icons/*` | **`VERIFIED` (`manifestAssets.test.js` + isolated `.ccx` build); live UDT load `RUNTIME-UNVERIFIED`** | Phase 01 (`PACK-001`) co-located all 9 original VAYRO `@1x`/`@2x` dark/light PNGs directly inside `photoshop-plugin/assets/icons/` so unpacked loading works without `.ccx` packaging. |
| `action.addNotificationListener(events, listener)` | PS `22.0+` | `contextDetector.js:256-304` | **`VERIFIED`** | Event-driven (`60 ms` debounce, zero polling); cleanly removed in `destroyAll()`. |
| UXP CSS Layout & Inputs | UXP Yoga Engine | `photoshop-plugin/styles.css`, `index.html` | **`VERIFIED`** | Flexbox + CSS custom properties + `uxp-quiet="true"` inputs only. **Forbidden**: CSS Grid, `inset` shorthand, `<input type="color">`. |

---

## 3. Operating System & Companion Runtime Matrix

| Platform / Component | Supported / Bundled Version | Docked UXP Panel (`.ccx`) | Global Floating Palette & Tray Helper | Status & Notes |
|---|---|---|---|---|
| **Windows 10 x64** (`19041+`) | Verified on `10.0.19043` / `5.1.19041` | Supported (`UnifiedPluginInstallerAgent.exe` / Creative Cloud) | Supported (`QuietTriggerHelper.exe` + WPF + Loopback Bridge) | **`VERIFIED`** primary workstation OS. |
| **Windows 11 x64** | `22H2+` | Supported | Supported (`.NET Framework 4.8.1` + PowerShell `5.1` pre-installed) | **`INFERRED`** compatible (uses standard Win32 + `.NET 4.x` OS components; add `windows-latest` CI in Phase 5). |
| **macOS** (Apple Silicon / Intel) | Photoshop `24.0+` | Installable via `.ccx` package (**`UNVERIFIED`** live on macOS) | **Not Supported** (Win32 `user32.dll`, WinForms, PowerShell WPF, Inno Setup are Windows-only) | **`UNVERIFIED`** — Docked UXP panel uses cross-platform JS/CSS (`Cmd` metaKey handled at `consoleUI.js:222`, though shortcut badges display `Ctrl+...` strings). |
| **Node.js (Dev / CI)** | `>= 18.0.0` (`package.json:25`) | Build & `node:test` runner | Runs `bridge-server.js` | **`VERIFIED`** on Node `v26.12.1` (`36/36 PASS`) AND bundled LTS Node `v24.20.0` (`36/36 PASS`); CI targets Node `22`. Passing Node tests do **not** prove live Adobe UXP host compatibility. |
| **Node.js (Bundled Portable Runtime)** | `v24.20.0` (`installer/stage/runtime/node.exe`, `93.38 MB`) | N/A | Supervises `bridge-server.js` for end users without global Node | **`VERIFIED` (Needs Security Bump — `SEC-NEW-01`)**: `v24.20.0` (`2026-08-26`) is superseded by Node `v24.22.1` / `v24.22.3` security releases (and slated for elimination in Phase 6). |
| **.NET Framework (`csc.exe`)** | `v4.0.30319` (`4.8`) | N/A | Compiles `QuietTriggerHelper.cs` (`C# 5` language level) | **`VERIFIED`** (`C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe` present). |
| **Windows PowerShell** | `5.1` | Installer/UPIA helper scripts | Executes `quiet-trigger-palette.ps1` | **`VERIFIED`** (`5.1.19041.1682`). Subject to cold-start overhead (`PERF-001`) and enterprise Constrained Language Mode restrictions on `Add-Type`. |

---

## 4. User State & Upgrade Backward-Compatibility Matrix (Rule 14)

| Artifact / Identifier | Legacy (`ZAU Console 1.0 / 2.0`) | Current (`Quiet Trigger 2.1.0+`) | Compatibility Requirement |
|---|---|---|---|
| **UXP Plugin ID** | `com.zau.photoshop.console` | `com.zau.photoshop.console` | **MUST NOT CHANGE** — changing creates duplicate plugin & orphans user data. |
| **UXP Panel ID** | `zauConsolePanel` | `zauConsolePanel` | **MUST NOT CHANGE** — preserves saved Photoshop workspace panel layout. |
| **UXP State File** | `PluginData\zau-console-state.json` | `PluginData\zau-console-state.json` | **Backward-compatible schema**: `favorites[]`, `recentCommands[]`, `settings{}`, `auroraTheme{}` (`version: 1`), `savedCustomThemes[]` (fix `BUG-001` unwrap in Phase 1). |
| **UXP Fallback Key** | `localStorage['zau_console_state_v1']` | `localStorage['zau_console_state_v1']` | Keep fallback key intact. |
| **Bridge Session File** | `%LOCALAPPDATA%\ZAU-Console\bridge-session.json` | `%LOCALAPPDATA%\VAYRO\Quiet Trigger\bridge-session.json` | `migrateLegacyZauData()` backs up to `migration-backup-v2.0.0\`, validates JSON, migrates atomically, and leaves legacy folder untouched (`VERIFIED`). |
| **Companion Theme File** | `%LOCALAPPDATA%\ZAU-Console\zau-theme.json` | `%LOCALAPPDATA%\VAYRO\Quiet Trigger\theme.json` | Migrated atomically; `sanitizeTheme()` strips any unexpected/credential keys (`VERIFIED`). |
| **Tray Helper Config** | N/A (`start-helper.bat`) | `%LOCALAPPDATA%\VAYRO\Quiet Trigger\helper-settings.json` | `{ "hotkey": "Ctrl+Alt+Space" \| "Ctrl+Shift+Space" \| "Ctrl+Space", "paused": boolean }`. |
| **Windows Startup Registry** | Manual Startup shortcut | `HKCU\Software\Microsoft\Windows\CurrentVersion\Run\VAYRO Quiet Trigger` | Per-user only; must be cleaned unconditionally on uninstall (`BUG-011`). |
| **IPC HTTP Header** | `X-ZAU-Token` | `X-ZAU-Token` | Retain header compatibility across `bridge-server.js` and companion clients. |
