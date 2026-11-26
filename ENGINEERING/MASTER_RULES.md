# QUIET TRIGGER — MASTER ENGINEERING RULES

**Repository**: `vayro-quiet-trigger` (`d:\Photoshop console (Plug-ins) by ME\vayro-quiet-trigger`)  
**Product**: Quiet Trigger by VAYRO  
**Governance Status**: ACTIVE — Mandatory for all engineering phases, contributors, and AI agents  
**Established Baseline Commit**: `fbab544419281d891b8226385a611e53f1662bbb` (`main`)

---

## 1. Canonical Workspace & Repository Scope Boundary

1. **Active Target Repository**: Perform all engineering work strictly inside `vayro-quiet-trigger/`.
2. **Protected Read-Only Sibling Directories**: Never modify, overwrite, move, or delete historical workspace backups or external audit snapshots in the parent workspace directory:
   - `vayro-quiet-trigger-v2.1.0-public-backup/`
   - `zau-photoshop-console/`
   - `zau-photoshop-console-backup-20261121/`
   - `zau-photoshop-console-v1.0.0-backup/`
   - `zau-photoshop-console-v2.0.0-backup/`
   - `PROJECT_AUDIT/` and `PROJECT_DEEP_AUDIT.zip`
3. **Immutable Historical Release Directory**: Do not overwrite released artifacts in `vayro-quiet-trigger/dist/` during local verification builds; always direct verification builds to a non-committed directory (e.g., `--out-dir build-verify`) unless explicitly authorized for an official release.

---

## 2. Core Product Principles

Every architectural decision, bug fix, refactor, and feature addition must uphold all nine product principles:

1. **Keyboard-first interaction** — Every workflow (invocation, search, filtering, confirmation, inline input, Theme Studio, and Settings) must be fast and 100% operable via keyboard without forcing mouse interaction or hijacking shortcuts in non-Photoshop applications.
2. **Offline-first functionality** — Core search, command execution, theming, settings, and companion IPC must work 100% locally with zero internet requirement.
3. **Minimal resource consumption** — Keep CPU, RAM, disk I/O, startup overhead, and installer footprint minimal; avoid background polling, redundant DOM/IPC churn, and unnecessary runtime bloat.
4. **Reliable Photoshop-native execution** — Respect Photoshop UXP modal scopes (`core.executeAsModal`), host state constraints, localized UI environments, and clean native dialog cancellation.
5. **Context-aware search and commands** — Surface accurate availability states, block reasons, actionable suggestions, and context-sensitive ranking across both the docked UXP panel and the floating companion palette.
6. **Professional, distinctive visual identity** — Preserve and refine the VAYRO Aurora Design System with crisp contrast across Dark, Light, and Auto host modes and UXP Yoga-safe layout rules.
7. **Backward-compatible user settings** — Preserve existing user Favorites, Recent Commands, Custom Themes, Hotkey preferences, Bridge pairing, and seamless ZAU Console → VAYRO Quiet Trigger upgrade paths.
8. **Predictable and transparent behavior** — Never fail silently; surface clear status feedback, explicit destructive-action confirmations, and honest documentation of host platform limits.
9. **No unnecessary complexity** — Favor zero-dependency standard APIs, single sources of truth for schemas and search logic, and focused modular code over over-engineered abstractions.

---

## 3. Mandatory Engineering Rules

1. **Inspect the actual implementation before modifying anything.** Read the real source files in `vayro-quiet-trigger/` completely before proposing or applying edits.
2. **Treat `PROJECT_AUDIT` findings as hypotheses until independently verified.** Confirm every claim against actual source lines, runtime behavior, or official specifications before acting on it.
3. **Preserve existing user changes and historical backups.** Check `git status` and `git diff` before every task; never discard uncommitted user work or alter backup folders.
4. **Never overwrite working features without justification.** Any behavioral change or removal requires documented engineering rationale in `ENGINEERING/DECISION_LOG.md` and explicit phase scope alignment.
5. **Use small, reversible changes.** Scope commits/patches tightly to one logical concern so any change can be reverted cleanly without collateral breakage.
6. **Never use destructive Git operations.** Commands such as `git reset --hard`, `git checkout --`, `git clean -fd`, `git push --force`, history rewriting, or branch deletion are strictly forbidden unless explicitly requested by the user.
7. **Request approval before creating branches, committing, pushing, publishing, installing dependencies, changing system settings, or executing potentially destructive commands.** Stop and obtain explicit user approval prior to any of these operations.
8. **Never invent Adobe UXP APIs, `batchPlay` descriptors, test results, or benchmark numbers.** Every API call, descriptor property, test outcome, and latency/size metric must be grounded in verified documentation or actual measured execution.
9. **Verify compatibility against official documentation and the actual minimum supported Photoshop version.** Validate host API availability against `photoshop-plugin/manifest.json` (`manifestVersion: 5`, `host.minVersion: "24.0.0"`, `apiVersion: 2`) and official Adobe UXP documentation; flag any version-specific or locale-specific behavior in `ENGINEERING/COMPATIBILITY_MATRIX.md`.
10. **Prefer documented Photoshop DOM APIs before `batchPlay` when practical.** Use `require('photoshop').app` DOM APIs first; fall back to `action.batchPlay` or `core.performMenuCommand` only where the DOM lacks coverage or non-destructive descriptor options are required.
11. **Preserve `executeAsModal` requirements.** Every operation that mutates Photoshop document, layer, selection, tool, or menu state must run inside `require('photoshop').core.executeAsModal(fn, { commandName, interactive })`.
12. **Do not introduce cloud services, telemetry, or AI dependencies without explicit approval.** Zero outbound analytics, crash reporters, remote fonts/CDNs, or external AI SDKs may be added without explicit user authorization.
13. **Never expose credentials or user document contents.** Never log, commit, transmit, or embed `bridgeToken`, `bridge-session.json`, `zau-console-state.json`, personal paths, or user artwork/layer contents in diagnostics, themes, or test fixtures.
14. **Maintain existing plugin IDs, settings compatibility, and branding unless explicitly authorized.** The following identifiers are compatibility-locked:
    - UXP Plugin ID: `com.zau.photoshop.console` (`photoshop-plugin/manifest.json`)
    - UXP Panel ID: `zauConsolePanel` (`photoshop-plugin/manifest.json`)
    - UXP State File: `zau-console-state.json` (and `localStorage` key `zau_console_state_v1`)
    - Companion User Data Path: `%LOCALAPPDATA%\VAYRO\Quiet Trigger\` (with non-destructive migration from `%LOCALAPPDATA%\ZAU-Console\`)
    - Loopback Bridge Endpoint: `127.0.0.1:47821` (`ws://localhost:47821`)
    - Brand Identity: **Quiet Trigger** by **VAYRO** (*"Less searching. More creating."*)
15. **Preserve accessibility and keyboard usability.** All interactive controls across UXP, WPF, and web surfaces must support keyboard navigation (`Tab`, `ArrowUp`/`ArrowDown`, `Enter`, `Space`, `Escape`), visible `:focus-visible` indicators, proper ARIA semantics, and readable contrast across Dark and Light modes.
16. **Investigate security, performance, and regression implications of every substantial change.** Evaluate loopback IPC attack surface, memory/process bounds, startup/keypress latency, UXP Yoga CSS compatibility (no CSS Grid, no `inset` shorthand, no `<input type="color">`), and upgrade/uninstall safety before finalizing any change.
17. **Do not silently modify the scope of a development phase.** Deliver exactly what is agreed for the active phase; log newly discovered out-of-scope items in `ENGINEERING/DEVELOPMENT_ROADMAP.md` or `ENGINEERING/CURRENT_STATE.md` rather than expanding scope mid-phase.
18. **Stop at the end of each phase and report results.** Never chain into the next development phase automatically; present the complete phase report and wait for explicit `GO` authorization from the user.

---

## 4. Mandatory Engineering Workflow (Per Task / Phase)

Every future development task must execute these ten steps in order:

1. **Read `ENGINEERING/MASTER_RULES.md`** — Re-confirm all constraints, protected identifiers, and approval gates.
2. **Inspect repository state** — Check `git status`, active branch/commit, and read all target source files in `vayro-quiet-trigger/`.
3. **Verify assumptions** — Independently confirm root causes, schemas, and cross-process interactions (`UXP` ↔ `Bridge` ↔ `Tray` ↔ `WPF` ↔ `Installer`) before writing code.
4. **Research official technical sources** — Cross-check Adobe UXP / Photoshop API v2 docs, Microsoft Win32/.NET docs, RFC 6455, and OWASP standards as applicable.
5. **Establish acceptance criteria** — Define concrete, testable pass/fail criteria and regression boundaries before modifying files.
6. **Implement focused changes** — Apply minimal, clean, reversible edits adhering to codebase conventions and Apache-2.0 SPDX headers.
7. **Add meaningful regression tests** — Write deterministic automated tests asserting actual state/property values (avoiding superficial mocks or existence-only assertions).
8. **Execute approved checks** — Run approved unit/integration tests, syntax checks, secret scans, and build verifications.
9. **Review the resulting diff** — Inspect `git diff` and `git status` line-by-line for unintended edits, leaked secrets, or scope creep.
10. **Update engineering documentation** — Synchronize `CURRENT_STATE.md`, `DEVELOPMENT_ROADMAP.md`, `DECISION_LOG.md`, `COMPATIBILITY_MATRIX.md`, `PERFORMANCE_BASELINE.json`, `FEATURE_REGISTRY.json`, and `REGRESSION_CHECKLIST.md` as affected.

---

## 5. Mandatory Epistemic Classification Taxonomy

Every finding, test outcome, compatibility claim, and performance metric must carry one of these five classifications:

- **`VERIFIED`** — Directly confirmed in this repository via source code inspection, executed test/command output, cryptographic hash check, or cited official specification.
- **`INFERRED`** — Logically deduced from verified code structure or historical project logs without direct live runtime measurement in the current session.
- **`UNVERIFIED`** — Plausible claim or historical statement not yet independently confirmed against live host execution or upstream documentation.
- **`BLOCKED`** — Cannot be executed or verified due to an external prerequisite, missing credential/certificate, platform constraint, or pending user approval.
- **`NOT EXECUTED`** — Intentionally not run in the current phase (e.g., interactive Photoshop GUI/GPU test, installer mutation, or benchmark awaiting phase approval).

---

## 6. Mandatory Phase Completion Report Format

At the conclusion of every phase, stop and deliver a structured report containing all eight sections:

1. **Summary of changes** — Concise overview of what was accomplished and what behavior (if any) changed.
2. **Modified files** — Complete list of created, modified, or deleted files with clickable links.
3. **Evidence and research URLs** — Exact source locations (`file:line`), empirical outputs, and official documentation URLs consulted.
4. **Test commands and actual results** — Exact commands run, exit codes, pass/fail counts, durations, and explicit `NOT EXECUTED` disclosures where applicable.
5. **Before/after comparison** — Behavioral, structural, test-coverage, or metric comparison where applicable.
6. **Remaining risks** — Known open defects, platform caveats, or unverified assumptions with epistemic labels.
7. **Rollback instructions** — Exact non-destructive commands to revert the phase cleanly if needed.
8. **Explicit `GO` or `NO-GO` recommendation** — Clear engineering recommendation for proceeding to the next phase, followed by a hard stop awaiting user direction.
