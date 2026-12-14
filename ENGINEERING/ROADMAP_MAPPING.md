# QUIET TRIGGER — EXTERNAL & INTERNAL ROADMAP MAPPING

**Repository**: `vayro-quiet-trigger`  
**Active Branch**: `development/quiet-trigger-next`  
**Phase 0 Baseline Commit**: `e0aaae7604a87c6e40e87ae0afe8cc4aea9e8c59` (`main` preserved at `fbab544419281d891b8226385a611e53f1662bbb`)  
**Rule Alignment**: Enforces Mandatory Engineering Rules **5, 17, and 18** (no silent scope changes; strict phase stop-and-report gates).

---

## 1. Reconciliation Overview

During Phase 0, `ENGINEERING/DEVELOPMENT_ROADMAP.md` organized work into eight internal engineering stages (`Phases 0–7`), while `PROJECT_AUDIT/22_IMPROVEMENT_ROADMAP.md` grouped recommendations by priority tiers (`P0.1–P3`). The externally approved product development roadmap structures delivery across **Phases `00–11`** plus an optional native companion architecture migration (**Phase `04-B`**).

This document establishes an authoritative, bidirectional mapping between:
1. **External Product Roadmap (`00–11` + `04-B`)** — Controlling phase sequence and approval gates (`VERIFIED` against Phase 01 authorization boundaries; future external phase titles beyond explicitly stated Phase 01 prompt boundaries are `INFERRED` from domain scope and locked against silent scope drift).
2. **Internal Engineering Roadmap (`ENGINEERING/DEVELOPMENT_ROADMAP.md`, `Phases 0–7`)** — Technical implementation groupings (`VERIFIED`).
3. **Complete Verified Issue Registry (`33` baseline issues + `CTX-001` discovered in Phase 01)** — Ensuring **zero** issues are silently dropped, prematurely closed, or pulled out of sequence.

---

## 2. Master Phase Mapping Table (`00–11` + `04-B`)

| External Phase | External Phase Scope & Gate | Internal `DEVELOPMENT_ROADMAP.md` Equivalent | Audit Priority Tier | Assigned Issue IDs | Current Status |
|---|---|---|---|---|---|
| **`Phase 00`** | **Governance Framework & Verified Baseline** (zero runtime changes) | `Phase 0` | Baseline | Governance (`MASTER_RULES.md`, `AGENTS.md`, `9` `ENGINEERING/*` artifacts) | **`COMPLETE` (`VERIFIED`, commit `e0aaae7`)** |
| **`Phase 01`** | **Verified Core Stabilization & Data Integrity** *(Current Phase)* | `Phase 1` + targeted `DOM-001` & command execution guards | `P0.1` + targeted `P1.3` / `P2.2` / `P3` safety fixes | `BUG-001`, `PACK-001`, `DOM-001` *(code-verified / `runtime-unverified` in live PS)*, `CTX-001` *(new)*, plus Phase 01 subsets of `TEST-001`, `BUG-007`, `BUG-009`, `DEBT-004`, `BUG-010` (`layer.applyMask`) | **`IMPLEMENTED IN WORKING TREE` (awaiting review & `GO` for Phase 02)** |
| **`Phase 02`** | **IPC Security Hardening, Pairing Rotation & Settings Protocol** | `Phase 3` (Bridge/IPC subset) + `Phase 4` (Settings IPC subset) | `P1.3` + `P2.2` (`BUG-005`/`006`) | `SEC-001`, `SEC-002` (file/IPC ACLs), `BUG-007` *(remaining live `401` token rotation & reconnect handshake)*, `BUG-005`, `BUG-006` | **`DEFERRED` (Next Phase Candidate)** |
| **`Phase 03`** | **Floating Palette Modal Independence, Context Guards & Error UX** | `Phase 2` | `P0.2` + `UX-001` + `PERF-001` (HTTP dedupe) | `BUG-002`, `BUG-003`, `UX-001`, `PERF-001` *(consolidating 3 startup HTTP calls into 1)* | **`DEFERRED` (Active)** |
| **`Phase 04`** | **Companion Watchdog Resilience & Foreground-Scoped Hotkeys** | `Phase 3` (Windows Host subset) | `P1.1` + `P1.2` | `BUG-004` (supervisor uptime Stopwatch + `/health` probe), `ARCH-001` (`SetWinEventHook` foreground-only `RegisterHotKey`) | **`DEFERRED` (Active)** |
| **`Phase 04-B`** *(Optional)* | **Native Resident C# WPF Companion Architecture Migration** | `Phase 6` | `P2.1` | `PERF-001` (`<50 ms` warm summon), `DEBT-001` (retire duplicated 2,220-line PS1), `SEC-002` (eliminate `-ExecutionPolicy Bypass` & `93.4 MB` `node.exe`) | **`OPTIONAL / DEFERRED` (Requires explicit architectural authorization)** |
| **`Phase 05`** | **Visual Identity, Auto/Light Theme Fidelity & Keyboard Accessibility** | `Phase 4` (Theme, UI & A11y subset) | `P2.2` (`BUG-008`) + `P2.3` | `BUG-008`, `A11Y-002`, `UX-002`, `PERF-002` (`O(1)` arrow-key DOM class updates), `TEST-001` (UI/JSDOM tests) | **`DEFERRED` (Active)** |
| **`Phase 06`** | **Photoshop Command Precision, Locale Safety & Dead-Code Cleanup** | `Phase 4` (Command catalog subset) | `P2.2` (`BUG-010`) + `P3` | `BUG-010` *(remaining: `layer.createClippingMask` ungroup toggle, locale-independent `filter.reduceNoise`, `export.quickJpeg` deduplication)*, `DEBT-004` *(dead `eventBus.js` removal)* | **`DEFERRED` (Active)** |
| **`Phase 07`** | **Context-Boosted Search Ranking & Query Intelligence** | `Phase 7` (Search intelligence subset) | `P3` Strategic | Context-aware score boosting (Group, Mask, Smart Object, Selection context boosts without hiding commands) | **`DEFERRED` (Future Enhancement)** |
| **`Phase 08`** | **Expanded Photoshop Command Families & User Actions (`.atn`)** | `Phase 7` (`app.actionTree` & command expansion subset) | `P3` Strategic | `ARCH-002` *(host capability expansion)*, user-loaded Photoshop Actions discovery & execution | **`DEFERRED` (Future Enhancement)** |
| **`Phase 09`** | **Workflow Automation, Multi-Step Macros & Portable Profiles** | `Phase 7` (Portability & automation subset) | `P3` Strategic | Local JSON Export/Import of Favorites & Custom Themes; safe modal macro chaining | **`DEFERRED` (Future Enhancement)** |
| **`Phase 10`** | **Reproducible Packaging, Installer/Uninstaller Hygiene & Windows CI** | `Phase 5` (Build, Installer, Runtime & Docs subset) | `P1.4` + `P2.2` (`BUG-011`) + `P3` | `INST-001`, `BUG-011`, `SEC-NEW-01`, `DEVOPS-002`, `PERF-002` (pure-Node `.ccx` ZIP), `DEBT-002`, `DEBT-003`, `DEBT-005`, `UX-003`, `TEST-001` (Pester/installer tests) | **`DEFERRED` (Active)** |
| **`Phase 11`** | **Release Artifact Integrity, Code Signing & Production Gate** | `Phase 5` (Release & Cross-Version QA gate) | `P1.4` Release Gate | `DEVOPS-001` (untrack stale `dist/` binaries with approval, deterministic signed release build, cross-version PS `24–26` live QA) | **`DEFERRED` (Final Release Gate)** |

---

## 3. Strict Phase 01 Scope Boundary Enforcement

Per Section 3 and Section 13 of the Phase 01 authorization:

### Included in Phase 01 (`VERIFIED` Core Stabilization & Data Integrity)
- **`BUG-001`**: Full custom theme persistence (`sanitizeCustomThemes` unwrap + flat legacy support + optional text/typography token preservation + Unicode slug preservation).
- **`TEST-001` *(Phase 01 scope)***: Eliminated superficial `.length`/`.name`-only storage assertions; added red-to-green regression tests for `BUG-001`, `BUG-007`, `BUG-009`, `DEBT-004`, `PACK-001`, `DOM-001`, `CTX-001`, and command execution integrity across both Node `v26.12.1` and bundled Node `v24.20.0`.
- **`BUG-007` *(Phase 01 non-protocol scope)***: Preserved external `bridgeToken`/`bridgeEnabled` pairing writes inside `StorageManager._writeRaw()` while Photoshop is open, reconciled external pairing on bridge connection error, and expanded empty-`PHSP` pre-seeding detection across installed Photoshop `2023–2026` (`24–27`). *(Protocol-level live token rotation and `401` session re-negotiation are explicitly deferred to **Phase 02**.)*
- **`BUG-009`**: Wired UXP `.fav-btn` favorite toggles to `bridgeClient.pushContext()`, replaced 98-command catalog rebuilds during `pushContext()` with lightweight `onGetContextSnapshot()`, eliminated duplicate `consoleUI.setContext()` calls, propagated custom theme deletions from UXP Theme Studio, and implemented single-write authoritative `applyThemeSync()` on incoming `themeUpdate` messages.
- **`DEBT-004` *(Phase 01 scope)***: Added serialized `_writeQueue` to `StorageManager`, `await`ed `this.onExecuted()` in `CommandExecutor`, and removed the dead `ICONS` import from `themeStudioUI.js`. *(Deleting unused `photoshop-plugin/src/core/eventBus.js` is deferred to **Phase 06** to avoid removing a module file outside Phase 01 stabilization needs.)*
- **`PACK-001`**: Consolidated the 9 byte-identical VAYRO manifest PNGs into `photoshop-plugin/assets/icons/`, updated `generate-icons.js` and `build-ccx.js`, and added automated `tests/unit/manifestAssets.test.js`.
- **`DOM-001` & Command Execution Integrity**: Replaced `_enum: 'ordinal', _value: 'first'` in `doc.flipHorizontal` and `doc.flipVertical` with intended-document `_id` targeting + pre-execution and post-prompt active-document validation; added modal contention (`_inFlight`) guard, `-128` cancel recognition, unmessaged `_obj: 'error'` propagation, null-safe `activeDocument`/`selection`/`activeLayers` checks, and `requiresLayerMask` + `layerMaskDensity` (`CTX-001`) detection for `layer.applyMask`.

### Explicitly Deferred Out of Phase 01 (Unchanged & Active)
- **`BUG-002`, `BUG-003`, `UX-001`** → Deferred to **Phase 03** (Floating Palette input/confirmation modals & inline error display).
- **`BUG-004`, `ARCH-001`** → Deferred to **Phase 04** (Tray watchdog redesign & foreground-scoped Win32 hotkeys).
- **`SEC-001`, `SEC-002`, `BUG-005`, `BUG-006`, live token rotation (`BUG-007` part 2)** → Deferred to **Phase 02** (Loopback bridge protocol/ACL hardening & cross-process companion settings sync).
- **`Phase 04-B` (`PERF-001`, `DEBT-001`)** → Deferred to optional **Phase 04-B** native C# WPF companion consolidation.
- **`BUG-008`, `A11Y-002`, `UX-002`, `PERF-002` (UI)** → Deferred to **Phase 05** (Visual & accessibility polish).
- **`BUG-010` (remaining 3 items), `DEBT-004` (`eventBus.js`)** → Deferred to **Phase 06** (Command catalog & locale precision).
- **New command families, context ranking boosts, `.atn` actions, workflow macros** → Deferred to **Phases 07–09**.
- **`INST-001`, `BUG-011`, `SEC-NEW-01`, `DEVOPS-001`, `DEVOPS-002`, `DEBT-002`, `DEBT-003`, `DEBT-005`, `UX-003`** → Deferred to **Phases 10–11**.
