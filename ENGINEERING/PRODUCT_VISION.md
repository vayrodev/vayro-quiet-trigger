# QUIET TRIGGER — PRODUCT VISION & ARCHITECTURAL NORTH STAR

**Product**: Quiet Trigger by VAYRO (*"Less searching. More creating."*)  
**Category**: Native Keyboard-First Command Palette for Adobe Photoshop  
**License**: Apache License 2.0 (Original Source Code) · Brand & Visual Identity by VAYRO  
**Status**: Living Product Vision (`VERIFIED` against v2.1.0 repository baseline)

---

## 1. Mission Statement

Adobe Photoshop exposes hundreds of tools, filters, adjustment layers, selection modifiers, view toggles, and export dialogs buried across deep, mouse-heavy menu hierarchies and modal panels. Even experienced retouchers, compositors, and visual designers lose creative flow hunting through nested menus or memorizing dozens of conflicting shortcuts.

**Quiet Trigger** exists to eliminate that friction: press a single shortcut, type two or three characters in English or Persian (`فارسی`), see context-accurate Photoshop commands immediately, press `Enter`, and stay in flow.

Our engineering north star is to evolve Quiet Trigger from an impressive v2.1.0 multi-surface release into a **reference-grade desktop & UXP instrument**—as instantaneous as Spotlight/Raycast, as dependable as native Photoshop commands, and light enough to stay resident all day with near-zero system overhead.

---

## 2. Target Users & Core Workflows

| Persona | Core Workflow Needs | Quiet Trigger Value |
|---|---|---|
| **High-Velocity Photo Retouchers & Compositors** | Rapidly chain non-destructive Curves/Levels/HSL adjustment layers, Gaussian/Surface/Smart Sharpen filters, Layer Masks, and Clipping Masks across 50+ layer PSDs. | Instant fuzzy & alias lookup (`crv`, `usm`, `gblr`, `so`), non-destructive Adjustment Layer defaults, and pre-flight layer/mask/lock validation. |
| **UI, Brand & Marketing Designers** | Switch tools, manage layer groups, smart objects, canvas flips/rotations, guide layouts, zoom states, and PNG/layer exports without docked panel clutter. | Collapsed-panel workflow via `Ctrl+Alt+Space` floating overlay that appears only on demand and vanishes immediately on execution. |
| **Bilingual Persian & International Creatives** | Search Photoshop operations naturally in Persian (`بلور`, `ماسک`, `منحنی`, `کراپ`, `سیاه و سفید`) while Photoshop UI runs in English or localized languages. | Built-in Persian/Arabic character normalization (`ی`/`ک`/ZWNJ) + bilingual alias expansion + planned locale-neutral command execution. |
| **Studio & Enterprise Workstations** | Strict privacy, offline NDA artwork protection, standard non-admin user accounts, and zero interference with developer/3D tools (`VS Code`, `Blender`, `After Effects`). | 100% offline execution, `PrivilegesRequired=lowest` per-user install, loopback-only authenticated IPC, and foreground-scoped hotkeys. |

---

## 3. Product Principles & Concrete Engineering Commitments

### 3.1 Keyboard-First Interaction
- **Summon-to-Type Zero Friction**: Opening either the floating companion palette or the docked UXP panel immediately focuses and selects the search input.
- **Complete Keyboard Operability**: Every interactive element—command list (`↑`/`↓`/`Enter`/`Esc`), category filters (`Tab`/`Shift+Tab`), destructive confirmations (`Enter`/`Esc`), inline inputs (`Rename Layer`), Theme Studio presets/pills/swatches, and Settings controls—must be 100% reachable and activatable via keyboard (`Enter`/`Space`) with unmistakable `:focus-visible` rings.
- **Zero Global Shortcut Hijacking**: Companion hotkeys (`Ctrl+Alt+Space`, `Ctrl+Shift+Space`, `Ctrl+Space`) must be dynamically registered **only** while `Photoshop.exe` owns the foreground window (`SetWinEventHook(EVENT_SYSTEM_FOREGROUND)`), leaving shortcuts completely untouched in every other Windows application.

### 3.2 Offline-First Functionality
- **Zero Network Dependency**: Search indexing, command execution, VAYRO Theme Studio, persistent preferences, and companion pairing operate 100% offline.
- **Honest Host Boundary Disclosure**: Host-provided Adobe Sensei commands (`Select Subject`, `Remove Background`) that may invoke Adobe's own ML/cloud pipeline inside Photoshop are clearly labeled in metadata and documentation; Quiet Trigger itself never makes external network calls.

### 3.3 Minimal Resource Consumption
- **Latency Targets**:
  - In-memory search query (`P95`): `< 1.0 ms` (current baseline `VERIFIED`: `0.06–0.18 ms`).
  - Key-repeat selection change inside UXP/WPF: `< 4.0 ms` via `O(1)` class/brush updates without DOM reconstruction.
  - Warm floating palette summon (`WM_HOTKEY` → interactive search input): `< 50 ms` target (evolving away from cold `powershell.exe -Once` process spawns).
- **Footprint Targets**:
  - Zero background polling in UXP (event-driven `ps.action.addNotificationListener` with `60 ms` debounce).
  - Strategic evolution from 3 companion runtimes (`C# WinForms` + `93.4 MB node.exe` + `PowerShell WPF`) toward a single lightweight native Windows companion (`< 2 MB` installer target in Phase 6).

### 3.4 Reliable Photoshop-Native Execution
- **Modal & API Discipline**: Every state-mutating command executes inside `core.executeAsModal` (`apiVersion: 2`), preferring documented `photoshop.app` DOM methods before `action.batchPlay` and `core.performMenuCommand`.
- **Graceful Dialog & Cancel Semantics**: Native interactive filter/size/export dialogs run with `{ interactive: true }` and treat user `Cancel` as a clean non-error state.
- **Cross-Version & Cross-Locale Resilience**: Commands must target active documents explicitly (`_id: activeDocument.id` where supported) and avoid English-only menu title scraping so non-English Photoshop installations behave reliably.

### 3.5 Context-Aware Search and Commands
- **Unified Pre-Flight Intelligence**: Both the docked UXP panel and the floating companion palette must inspect live Photoshop context (open document, dimensions, color mode, active layer count, layer kind, lock state, pixel selection, layer mask, clipping state) before execution.
- **Actionable Guidance Over Silent Blocking**: Disabled commands remain discoverable in search results with clear dimming, human-readable explanations (e.g., *"Requires a pixel layer or Smart Object (current: text)"*), and constructive suggestions (*"Convert the layer to a Smart Object or rasterize it first"*).

### 3.6 Professional, Distinctive Visual Identity
- **VAYRO Aurora Design System**: Deep graphite/navy surfaces, crisp monochrome vector icon tiles, subtle luminous multi-stop accent borders (`Aurora`, `Ember`, `Crimson`, `Arctic`, `Emerald`, `Monochrome`, plus up to 12 user-saved custom themes), and disciplined typography.
- **True Multi-Appearance Fidelity**: `Dark`, `Light`, and `Auto (PS)` modes must maintain WCAG-compliant text and icon contrast across all four native Photoshop workspace brightness themes (`darkest`, `dark`, `light`, `lightest`) using 100% UXP Yoga-safe Flexbox CSS.

### 3.7 Backward-Compatible User Settings
- **Zero-Disruption Upgrades**: Preserve `com.zau.photoshop.console`, `zauConsolePanel`, `zau-console-state.json`, Favorites ordering, Recent Commands, Saved Custom Themes, and session pairing across upgrades from ZAU Console `2.0.0` and Quiet Trigger `2.1.0` onward.
- **Defensive Schema Sanitization**: Corrupt, partial, or legacy state files never crash startup; sanitizers validate every field against explicit allowlists and preserve unrelated user settings during resets or pairing updates.

### 3.8 Predictable and Transparent Behavior
- **Zero Swallowed Execution Failures**: Neither surface may close and discard an error silently. Failed or blocked commands display immediate, specific feedback.
- **Surface-Local Safety Prompts**: Destructive operations (`Delete Layer`, `Merge Layers`, `Merge Visible`, `Rasterize Layer`, `Apply Layer Mask`, `Crop Canvas to Selection`) and parameterized commands (`Rename Layer`) prompt directly on the surface where the user invoked them—never wedging an unopened or collapsed background panel.

### 3.9 No Unnecessary Complexity
- **Zero `npm` Runtime Sprawl**: Keep the UXP plugin and bridge free of external `npm` runtime dependencies.
- **Single Source of Truth**: Eliminate duplicated theme/search/alias tables and disconnected duplicate settings controls so every setting has one authoritative owner and deterministic effect.

---

## 4. Explicit Non-Goals

Unless explicitly requested and approved by the product owner in a future charter revision, Quiet Trigger will **not**:
1. Add user accounts, cloud sync, subscription walls, usage analytics, or telemetry beacons.
2. Bundle generative AI chat/prompt wrappers or external LLM API keys.
3. Require Administrator (`UAC`) privileges, kernel drivers, global low-level keyloggers (`WH_KEYBOARD_LL`), or manual copying into `C:\Program Files\Adobe\...`.
4. Replace Photoshop's native Adjustment/Filter parameter panels with redundant custom slider UIs when Photoshop's native non-destructive layers and dialogs already excel.
