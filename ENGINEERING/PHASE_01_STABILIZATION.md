# QUIET TRIGGER — PHASE 01: VERIFIED CORE STABILIZATION & RECOVERY REPORT

**Repository**: `d:\Photoshop console (Plug-ins) by ME\vayro-quiet-trigger`  
**Active Branch**: `development/quiet-trigger-next` (`VERIFIED`)  
**Original `main` Commit**: `fbab544419281d891b8226385a611e53f1662bbb` (unchanged, `VERIFIED`)  
**Phase 0 Baseline Commit (`HEAD`)**: `e0aaae7604a87c6e40e87ae0afe8cc4aea9e8c59` (`docs(engineering): establish verified Quiet Trigger development baseline`)  
**Phase 01 Implementation Commit**: **None** (all Phase 01 edits preserved cleanly in working tree for review per authorization rules)  
**Report Date**: `2026-11-26`

---

## 1. Executive Summary

Phase 01 stabilized core data persistence, cross-surface state synchronization, unpacked Adobe UXP Developer Tool packaging, active-document targeting, and Photoshop command execution safety **without** modifying `main`, altering `dist/` release artifacts, introducing external dependencies, or crossing into Phase 02+ protocol/hotkey/UI rewrites.

After an interrupted initial execution (API 504 / quota interruption), a full independent recovery audit reconstructed repository state, verified every single modified line across all working-tree diffs, fixed one recovery-caught edge case (`StorageManager.getState()` stripping optional `savedAt` metadata on re-serialization), expanded round-trip regression coverage to **36 automated tests**, and re-executed the entire validation suite cleanly across **both** Node.js `v26.12.1` and bundled portable LTS Node.js `v24.20.0` (**36 / 36 PASS**, `0` failures, `0` JS/PS1/JSON syntax errors, `0` Gitleaks leaks, and isolated `.ccx` build verified).

---

## 2. Interrupted Session Recovery Checklist (`VERIFIED`)

| Phase 01 Requirement | Recovery Status | Verification Evidence |
|---|---|---|
| Git safety checkpoint (`development/quiet-trigger-next`, `main` untouched, Phase 0 baseline commit `e0aaae7`) | **Completed & Verified** (`VERIFIED`) | `git rev-parse main` === `fbab5444...`; `git rev-parse HEAD` === `e0aaae76...`; `git diff --cached` empty. |
| Roadmap reconciliation (`ENGINEERING/ROADMAP_MAPPING.md`, `00–11` + `04-B`) | **Completed & Verified** (`VERIFIED`) | Maps all 8 internal phases & all 34 tracked issues with zero silent scope drift. |
| `BUG-001` Custom theme persistence + optional text/typography + `savedAt` + Unicode slugs | **Completed & Verified** (`VERIFIED` in Node unit tests; live PS reload `RUNTIME-UNVERIFIED`) | Deep-equality round-trip, `3×` repeated reload, JSON export/import, legacy flat, malformed, and Persian slug tests pass (`36/36`). Recovery pass caught & fixed `savedAt` drop in `storageManager.js:getState()`. |
| `TEST-001` Eliminate superficial assertions & add red-to-green regression tests (Phase 01 scope) | **Partially Fixed (Scoped)** (`VERIFIED`) | Strengthened `storageManager`, `commandRegistry`, `commandExecutor`, `themeSystem`, `bridgeServer`, and added `manifestAssets.test.js` (`28` → `36` tests). UI/JSDOM & Pester coverage remains deferred to Phases 05/10. |
| `BUG-007` Live pairing preservation & PS `24–27` detection | **Partially Fixed (Scoped)** (`VERIFIED` in Node tests; live `401` token rotation deferred to Phase 02) | `_reconcileExternalPairing()` preserves disk `bridgeToken`/`bridgeEnabled` across concurrent saves; `ensurePhotoshopPluginPairing()` detects installed PS `2023–2026`. |
| `BUG-009` Bidirectional sync, favorite push, authoritative deletions, lightweight `contextUpdate` | **Completed & Verified** (`VERIFIED` in real `BridgeClient` + `BridgeServer` integration test) | `onFavoritesChanged`, `onGetContextSnapshot`, `applyThemeSync`, `themeStudioUI` delete commit, and `consoleUI.destroy()` modal cleanup verified. |
| `DEBT-004` Targeted non-architectural technical debt | **Partially Fixed (Scoped)** (`VERIFIED`) | Serialized `_writeQueue` in `StorageManager`, `await this.onExecuted()` in `CommandExecutor`, removed unused `ICONS` import in `themeStudioUI.js`. Dead `eventBus.js` removal deferred to Phase 06. |
| `PACK-001` Unpacked UXP manifest icons & CCX consistency | **Completed & Verified** (`VERIFIED` via `manifestAssets.test.js` & isolated CCX build; live UDT load `RUNTIME-UNVERIFIED`) | 9 byte-identical VAYRO PNGs moved to `photoshop-plugin/assets/icons/` (SHA-256 verified); repo-root `assets/icons/` removed; `dist/` untouched (`1DC64E38...`, `13482BC1...`). |
| `DOM-001` Active-document `_id` canvas flip targeting | **Implemented / `RUNTIME-UNVERIFIED`** (`VERIFIED` in mocked unit tests & Adobe docs; `UNVERIFIED` in live multi-doc Photoshop) | Replaced `ordinal: 'first'` with `{ _ref: 'document', _id: doc.id }` + pre/post-modal doc validation. Manual 2-disposable-doc checklist provided below. |
| `CTX-001` *(Newly Discovered)* + Section 10 command execution integrity | **Implemented / Partially `RUNTIME-UNVERIFIED`** (`VERIFIED` in unit tests; live PS `layerMaskDensity` behavior `RUNTIME-UNVERIFIED`) | Fixed `contextDetector.js` checking non-existent `layer.hasMask` by adding documented UXP DOM `layer.layerMaskDensity`; added `requiresLayerMask`, `_inFlight` contention guard, `-128` cancel, unmessaged `_obj: 'error'`, and DOM null guards. |
| Complete Phase 01 docs + updated issue registry + performance comparison + review ZIP | **Completed & Verified** (`VERIFIED`) | All docs updated, original `PERFORMANCE_BASELINE.json` preserved verbatim, `PERFORMANCE_PHASE_01.json` recorded separately, `QUIET_TRIGGER_PHASE_01_REVIEW.zip` built & secret-scanned. |

---

## 3. Independent Line-by-Line Review of All Modified & Added Files

| File Path | Issue ID(s) | Reason for Modification | Compatibility & Regression Risk | Scope Verdict | Additional Verification |
|---|---|---|---|---|---|
| `photoshop-plugin/src/theme/themeSystem.js` | `BUG-001`, `BUG-009` | Added shared `sanitizeCustomThemes()` unwrapping nested `.theme` + supporting flat legacy/hybrid objects + stripping credentials; preserved optional validated `textColor`, `textMuted`, `textDim`, `fontFamily`, `fontScale`, and `savedAt` without changing default 19-key preset schema. | **Low** — 100% backward-compatible with v1 19-key schema; default presets unchanged. | **Phase 01** | Verified in `themeSystem.test.js` & `storageManager.test.js`. |
| `photoshop-plugin/src/storage/storageManager.js` | `BUG-001`, `BUG-007`, `BUG-009`, `DEBT-004` | Delegates custom-theme sanitization to `themeSystem.sanitizeCustomThemes`; adds serialized `_writeQueue`; adds `_reconcileExternalPairing()` / `syncExternalPairing()` / `onExternalPairingChanged`; adds Unicode-safe `\p{L}\p{N}` slug generation; adds single-write authoritative `applyThemeSync()`; preserves `savedAt` in `getState()` (recovery fix). | **Low** — Preserves `zau-console-state.json` schema, `localStorage` fallback, and all public methods. | **Phase 01** | Verified across 5 `storageManager.test.js` tests (incl. 3× reload & import/export). |
| `companion/bridge/bridge-server.js` | `BUG-001`, `BUG-007`, `BUG-009` | Applies `sanitizeCustomThemes()` on `loadPersistedTheme`, `savePersistedTheme`, WS `catalog`/`themeUpdate`, and HTTP `POST /theme`; uses existing `atomicWriteFile()` for `theme.json`; detects PS `2023–2026` (`24–27`) in `ensurePhotoshopPluginPairing()` when `PHSP` folder is empty. | **Low** — Zero IPC wire-protocol, route, or auth changes. | **Phase 01** *(Audited: zero Phase 02 `SEC-001` protocol creep)* | Verified in `bridgeServer.test.js`. |
| `photoshop-plugin/src/bridge/bridgeClient.js` | `BUG-009` | Adds optional `onGetContextSnapshot` callback used by `pushContext()` (fallback to `onGetCatalog` if omitted), avoiding 98-command catalog serialization on every context push. | **Very Low** — Wire payload `{ type: 'contextUpdate', favorites, recentCommands, context }` is byte-identical. | **Phase 01** *(Audited: zero Phase 02 protocol creep)* | Verified with real `BridgeClient` + `createBridgeServer` integration test. |
| `photoshop-plugin/index.js` | `BUG-007`, `BUG-009` | Wires `onExternalPairingChanged`, `storage.syncExternalPairing()` on bridge error, `bridgeClient.pushContext()` inside `onExecuted`, `storage.applyThemeSync()` in `onThemeUpdate`, `onGetContextSnapshot`, and `onFavoritesChanged`; removes duplicate `consoleUI.setContext()` inside `onGetCatalog`. | **Low** — Preserves singleton `corePromise` / `uiPromise` and `uiState === null` behavior. | **Phase 01** | Live UXP lifecycle test recommended in manual PS check. |
| `photoshop-plugin/src/ui/consoleUI.js` | `BUG-009`, `Sec. 10` | Wires `onFavoritesChanged` on `.fav-btn` click; refreshes live UXP context in `executeCommand()`; cleans pending `_confirmResolver`, `_inputResolver`, and open `_settingsUI` inside `destroy()`. | **Low** — Prevents leaked modal Promises on panel recreation. | **Phase 01** | Manual UXP panel close/reopen test recommended. |
| `photoshop-plugin/src/ui/themeStudioUI.js` | `BUG-009`, `DEBT-004` | Removes unused `ICONS` import; calls `_onCommitTheme()` after deleting a saved custom theme so companion bridge syncs deletions. | **Very Low** — Exact same commit path as Save/Apply. | **Phase 01** | Manual UXP Theme Studio delete sync check recommended. |
| `photoshop-plugin/src/core/contextDetector.js` | `CTX-001`, `BUG-010`, `Sec. 10` | Reads documented UXP DOM `layer.layerMaskDensity` (in addition to mock-compatible `layer.hasMask`) so `hasLayerMask` works on PS 24+; enforces `command.requiresLayerMask` in `evaluateCommandAvailability()`. | **Low–Medium** — Live PS `layerMaskDensity` behavior on masked vs unmasked layers is `RUNTIME-UNVERIFIED` and included in manual checklist. | **Phase 01** | Unit-tested; requires live PS 26.8 check. |
| `photoshop-plugin/src/core/commandExecutor.js` | `DOM-001`, `DEBT-004`, `Sec. 10` | Propagates any `batchPlay` `_obj: 'error'` even without `.message`; adds `_inFlight` modal contention guard; captures `intendedDocumentId` and revalidates active document + post-prompt context before handler dispatch; `await`s `onExecuted` inside safe `try/catch`; recognizes `-128` localized user cancel. | **Low** — Preserves `core.executeAsModal` and all return shapes (`ok`, `blocked`, `cancelled`, `busy`). | **Phase 01** | Unit-tested in `commandExecutor.test.js`. |
| `photoshop-plugin/src/commands/document.js` | `DOM-001`, `Sec. 10` | Replaces `_enum: 'ordinal', _value: 'first'` in `doc.flipHorizontal`/`doc.flipVertical` with `flipActiveCanvas()` targeting `{ _ref: 'document', _id: doc.id }` + validating `expectedDocId` & open document inside `executeModal`; adds null guards to `rotate90CW`/`CCW`. | **Low–Medium** — Targets active doc `_id` per Adobe UXP docs; multi-doc PS runtime behavior is `RUNTIME-UNVERIFIED`. | **Phase 01** | Unit-tested; manual 2-doc PS check required. |
| `photoshop-plugin/src/commands/layers.js` | `BUG-010`, `Sec. 10` | Adds `requiresLayerMask: true` on `layer.applyMask` only; adds `app.activeDocument` null checks on `layer.new`/`delete`/`rename`/`toggleLock`; throws truthful `'No active layer selected.'` when `activeLayers` is empty in `layer.delete`. | **Low** — All 14 layer command IDs preserved. | **Phase 01** | Unit-tested in `commandRegistry.test.js` & `commandExecutor.test.js`. |
| `photoshop-plugin/src/commands/selections.js` | `Sec. 10` | Adds `app.activeDocument` & `doc.selection` null checks in `selectAll`, `deselect`, and `inverse`. | **Very Low** — Prevents uncaught TypeError if document closes mid-modal. | **Phase 01** | Syntax + registry verified. |
| `photoshop-plugin/assets/icons/*` (9 PNGs moved from `assets/icons/*`) | `PACK-001` | Relocated all 9 original VAYRO icons byte-identically (SHA-256 verified) into `photoshop-plugin/assets/icons/` and removed duplicate repo-root `assets/icons/`. | **Very Low** — Unpacked UDT load now resolves all manifest icon paths directly. | **Phase 01** | Verified by `manifestAssets.test.js` + isolated CCX build. |
| `scripts/build/generate-icons.js` & `scripts/build/build-ccx.js` | `PACK-001` | Points generator output and CCX bundler at `photoshop-plugin/assets/icons/`; packages `assets/icons` once from `pluginDir` with zero duplicate ZIP entries. | **Very Low** — `dist/` untouched; isolated CCX build verified (`35/35` unique entries). | **Phase 01** | Verified in isolated temp directory. |
| `tests/**` (5 modified + `manifestAssets.test.js`) | `TEST-001` & all Phase 01 fixes | Added deep-equal assertions and red-to-green regression tests covering all Phase 01 fixes (`28` → `36` tests). | **Zero production risk** — Isolated memory adapters & temp dirs only; real user settings never touched. | **Phase 01** | `36/36 PASS` on Node `v26.12.1` & `v24.20.0`. |

---

## 4. Complete Custom Theme Lifecycle & Recoverability Analysis (`BUG-001`)

### End-to-End Lifecycle Trace (`VERIFIED`)
1. **Creation & Editing**: `ThemeStudioUI` (`photoshop-plugin/src/ui/themeStudioUI.js`) and WPF Theme Studio (`companion/windows-helper/quiet-trigger-palette.ps1`) mutate draft theme fields (`preset`, `customName`, `gradientMode`, `gradientDirection`, `accentPrimary/Secondary/Tertiary`, `background`, `surface`, `selected`, `border`, `glowColor`, `glowIntensity`, `surfaceStyle`, `windowOpacity`, `cornerRadius`, `density`, `appearance`) and optionally validated `textColor`, `textMuted`, `textDim`, `fontFamily`, `fontScale`.
2. **Serialization & Persistence**: `StorageManager.saveCustomTheme()` writes `{ id, name, theme: clean }` into `zau-console-state.json` (serialized via `_writeQueue`); `bridge-server.js` atomically writes `{ theme, savedCustomThemes }` into `%LOCALAPPDATA%\VAYRO\Quiet Trigger\theme.json` via `atomicWriteFile()`.
3. **Deserialization & Reload**: `StorageManager.load()` → `sanitizeState()` → shared `themeSystem.sanitizeCustomThemes()` unwraps `item.theme` (merging any outer legacy fields with nested `.theme` taking precedence), accepts flat legacy entries (`{ id, name, accentPrimary, ... }`), skips `null`/primitives/arrays safely, preserves optional `savedAt`, clamps numeric fields, validates HEX colors, and strips credentials (`bridgeToken`).
4. **Selection, Deletion & Sync**: Deleting a custom theme in UXP `ThemeStudioUI` invokes `_onCommitTheme()` → `bridgeClient.pushTheme()`; incoming bridge updates call single-write authoritative `storage.applyThemeSync(nextTheme, nextSavedCustom)` so additions, edits, and deletions stay synchronized without write amplification or loops.
5. **Import/Export & Legacy Migration**: JSON round-trips through `sanitizeCustomThemes()` and `applyThemeSync()` preserve all supported properties verbatim; `migrateLegacyZauData()` migrates `%LOCALAPPDATA%\ZAU-Console\zau-theme.json` non-destructively while backing up to `migration-backup-v2.0.0\`.

### Explicit Recoverability Disclosure (`VERIFIED` — No False Claims)
- **Recoverable cases**: Any existing `zau-console-state.json` that still contains the original saved custom theme HEX colors inside `savedCustomThemes[].theme` (i.e. was **not** overwritten by a post-restart `StorageManager.save()` under v2.1.0), OR whose custom themes still exist intact in `%LOCALAPPDATA%\VAYRO\Quiet Trigger\theme.json`, `migration-backup-v2.0.0\`, or `upgrade-backup-v2.0.0\`, will load with 100% fidelity automatically once this fix is deployed.
- **Unrecoverable cases**: If v2.1.0 reloaded a corrupted `savedCustomThemes` entry (resetting it to `#4EA5FF` Aurora in memory) **and** subsequently ran `StorageManager.save()` (for example after executing a command or pinning a favorite) without any backup copy remaining on disk, the user's original custom HEX values were overwritten on disk and **cannot be recovered** from the corrupted file.

---

## 5. State Ownership Matrix (`BUG-007` & `BUG-009`)

| State Category | Authoritative Owner | Secondary Mirror(s) | Phase 01 Sync / Conflict Behavior |
|---|---|---|---|
| **Photoshop Document / Layer / Selection Context** | Adobe Photoshop Host (`contextDetector.getCurrentContext()`) | `ConsoleUI._context`, Bridge `cachedCatalog.context` | Pushed via lightweight `onGetContextSnapshot()` (`60 ms` debounce + post-command `onExecuted`). |
| **Favorites & Recent Commands** | UXP `PluginData\zau-console-state.json` (`StorageManager`) | Bridge `cachedCatalog.favorites` / `recentCommands`, WPF palette | UXP `.fav-btn` and `onExecuted` push immediately via `bridgeClient.pushContext()`; WPF star toggles call `toggleFavorite` WS message → UXP mutates & echoes. |
| **Active Theme & Saved Custom Themes** | Last-writer-wins across UXP `zau-console-state.json` and Companion `%LOCALAPPDATA%\VAYRO\Quiet Trigger\theme.json` | Bridge `cachedCatalog.theme` / `savedCustomThemes` | Single-write authoritative `storage.applyThemeSync()` on UXP; `sanitizeCustomThemes()` + `atomicWriteFile()` on bridge; deletes propagate both ways. |
| **Bridge Pairing Credentials (`bridgeToken`, `bridgePort`)** | Companion `%LOCALAPPDATA%\VAYRO\Quiet Trigger\bridge-session.json` (projected into `zau-console-state.json` by `ensurePhotoshopPluginPairing()`) | UXP `StorageManager._state.settings` & `BridgeClient` | `_reconcileExternalPairing()` preserves externally written `bridgeToken`/`bridgeEnabled` across concurrent UXP saves unless the user explicitly edited bridge settings in UXP UI; live `401` token rotation handshake deferred to **Phase 02**. |
| **Global Hotkey & Tray Pause State** | Companion `%LOCALAPPDATA%\VAYRO\Quiet Trigger\helper-settings.json` | *(UXP `settings.hotkey` still decoupled — `BUG-005` deferred to Phase 02)* | Explicitly deferred to Phase 02 to avoid unapproved IPC protocol changes. |

---

## 6. Before / After Regression Evidence (`VERIFIED`)

### Pre-Fix TDD Red-Phase Capture (`2026-11-26 12:30`, before applying fixes)
- Running the newly strengthened test suite against the unpatched baseline produced **34 tests: 25 pass, 9 expected failures**, directly proving every defect reproduced before code edits:
  1. `BUG-001` (`storageManager.test.js`): saved custom theme `#FF3D3D` reloaded as `#4EA5FF` + array entries corrupted list.
  2. `BUG-007` & `BUG-009` & `DEBT-004` (`storageManager.test.js`): external pairing overwritten on save; concurrent saves overlapped; `applyThemeSync` missing.
  3. `BUG-009` (`bridgeServer.test.js`): `POST /theme` leaked `OUTER_LEAK_ATTEMPT`/`INNER_LEAK_ATTEMPT` inside `savedCustomThemes`; `pushContext()` rebuilt full catalog and deleted custom themes remained in UXP storage.
  4. `PACK-001` (`manifestAssets.test.js`): unpacked `photoshop-plugin/assets/icons/icon-48.png` missing.
  5. `DOM-001` (`commandExecutor.test.js`): `doc.flipHorizontal` dispatched `_enum: 'ordinal', _value: 'first'` instead of `_id: 42` and ran on switched/closed documents.
  6. `Execution Integrity` (`commandExecutor.test.js` + `commandRegistry.test.js`): `layer.applyMask` lacked `requiresLayerMask`; async `onExecuted` was not awaited; concurrent modals collided; `-128` localized cancel and unmessaged `_obj: 'error'` failed; empty `activeLayers` silently succeeded.

### Post-Recovery Fresh Validation Results (`2026-11-26 16:54–16:55`)

| Check | Exact Command | Runtime | Exit Code | Actual Result | Classification |
|---|---|---|---|---|---|
| **Full Automated Test Suite (System Node)** | `npm test` (`node --test tests/unit/*.test.js tests/integration/*.test.js`) | Node `v26.12.1` | `0` | **36 / 36 PASS**, `0` fail (`772.21 ms`) | **`VERIFIED`** |
| **Full Automated Test Suite (Bundled LTS Node)** | `.\installer\stage\runtime\node.exe --test tests/unit/*.test.js tests/integration/*.test.js` | Node `v24.20.0` | `0` | **36 / 36 PASS**, `0` fail (`2,963.78 ms`) | **`VERIFIED`** |
| **JavaScript Syntax Check** | `node --check <file>` across all `.js` files in `photoshop-plugin/`, `companion/`, `scripts/`, `tests/` | Node `v26.12.1` | `0` | **33 / 33 files OK**, `0` errors | **`VERIFIED`** |
| **PowerShell AST Syntax Check** | `[System.Management.Automation.Language.Parser]::ParseFile(...)` across `companion/`, `installer/`, `scripts/` | PS `5.1.19041.1682` | `0` | **6 / 6 files OK**, `0` errors | **`VERIFIED`** |
| **JSON Schema / Parse Validation** | `JSON.parse()` on `package.json`, `photoshop-plugin/manifest.json`, `ENGINEERING/PERFORMANCE_BASELINE.json`, `ENGINEERING/FEATURE_REGISTRY.json` | Node `v26.12.1` | `0` | **4 / 4 files OK** | **`VERIFIED`** |
| **Isolated `.ccx` Packaging Check** | `node scripts/build/build-ccx.js --out-dir <TEMP>` (cleaned after check; `dist/` untouched) | Node `v26.12.1` + Python | `0` | `81,025 B`, **35 / 35 unique entries**, all 9 `assets/icons/*.png` included | **`VERIFIED`** |
| **Gitleaks Full-History & Working-Tree Scan** | `npm run security:scan` | Gitleaks | `0` | **0 leaks found** (`6` commits `979.16 KB`; working dir `1.16 MB`) | **`VERIFIED`** |
| **Live Adobe Photoshop 2025 / UDT Execution** | Manual multi-doc flip, masked layer check, custom theme reload, unpacked UDT load | Photoshop `26.8` | N/A | Not run in automated CLI harness | **`NOT EXECUTED` / `RUNTIME-UNVERIFIED`** |

---

## 7. Comparable Micro-Benchmark Comparison (`Section 12`)

Original Phase 0 baseline (`ENGINEERING/PERFORMANCE_BASELINE.json`) is preserved untouched; fresh Phase 01 measurements are recorded separately in `ENGINEERING/PERFORMANCE_PHASE_01.json`. Note that `searchEngine.js` had **0 lines modified** in Phase 01; wall-clock differences between the two Phase 01 benchmark runs (`12:45` idle vs `16:55` under host background load) reflect Windows workstation scheduling/power-state variability rather than algorithmic regressions.

| Micro-Benchmark (`perf_hooks`, Node `v26.12.1`) | Phase 0 Baseline (`fbab544`) | Phase 01 Run A (`12:45`, low load) | Phase 01 Run B (`16:55`, post-recovery) | Engineering Budget |
|---|---|---|---|---|
| **Registry + Search Index Init (98 cmds, 200 samples)** | median `0.3705 ms` / P95 `0.6142 ms` | median `0.3840 ms` / P95 `0.5835 ms` | median `0.8885 ms` / P95 `3.2739 ms` | Lightweight startup |
| **In-Memory Search (`8` EN/FA/fuzzy queries, 1,000 samples each, limit 60)** | P95 `0.0556–0.1764 ms` | P95 `0.0560–0.1710 ms` | P95 `0.1589–0.4812 ms` | **`P95 < 1.0 ms` (PASS)** |
| **`computeCssVariables()` (1,000 samples)** | median `0.0055 ms` / P95 `0.0105 ms` | median `0.0056 ms` / P95 `0.0145 ms` | median `0.0116 ms` / P95 `0.0240 ms` | Sub-millisecond (PASS) |
| **`sanitizeCustomThemes()` (6 themes, 1,000 samples)** | *(new in Phase 01)* | median `0.0096 ms` / P95 `0.0206 ms` | median `0.0197 ms` / P95 `0.0314 ms` | Sub-millisecond (PASS) |
| **Loopback `GET /catalog` HTTP Round-Trip (100 samples)** | median `0.1402 ms` / P95 `0.1878 ms` | median `0.1271 ms` / P95 `0.1875 ms` | median `0.2923 ms` / P95 `1.3318 ms` | Local IPC `< 5 ms` (PASS) |
| **Node Harness Memory Sample** | RSS `71.39 MB` / Heap `13.57 MB` | RSS `65.27 MB` / Heap `11.97 MB` | RSS `69.26 MB` / Heap `8.99 MB` | Minimal footprint (PASS) |

*Disclosure*: All figures above are Node.js micro-benchmarks, **not** end-to-end Adobe Photoshop UXP or Windows desktop `WM_HOTKEY` paint measurements (which remain `NOT EXECUTED`).

---

## 8. Compatibility Limitations & Runtime Distinctions

- **Node.js Automated Tests (`VERIFIED`)**: Executed on both `v26.12.1` (host) and `v24.20.0` (bundled portable LTS). GitHub CI uses Node `22`; `package.json` declares `>= 18.0.0`.
- **Mocked Photoshop Tests (`VERIFIED` logic only)**: Validate command registration, descriptor payloads, modal wrapping, cancellation, error propagation, and pre-flight guards—they do **not** prove live Adobe Photoshop UXP host behavior.
- **Actual Adobe UXP Execution (`RUNTIME-UNVERIFIED`)**: `doc.flipHorizontal`/`Vertical` `_id` targeting (`DOM-001`), `layer.layerMaskDensity` mask detection (`CTX-001`), unpacked icon rendering in Adobe UXP Developer Tool (`PACK-001`), and live `PluginData` save/reload inside Photoshop `26.8` require the manual verification procedure below.
- **Cross-Version Photoshop (`24.x`, `25.x`, `27.x`) & macOS**: Remain `UNVERIFIED` live.

---

## 9. Manual Adobe Photoshop Verification Checklist (Disposable Documents Only)

> **Safety Rule**: Perform all tests below exclusively on newly created disposable documents—**never** on real user artwork.

1. **Unpacked UXP Developer Tool Load (`PACK-001`)**:
   - Open Adobe UXP Developer Tool → `Add Plugin` → select `vayro-quiet-trigger\photoshop-plugin\manifest.json`.
   - Click `Load` into Adobe Photoshop 2025 (`26.8+`).
   - **Expected**: Zero missing-icon warnings; VAYRO Quiet Trigger icon renders crisply in both Photoshop Dark and Light themes and Plugin List.
2. **Custom Theme Persistence Across Photoshop Restart (`BUG-001`)**:
   - Open Quiet Trigger docked panel → `Theme Studio` → choose `Custom` → set `Primary Accent: #FF3D3D`, `Secondary: #FF8A32`, `Opacity: 0.90`, `Corner Radius: 24`, `Density: Spacious` → click `Save Custom` as `Test Fire` → click `Apply`.
   - Close and fully restart Adobe Photoshop.
   - Reopen Quiet Trigger → `Theme Studio` → click saved chip `Test Fire`.
   - **Expected**: Active palette and saved chip retain `#FF3D3D` / `#FF8A32` / `0.90` / `24px` / `Spacious` (never reverting to `#4EA5FF` Aurora).
3. **Two-Disposable-Document Canvas Flip Targeting (`DOM-001`)**:
   - Create **Document A** (`Doc_A_DoNotFlip`, `800×600`): draw an asymmetric letter **`R`** on the **left** half.
   - Create **Document B** (`Doc_B_Target`, `800×600`): draw an asymmetric letter **`F`** on the **left** half.
   - Keep **Document B** active (with Document A still open as the first tab).
   - Run **`Flip Canvas Horizontal`** from Quiet Trigger.
   - **Expected**: **Document B**'s `F` flips to the right side; switch to **Document A** and confirm `R` is **completely untouched**.
   - Return to **Document B** and run **`Flip Canvas Vertical`**.
   - **Expected**: Only **Document B** flips vertically; **Document A** remains untouched.
4. **Layer Mask Detection & `Apply Layer Mask` (`CTX-001` / `BUG-010`)**:
   - On a pixel layer **without** a mask in `Doc_B_Target`, search `Apply Layer Mask`.
   - **Expected**: Blocked with *"Active layer does not have a layer mask. Create a layer mask first."*
   - Run **`Create Layer Mask`**, wait `~100 ms`, then run **`Apply Layer Mask`** and confirm.
   - **Expected**: Command is enabled and bakes the mask cleanly into the layer.
5. **Bidirectional Sync (`BUG-009`)**:
   - Toggle a Favorite star in the UXP panel → open floating palette (`Ctrl+Alt+Space`) and confirm the Favorite appears immediately.
   - Delete the `Test Fire` custom theme chip in UXP Theme Studio → open WPF Theme Studio and confirm `Test Fire` is removed there as well.

---

## 10. Official Research URLs (`VERIFIED`)

- Adobe Photoshop UXP Manifest v5: https://developer.adobe.com/photoshop/uxp/2022/guides/uxp_guide/uxp-misc/manifest-v5/
- Adobe Photoshop UXP `core.executeAsModal`: https://developer.adobe.com/photoshop/uxp/2022/ps_reference/media/executeasmodal/
- Adobe Photoshop UXP `photoshopCore` (`performMenuCommand` / `getMenuCommandState`): https://developer.adobe.com/photoshop/uxp/2022/ps_reference/media/photoshopcore/
- Adobe Photoshop UXP `Document` Class Reference: https://developer.adobe.com/photoshop/uxp/2022/ps_reference/classes/document/
- Adobe Photoshop UXP `Layer` Class Reference (`layerMaskDensity`, API v2 / PS 23.0+): https://developer.adobe.com/photoshop/uxp/2022/ps_reference/classes/layer/
- Adobe Photoshop UXP `batchPlay` & `BatchPlayCommandOptions`: https://developer.adobe.com/photoshop/uxp/2022/ps_reference/media/batchplay/
- IETF RFC 6455 (WebSocket Protocol): https://datatracker.ietf.org/doc/html/rfc6455
- OWASP WebSocket Security Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html
- Node.js Security Releases Archive: https://nodejs.org/en/blog/vulnerability

---

## 11. Explicitly Deferred Issues (Active — Untouched in Phase 01)

Per Section 13 of Phase 01 instructions and `ENGINEERING/ROADMAP_MAPPING.md`, all of the following remain **active and open** in their target phases:
- **Phase 02**: `SEC-001` (WS 2 MB caps, Ping `<=125B`, `Origin`/`Host`, HTTP `?token=` removal), `SEC-002` (Windows NTFS/kernel ACLs), `BUG-007` (remaining live `401` token rotation handshake), `BUG-005`, `BUG-006`.
- **Phase 03**: `BUG-002`, `BUG-003`, `UX-001`, `PERF-001` (startup HTTP consolidation).
- **Phase 04 / 04-B**: `BUG-004`, `ARCH-001`, `PERF-001` (warm native companion), `DEBT-001`.
- **Phase 05**: `BUG-008`, `A11Y-002`, `UX-002`, `PERF-002` (UXP `O(1)` arrow selection), `TEST-001` (UI/JSDOM tests).
- **Phase 06**: `BUG-010` (remaining: `layer.createClippingMask` release toggle, locale-independent `filter.reduceNoise`, `export.quickJpeg` dedupe), `DEBT-004` (`eventBus.js`).
- **Phases 10–11**: `INST-001`, `BUG-011`, `SEC-NEW-01`, `DEVOPS-001`, `DEVOPS-002`, `PERF-002` (pure-Node `.ccx` ZIP), `DEBT-002`, `DEBT-003`, `DEBT-005`, `UX-003`, `TEST-001` (Pester/installer tests).

---

## 12. Remaining Risks & Non-Destructive Rollback Instructions

### Remaining Risks
1. **Live Photoshop Runtime Verification Pending (`RUNTIME-UNVERIFIED`)**: `DOM-001` (`_id` flip target) and `CTX-001` (`layer.layerMaskDensity` mask detection) are grounded in official Adobe UXP documentation and passing unit tests, but require the 5-minute disposable-document manual verification in live Photoshop 2025 (`26.8+`) before committing/shipping.
2. **Pre-Existing Corrupted User Themes**: Users whose `zau-console-state.json` was already overwritten by v2.1.0 without backup cannot have lost HEX colors reconstructed automatically.
3. **Unpatched Deferred High-Severity Items**: `BUG-002`, `BUG-003`, `BUG-004`, `ARCH-001`, `SEC-001`, `SEC-NEW-01`, and `DEVOPS-001` remain open until Phases 02–11.

### Reversible Rollback Instructions (Without Touching `main` or Destroying History)
Because all Phase 01 changes are uncommitted in the working tree on top of the Phase 0 baseline commit (`e0aaae7604a87c6e40e87ae0afe8cc4aea9e8c59`), rollback is clean and non-destructive:
1. To review or archive the exact patch before rolling back: `git diff > phase01.patch`
2. To restore individual files cleanly (requires explicit user approval before running any discarding command): `git restore -- <file>` and move `photoshop-plugin/assets/icons/*` back to `assets/icons/` if rolling back `PACK-001`.
3. `main` (`fbab544419281d891b8226385a611e53f1662bbb`) and all historical sibling backup folders were never modified.

---

## 13. Phase 02 Readiness Recommendation

**Recommendation**: **`GO` for Phase 02** (subject to user review of the uncommitted Phase 01 diff, approval to commit Phase 01 on `development/quiet-trigger-next`, and running the 5-minute manual disposable-document Photoshop check for `DOM-001`, `CTX-001`, `BUG-001`, and `PACK-001`).
