# QUIET TRIGGER — CURRENT ENGINEERING STATE (BASELINE)

**Evaluated Repository**: `d:\Photoshop console (Plug-ins) by ME\vayro-quiet-trigger` (`VERIFIED`)  
**Evaluated Commit (`HEAD`)**: `fbab544419281d891b8226385a611e53f1662bbb` (`main`, synced with `origin/main`) (`VERIFIED`)  
**Latest Release Tag**: `v2.1.0` (`3ce50c0`, 2 commits behind `HEAD`) (`VERIFIED`)  
**Baseline Date**: `2026-11-26`  
**Application Behavior Modified in Phase 0**: **None** (`0` runtime/source changes — baseline establishment only) (`VERIFIED`)

---

## 1. Repository & Subsystem Inventory (`VERIFIED`)

| Subsystem | Primary Files | Runtime / Tech | Current Status |
|---|---|---|---|
| **Photoshop UXP Plugin** | `photoshop-plugin/manifest.json`, `index.html`, `index.js`, `styles.css`, `src/**` (21 JS modules) | Adobe UXP Manifest v5, PS API v2 (`minVersion: "24.0.0"`), CommonJS, zero `npm` deps | **Functional (`VERIFIED`)** — 98 commands registered across 8 categories, EN+FA fuzzy search, Aurora CSS vars, `PluginData` persistence; contains verified state/sync/UI defects cataloged below. |
| **Loopback IPC Bridge** | `companion/bridge/bridge-server.js` (700 lines) | Node.js HTTP + custom RFC 6455 WebSocket server on `127.0.0.1:47821` | **Functional (`VERIFIED`)** — 256-bit CSPRNG token (`crypto.timingSafeEqual`), ZAU 2.0 → VAYRO 2.1 migration & local pairing; lacks WS frame memory caps, `Origin`/`Host` checks, and Ping `<=125B` validation. |
| **Windows Tray & Hotkey Host** | `companion/tray/QuietTriggerHelper.cs` (784 lines) → `installer/build/QuietTriggerHelper.exe` (`43,520 B`) | `.NET Framework 4.x` (`csc.exe` C# 5), WinForms `NotifyIcon`, Win32 `RegisterHotKey` | **Functional with High-Severity Issues (`VERIFIED`)** — Single-instance Mutex, 8-item tray menu, startup toggle; exhibits global shortcut hijacking outside Photoshop and 1 Hz `node.exe` respawn bug on `EADDRINUSE`. |
| **Windows Floating Palette** | `companion/windows-helper/quiet-trigger-palette.ps1` (2,220 lines) | Windows PowerShell `5.1` + XAML WPF + inline C# `Add-Type` | **Functional with Critical UX/Modal Gaps (`VERIFIED`)** — Cold-spawned via `-Once` on every hotkey press; breaks destructive & `Rename Layer` commands when UXP panel is closed/collapsed, hides availability guards, and swallows `/execute` errors. |
| **Installer & UPIA Scripts** | `installer/quiet-trigger.iss`, `installer/scripts/install-uxp-plugin.ps1`, `uninstall-uxp-plugin.ps1` | Inno Setup `6.7.3` (`PrivilegesRequired=lowest`) + Adobe `UnifiedPluginInstallerAgent.exe` | **Functional with Version/Cleanup Defects (`VERIFIED`)** — Safe pre-UPIA `PluginData` JSON backup/restore; hardcodes `2.1.0` in post-install regex and leaves dynamic `HKCU\...\Run` + orphaned `node.exe` on uninstall. |
| **Build, CI & Security Tooling** | `scripts/build/*.js/.ps1`, `scripts/release/build-installer.ps1`, `scripts/security/scan-secrets.ps1`, `.github/workflows/*.yml` | Node.js, PowerShell, Python `zipfile`, GitHub Actions (`ubuntu-latest`), Gitleaks | **Partial (`VERIFIED`)** — `npm test` (28/28) and Gitleaks pass; CI lacks `windows-latest` compilation, hardcodes `2.1.0` `.ccx` filename, and `dist/` tracks binary-stale unsigned artifacts. |
| **Official Website** | `website/**` (11 HTML pages, `styles.css`, `main.js`, WebP/PNG assets) | Static HTML5/CSS3/JS, GitHub Pages, zero analytics/cookies | **Functional (`VERIFIED`)** — Accessible EN + RTL Persian (`/fa/`) site; minor `404.html` subpath coupling and missing open v2.1.0 UXP screenshot. |

---

## 2. Baseline Verification Checks Executed in Phase 0 (`VERIFIED`)

All checks below were executed read-only against `HEAD` (`fbab544`) without modifying repository files or system state:

| Check | Command | Actual Result | Classification |
|---|---|---|---|
| **Unit & Integration Test Suite** | `npm test` (`node --test tests/unit/*.test.js tests/integration/*.test.js`) | **28 / 28 PASS**, `0` fail, duration **`140.39 ms`** (Node `v26.12.1`) | **`VERIFIED`** |
| **Full-History & Working-Tree Secret Scan** | `npm run security:scan` (`gitleaks git` + `gitleaks dir` with `.gitleaks.toml`) | **0 leaks found** (`5` commits / `820.73 KB` in `1.14 s`; working dir `958.50 KB` in `88.6 ms`) | **`VERIFIED`** |
| **PowerShell AST Syntax Check** | `[System.Management.Automation.Language.Parser]::ParseFile(...)` across all 6 `.ps1` files | **0 parse errors** across all 6 PowerShell scripts | **`VERIFIED`** |
| **Empirical Reproduction of `BUG-001`** | In-memory `StorageManager` save (`#FF3D3D`, radius `24`) + fresh reload | Reloaded `getSavedCustomThemes()[0].theme.accentPrimary` returned **`#4EA5FF`** (100% custom color loss confirmed) | **`VERIFIED`** |
| **Artifact Cryptographic & Signature Audit** | `Get-FileHash -Algorithm SHA256` + `Get-AuthenticodeSignature` | `dist/*.exe` (`24,931,290 B`, `NotSigned`, `13482b...`) and `dist/*.ccx` (`76,092 B`, `1dc64e...`) differ from `HEAD` `build-verify/*.ccx` (`77,674 B`, `8409ec...`); staged `node.exe` (`24.20.0`, `93,381,448 B`, `5c9760...`) is `Valid` OpenJS-signed | **`VERIFIED`** |
| **Live Interactive Photoshop GUI / GPU QA** | Manual/interactive Photoshop `26.8` + physical `Ctrl+Alt+Space` desktop session | Not re-run during Phase 0 baseline (`92/98` historical pass recorded in `docs/COMMAND_REFERENCE.md`) | **`NOT EXECUTED`** (historical claims **`INFERRED`**) |

---

## 3. Independently Verified Issue Registry (`PROJECT_AUDIT` Hypotheses + New Baseline Discoveries)

Per **Mandatory Rule 2**, every hypothesis in `PROJECT_AUDIT/` was independently audited against actual lines of code in `vayro-quiet-trigger/`, uncovering **five additional verified defects** (`PACK-001`, `INST-001`, `A11Y-002`, `DOM-001`, `SEC-NEW-01`) not previously isolated.

### 3.1 Critical & High Severity (`VERIFIED`)

| ID | Severity | Source Location | Independent Verification Summary |
|---|---|---|---|
| **`BUG-001`** | **Critical** | `photoshop-plugin/src/storage/storageManager.js:50,240`; `tests/unit/storageManager.test.js:87-88` | **`VERIFIED`** (code + live in-memory run): `saveCustomTheme()` writes `{ id, name, theme }`, whereas `sanitizeCustomThemes()` passes outer `item` to `sanitizeTheme(item)` instead of `item.theme`, resetting all saved custom themes to `#4EA5FF` Aurora on reload. Masked by missing `.theme.accentPrimary` assertion in `storageManager.test.js`. |
| **`BUG-002`** | **High** | `companion/windows-helper/quiet-trigger-palette.ps1:1344-1354`; `photoshop-plugin/index.js:71-75` | **`VERIFIED`**: WPF closes `$win` before `POST /execute` and sends `skipConfirmation: false`. When UXP panel is unopened (`uiState === null`), all 6 destructive commands (`layer.delete`, `layer.mergeLayers`, `layer.mergeVisible`, `layer.rasterize`, `layer.applyMask`, `doc.cropToSelection`) resolve `false` and silently cancel; when panel is collapsed (`uiState !== null`), `#zauConfirmOverlay` hangs invisibly inside the docked panel. |
| **`BUG-003`** | **High** | `photoshop-plugin/index.js:77-82,143-153`; `quiet-trigger-palette.ps1:1344-1354` | **`VERIFIED`**: `onGetCatalog()` omits `requiresInput` metadata, and WPF never prompts for `inputValue`, causing `layer.rename` (`Rename Layer`) to silently cancel or hang from the floating palette. |
| **`BUG-004`** | **High** | `companion/tray/QuietTriggerHelper.cs:470-482`; `companion/bridge/bridge-server.js:682-686` | **`VERIFIED`**: `backoffMs = 1000` is reset at line `473` *before* `_bridgeProc.WaitForExit()`, making exponential backoff (`line 481`) unreachable whenever `Process.Start` succeeds. On `EADDRINUSE`, `bridge-server.js` exits `0` immediately, causing 1 `node.exe` spawn/second (`86,400`/day). |
| **`ARCH-001`** | **High** | `companion/tray/QuietTriggerHelper.cs:494-510,639-650` | **`VERIFIED`** (code + Microsoft Win32 `RegisterHotKey` spec): `RegisterHotKey` registers system-wide at helper startup and swallows `Ctrl+Alt+Space` / `Ctrl+Shift+Space` / `Ctrl+Space` across *all* Windows apps (breaking VS Code `Ctrl+Space` IntelliSense, IMEs, and 3D tools) even when Photoshop is not focused. |
| **`SEC-001`** | **High** | `companion/bridge/bridge-server.js:60-107,120,290-320,460-521,568-583` | **`VERIFIED`**: Missing max WebSocket buffer/fragment size (`rxBuf` / `fragChunks` OOM risk); `readJsonBody` rejects `>64 KB` without `req.destroy()`; Ping handler (`0x09`) writes invalid Pong header if `payload.length >= 126`; missing `Origin`/`Host` header validation; `?token=` accepted on HTTP routes; POSIX `mode: 0o600` does not set Windows NTFS DACLs; token never rotates across sessions. |
| **`DEVOPS-001`** | **High** | `dist/*`, `build-verify/*`, `.gitignore` | **`VERIFIED`** (via SHA-256 & byte-size check): Tracked `dist/*.ccx` (`76,092 B`) and `dist/*.exe` (`24.93 MB`, `NotSigned`) predate commits `3ce50c0` and `7aa0d76` (`build-verify/*.ccx` is `77,674 B`). |
| **`SEC-NEW-01`** | **High** *(New)* | `installer/stage/runtime/node.exe` (`v24.20.0`, built `2026-08-26`); `scripts/release/build-installer.ps1:43` | **`VERIFIED`** (binary header + official `nodejs.org` advisories): Staged portable `node.exe` is `v24.20.0`, which predates the October 21, 2026 (`v24.22.1`) and November 11, 2026 (`v24.22.3`) Node.js v24 security releases; additionally, `build-installer.ps1` copies unverified `(Get-Command node).Source` from developer `PATH` (which on this host is `v26.12.1`). |

### 3.2 Medium & Low Severity (`VERIFIED`)

| ID | Severity | Source Location | Independent Verification Summary |
|---|---|---|---|
| **`INST-001`** *(New)* | **Medium** | `installer/scripts/install-uxp-plugin.ps1:134`; `.github/workflows/ci.yml:47` | **`VERIFIED`**: `install-uxp-plugin.ps1` hardcodes regex `"Enabled\s+Quiet Trigger\s+2\.1\.0"` (`exit 2` on any version bump!) and `ci.yml` hardcodes `VAYRO-Quiet-Trigger-Photoshop-2.1.0.ccx`. |
| **`PACK-001`** *(New)* | **Medium** | `photoshop-plugin/manifest.json:53,61,73`; `scripts/build/build-ccx.js:63-67` | **`VERIFIED`**: `manifest.json` references `assets/icons/*.png` inside `photoshop-plugin/`, but `assets/icons/` only exists at repo root (injected only during `.ccx` ZIP build), breaking icon loading when `photoshop-plugin/manifest.json` is loaded unpacked in Adobe UXP Developer Tool. |
| **`BUG-005`** | **Medium** | `photoshop-plugin/src/ui/settingsUI.js:183-195,262-269` | **`VERIFIED`**: UXP `#zauHotkeySelect` updates only `zau-console-state.json` and never communicates with `QuietTriggerHelper.exe` (`helper-settings.json`). |
| **`BUG-006`** | **Medium** | `photoshop-plugin/manifest.json:17-24`; `settingsUI.js:200-203` | **`VERIFIED`**: Editable `#zauBridgePort` allows ports `1024–65535`, all of which fail UXP Manifest v5's fixed `47821` network domain allowlist. |
| **`BUG-007`** | **Medium** | `companion/bridge/bridge-server.js:596-653`; `storageManager.js:152-189` | **`VERIFIED`**: External pairing writes `bridgeToken` to `zau-console-state.json`, which an already-open Photoshop instance overwrites with `""` on its next `StorageManager.save()`. Fallback version list hardcodes `'26'`. |
| **`BUG-008`** | **Medium** | `themeSystem.js:294`; `consoleUI.js:247-258`; `styles.css:41-54` | **`VERIFIED`**: `computeCssVariables()` treats `'auto'` as dark (`isLight = false`) and writes inline `--zau-bg: #111522` on `#zauApp`, overriding `@media (prefers-color-scheme: light)` rules. |
| **`A11Y-002`** *(New)* | **Medium** | `photoshop-plugin/src/ui/icons.js:11-106` | **`VERIFIED`**: All SVG icons hardcode light strokes (`#DCE4F4`, `#9CA7BD`), becoming nearly invisible against `#EEF1F7` / `#F8FAFD` backgrounds when `appearance: "light"` is active. |
| **`BUG-009`** | **Medium** | `consoleUI.js:462-470`; `themeStudioUI.js:380-387`; `index.js:114-121,176,204` | **`VERIFIED`**: UXP `.fav-btn` skips `bridgeClient.pushContext()`; custom theme deletions in WPF/UXP do not propagate deletions across surfaces (`onThemeUpdate` is additive-only); `pushContext()` unnecessarily maps all 98 commands and invokes `setContext()` twice per PS notification. |
| **`BUG-010` & `DOM-001`** *(Expanded)* | **Medium** | `export.js:25-63`; `layers.js:244-310`; `filters.js:161-170`; `document.js:118,139`; `contextDetector.js:111,154-250` | **`VERIFIED`**: (1) `export.quickJpeg` and `export.exportAs` both call `performMenuCommand(3443)`; (2) `layer.createClippingMask` never calls `ungroup` when already clipped; (3) `performMenuByTitle('Reduce Noise...')` fails on non-English Photoshop UI locales; (4) `layer.applyMask` ignores `ctx.hasLayerMask`; (5) `doc.flipHorizontal`/`Vertical` target `_enum: 'ordinal', _value: 'first'` instead of `{ _ref: 'document', _id: app.activeDocument.id }`. |
| **`BUG-011`** | **Medium** | `installer/quiet-trigger.iss:93`; `uninstall-uxp-plugin.ps1:20-48` | **`VERIFIED`**: Uninstall misses `HKCU\...\Run` if enabled post-install via Tray Settings, does not stop orphaned `{app}\runtime\node.exe`, and leaves `PluginData` when `-RemoveUserData` is passed. |
| **`PERF-001`** | **Medium** | `QuietTriggerHelper.cs:551-577`; `quiet-trigger-palette.ps1:65-90,572,604,657` | **`VERIFIED` mechanics / `INFERRED` ms latency**: Every hotkey press cold-starts `powershell.exe`, loads 4 WPF/WinForms assemblies, compiles C# via `Add-Type`, and runs 3 sequential blocking HTTP calls (`GET /theme` and `GET /context` are redundant with `GET /catalog`). |
| **`SEC-002`** | **Medium** | `QuietTriggerHelper.cs:380-383,568,726` | **`VERIFIED`**: Named `EventWaitHandle`s and `Mutex` use default `null` security descriptors; palette spawns with `-ExecutionPolicy Bypass`. |
| **`UX-001`** | **Medium** | `quiet-trigger-palette.ps1:1344-1354,1373,1554`; `consoleUI.js:341,574` | **`VERIFIED`**: WPF omits pre-flight availability dimming, slices results to `30` (`"30 commands"`), requires double-click (`ClickCount -ge 2`), closes before `/execute`, and swallows errors. |
| **`UX-002`** | **Medium** | `consoleUI.js`, `settingsUI.js`, `themeStudioUI.js`, `styles.css`, `quiet-trigger-palette.ps1` | **`VERIFIED`**: `<div role="button" tabindex="0">` controls bind `click` without `Enter`/`Space` handlers; `styles.css` lacks `:focus-visible`; modals lack focus traps and `aria-labelledby`; WPF `<Border>` buttons are non-focusable. |
| **`DEVOPS-002`** | **Medium** | `.github/workflows/*.yml` | **`VERIFIED`**: CI runs only on `ubuntu-latest` (Node `22`), leaving C#, PowerShell, and Inno Setup untested on Windows; GitHub Actions use mutable `@v4`/`@v2` tags. |
| **`PERF-002`** | **Low** | `consoleUI.js:186-200,394-471`; `scripts/build/build-ccx.js:71` | **`VERIFIED`**: `ArrowUp`/`ArrowDown` rebuilds all 60 DOM rows + 120 listeners via `innerHTML`; `build-ccx.js` shells out to external `python` instead of Node `zlib`. |
| **`DEBT-001`..`005`, `UX-003`, `TEST-001`, `ARCH-002`** | **Low / Info** | `quiet-trigger-palette.ps1`, `THIRD_PARTY_NOTICES.txt`, `docs/*`, `eventBus.js`, `website/*` | **`VERIFIED`**: 600+ lines of duplicated JS/PS logic (`DEBT-001`); URL-only Node license notice (`DEBT-002`); stale license/path claims in `COMPATIBILITY.md:20`, `THEME_STUDIO.md:65`, `SECURITY.md:5`, `CONTRIBUTING.md:10`, and undisclosed `.log` files in Privacy Policy (`DEBT-003`); unused `eventBus.js` & unawaited `onExecuted` (`DEBT-004`); post-tag `2.1.0` version ambiguity (`DEBT-005`); `404.html` `/vayro-quiet-trigger/` subpath coupling (`UX-003`); ~70% untested UI/companion LoC (`TEST-001`). |
