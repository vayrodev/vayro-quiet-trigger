# Quiet Trigger by VAYRO

**A keyboard-first command palette for Adobe Photoshop with Persian and English commands, layer targeting, and a Windows companion.**

[نسخه فارسی (Persian README)](docs/README.fa.md) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [License (Apache-2.0)](LICENSE)

> **RC7 Source Preview Notice**
>
> RC7 is a source preview for developers. The Windows palette and automated checks have been exercised in isolation. Photoshop 26.8.1 was detected, but the development plugin failed to load in the tested session. End-to-end editing, Undo, live Persian keyboard input and the Windows installer lifecycle still require verification. No installer is attached to this release.

---

## Practical Example: Targeting Duplicate Layer Names

Suppose a Photoshop document contains two layers named **Logo** in different groups:

```text
Brand
  ├─ Header / Logo   (82% opacity)
  └─ Footer / Logo   (64% opacity)
```

Typing:

```text
@logo opacity 35
```

lists both matching paths (`Brand / Header / Logo` and `Brand / Footer / Logo`) and blocks ambiguous execution until you explicitly select **Brand / Footer / Logo** (or press `Tab` to pin the target) before pressing `Enter`. This is the intended single-step workflow; real Photoshop Undo validation is still pending live host verification.

For layers actually named **لوگو** in Persian, the equivalent typed query is:

```text
@لوگو شفافیت ۳۵
```

---

## Offscreen WPF Previews (Synthetic Data)

*The images below are offscreen renders of the unchanged RC7 Resident C# WPF palette using synthetic data — they are not live screenshots from Adobe Photoshop.*

| Default Dark Palette (WPF Offscreen Preview) | Duplicate Layer Path Selection (WPF Offscreen Preview) |
| :---: | :---: |
| ![Quiet Trigger Resident WPF palette — dark default offscreen preview](docs/screenshots/rc7-wpf-preview-dark.png) | ![Quiet Trigger Resident WPF palette — duplicate layer paths offscreen preview](docs/screenshots/rc7-wpf-preview-duplicate-paths.png) |

---

## Verified Syntax & Hotkeys

| Input / Shortcut | Behavior |
| :--- | :--- |
| `opacity 35` / `op 35%` / `شفافیت ۳۵٪` | Set layer opacity (`0–100%`; supports English, Persian, and Arabic digits) |
| `fill 70` / `فیل ۷۰` | Set layer fill opacity (`0–100%`) |
| `blur 2.5` / `gb 2.5px` / `تاری ۲٫۵` / `بلور ٢٫٥` | Gaussian Blur (`0.1–250 px`) |
| `feather 5` | Feather active selection (`0.2–250 px`; active selection only, rejects `@layer`) |
| `@"Logo 35" rename "Brand 01"` | Targeted layer rename with quoted layer names |
| `@layer` / `#doc` | Search layers (`@`) or open documents (`#`); press `Tab` to pin a layer target |
| `Ctrl + Alt + Space` | Default global hotkey for the Windows floating palette (configurable: `Ctrl+Shift+Space`, `Ctrl+Space`) |
| `Ctrl + Shift + R` | Optional Repeat Last Successful Command shortcut (disabled by default; also supports `Ctrl+Alt+R`) |
| `↑` / `↓`, `Enter`, `Esc`, `Tab` | Navigate results, execute, dismiss/clear, or pin target |

Invalid or out-of-range inputs (`opacity 120`, `opacity -1`, `blur 0`, `blur 2..5`, `fill 20px`, `@"Main Logo`, `@logo feather 5`, `شفافیت ۱۰۱`) are rejected before command dispatch.

---

## Project Layout

```text
photoshop-plugin/        Adobe Photoshop UXP plugin (manifest v5, UI, search, parser, executor, dev-tests)
companion/
  bridge/                Local loopback Node.js WebSocket/HTTP bridge (127.0.0.1 only)
  tray/                  Native Windows C# tray helper (QuietTriggerHelper.cs) & Resident WPF palette (ResidentPalette.cs)
  windows-helper/        Reversible PowerShell WPF fallback palette (quiet-trigger-palette.ps1)
installer/               Inno Setup 6 script (quiet-trigger.iss) & UXP install/uninstall helper scripts
scripts/                 Clean build (build-ccx.js, build-resident.ps1, build-helper.ps1) & security scan scripts
tests/                   Automated unit & integration tests + synthetic fixtures
docs/                    English & Persian documentation, Theme Studio guide, user guide
assets/                  VAYRO & Quiet Trigger redistributable icons and brand artwork
```

---

## Local Build & Test Commands

### Prerequisites
- **Node.js 22+** (for running tests, packaging `.ccx`, and running the local bridge)
- **Windows 10/11 x64 + .NET Framework 4.x (`csc.exe`)** (only needed to compile `QuietTriggerHelper.exe` and `QuietTriggerResident.exe`)
- **Inno Setup 6** (optional; only needed to compile a local Windows installer)
- **Adobe Photoshop 24.0+ / UXP Developer Tool** (for local UXP plugin loading)

### Run Tests & Build Locally

```bash
# Run the automated Node unit & integration suite (86 tests)
npm test

# Package the production Photoshop UXP .ccx into build-verify/ (excludes src/dev-tests/)
node scripts/build/build-ccx.js --out-dir build-verify

# Package the development DEVTEST .ccx (includes src/dev-tests/)
node scripts/build/build-ccx.js --out-dir build-verify --dev-test
```

On Windows PowerShell (optional native companion compilation):

```powershell
# Build Resident C# WPF palette and Windows Tray Helper locally
powershell -ExecutionPolicy Bypass -File scripts\build\build-resident.ps1
powershell -ExecutionPolicy Bypass -File scripts\build\build-helper.ps1
```

---

## Current Verification Status & Known Limitations

- **Automated Node Suite**: `86/86` passing in isolation (`82` baseline + `4` RC6 safety/profile tests covering 28 synthetic fixture rows), plus dynamic boundary verification confirming zero downstream dispatches on `R01–R08`.
- **Settings Quick Guide Handler**: `8/8` passing in an isolated DOM/handler fixture (verifying close, `Enter`/`Space` keyboard activation, repeat activation, reload persistence, and storage-failure rollback). Not yet verified inside a live Photoshop UXP panel.
- **Resident WPF UI Handlers**: `7/7` passing in isolated WPF event-handler tests.
- **Windows Resident Soak (Component-Only)**: A 90-minute soak (`30m active + 60m idle`) of the unchanged RC5 `QuietTriggerResident.exe` and isolated bridge is currently in progress (active 30-minute window completed; idle window in progress; single stable PID). This trace applies only to those Windows components and does not certify UXP or the installer.
- **Pending Verification (Not Yet Completed)**:
  - Live Adobe Photoshop UXP host execution (`QT-RUN` report, real two-Logo single-step Undo).
  - Live Windows Persian OS/IME typing inside the running palette and UXP panel.
  - Clean isolated VM verification of Windows installer install, upgrade, and uninstall lifecycle.
  - Adobe Photoshop `24.x` compatibility testing.
  - Windows Authenticode code signing (no signing certificate is provisioned for this preview).

For the previous stable binary release, see [v2.1.0](https://github.com/vayrodev/vayro-quiet-trigger/releases/tag/v2.1.0).

---

## License & Trademarks

Original source code is licensed under the **Apache License, Version 2.0** (see [LICENSE](LICENSE), [NOTICE](NOTICE), and [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt)). Brand names and artwork are governed by [TRADEMARKS.md](TRADEMARKS.md).
