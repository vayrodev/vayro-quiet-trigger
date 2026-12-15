# Quiet Trigger by VAYRO v3.0.0 — User Guide, 15-Second Demo & Compatibility

## 1. Quick Examples (English & Persian / فارسی)

| Query (English) | Query (Persian / فارسی) | Result |
|---|---|---|
| `blur 2.5` / `gb 2.5px` | `تاری ۲٫۵` / `بلور ٢٫٥` | Gaussian Blur (`0.1–250 px`) on active pixel/Smart Object layer |
| `opacity 35` / `op 35%` | `شفافیت ۳۵٪` | Sets active layer master opacity (`0–100%`) |
| `fill 70` | `فیل ۷۰` | Sets active layer fill opacity (`0–100%`) |
| `feather 5` | `فدر ۵` | Feathers active selection (`1–1000 px`, integer) |
| `@logo` / `@"Main Logo"` | `@لوگو` | Finds matching layers in active document (Enter selects, Tab pins) |
| `@type:text` / `@is:hidden` / `@is:locked` | — | Filters active document layers by type, visibility, or lock state |
| `#poster` / `#"Summer Poster"` | — | Switches to an already-open document by session ID |
| `@logo opacity 35` | `@لوگو شفافیت ۳۵` | Resolves exact target path, previews `100% → 35%`, applies in 1 Undo |
| `@logo rename "Brand 01"` | — | Renames only the selected target, preserving literal case & spacing |

> **Note on Adobe Cloud Features**: Quiet Trigger itself is 100% offline with zero telemetry, cloud search, or external AI services. Native Photoshop commands such as *Select Subject* or *Remove Background* follow your local Adobe Photoshop preferences (Device vs. Cloud processing).

---

## 2. 15-Second Two-Logo Demo Script

1. **(0:00–0:03)** Open a disposable PSD containing `Brand / Header / Logo` (active, 100% opacity) and `Brand / Footer / Logo` (100% opacity).
2. **(0:03–0:06)** Press `Ctrl+Alt+Space` (or focus the Quiet Trigger panel) and type `@logo opacity 35`.
3. **(0:06–0:09)** Notice both paths appear (`Brand / Header / Logo` and `Brand / Footer / Logo`) with `100% → 35%` preview. Quiet Trigger asks you to choose the exact path instead of guessing.
4. **(0:09–0:12)** Press `↓` to highlight `Brand / Footer / Logo` and press `Enter`.
5. **(0:12–0:15)** Only Footer Logo updates to `35%`; Header Logo stays `100%`. Press `Ctrl+Z` once to restore Footer Logo to `100%`.

---

## 3. Host Compatibility Matrix

| Feature | Photoshop 24.x (API v2) | Photoshop 25.x–26.8.1+ | Status |
|---|---|---|---|
| 98 Baseline Commands + 2 Typed Layer Commands | Supported (`minVersion: 24.0.0`) | Supported | `VERIFIED` (unit/integration) / `NOT EXECUTED` (live PS 24/26) |
| `@layer` Lazy Index & `#doc` Switch | DOM Traversal + `multiGet` fallback | DOM Traversal + `multiGet` fallback | `VERIFIED` (synthetic 5,000 layers) / `NOT EXECUTED` (live PS) |
| `layer.setOpacity` / `layer.setFillOpacity` | DOM `opacity` + `batchPlay` `fillOpacity` fallback | DOM `opacity` / `fillOpacity` | `VERIFIED` (mocked) / `NOT EXECUTED` (live PS) |
| `filter.gaussianBlur` (typed `0.1–250 px`) | `applyGaussianBlur` or `batchPlay` `dontDisplay` | `applyGaussianBlur` | `VERIFIED` (mocked) / `NOT EXECUTED` (live PS) |
| `selection.feather` (typed `1–1000 px`) | Verified `batchPlay` `feather` descriptor fallback | DOM `doc.selection.feather(radius)` | `VERIFIED` (mocked) / `NOT EXECUTED` (live PS) |
| User Actions (`app.actionTree`) | Supported | Supported | `VERIFIED` (mocked) / `NOT EXECUTED` (live PS) |
| Windows Companion (`10/11`, Loopback `127.0.0.1:47821`) | Supported | Supported | `VERIFIED` (bridge + C# compile + PS AST) / `NOT EXECUTED` (live desktop UI) |

---

## 4. Rollback Instructions

- **Plugin-only rollback**: Reinstall the previous `dist/VAYRO-Quiet-Trigger-Photoshop-2.1.0.ccx` via Adobe UXP Developer Tool or `UnifiedPluginInstallerAgent.exe`. User `zau-console-state.json` remains backward-compatible (`personalCommands` and v3 settings keys are safely ignored by v2.x).
- **Git working-tree rollback** (non-destructive): Review changes with `git status` and `git diff`. Never run destructive Git resets without backing up uncommitted brand SVGs.
