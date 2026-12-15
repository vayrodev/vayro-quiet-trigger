# Quiet Trigger by VAYRO

[![CI & Security Validation](https://github.com/vayrodev/vayro-quiet-trigger/actions/workflows/ci.yml/badge.svg)](https://github.com/vayrodev/vayro-quiet-trigger/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![Stable Release](https://img.shields.io/badge/Stable-v2.1.0-brightgreen.svg)](https://github.com/vayrodev/vayro-quiet-trigger/releases/tag/v2.1.0)
[![Public Preview](https://img.shields.io/badge/Preview-v3.0.0--rc.7-orange.svg)](https://github.com/vayrodev/vayro-quiet-trigger/releases/tag/v3.0.0-rc.7)
[![Official Website](https://img.shields.io/badge/Website-vayrodev.github.io-6366f1.svg)](https://vayrodev.github.io/vayro-quiet-trigger/)

**A keyboard-first command palette for Adobe Photoshop with Persian and English commands, layer targeting, and a Windows companion.**

[Official Website](https://vayrodev.github.io/vayro-quiet-trigger/) · [نسخه فارسی (Persian README)](docs/README.fa.md) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [License (Apache-2.0)](LICENSE)

> **Public Preview Notice (`v3.0.0-rc.7`)**
>
> `v3.0.0-rc.7` is a **public preview prerelease**. Automated unit/integration tests (`86/86`), isolated Settings Quick Guide DOM checks (`8/8`), and isolated Resident WPF handler checks (`7/7`) pass, and GitHub Actions CI + Gitleaks are green. However, **live Adobe Photoshop host execution, real Undo, live Persian OS/IME typing, full 90-minute soak completion, isolated VM installer lifecycle testing, Photoshop 24.x compatibility, and Authenticode code signing remain incomplete**. For daily production work, use the stable [v2.1.0](https://github.com/vayrodev/vayro-quiet-trigger/releases/tag/v2.1.0) release.

---

## Downloads & Installation

| Channel | Package | Direct Download | SHA-256 |
| :--- | :--- | :--- | :--- |
| **Stable (Recommended)** | Windows Installer (`v2.1.0`) | [VAYRO-Quiet-Trigger-Setup-2.1.0-x64.exe](https://github.com/vayrodev/vayro-quiet-trigger/releases/download/v2.1.0/VAYRO-Quiet-Trigger-Setup-2.1.0-x64.exe) | `13482bc15f36611461b6d7f136c50d6673bc8752f42470f77b41b0931c51b555` |
| **Stable (Recommended)** | Photoshop UXP Plugin (`v2.1.0`) | [VAYRO-Quiet-Trigger-Photoshop-2.1.0.ccx](https://github.com/vayrodev/vayro-quiet-trigger/releases/download/v2.1.0/VAYRO-Quiet-Trigger-Photoshop-2.1.0.ccx) | `1dc64e38df5ada60cdf0b142e0c3f8cd9a4f56ed53845367b6251ef49043b60b` |
| **Public Preview** | Windows Installer (`v3.0.0-rc.7`) | [VAYRO-Quiet-Trigger-Setup-3.0.0-x64.exe](https://github.com/vayrodev/vayro-quiet-trigger/releases/download/v3.0.0-rc.7/VAYRO-Quiet-Trigger-Setup-3.0.0-x64.exe) | `06d378fe595904bbe4c4a420f7cff85b0c1eb5acacabf51069d39bea8fdb4977` |
| **Public Preview** | Photoshop UXP Plugin (`v3.0.0-rc.7`) | [VAYRO-Quiet-Trigger-Photoshop-3.0.0.ccx](https://github.com/vayrodev/vayro-quiet-trigger/releases/download/v3.0.0-rc.7/VAYRO-Quiet-Trigger-Photoshop-3.0.0.ccx) | `a2db452a1a7eae60096064bf570c1621e01a1e48e83493001bebfe835d7c5da5` |
| **Public Preview** | Checksums (`v3.0.0-rc.7`) | [checksums.txt](https://github.com/vayrodev/vayro-quiet-trigger/releases/download/v3.0.0-rc.7/checksums.txt) | — |

### Installation Steps
1. **Verify SHA-256 before running** (Windows PowerShell):
   ```powershell
   Get-FileHash .\VAYRO-Quiet-Trigger-Setup-3.0.0-x64.exe -Algorithm SHA256
   ```
2. **Complete Windows Setup (`.exe`)**: Installs the Photoshop UXP plugin via Adobe UPIA, the resident C# WPF floating palette (`Ctrl+Alt+Space`), the silent Windows tray helper, and a bundled portable Node.js runtime (per-user install, no global Node.js or AutoHotkey required).
3. **Photoshop-Only Package (`.ccx`)**: Double-click or install via Adobe Creative Cloud Desktop / Adobe UPIA to install only the docked UXP panel inside Photoshop (`Plugins -> Quiet Trigger -> Quiet Trigger`, without the floating Windows hotkey companion).
4. **Unsigned Binary Disclosure**: Neither `v2.1.0` nor `v3.0.0-rc.7` is signed with a commercial Authenticode certificate. Windows SmartScreen may display an "Unknown publisher" warning; always verify the SHA-256 hash against `checksums.txt`.

---

## Practical Example: Targeting Duplicate Layer Names

Suppose a Photoshop document contains two layers named **Logo** in different groups:

```text
Brand
  ├─ Header / Logo   (82% opacity)
  └─ Footer / Logo   (64% opacity)
```

Typing `@logo opacity 35` lists both matching paths (`Brand / Header / Logo` and `Brand / Footer / Logo`) and blocks ambiguous execution until you explicitly select **Brand / Footer / Logo** (or press `Tab` to pin the target) before pressing `Enter`. For layers actually named **لوگو** in Persian, use `@لوگو شفافیت ۳۵`. *(Intended single-step workflow; real Photoshop host Undo validation remains pending.)*

---

## Offscreen WPF Previews (Synthetic Data)

*The images below are offscreen renders of the RC7 Resident C# WPF palette using synthetic data — they are not live screenshots from Adobe Photoshop.*

| Default Dark Palette (WPF Offscreen Preview) | Duplicate Layer Path Selection (WPF Offscreen Preview) |
| :---: | :---: |
| ![Quiet Trigger Resident WPF palette — dark default offscreen preview](docs/screenshots/rc7-wpf-preview-dark.png) | ![Quiet Trigger Resident WPF palette — duplicate layer paths offscreen preview](docs/screenshots/rc7-wpf-preview-duplicate-paths.png) |

---

## Verified Syntax & Hotkeys

| Input / Shortcut | Behavior |
| :--- | :--- |
| `opacity 35` / `op 35%` / `شفافیت ۳۵٪` | Set layer opacity (`0–100%`; English, Persian, and Arabic digits) |
| `fill 70` / `فیل ۷۰` | Set layer fill opacity (`0–100%`) |
| `blur 2.5` / `gb 2.5px` / `تاری ۲٫۵` / `بلور ٢٫٥` | Gaussian Blur (`0.1–250 px`) |
| `feather 5` | Feather active selection (`0.2–250 px`; active selection only, rejects `@layer`) |
| `@"Logo 35" rename "Brand 01"` | Targeted layer rename with quoted layer names |
| `@layer` / `#doc` | Search layers (`@`) or open documents (`#`); press `Tab` to pin a layer target |
| `Ctrl + Alt + Space` | Default global hotkey for the Windows floating palette (configurable: `Ctrl+Shift+Space`, `Ctrl+Space`) |
| `Ctrl + Shift + R` | Optional Repeat Last Successful Command shortcut (disabled by default; also supports `Ctrl+Alt+R`) |
| `↑` / `↓`, `Enter`, `Esc`, `Tab` | Navigate results, execute, dismiss/clear, or pin target |

---

## Local Build & Test Commands

```bash
# Run the automated Node unit & integration suite (86 tests)
npm test

# Package the production Photoshop UXP .ccx into build-verify/ (excludes src/dev-tests/)
node scripts/build/build-ccx.js --out-dir build-verify
```

On Windows PowerShell (requires .NET Framework 4.x `csc.exe`):
```powershell
powershell -ExecutionPolicy Bypass -File scripts\build\build-resident.ps1
powershell -ExecutionPolicy Bypass -File scripts\build\build-helper.ps1
```

---

## Known Limitations

- **Live Photoshop Host & Undo**: Live execution of `v3.0.0-rc.7` inside Adobe Photoshop `26.8.1` (`QT-RUN` report, real single-step Undo) and `Photoshop 24.x` compatibility are not yet verified.
- **Live Persian OS/IME Typing**: Automated parser/Unicode checks pass, but live Windows Persian IME composition inside the running host has not been verified.
- **Installer Lifecycle & Payload Extraction**: Compiled cleanly with Inno Setup `6.7.3` from a verified 19-file staging boundary, but clean VM install/upgrade/uninstall and extracted payload verification remain pending.
- **Long-Run Soak**: The 90-minute component soak (`QuietTriggerResident.exe` + isolated bridge) reached 72.8 minutes before a host restart and has not been re-run to 90 minutes.
- **Code Signing**: All distributed binaries are currently **unsigned**.

---

## License & Trademarks

Original source code is licensed under the **Apache License, Version 2.0** (see [LICENSE](LICENSE), [NOTICE](NOTICE), and [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt)). Brand names and artwork are governed by [TRADEMARKS.md](TRADEMARKS.md).
