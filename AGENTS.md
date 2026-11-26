# Quiet Trigger by VAYRO — Workspace Engineering Rules

You are working on **Quiet Trigger by VAYRO** (`vayro-quiet-trigger`), a keyboard-first, offline-first, context-aware command palette for Adobe Photoshop (UXP Manifest v5, Photoshop API v2, Windows companion).

Before starting any task, read `ENGINEERING/MASTER_RULES.md` in full.

## Repository & Scope Guardrails

- Work strictly inside the canonical `vayro-quiet-trigger` repository (`d:\Photoshop console (Plug-ins) by ME\vayro-quiet-trigger`).
- Never modify or delete sibling backup folders (`vayro-quiet-trigger-v2.1.0-public-backup`, `zau-photoshop-console*`) or `PROJECT_AUDIT/`.
- Do not overwrite released artifacts in `dist/` during verification; output test packages to `build-verify/` unless explicitly authorized for release.

## Product Principles

- Keyboard-first interaction.
- Offline-first functionality.
- Minimal resource consumption.
- Reliable Photoshop-native execution.
- Context-aware search and commands.
- Professional, distinctive visual identity.
- Backward-compatible user settings.
- Predictable and transparent behavior.
- No unnecessary complexity.

## Mandatory Engineering Rules

1. Inspect the actual implementation before modifying anything.
2. Treat `PROJECT_AUDIT` findings as hypotheses until independently verified.
3. Preserve existing user changes and historical backups.
4. Never overwrite working features without justification.
5. Use small, reversible changes.
6. Never use destructive Git operations (`reset --hard`, `checkout --`, `clean -fd`, `push --force`, history rewrites).
7. Request approval before creating branches, committing, pushing, publishing, installing dependencies, changing system settings, or executing potentially destructive commands.
8. Never invent Adobe UXP APIs, `batchPlay` descriptors, test results, or benchmark numbers.
9. Verify compatibility against official documentation and the actual minimum supported Photoshop version (`24.0.0`, Manifest v5, API v2).
10. Prefer documented Photoshop DOM APIs before `batchPlay` when practical.
11. Preserve `executeAsModal` requirements (`require('photoshop').core.executeAsModal`).
12. Do not introduce cloud services, telemetry, or AI dependencies without explicit approval.
13. Never expose credentials (`bridgeToken`, `bridge-session.json`) or user document contents.
14. Maintain existing plugin IDs (`com.zau.photoshop.console`, panel `zauConsolePanel`), settings compatibility (`zau-console-state.json`, `%LOCALAPPDATA%\VAYRO\Quiet Trigger\`), and VAYRO / Quiet Trigger branding unless explicitly authorized.
15. Preserve accessibility and keyboard usability (`Enter`/`Space` activation, `:focus-visible`, ARIA, Dark/Light contrast, UXP Yoga-safe Flexbox with zero CSS Grid / `inset` / `<input type="color">`).
16. Investigate security, performance, and regression implications of every substantial change.
17. Do not silently modify the scope of a development phase.
18. Stop at the end of each phase and report results.

## Mandatory Per-Task Workflow & Reporting

For every development task:
1. Read `ENGINEERING/MASTER_RULES.md`.
2. Inspect repository state (`git status`, target files).
3. Verify assumptions against real code and cross-process boundaries.
4. Research official technical sources (Adobe UXP, Microsoft Win32/.NET, RFC 6455, OWASP).
5. Establish acceptance criteria.
6. Implement focused, reversible changes.
7. Add meaningful regression tests asserting concrete behavior/values.
8. Execute approved checks.
9. Review the resulting diff.
10. Update `ENGINEERING/` documentation (`CURRENT_STATE.md`, `DEVELOPMENT_ROADMAP.md`, `DECISION_LOG.md`, `COMPATIBILITY_MATRIX.md`, `PERFORMANCE_BASELINE.json`, `FEATURE_REGISTRY.json`, `REGRESSION_CHECKLIST.md`).

Classify all findings and results strictly as `VERIFIED`, `INFERRED`, `UNVERIFIED`, `BLOCKED`, or `NOT EXECUTED`.

Every phase report must include: Summary of changes, Modified files, Evidence and research URLs, Test commands and actual results, Before/after comparison (where applicable), Remaining risks, Rollback instructions, and an explicit `GO` or `NO-GO` recommendation — then STOP and await user approval.
