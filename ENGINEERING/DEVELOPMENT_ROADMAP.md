# QUIET TRIGGER — PHASED DEVELOPMENT ROADMAP

**Governance Rule**: Per `ENGINEERING/MASTER_RULES.md` (Rules 5, 17, 18), each phase below is strictly scoped, small/reversible, gated by regression tests, and **must stop at phase completion** with a full 8-part engineering report and explicit `GO` / `NO-GO` recommendation before the next phase begins.  
**External Roadmap Mapping**: See `ENGINEERING/ROADMAP_MAPPING.md` for the authoritative reconciliation between these internal engineering phases (`Phases 0–7`) and the externally approved roadmap (`Phases 00–11` + optional `04-B`).

---

## Roadmap Overview

```mermaid
flowchart TD
  P0["Phase 0 (COMPLETE): Governance, Rules & Verified Baseline"] --> P1["Phase 1: Storage Integrity, Pairing Safety, Sync & Unpacked Icons"]
  P1 --> P2["Phase 2: Floating Palette Modal Independence, Context Guards & UX Parity"]
  P2 --> P3["Phase 3: Tray Supervisor Backoff, Foreground-Scoped Hotkey & Bridge Hardening"]
  P3 --> P4["Phase 4: Photoshop Command Accuracy, Auto/Light Theme Fidelity & Keyboard A11y"]
  P4 --> P5["Phase 5: Reproducible Packaging, Uninstaller Cleanup, Windows CI & Doc Sync"]
  P5 --> P6["Phase 6: Native Resident C# WPF Companion Consolidation (<50ms, <2MB)"]
  P6 --> P7["Phase 7: Context-Boosted Ranking, User Photoshop Actions (.atn) & Portable Profiles"]
```

---

## Phase 0 — Engineering Governance & Trustworthy Baseline (`COMPLETE — Commit e0aaae7`)

- **Scope**: Establish `ENGINEERING/` documentation suite (`9` canonical files) and workspace rules (`AGENTS.md`), independently verify `PROJECT_AUDIT` hypotheses against `vayro-quiet-trigger` (`HEAD` `fbab544`), research official Adobe/Microsoft/Node/RFC specs, and record reproducible test/security/performance baselines **without altering application behavior**.
- **Status**: **`VERIFIED` & COMMITTED** on `development/quiet-trigger-next` (`e0aaae7604a87c6e40e87ae0afe8cc4aea9e8c59`).

---

## Phase 1 (External Phase 01) — Data Integrity, Live Pairing Safety, Bidirectional Sync, Unpacked Icons & Execution Safety (`IMPLEMENTED IN WORKING TREE — AWAITING REVIEW`)

- **Target Issues**: `BUG-001` (Critical — `FIXED`), `TEST-001` (Phase 01 scope — `PARTIALLY_FIXED`), `BUG-007` (non-protocol pairing preservation & PS 24–27 detection — `PARTIALLY_FIXED`; live `401` token rotation deferred to External Phase 02), `BUG-009` (`FIXED`), `DEBT-004` (serialized writes, `await onExecuted`, unused `ICONS` import — `PARTIALLY_FIXED`), `PACK-001` (`FIXED`), `DOM-001` (`FIXED_RUNTIME_UNVERIFIED`), `CTX-001` *(new)* (`FIXED_RUNTIME_UNVERIFIED`), `BUG-010` (`layer.applyMask` `requiresLayerMask` guard — `PARTIALLY_FIXED`).
- **Status**: All code edits, `36/36` automated tests (Node `v26.12.1` + portable Node `v24.20.0`), isolated `.ccx` build, Gitleaks scan, and `ENGINEERING/PHASE_01_STABILIZATION.md` completed cleanly in working tree; awaiting user review, commit approval, and manual disposable-document Photoshop check before starting External Phase 02.
- **Planned Focused Changes**:
  1. Unwrap `item.theme` inside `sanitizeCustomThemes()` (`photoshop-plugin/src/storage/storageManager.js:50`) so all 19 `AuroraThemeSchemaV1` properties survive restarts.
  2. Add authoritative `setSavedCustomThemes()` + serialized async write queue in `StorageManager`, preserve external `bridgeToken`/`bridgeEnabled` updates written while Photoshop is running (`BUG-007`), and expand PS `PluginsStorage\PHSP` detection across installed versions (`24`–`27`).
  3. Wire outbound `bridgeClient.pushContext()` / `pushTheme()` on UXP favorite toggles and custom theme deletions (`BUG-009`), eliminate duplicate `setContext()` / 98-command mapping inside `pushContext()`, and `await this.onExecuted()` in `CommandExecutor`.
  4. Resolve unpacked UDT icon paths (`PACK-001`) so `photoshop-plugin/manifest.json` resolves `@1x`/`@2x` icons both unpacked in UXP Developer Tool and packaged in `.ccx`.
- **Acceptance Criteria**:
  - Reloading saved custom themes preserves custom HEX colors, gradient mode/direction, glow, surface, opacity, corner radius, and density (`100%` deep equality in unit tests).
  - External pairing via `ensurePhotoshopPluginPairing()` survives subsequent `StorageManager.recordRecent()` / `addFavorite()` writes.
  - Deleting a custom theme or toggling a favorite on either surface synchronizes authoritatively in single-write operations.
  - `npm test` passes with expanded `storageManager` and `bridgeClient` integration tests.
- **Estimated Risk**: **Low** (isolated to data persistence, sync callbacks, and icon asset paths).

---

## Phase 2 — Floating Palette Modal Independence, Context Awareness & Error Transparency

- **Target Issues**: `BUG-002` (High), `BUG-003` (High), `UX-001` (Medium), `PERF-001` (redundant HTTP startup calls).
- **Planned Focused Changes**:
  1. Enrich `onGetCatalog()` (`photoshop-plugin/index.js`) with command pre-flight requirements (`requiresDocument`, `requiresLayer`, `requiresMultipleLayers`, `requiresUnlockedLayer`, `requiresPixelOrSmartObject`, `requiresPixelLayer`, `requiresSelection`, `requiresGroupLayer`, `requiresLayerMask`, `unsupportedColorModes`), `requiresInput`, `nonDestructiveTip`, and `settings` (`confirmDestructiveActions`, `disabledCategories`, `defaultSearchCategory`).
  2. Remove redundant startup `GET /theme` and blocking `GET /context` calls in `quiet-trigger-palette.ps1` (relying on cached `GET /catalog` already kept fresh within `60 ms` by UXP `contextUpdate` pushes).
  3. Render pre-flight availability dimming + block reasons in the floating palette, remove the `30`-item browse truncation, unify single-click execution with UXP, and implement inline destructive confirmation + single-line text input (`Rename Layer`) directly inside the floating palette *before* closing the window.
  4. Keep the floating palette open and display an inline error banner if `POST /execute` returns `{ ok: false }` instead of swallowing exceptions.
- **Acceptance Criteria**:
  - All 6 destructive commands and `layer.rename` execute cleanly from the floating palette when `uiState === null` (UXP panel never opened) and when collapsed.
  - Blocked commands display exact reason/suggestion in the floating palette and never fail silently.
  - Opening the floating palette performs `1` local HTTP request (`GET /catalog`) instead of `3`.
- **Estimated Risk**: **Low–Medium** (touches `index.js` catalog contract and `quiet-trigger-palette.ps1` UI flows).

---

## Phase 3 — Companion Supervisor Resilience, Foreground-Scoped Hotkeys & Loopback Security Hardening

- **Target Issues**: `BUG-004` (High), `ARCH-001` (High), `SEC-001` (High), `SEC-002` (Medium).
- **Planned Focused Changes**:
  1. **Supervisor Backoff & Health Probe (`BUG-004`)**: In `QuietTriggerHelper.cs`, track `_bridgeProc` uptime via `Stopwatch` (reset `backoffMs = 1000` only after `>= 30s` healthy run), dispose previous `Process` handles, and probe `GET /health` with local token before spawning `node.exe` so an existing healthy bridge is adopted rather than spin-looped.
  2. **Foreground-Scoped Hotkeys (`ARCH-001`)**: Register `SetWinEventHook(EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_FOREGROUND, ..., WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS)` in `QuietTriggerHelper.cs` so `RegisterHotKey` is active **only** while `Photoshop.exe` is the foreground window and unregistered immediately when focus moves to any other app.
  3. **Bridge Protocol & ACL Hardening (`SEC-001`, `SEC-002`)**:
     - Enforce `MAX_WS_PAYLOAD = 2 * 1024 * 1024` (`2 MB`) on `rxBuf` and `fragChunks` (`socket.destroy()` on overflow); call `req.destroy()` in `readJsonBody()` on `> 64 KB`.
     - Validate RFC 6455 §5.5 control frames (`opcode >= 0x08` must have `fin === true` and `payloadLen <= 125`).
     - Reject HTTP requests and WS upgrades carrying browser `Origin` headers (`http://*`, `https://*`) or non-loopback `Host` headers; require `X-ZAU-Token` header on HTTP routes (disallowing `?token=` query leakage on HTTP).
     - Apply current-user-only Windows DACLs (`FileSecurity` / `EventWaitHandleSecurity` / `MutexSecurity`) to `bridge-session.json` and `Local\VAYRO_QuietTrigger_*` kernel objects.
- **Acceptance Criteria**:
  - Pre-binding `127.0.0.1:47821` triggers exponential backoff (`1s → 2s → 4s → 8s → 10s`) or attaches cleanly when `/health` succeeds.
  - `Ctrl+Space` / `Ctrl+Alt+Space` passes straight through to VS Code and other apps when Photoshop is unfocused.
  - Automated security integration tests verify immediate `401`/`403`/socket close on browser `Origin`, query-string HTTP tokens, `>125B` Ping frames, and `>2MB` WS streams.
- **Estimated Risk**: **Medium** (carefully validate UXP `WebSocket` `Origin` header behavior in Photoshop `26.8` so legitimate UXP connections are never rejected).

---

## Phase 4 — Photoshop Command Precision, Auto/Light Theme Fidelity & Keyboard Accessibility

- **Target Issues**: `BUG-010`, `DOM-001`, `BUG-008`, `A11Y-002`, `BUG-005`, `BUG-006`, `UX-002`, `PERF-002` (UI), `DEBT-004` (dead `eventBus.js`).
- **Planned Focused Changes**:
  1. **Command Fixes (`BUG-010`, `DOM-001`)**:
     - Branch `layer.createClippingMask` between `groupEvent` (clip) and `ungroup` (release) based on active layer clipping state (`layer.grouped`).
     - Add `requiresLayerMask: true` (and `requiresNoLayerMask` / informative guard where appropriate) in `evaluateCommandAvailability()` for `layer.applyMask`.
     - Replace English-only `performMenuByTitle('Reduce Noise...')` with a locale-independent descriptor/command resolution path (keeping `performMenuByTitle` only as fallback).
     - Resolve `export.quickJpeg` vs `export.exportAs` duplication cleanly without breaking saved Favorite IDs.
     - Target `{ _ref: 'document', _id: app.activeDocument.id }` on `doc.flipHorizontal` and `doc.flipVertical`.
  2. **Theme & Icon Contrast (`BUG-008`, `A11Y-002`)**:
     - Honor `matchMedia('(prefers-color-scheme: light), (prefers-color-scheme: lightest)')` when `appearance === 'auto'` and update dynamically on host theme change.
     - Switch `photoshop-plugin/src/ui/icons.js` from hardcoded `#DCE4F4` strokes to CSS-variable / `currentColor` strokes so Light and Auto-Light modes have crisp contrast.
  3. **Settings & Keyboard Accessibility (`BUG-005`, `BUG-006`, `UX-002`, `PERF-002`)**:
     - Synchronize `#zauHotkeySelect` with companion `helper-settings.json` via authenticated bridge endpoint (or make read-only when companion is disconnected) and lock Loopback Port display to manifest-permitted `47821`.
     - Bind `Enter`/`Space` activation + `:focus-visible` outlines on all `role="button"` controls, add modal `Tab` focus traps + `aria-labelledby` + `aria-live="polite"` + `combobox` attributes, and replace `ConsoleUI` arrow-key `innerHTML` rebuilds with `O(1)` `.selected` class toggling + event delegation.
- **Acceptance Criteria**:
  - JSDOM / unit tests cover `ConsoleUI`, `SettingsUI`, `ThemeStudioUI`, keyboard `Enter`/`Space` activation, `O(1)` arrow selection, `Auto` light mode, and all updated command handlers.
- **Estimated Risk**: **Low–Medium** (verify UXP CSS `currentColor` SVG rendering against Photoshop `26.8`).

---

## Phase 5 — Reproducible Packaging, Uninstaller Hygiene, Windows CI & Documentation Alignment

- **Target Issues**: `INST-001`, `BUG-011`, `PERF-002` (`build-ccx.js` Python removal), `SEC-NEW-01`, `DEVOPS-001`, `DEVOPS-002`, `DEBT-002`, `DEBT-003`, `DEBT-005`, `UX-003`.
- **Planned Focused Changes**:
  1. Replace inline Python `zipfile` in `scripts/build/build-ccx.js` with pure Node.js `zlib.deflateRawSync` + CRC32 (`0` external build runtimes).
  2. Parameterize version detection in `installer/scripts/install-uxp-plugin.ps1` and `.github/workflows/ci.yml` (`INST-001`); bump development version cleanly (`DEBT-005`).
  3. Fix `uninstall-uxp-plugin.ps1` (`BUG-011`) to always remove `HKCU\...\Run\VAYRO Quiet Trigger`, stop any `{app}\runtime\node.exe`, and clean `PluginData` when `-RemoveUserData` is requested.
  4. Pin & SHA-256-verify a security-patched Node.js v24 LTS runtime (`>= v24.22.3`) in `build-installer.ps1` (`SEC-NEW-01`), embed full Node.js MIT + bundled subcomponent licenses in `THIRD_PARTY_NOTICES.txt` (`DEBT-002`), and stop tracking compiled `.exe`/`.ccx` binaries in Git (`DEVOPS-001` — subject to explicit user Git approval).
  5. Add a `windows-latest` CI job testing C# compilation, PowerShell AST + Pester checks, and `.ccx` packaging with 40-char SHA-pinned GitHub Actions (`DEVOPS-002`).
  6. Reconcile all stale paths/license statements across `docs/`, `SECURITY.md`, `CONTRIBUTING.md`, `website/privacy/`, `website/404.html`, and `website/fa/` (`DEBT-003`, `UX-003`).
- **Acceptance Criteria**:
  - `npm run package` succeeds with Python absent; `install-uxp-plugin.ps1` and `ci.yml` work dynamically for any SemVer version; Windows & Linux CI jobs pass cleanly.
- **Estimated Risk**: **Low**.

---

## Phase 6 — Native Resident C# WPF Companion Consolidation (Strategic Architecture Upgrade)

- **Target Issues**: `PERF-001`, `DEBT-001`, `SEC-002` (`-ExecutionPolicy Bypass` elimination), `93.4 MB` `node.exe` footprint.
- **Planned Focused Changes**:
  1. Host a warm, pre-initialized WPF palette window and lightweight loopback HTTP/WebSocket broker (`127.0.0.1:47821`) directly inside `QuietTriggerHelper.exe` (single resident `.NET` process).
  2. Consume the single canonical command catalog, availability rules, and theme presets pushed by the UXP plugin (or shared JSON asset), retiring the 2,220-line `quiet-trigger-palette.ps1` cold-spawn architecture and removing the `93.4 MB` bundled `node.exe` from the installer.
- **Acceptance Criteria**:
  - Warm hotkey summon latency (`WM_HOTKEY` → focused search box) `< 50 ms` (`P95`).
  - Single-file Windows installer size reduced from `~24.9 MB` to `< 2.5 MB`.
  - 100% protocol compatibility with `BridgeClient` and seamless upgrade from v2.0 / v2.1 installations.
- **Estimated Risk**: **Medium–High** (major companion refactor; gated behind full parity verification against Phases 1–5 regression suite).

---

## Phase 7 — Context-Boosted Ranking, User Photoshop Actions (`.atn`) & Profile Portability

- **Scope**: Optional high-value capabilities aligned with product principles (no cloud, no bloat):
  1. Dynamic discovery and one-keystroke execution of user-loaded Photoshop Actions (`app.actionTree`) alongside the 98 built-in commands.
  2. Context-boosted ranking (e.g., gently boosting `Ungroup` when a Group is active, `Apply/Invert Mask` when a Mask is active, `Rasterize` on Smart Objects/Text) without hiding commands.
  3. Local JSON Export / Import for Favorites & Custom Themes backup.
- **Estimated Risk**: **Low–Medium**.
