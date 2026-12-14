# QUIET TRIGGER — REGRESSION VERIFICATION CHECKLIST

Run the applicable sections of this checklist before completing any development phase (`ENGINEERING/MASTER_RULES.md`, Steps 7–10). Never mark a check `VERIFIED` unless actually executed in that phase; mark unrun items `NOT EXECUTED` or `BLOCKED` with explicit reason.

> **Phase 01 Recovery Gate Snapshot (`2026-11-26`)**:
> - **Gate 1 (Scope/Git Safety)**: `VERIFIED` (`main` untouched at `fbab544`, Phase 0 commit `e0aaae7`, `dist/` & backups untouched, zero credentials, zero unapproved deps).
> - **Gate 2 (Automated Tests/Syntax/Secrets)**: `VERIFIED` (`36/36` PASS on Node `v26.12.1` & `v24.20.0`, `33/33` JS OK, `6/6` PS1 OK, `4/4` JSON OK, Gitleaks `0 leaks`).
> - **Gate 3 (IDs & Persistence)**: `VERIFIED` in automated tests (`BUG-001` deep-equal + 3× reload + import/export, `BUG-007` external pairing survival, `BUG-009` authoritative delete sync); live Photoshop restart reload `RUNTIME-UNVERIFIED`.
> - **Gate 4 (UXP / Execution)**: Automated execution guards & `DOM-001`/`CTX-001` logic `VERIFIED` in mocked tests; live multi-doc Photoshop `26.8` flip, mask detection, and UI keyboard/accessibility items remain `NOT EXECUTED` / deferred to Phases 05–06.
> - **Gate 5 (Companion/Bridge Security)**: Bidirectional `BridgeClient` sync `VERIFIED`; `SEC-001`/`BUG-002`/`BUG-003`/`BUG-004`/`ARCH-001` remain deferred to Phases 02–04.
> - **Gate 6 (Packaging)**: Isolated temp-dir `.ccx` build (`35/35` unique entries, `9/9` icons) & `manifestAssets.test.js` `VERIFIED`; live UDT load `RUNTIME-UNVERIFIED`; installer/uninstaller items deferred to Phase 10.

---

## Gate 1 — Scope, Governance & Git Safety (Every Phase)

- [ ] `ENGINEERING/MASTER_RULES.md` read prior to edits; changes stay strictly within approved phase scope (Rule 17).
- [ ] Zero files modified in historical backup directories (`vayro-quiet-trigger-v2.1.0-public-backup`, `zau-photoshop-console*`) or `PROJECT_AUDIT/` (Rule 3).
- [ ] `dist/` release artifacts untouched unless explicitly executing an authorized release build (`--out-dir build-verify` used for test builds).
- [ ] Zero destructive Git commands executed; user approval obtained before any branch, commit, push, dependency install, or system-setting change (Rules 6 & 7).
- [ ] All new/modified original source files carry `Copyright 2026 erf81` and `SPDX-License-Identifier: Apache-2.0` headers.
- [ ] Zero cloud endpoints, telemetry, analytics, remote fonts, or AI dependencies introduced (Rule 12).
- [ ] Zero tokens, `bridge-session.json`, `zau-console-state.json`, personal paths, or document contents present in `git diff` or logs (Rule 13).

---

## Gate 2 — Automated Tests, Syntax & Secret Hygiene (Every Code Phase)

- [ ] `npm test` passes `100%` (`>= 28` tests, `0` failures) with value-level assertions (never asserting only `.length` or `.name` while ignoring nested payload fields — `TEST-001`).
- [ ] `npm run security:scan` (Gitleaks `git` + `dir`) reports `0 leaks found`.
- [ ] PowerShell AST syntax check (`[System.Management.Automation.Language.Parser]::ParseFile`) reports `0` parse errors across all `.ps1` scripts.
- [ ] `photoshop-plugin/manifest.json`, `package.json`, `ENGINEERING/PERFORMANCE_BASELINE.json`, and `ENGINEERING/FEATURE_REGISTRY.json` parse cleanly via `JSON.parse()`.
- [ ] When C# companion code changes: `scripts/build/build-helper.ps1` compiles `QuietTriggerHelper.cs` cleanly with `0` errors.

---

## Gate 3 — Identifiers, Persistence & Upgrade Backward Compatibility (Rule 14)

- [ ] `photoshop-plugin/manifest.json` retains `"id": "com.zau.photoshop.console"`, `"name": "Quiet Trigger"`, `"manifestVersion": 5`, `"minVersion": "24.0.0"`, `"apiVersion": 2`, and panel `"id": "zauConsolePanel"`.
- [ ] `StorageManager` reads/writes `zau-console-state.json` (and `localStorage['zau_console_state_v1']` fallback) without losing `favorites` order, `recentCommands` (capped at `20`), `settings`, `auroraTheme`, `savedCustomThemes` (capped at `12`, **all 19 custom theme properties preserved on reload**), or `bridgeToken`.
- [ ] `resetAuroraTheme()` and `resetSettings()` preserve `favorites`, `recentCommands`, and `bridgeToken`.
- [ ] `migrateLegacyZauData()` safely backs up `%LOCALAPPDATA%\ZAU-Console\` to `migration-backup-v2.0.0\`, validates JSON, migrates without overwriting existing v2.1+ files, and leaves `%LOCALAPPDATA%\ZAU-Console\` intact.
- [ ] `ensurePhotoshopPluginPairing()` pairs `bridgeToken` without wiping existing `favorites`, `recentCommands`, or `savedCustomThemes`, and survives subsequent `StorageManager` writes when Photoshop is already open.

---

## Gate 4 — Photoshop UXP Plugin, Search, Theme Studio & Accessibility (Rules 9–11, 15)

- [ ] **Startup Lifecycle**: `plugin.create()`, `panel.create()`, and `panel.show()` remain idempotent via singleton `corePromise` / `uiPromise` (never opening duplicate WebSocket clients).
- [ ] **UXP CSS Constraints**: Zero CSS Grid (`display: grid`), zero `inset:` shorthand, zero `<input type="color">` in `photoshop-plugin/`.
- [ ] **Search Quality & Latency**:
  - Exact (`"Gaussian Blur"`), prefix (`"gauss"`), alias (`"usm"`, `"crv"`), multi-token (`"export png"`), fuzzy (`"gblr"`), and Persian (`"بلور"`, `"ماسک"`, `"کراپ"`, `"سیاه و سفید"`) queries rank expected commands first.
  - In-memory search `P95` stays `< 1.0 ms`.
  - Favorites and Recents boost ranking; `disabledCategories` filter cleanly.
- [ ] **Keyboard & Screen-Reader Accessibility**:
  - `ArrowDown` / `ArrowUp` cycle selection smoothly without tearing down the entire DOM list (`O(1)` selection update).
  - `Enter` executes selected command; `Escape` clears query first, then dismisses/closes modal or settings drawer; `Tab` / `Shift+Tab` navigates predictably.
  - Every interactive control (`role="button"`, presets, pills, swatches, favorites, settings actions) activates on both `Click` and keyboard `Enter` / `Space`, with visible `:focus-visible` outlines.
  - Confirmation and Input overlays trap `Tab` focus and expose `role="dialog"`, `aria-modal="true"`, and `aria-labelledby`; status bar exposes `aria-live="polite"`.
- [ ] **Theme Fidelity**:
  - All 6 built-in presets (`aurora`, `ember`, `crimson`, `arctic`, `emerald`, `monochrome`) + custom HEX themes apply live preview, `Apply`, `Save Custom`, `Reset`, and `Cancel` (reverting unsaved draft on cancel/close).
  - `Dark`, `Light`, and `Auto (PS)` modes render readable text and high-contrast command icons across Photoshop's `darkest`, `dark`, `light`, and `lightest` host themes.
- [ ] **Photoshop Execution & Pre-Flight Guards**:
  - All state-changing commands execute inside `core.executeAsModal(fn, { commandName, interactive })`.
  - Documented DOM APIs preferred before `batchPlay` where practical.
  - No-document, no-layer, multi-layer, locked-layer, pixel/SmartObject, active-selection, group-layer, layer-mask, and unsupported color-mode (`Bitmap`, `Indexed`) guards block invalid execution with clear reason + suggestion.
  - Pressing `Cancel` in a native Photoshop dialog resolves cleanly as `cancelled: true` (never reported as a crash).

---

## Gate 5 — Windows Companion, Global Hotkey & Loopback Bridge Security

- [ ] **Single-Instance & Tray Lifecycle**: `QuietTriggerHelper.exe` enforces single-instance Mutex (`Local\VAYRO_QuietTrigger_Helper_v1`) and responds cleanly to `--open`, `--studio`, `--settings`, and `--stop`.
- [ ] **Non-Intrusive Shortcut Handling**: Registered shortcut (`Ctrl+Alt+Space`, `Ctrl+Shift+Space`, or `Ctrl+Space`) triggers Quiet Trigger when `Photoshop.exe` is focused and **does not swallow keystrokes in VS Code, browsers, or other Windows apps** (post-Phase 3 `SetWinEventHook` fix).
- [ ] **Bridge Supervision**: Rapid exit or `EADDRINUSE` on `127.0.0.1:47821` backs off cleanly (or attaches to healthy `/health` instance) with zero 1 Hz `node.exe` process thrashing.
- [ ] **Loopback IPC Security**:
  - `bridge-server.js` binds strictly to `127.0.0.1` (never `0.0.0.0`).
  - Missing/invalid tokens return `401 Unauthorized` via constant-time `safeTokenEqual`.
  - `sanitizeTheme()` strips `bridgeToken` and arbitrary keys from `/theme` payloads and `theme.json`.
  - Oversized HTTP bodies (`> 64 KB`), oversized WebSocket frames/fragments (`> 2 MB`), malformed Ping frames (`> 125 B`), and browser `Origin` (`http://`, `https://`) requests are rejected immediately (post-Phase 3).
- [ ] **Floating Palette Parity**:
  - Destructive commands and `Rename Layer` (`requiresInput`) prompt directly inside the floating palette and succeed even when the docked UXP panel has never been opened (`uiState === null`) or is collapsed (post-Phase 2).
  - Blocked/failed commands keep the floating palette open with a clear inline message rather than vanishing silently (post-Phase 2).
  - Theme and Favorite changes sync bidirectionally between WPF and UXP without triggering command execution.

---

## Gate 6 — Packaging, Installer & Uninstaller Integrity

- [ ] `node scripts/build/build-ccx.js --out-dir build-verify` produces a valid `.ccx` ZIP archive with `manifest.json` at archive root, forward-slash entry paths, `assets/icons/*.png` present, and zero test/companion/doc/secret files leaked inside.
- [ ] Loading `photoshop-plugin/manifest.json` unpacked in UXP Developer Tool resolves all manifest icons without missing-file errors (post-Phase 1 `PACK-001` fix).
- [ ] `install-uxp-plugin.ps1` backs up `PluginData` JSON before UPIA `/remove`, installs `.ccx` cleanly with zero duplicate plugins, restores `PluginData` atomically, and verifies current package version dynamically (no hardcoded `2.1.0` regex — post-Phase 5).
- [ ] `uninstall-uxp-plugin.ps1` stops `QuietTriggerHelper.exe` and any bundled `{app}\runtime\node.exe`, removes `HKCU\...\Run\VAYRO Quiet Trigger`, preserves user data by default, and removes both `%LOCALAPPDATA%\VAYRO\Quiet Trigger\` and `PluginData` when `-RemoveUserData` is explicitly selected (post-Phase 5).
