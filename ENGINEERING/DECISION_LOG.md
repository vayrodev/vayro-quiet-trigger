# QUIET TRIGGER — ARCHITECTURE DECISION LOG

This log records foundational architectural decisions already active in `vayro-quiet-trigger` (`VERIFIED`) as well as baseline governance and design decisions established for upcoming phases. Any future modification that alters an `ACCEPTED` decision must append a superseding `ADR` entry with explicit user authorization.

---

## `ADR-001` — Preserve Legacy Internal UXP Plugin & Panel Identifiers Across Rebranding
- **Date**: `2026-11-21` (Re-affirmed `2026-11-26`)
- **Status**: **ACCEPTED (LOCKED — Rule 14)** | **Verification**: `VERIFIED` (`photoshop-plugin/manifest.json:2,29`, `storageManager.js:15-16`)
- **Context**: When evolving *ZAU Console 2.0.0* into *Quiet Trigger 2.1.0 by VAYRO*, changing `manifest.json` `"id"` would cause Adobe Creative Cloud / UPIA to install a second side-by-side plugin and orphan existing users' `%APPDATA%\Adobe\UXP\PluginsStorage\PHSP\<ver>\External\com.zau.photoshop.console\PluginData\zau-console-state.json`.
- **Decision**: Retain `"id": "com.zau.photoshop.console"`, panel `"id": "zauConsolePanel"`, and state filename `"zau-console-state.json"` permanently while presenting **Quiet Trigger** (`BY VAYRO`) in all user-facing labels, icons, and installers.
- **Consequences**: Zero duplicate plugins on upgrade and automatic preservation of Favorites, Recents, Custom Themes, and pairing state; minor internal naming legacy (`#zauApp`, `X-ZAU-Token`) documented clearly for contributors.

---

## `ADR-002` — Zero External `npm` Dependencies in UXP Plugin & Loopback Bridge
- **Date**: `2026-11-21` (Re-affirmed `2026-11-26`)
- **Status**: **ACCEPTED** | **Verification**: `VERIFIED` (`package.json:1-27`)
- **Context**: Third-party `npm` trees introduce supply-chain attack surface, bundle bloat inside `.ccx`, bundler build complexity, and UXP CommonJS compatibility breaks.
- **Decision**: Build `photoshop-plugin/` and `companion/bridge/bridge-server.js` using pure CommonJS, standard Web/UXP APIs, and Node.js built-ins (`http`, `crypto`, `fs`, `path`, `node:test`).
- **Consequences**: Zero `node_modules/` required to clone or run `npm test` (`140.4 ms` for 28 tests); custom RFC 6455 framing in `bridge-server.js` must be rigorously hardened (`SEC-001` scheduled in Phase 3) with negative protocol tests.

---

## `ADR-003` — Strict IPv4 Loopback IPC (`127.0.0.1:47821`) With Constant-Time 256-Bit Token Auth
- **Date**: `2026-11-21` (Hardening scheduled Phase 3)
- **Status**: **ACCEPTED** | **Verification**: `VERIFIED` (`companion/bridge/bridge-server.js:27-33,205`, `photoshop-plugin/manifest.json:17-24`)
- **Context**: Adobe UXP panels cannot register global OS hotkeys when unfocused, requiring a local companion process to summon the floating palette and dispatch commands into Photoshop without exposing Photoshop to LAN or browser-based attacks.
- **Decision**: Bind the local bridge exclusively to `127.0.0.1` (default port `47821`, matching UXP Manifest v5's `ws://localhost:47821` allowlist) and authenticate every HTTP request and WebSocket upgrade using a 256-bit CSPRNG hex token verified with `crypto.timingSafeEqual`.
- **Consequences**: Zero external network exposure and strong token entropy; Phase 3 will add `Origin`/`Host` header rejection, `2 MB` WebSocket frame caps, RFC 6455 Ping `<=125B` checks, header-only HTTP auth, and Windows user-SID file ACLs.

---

## `ADR-004` — UXP Yoga-Safe Flexbox Layout & Validated HEX/Swatch Theme Studio
- **Date**: `2026-11-21`
- **Status**: **ACCEPTED** | **Verification**: `VERIFIED` (`photoshop-plugin/styles.css:1-6`, `themeStudioUI.js:4-9`)
- **Context**: Adobe Photoshop's UXP layout engine (Yoga-based CSS subset) lacks full browser CSS Grid support, rejects certain CSS shorthands (`inset`), and behaves inconsistently with `<input type="color">` across platforms.
- **Decision**: Restrict UXP stylesheets to 100% Flexbox + explicit `top/right/bottom/left` positioning + CSS custom properties (`--zau-*`), and implement custom theming via 6 curated presets + an 8-token validated `#RRGGBB`/`#RGB` editor + quick swatches.
- **Consequences**: Deterministic layout rendering in Photoshop `24.0+` / `26.8.1`; requires preserving `currentColor`/theme-aware icon contrast (`A11Y-002`) and avoiding inline style overrides on `data-theme="auto"` (`BUG-008`) in Phase 4.

---

## `ADR-005` — Non-Destructive Adjustment Layers, DOM-First Execution & Mandatory `executeAsModal`
- **Date**: `2026-11-21` (Codified Rules 10 & 11 on `2026-11-26`)
- **Status**: **ACCEPTED (LOCKED — Rules 10 & 11)** | **Verification**: `VERIFIED` (`commandExecutor.js:17-38`, `adjustments.js`, `layers.js`, `selections.js`, `document.js`)
- **Context**: Photoshop API v2 requires an exclusive `core.executeAsModal` scope for all state mutations, and direct destructive image adjustments (`Image > Adjustments`) permanently discard pixel data.
- **Decision**:
  1. Wrap all state-changing operations in `core.executeAsModal(fn, { commandName, interactive })`.
  2. Implement all 15 Adjustment commands as non-destructive Adjustment Layers (`make adjustmentLayer`).
  3. Prefer documented `photoshop.app` DOM APIs (`createLayer`, `layer.delete`, `layer.name`, `layer.allLocked`, `document.rotate`, `selection.selectAll/deselect/inverse`) before falling back to `action.batchPlay` or `core.performMenuCommand`.
  4. Guard all 6 destructive commands behind `confirmDestructiveActions` (`true` by default) with non-destructive tips.
- **Consequences**: Reversible, studio-safe editing behavior and cleaner maintainability across Photoshop upgrades.

---

## `ADR-006` — Official Adobe UPIA Installation With Pre-Install `PluginData` Backup & Atomic Restore
- **Date**: `2026-11-21`
- **Status**: **ACCEPTED** | **Verification**: `VERIFIED` (`installer/scripts/install-uxp-plugin.ps1`, `installer/quiet-trigger.iss:41,96-101`)
- **Context**: Manually copying UXP folders into `C:\Program Files\Adobe\Adobe Photoshop ...\Plug-ins` requires Administrator (`UAC`) elevation, bypasses Creative Cloud signature/manifest registration, and breaks across Photoshop updates; conversely, `UnifiedPluginInstallerAgent.exe /remove` wipes `PluginData`.
- **Decision**: Install per-user (`PrivilegesRequired=lowest`) via official Adobe `UnifiedPluginInstallerAgent.exe` (falling back to `.ccx` Creative Cloud file association), while backing up, JSON-validating, and atomically restoring `PluginData\zau-console-state.json` around UPIA operations.
- **Consequences**: Zero UAC prompts, official Adobe extension lifecycle compliance, and zero user-preference loss during upgrades (Phase 5 will remove the hardcoded `2.1.0` regex check in `install-uxp-plugin.ps1:134`).

---

## `ADR-007` — Persist Engineering Governance via `ENGINEERING/MASTER_RULES.md` + Hierarchical `AGENTS.md`
- **Date**: `2026-11-26`
- **Status**: **ACCEPTED** | **Verification**: `VERIFIED` (`ENGINEERING/MASTER_RULES.md`, `vayro-quiet-trigger/AGENTS.md`, parent workspace `AGENTS.md`)
- **Context**: Developer workspaces contain both the active `vayro-quiet-trigger/` repository and 5 historical backup directories plus `PROJECT_AUDIT/`. AI coding agents discover directory-scoped `AGENTS.md` files automatically by walking up from the active working directory and opened files (per Antigravity customization rules, `< 24 KB`, no frontmatter).
- **Decision**: Persist the complete governance charter in `vayro-quiet-trigger/ENGINEERING/MASTER_RULES.md`, place an always-active `AGENTS.md` at `vayro-quiet-trigger/AGENTS.md` for version-controlled repository enforcement, and place a routing/guardrail `AGENTS.md` at the parent workspace root so sessions starting above `vayro-quiet-trigger/` immediately respect backup read-only boundaries.
- **Consequences**: Unconditional rule enforcement regardless of whether the IDE opens the parent workspace or `vayro-quiet-trigger/` directly, with zero impact on runtime plugin or installer packages (`build-ccx.js` packages an explicit allowlist inside `photoshop-plugin/`).

---

## `ADR-008` — Foreground-Scoped `RegisterHotKey` via Win32 `SetWinEventHook` (Planned Phase 3)
- **Date**: `2026-11-26`
- **Status**: **PROPOSED (Scheduled Phase 3)** | **Verification**: `VERIFIED` against Microsoft Win32 `user32.dll` documentation
- **Context**: Permanently registering `RegisterHotKey` in `QuietTriggerHelper.cs` swallows `Ctrl+Space` / `Ctrl+Alt+Space` globally in VS Code and all other Windows apps (`ARCH-001`), while a low-level keyboard hook (`WH_KEYBOARD_LL`) adds system-wide input latency and triggers endpoint-security false positives.
- **Decision**: Use `SetWinEventHook(EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_FOREGROUND, IntPtr.Zero, callback, 0, 0, WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS)` to register `RegisterHotKey` **only** when `Photoshop.exe` becomes the foreground window and call `UnregisterHotKey` immediately when focus leaves Photoshop.
- **Consequences**: Zero shortcut interference in any non-Photoshop application, zero admin rights, and zero global keyhook overhead.

---

## `ADR-009` — Remediate P0/P1 Correctness & Security Defects Before Native Companion Consolidation
- **Date**: `2026-11-26`
- **Status**: **PROPOSED (Phases 1–5 → Phase 6)** | **Verification**: Architectural Sequencing Decision
- **Context**: Consolidating `quiet-trigger-palette.ps1` and `bridge-server.js` into a single native C# WPF executable (`Phase 6` / External `Phase 04-B`) is a high-value optimization (`<50 ms` warm summon, `-23 MB` installer size), but rewriting the companion *before* fixing `BUG-001`..`BUG-004`, `ARCH-001`, and `SEC-001` would violate Rule 5 (*"Use small, reversible changes"*) and risk conflating bug fixes with a platform rewrite.
- **Decision**: Fix data loss (`Phase 01`), IPC/pairing hardening (`Phase 02`), floating-palette modal/UX parity (`Phase 03`), supervisor/hotkey architecture (`Phase 04`), and visual/command/packaging polish before executing the optional `Phase 04-B` native C# WPF consolidation.
- **Consequences**: Immediate risk reduction on the active codebase with clean per-phase rollback paths.

---

## `ADR-010` — Authoritative State Ownership, Serialized Persistence & Co-Located Unpacked UXP Icons (Phase 01)
- **Date**: `2026-11-26`
- **Status**: **IMPLEMENTED IN WORKING TREE (Pending Phase 01 Review/Approval)** | **Verification**: `VERIFIED` (Node `v26.12.1` & `v24.20.0`, `36/36` tests)
- **Context**: Three root defects surfaced in Phase 01: (1) duplicated/divergent `sanitizeCustomThemes` caused reload data loss (`BUG-001`) and unstripped credentials on `/theme`; (2) concurrent unserialized saves + external companion pairing clobbered `bridgeToken` (`BUG-007`, `DEBT-004`); (3) UXP manifest icons lived at repo-root `assets/icons/` outside `photoshop-plugin/`, breaking unpacked Adobe UXP Developer Tool loading (`PACK-001`) because Manifest v5 forbids `..` path traversal.
- **Decision**:
  1. Make `photoshop-plugin/src/theme/themeSystem.js -> sanitizeCustomThemes()` the single shared custom-theme sanitizer for both `StorageManager` and `bridge-server.js`, unwrapping nested `.theme`, supporting legacy flat entries, validating optional `textColor`/`textMuted`/`textDim`/`fontFamily`/`fontScale`/`savedAt`, and stripping credentials.
  2. Serialize `StorageManager.save()` through `_writeQueue`, reconcile external pairing writes via `_reconcileExternalPairing()` without clobbering manual UXP bridge edits, and perform single-write authoritative theme synchronization via `applyThemeSync()`.
  3. Co-locate all 9 original byte-identical VAYRO manifest PNG icons inside `photoshop-plugin/assets/icons/` (removing duplicate repo-root `assets/icons/`) and bundle directly from `photoshop-plugin/` in `scripts/build/build-ccx.js`.
  4. Target active document canvas flips (`doc.flipHorizontal`/`Vertical`) via `{ _ref: 'document', _id: doc.id }` with pre/post-modal validation (`DOM-001`) and detect raster layer masks via documented UXP DOM `layer.layerMaskDensity` (`CTX-001`).
- **Consequences**: Zero schema breakage (`zau-console-state.json` v1 compatible), identical icon assets for unpacked UDT and `.ccx` packages, and clean separation from Phase 02 IPC security hardening. Live Adobe Photoshop validation of `DOM-001`, `CTX-001`, and unpacked UDT loading requires the manual review checklist before release.
