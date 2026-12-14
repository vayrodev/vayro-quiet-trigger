# QUIET TRIGGER — PHASE 01-V2: EXTERNAL AUDIT CORRECTIONS REPORT

**Repository**: `d:\Photoshop console (Plug-ins) by ME\vayro-quiet-trigger`  
**Active Branch**: `development/quiet-trigger-next` (`VERIFIED`)  
**Phase 0 Baseline Commit (`HEAD`)**: `e0aaae7604a87c6e40e87ae0afe8cc4aea9e8c59` (`main` untouched at `fbab544419281d891b8226385a611e53f1662bbb`)  
**Phase 01 Implementation Commit**: **None** (`0` staged files; `dist/` untouched)  
**Date**: `2026-11-26`

---

## 1. Archive Identity Discrepancy Resolution (`VERIFIED`)

- **Root Cause**: During Phase 01 Recovery (`17:01`), `QUIET_TRIGGER_PHASE_01_REVIEW.zip` was generated with `68` entries (`296,145 B`, SHA-256 `3B487DAC1B5016E439F03D53890D222D7196F29F1473C98A4F73822981D50A38`) and shared with the external reviewer. During Phase 01-V (`17:11`), the **same filename** was overwritten in place (`70` entries, `310,458 B`, SHA-256 `F42CCA27E50FF200C296A1CB507ADFD6B2D417367C64E383A6FD60906BA24ADB`), causing an unambiguous version mismatch.
- **Permanent Policy Established**: Never overwrite previous review archives. Every review revision receives a unique versioned filename (`QUIET_TRIGGER_PHASE_01_V2_REVIEW.zip`), embeds `REVISION_METADATA.json` + working-tree SHA-256 fingerprint + `EXPORT_MANIFEST.json`, and includes a self-contained runnable `runnable_repo_subset/` tree so any external reviewer can execute `node --test tests/unit/*.test.js tests/integration/*.test.js` directly without missing modules.

---

## 2. Independently Verified Corrections (TDD Red → Green)

### 2.1 `DATA-001` — Custom Theme ID Collision & Silent Truncation (`VERIFIED` High → **FIXED**)
- **Independent Reproduction (`VERIFIED`)**: Both external reviewer reproductions (`Repro A`: missing ID before `custom_1`; `Repro B`: `custom_2` before missing ID) reproduced immediately on the working tree, returning `1` theme instead of `2` and silently deleting valid user data. Additionally, duplicate explicit IDs with distinct data, post-64-char truncation collisions, and `>12` imported custom themes were silently dropped.
- **Implemented Deterministic Policy (`photoshop-plugin/src/theme/themeSystem.js`, `photoshop-plugin/src/storage/storageManager.js`)**:
  1. **Pass 1 (ID Reservation)**: Collect and reserve all valid normalized explicit IDs (`trim().slice(0, 64)`) before allocating any missing IDs.
  2. **Pass 2 (Collision-Free Allocation)**:
     - Valid unique explicit IDs are preserved verbatim (keeping active references & reload stability intact).
     - Exact duplicates (identical explicit ID + identical `name`, `theme`, and `savedAt`) deduplicate cleanly with zero data loss.
     - Distinct user themes colliding on an explicit ID or after 64-char truncation **both survive** via deterministic `<=64`-char suffixed IDs (`_2`, `_3`, ... skipping all reserved and allocated IDs).
     - Missing IDs receive deterministic sequential `custom_<n>` IDs skipping all reserved and allocated IDs (100% stable across repeated reloads).
  3. **No Silent Limit Deletion**: Default `sanitizeCustomThemes(list)` preserves all valid themes up to an anti-DoS ceiling (`HARD_MAX_CUSTOM_THEMES = 200`); `validateCustomThemeList()` and `StorageManager.saveCustomTheme()` return explicit user-visible `warning` metadata when exceeding the recommended `12`-theme UI soft cap instead of silently `.pop()`ping existing themes.
- **Ambiguous Duplicate Reference Policy**: When two distinct entries share an explicit ID, the first entry retains the original ID (preserving any existing reference to that ID) and the second distinct entry is preserved under the deterministic suffixed ID rather than being deleted.

### 2.2 `DATA-002` — Silent Persistence Failure & Stale Primary Override (`VERIFIED` High → **FIXED**)
- **Independent Verification (`VERIFIED`)**: `_writeRaw()` previously swallowed both UXP `dataFolder` and `localStorage` write errors and resolved cleanly, reporting durable success when all backends failed; `_readRaw()` always returned UXP `dataFolder` before checking `localStorage`, allowing a stale primary file to override a newer fallback save after a transient primary write failure.
- **Implemented Persistence Contract (`photoshop-plugin/src/storage/storageManager.js`, `photoshop-plugin/index.js`)**:
  - Every `save()` returns and records a structured `SaveResult` (`storage.getLastSaveResult()`):
    `{ ok, durable, degraded, inMemoryOnly, backends, error, revision }`.
  - All-backend failure (or adapter rejection) yields `{ ok: false, durable: false, inMemoryOnly: true }`, invokes `onPersistenceError` (wired in `index.js` to display an inline UI error status without crashing the plugin), redacts `bridgeToken` and 32–128 char hex strings (`[REDACTED]`), and keeps `_writeQueue` healthy (`next.catch(() => {})`) for subsequent saves.
  - Monotonic internal `_meta: { revision, updatedAt }` is written alongside state (stripped from public `getState()`); `_readRaw()` inspects both UXP `dataFolder` and `localStorage` (surviving corrupted JSON in either), selects newer fallback data when `fallbackRev > primaryRev`, and still merges newer external `bridgeToken`/`bridgeEnabled` written into primary `PluginData` (`BUG-007` preserved).

### 2.3 `DOM-001` — Strict Document Identity Validation (`VERIFIED` Medium → **FIXED / `RUNTIME-UNVERIFIED`**)
- **Root Cause**: `flipActiveCanvas()` previously fell back to `{ _ref: 'document', _enum: 'ordinal', _value: 'targetEnum' }` when `doc.id` was missing or invalid.
- **Fix (`photoshop-plugin/src/commands/document.js`, `photoshop-plugin/src/core/commandExecutor.js`)**:
  - Removed the `ordinal:targetEnum` fallback completely.
  - Enforced `isValidDocumentId(id)` (`typeof id === 'number' && Number.isInteger(id) && id > 0`) at preflight and inside `executeAsModal` for `doc.flipHorizontal`, `doc.flipVertical`, `doc.rotate90CW`, and `doc.rotate90CCW`.
  - Rejects missing/invalid IDs (`null`, `0`, `-5`, `NaN`, strings), pre-execution switches, closed documents, and mid-modal document switches with an actionable error. Live multi-doc Photoshop behavior remains `RUNTIME-UNVERIFIED`.

### 2.4 `CTX-001` — Event-Driven Asynchronous Mask Detection (`VERIFIED` Medium → **FIXED / `RUNTIME-UNVERIFIED`**)
- **Root Cause**: Phase 01-V introduced `batchPlay(..., { synchronousExecution: true })` inside synchronous `getCurrentContext()` (called in 11 paths across `index.js`, `commandExecutor.js`, `consoleUI.js`, and `contextDetector.js`), violating Adobe's official `batchPlay` guidance against blocking the scripting thread, and fell back to numeric `layer.layerMaskDensity` without live host proof.
- **Fix (`photoshop-plugin/src/core/contextDetector.js`, `photoshop-plugin/index.js`)**:
  - Removed **all** `synchronousExecution: true` calls (`0` code occurrences in `photoshop-plugin/`) and removed the unproven `layerMaskDensity` fallback.
  - Implemented explicit 3-state `MASK_STATE` (`UNKNOWN`, `PRESENT`, `ABSENT`) cached by `${documentId}:${layerId}` with monotonic `_maskGeneration` invalidation (`invalidateMaskCache()`).
  - `getCurrentContext()` is 100% synchronous and non-blocking, failing closed (`UNKNOWN` → `hasLayerMask: false`) for destructive `requiresLayerMask` commands until async `refreshMaskStateAsync()` (`synchronousExecution: false`) resolves and passes generation + live `doc.id` + live `layer.id` validation.
  - `subscribeContextChanges()` invalidates cache on Photoshop notifications, emits immediate non-blocking context, and triggers one event-driven async refresh (zero background polling, zero unhandled Promise rejections).
  - `layer.applyMask` (`photoshop-plugin/src/commands/layers.js`) continues to perform a fresh authoritative async `batchPlay` `hasUserMask` check inside `executeModal` immediately before execution. Live Photoshop `26.8` verification remains `RUNTIME-UNVERIFIED`.

---

## 3. Safe Host Testing Options Comparison (Photoshop 2025 `26.8`)

| Criterion | Option A: Adobe UXP Developer Tool (`UDT`) *(Recommended)* | Option B: Isolated Test `.ccx` Build + Manual Backup/Rollback |
|---|---|---|
| **Official Adobe Dev Workflow** | **Yes** — Official Adobe unpacked UXP plugin loading, live console logs, DevTools inspector, instant Reload/Unload. | Packaging workflow intended for distribution (`UnifiedPluginInstallerAgent.exe`), not unpacked development. |
| **Impact on Production `2.1.0`** | **Zero uninstall required** if production plugin is temporarily disabled; loads `photoshop-plugin/manifest.json` directly. | Requires explicit user approval to back up `PluginData`, temporarily replace the installed `com.zau.photoshop.console` extension, and reinstall production afterward. |
| **Validates `PACK-001` Unpacked Icons** | **Yes** (directly exercises unpacked `photoshop-plugin/assets/icons/`). | **Partial** (exercises `.ccx` ZIP only, not unpacked UDT loading). |
| **Prerequisite** | Install **Adobe UXP Developer Tool** from Creative Cloud Desktop (`~2 min`). | None (uses existing `UnifiedPluginInstallerAgent.exe v8.6.0.49`). |
| **Recommendation** | **Recommended** — Safest, fastest, cleanest diagnostic visibility with zero risk to production installation. | Fallback only if Creative Cloud Desktop cannot install UDT, and only after explicit user approval. |

Detailed Persian step-by-step instructions for **both** options (with settings backup and rollback) are in `ENGINEERING/PHASE_01_MANUAL_TEST_GUIDE_FA.md`.

---

## 4. Regression & Performance Summary (`VERIFIED`)

- **Automated Suite**: **41 / 41 PASS** (`0` fail) on both System Node `v26.12.1` and Bundled Portable LTS Node `v24.20.0` (`297.06 ms`), up from `28` (Phase 0) → `36` (Recovery) → `37` (Phase 01-V) → **`41`** (Phase 01-V2).
- **Syntax, JSON, CCX & Secrets**: `33/33` JS OK, `6/6` PS1 OK, `7/7` JSON OK, `0` `synchronousExecution: true` calls, isolated `.ccx` `35/35` unique entries (`85,688 B`, `9` icons), Gitleaks `0` leaks.
- **Improved Measurements (`ENGINEERING/PERFORMANCE_PHASE_01_V2.json`)**:
  - Search P95 (`1,000` samples): `0.0562–0.1265 ms` (`< 1.0 ms` budget).
  - `sanitizeCustomThemes` (`15` mixed colliding themes): median `0.0191 ms`, P95 `0.0317 ms`.
  - Non-blocking `getCurrentContext()` (`5,000` samples): median `0.0906 ms`, P95 `0.1185 ms`.
  - Isolated single-process bridge (`v24.20.0` — **NOT** total companion): cold start `63.89 ms`, cold first WS connect `56.29 ms`, warm WS connect (`30` samples) median `1.94 ms` / P95 `3.32 ms`, 3-second idle Working Set `40.67 MB` / Private Memory `24.45 MB` / CPU delta `0.0000 s`.
