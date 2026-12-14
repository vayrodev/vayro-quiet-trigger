# QUIET TRIGGER — PHASE 01-V: REAL HOST VALIDATION & RELEASE GATE REPORT

**Repository**: `d:\Photoshop console (Plug-ins) by ME\vayro-quiet-trigger`  
**Active Branch**: `development/quiet-trigger-next` (`VERIFIED`)  
**Phase 0 Baseline Commit (`HEAD`)**: `e0aaae7604a87c6e40e87ae0afe8cc4aea9e8c59` (`main` untouched at `fbab544419281d891b8226385a611e53f1662bbb`)  
**Phase 01 Implementation Commit**: **None** (held back pending real Photoshop runtime validation)  
**Validation Date**: `2026-11-26`

---

## 1. Host Environment & Production-vs-Development Audit (`VERIFIED` Read-Only Probe)

| Component | Detected State on Workstation | Verification | Implication for Safe Testing |
|---|---|---|---|
| **Operating System** | `Microsoft Windows 10 Enterprise 10.0.19043 (Build 19043)` | `VERIFIED` | Matches primary supported platform. |
| **Hardware** | `11th Gen Intel(R) Core(TM) i7-11700K @ 3.60GHz (8C/16T)`, `31.79 GB RAM` | `VERIFIED` | Baseline hardware for interactive measurements. |
| **Adobe Photoshop** | `Adobe Photoshop 2025` — `FileVersion 26.8 (20250624.r.8 5e0d05d)`, `C:\Program Files\Adobe\Adobe Photoshop 2025\Photoshop.exe` (**not running**) | `VERIFIED` | Target host available; `Adobe Photoshop 2024` and `(Beta)` folders are empty (no `.exe`). |
| **Adobe UXP Developer Tool (`UDT`)** | **Not installed** (absent from `Program Files\Adobe`, `LocalAppData\Programs`, and Start Menu) | `VERIFIED` | Unpacked `PACK-001` live UDT load requires installing Adobe UDT from Creative Cloud (`BLOCKED` until user installs UDT). |
| **Adobe UPIA** | `UnifiedPluginInstallerAgent.exe` `v8.6.0.49` present | `VERIFIED` | Reports **`Enabled | Quiet Trigger | 2.1.0`** currently installed. |
| **Installed Production Plugin vs. Dev Source** | **CONFLICT DETECTED**: Installed plugin in Photoshop (`PHSP\26\External\com.zau.photoshop.console`) and `%LOCALAPPDATA%\Programs\VAYRO\Quiet Trigger\bridge\bridge-server.js` (`23,176 B`) are the **OLD production v2.1.0**, NOT the Phase 01 development working tree! | `VERIFIED` | **Do NOT test against the installed production plugin.** Safe backup + isolated loading procedure is documented in `ENGINEERING/PHASE_01_MANUAL_TEST_GUIDE_FA.md`. No production plugin was uninstalled or modified without approval. |
| **Running Companion Processes** | `QuietTriggerHelper.exe` not running; `Photoshop.exe` not running | `VERIFIED` | Clean state for controlled user-assisted testing. |
| **Production `dist/` Artifacts** | `0` modified (`VAYRO-Quiet-Trigger-Photoshop-2.1.0.ccx` SHA-256 `1DC64E38...`, `Setup-2.1.0-x64.exe` `13482BC1...`) | `VERIFIED` | Immutable release artifacts preserved. |

---

## 2. Phase 01-V Technical Hardening Added Before Host Testing (`CTX-001`)

During Section 5's deep audit of `CTX-001` (Layer Mask Detection across 11 layer states), independent verification against official Adobe Photoshop UXP documentation identified **three concrete edge-case hazards** in the earlier Phase 01 draft:

1. **False-Positive Hazard in `layer.layerMaskDensity`**: Relying solely on `typeof layer.layerMaskDensity === 'number'` risks false positives if any Photoshop build or layer type returns a default numeric value without an actual raster mask.
   - **Smallest Safe Fix (`photoshop-plugin/src/core/contextDetector.js`)**: Query Photoshop's authoritative `hasUserMask` layer descriptor property (`{ _obj: 'get', _target: [{ _property: 'hasUserMask' }, { _ref: 'layer', _id: layer.id }] }`) when `typeof layer.id === 'number'`, safely ignoring async Promise return values without unhandled rejections, and falling back to `layer.layerMaskDensity` only if the descriptor probe is unavailable (while keeping `layer.hasMask` mock compatibility).
2. **Unsupported Layer Types on `layer.applyMask`**: In Adobe Photoshop, `Layer > Layer Mask > Apply` only applies to a **single unlocked raster Pixel layer**—NOT Smart Objects, Text layers, Groups, Background layers, locked layers, or multi-layer selections—even when those layers own a raster mask (`hasUserMask === true`).
   - **Smallest Safe Fix (`photoshop-plugin/src/commands/layers.js` & `contextDetector.js`)**: Added `requiresPixelLayer: true` and `requiresSingleLayer: true` to `layer.applyMask` (and `requiresSingleLayer` support in `evaluateCommandAvailability()`).
3. **Stale Mask Modal Safety Net (`photoshop-plugin/src/commands/layers.js`)**: Inside `layer.applyMask`'s async `executeModal` handler, perform an authoritative async `batchPlay` `get` for `hasUserMask` (`synchronousExecution: false`) immediately before dispatching `{ _obj: 'delete', _target: [{ _ref: 'channel', _enum: 'channel', _value: 'mask' }], apply: true }` so a stale pre-flight mask state fails with a truthful error (`'Active layer does not have a raster layer mask.'`).

- **Regression Test Added**: `tests/unit/commandExecutor.test.js` (`CTX-001 (Phase 01-V)`), verifying `hasUserMask: false` overrides misleading numeric `layerMaskDensity: 100`, pixel layer with `hasUserMask: true` is allowed, Smart Object / Text / Group / Background / Locked / Multi-layer selections are all blocked even when `hasUserMask: true`, and stale modal execution rejects cleanly.

---

## 3. Independently Verified Runtime & Automated Checks (`VERIFIED`)

All non-GUI checks that can execute reliably without Adobe Photoshop UI automation were run afresh after the `CTX-001` correction:

| Check | Exact Runtime / Method | Exit Code | Actual Result | Classification |
|---|---|---|---|---|
| **Full Automated Test Suite (System Node)** | `npm test` — Node `v26.12.1` | `0` | **37 / 37 PASS**, `0` fail (`314.65 ms`) | **`VERIFIED`** |
| **Full Automated Test Suite (Portable LTS Node)** | `.\installer\stage\runtime\node.exe --test ...` — Node `v24.20.0` | `0` | **37 / 37 PASS**, `0` fail (`298.78 ms`) | **`VERIFIED`** |
| **Real Spawned Phase 01 Bridge Process Probe** | Spawned `installer/stage/runtime/node.exe` running Phase 01 `companion/bridge/bridge-server.js` in isolated temp `themeFilePath` on port `47892`; connected real `BridgeClient` across `15` connect/disconnect cycles; saved `QT Phase 01 Verification` (`#FF3D3D`/`#FF8A32`/`0.90`/`24`/`spacious`), toggled favorite, deleted via HTTP `POST /theme`, verified `0` token leaks in `theme.json` | `0` | **Bridge cold start: `77.18 ms`**; **WS connect (`15` samples): median `3.47 ms`, P95 `63.40 ms`**; **Idle OS RAM (`1` proc): WS `41.13 MB`, Private `24.63 MB`, idle CPU delta `0.0000 s`**; **all 4 cross-process sync assertions `true`** | **`VERIFIED`** *(Real Node v24 OS process — NOT live Photoshop UXP)* |
| **JS, PS1, JSON Syntax & Gitleaks Secret Scans** | `node --check` (`33` files), `Parser::ParseFile` (`6` files), `JSON.parse`, `npm run security:scan` | `0` | `0` syntax errors, `0` leaks found | **`VERIFIED`** |

---

## 4. Checks Requiring User-Assisted Live Adobe Photoshop Execution (`BLOCKED` / `RUNTIME-UNVERIFIED`)

Because Adobe UXP Developer Tool is not installed on this workstation, production `Quiet Trigger 2.1.0` is currently enabled in Photoshop (and must not be uninstalled without approval), and this CLI session cannot interactively operate Adobe Photoshop's GUI, **all live Photoshop & desktop GUI checks below remain `RUNTIME-UNVERIFIED` / `REQUIRES_USER_ASSISTANCE`**:

1. **`PACK-001` Live UDT Load**: Loading `photoshop-plugin/manifest.json` unpacked via Adobe UXP Developer Tool (`Dark` & `Light` icons, `0` missing-asset warnings).
2. **`BUG-001` Live Photoshop Restart Persistence**: Saving `QT Phase 01 Verification` (`#FF3D3D`, `#FF8A32`, `0.90`, `24`, `Spacious`) inside Photoshop UXP Theme Studio, switching themes, closing/recreating panel, fully restarting Photoshop `26.8`, and confirming all persisted fields in `zau-console-state.json`.
3. **`DOM-001` Live Two-Disposable-Document Canvas Flip**: Flipping `Doc_B_Target` horizontally and vertically while `Doc_A_DoNotFlip` remains tab #1 and untouched, plus `Ctrl+Z` undo predictability.
4. **`CTX-001` Live 11-Layer-State Mask Matrix**: Testing `Apply Layer Mask` availability & execution across unmasked pixel, masked pixel, disabled mask, linked/unlinked mask, vector mask only, Smart Object, Text, Group, Background, Locked, and multi-layer selection in live Photoshop `26.8`.
5. **`BUG-009` & `BUG-007` Live Companion↔Photoshop Sync**: Testing real Phase 01 `bridge-server.js` (NOT installed v2.1.0!) paired with the Phase 01 UXP plugin across favorite toggles, custom theme updates/deletions, panel destroy/recreate, and restart persistence.
6. **Section 8 Real-World Workflow Smoke Test**: Live execution of `New Layer`, `Duplicate Layer`, `Rename Layer` (from main UXP panel), `Create Layer Mask`, `Apply Layer Mask`, `Select All`, `Deselect`, `Canvas Flip`, `Zoom` commands, Theme switching, Search, and Favorites on disposable documents.
7. **Section 9 Interactive GUI Performance Measurements**: Cold/warm UXP panel open, search input-to-paint latency, keyboard arrow navigation responsiveness, floating palette cold open (`QuietTriggerHelper.exe` + `quiet-trigger-palette.ps1`), and combined resident helper+bridge RAM/CPU during live Photoshop usage.

Complete, simple Persian step-by-step instructions (including safe backup & restore of real user settings and zero risk to real artwork) are provided in **`ENGINEERING/PHASE_01_MANUAL_TEST_GUIDE_FA.md`**.

---

## 5. Release Gate Assessment

- **Eligible for Local Phase 01 Implementation Commit?**: **NOT YET (Conditional)** — Wait until the user executes the live Photoshop `26.8` checks in `ENGINEERING/PHASE_01_MANUAL_TEST_GUIDE_FA.md` (especially `DOM-001`, `CTX-001`, `BUG-001`, and `PACK-001`) and confirms zero host regressions.
- **Phase 02 Gate Recommendation**: **`CONDITIONAL GO`** — Automated & real-bridge-process verification is `100%` green (`37/37` tests across Node `v26.12.1` and `v24.20.0`, `0` leaks, `0` scope violations), **conditioned strictly on completing the live Photoshop 26.8 manual verification pass before committing Phase 01 and starting Phase 02**.
