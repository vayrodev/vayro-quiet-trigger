<div dir="rtl">

# Quiet Trigger by VAYRO

**یک پالت فرمان کیبورد-محور برای ادوبی فتوشاپ با پشتیبانی از فرمان‌های فارسی و انگلیسی، هدف‌گیری لایه‌ها و همراه ویندوزی.**

[وب‌سایت رسمی](https://vayrodev.github.io/vayro-quiet-trigger/fa/) · [English README](../README.md) · [تغییرات (Changelog)](../CHANGELOG.md) · [مشارکت (Contributing)](../CONTRIBUTING.md) · [امنیت (Security)](../SECURITY.md) · [مجوز Apache-2.0](../LICENSE)

> **اطلاعیه پیش‌نمایش عمومی (`v3.0.0-rc.7`)**
>
> نسخه `v3.0.0-rc.7` یک **پیش‌انتشار عمومی (Prerelease)** است. تست‌های خودکار Node (`86/86`)، تست‌های ایزوله هندلر راهنمای تنظیمات (`8/8`)، تست‌های ایزوله WPF (`7/7`) و پایپ‌لاین GitHub Actions + Gitleaks همگی موفق هستند؛ با این حال **اجرای زنده در میزبان فتوشاپ، Undo واقعی، تایپ زنده فارسی OS/IME، تکمیل تست پایداری ۹۰ دقیقه‌ای، آزمون چرخه نصاب در VM ایزوله، سازگاری Photoshop 24.x و امضای دیجیتال Authenticode هنوز تکمیل نشده‌اند**. برای استفاده روزمره پایدار، نسخه [v2.1.0](https://github.com/vayrodev/vayro-quiet-trigger/releases/tag/v2.1.0) پیشنهاد می‌شود.

---

## دانلود و نصب

| کانال انتشار | بسته | لینک دانلود مستقیم | SHA-256 |
| :--- | :--- | :--- | :--- |
| **پایدار (پیشنهادی)** | نصاب کامل ویندوز (`v2.1.0`) | [VAYRO-Quiet-Trigger-Setup-2.1.0-x64.exe](https://github.com/vayrodev/vayro-quiet-trigger/releases/download/v2.1.0/VAYRO-Quiet-Trigger-Setup-2.1.0-x64.exe) | `13482bc15f36611461b6d7f136c50d6673bc8752f42470f77b41b0931c51b555` |
| **پایدار (پیشنهادی)** | پلاگین فتوشاپ (`v2.1.0`) | [VAYRO-Quiet-Trigger-Photoshop-2.1.0.ccx](https://github.com/vayrodev/vayro-quiet-trigger/releases/download/v2.1.0/VAYRO-Quiet-Trigger-Photoshop-2.1.0.ccx) | `1dc64e38df5ada60cdf0b142e0c3f8cd9a4f56ed53845367b6251ef49043b60b` |
| **پیش‌نمایش عمومی** | نصاب کامل ویندوز (`v3.0.0-rc.7`) | [VAYRO-Quiet-Trigger-Setup-3.0.0-x64.exe](https://github.com/vayrodev/vayro-quiet-trigger/releases/download/v3.0.0-rc.7/VAYRO-Quiet-Trigger-Setup-3.0.0-x64.exe) | `06d378fe595904bbe4c4a420f7cff85b0c1eb5acacabf51069d39bea8fdb4977` |
| **پیش‌نمایش عمومی** | پلاگین فتوشاپ (`v3.0.0-rc.7`) | [VAYRO-Quiet-Trigger-Photoshop-3.0.0.ccx](https://github.com/vayrodev/vayro-quiet-trigger/releases/download/v3.0.0-rc.7/VAYRO-Quiet-Trigger-Photoshop-3.0.0.ccx) | `a2db452a1a7eae60096064bf570c1621e01a1e48e83493001bebfe835d7c5da5` |
| **پیش‌نمایش عمومی** | فایل چک‌سام (`v3.0.0-rc.7`) | [checksums.txt](https://github.com/vayrodev/vayro-quiet-trigger/releases/download/v3.0.0-rc.7/checksums.txt) | — |

### راهنمای نصب
1. **بررسی SHA-256 پیش از اجرا** در PowerShell ویندوز:
</div>

```powershell
Get-FileHash .\VAYRO-Quiet-Trigger-Setup-3.0.0-x64.exe -Algorithm SHA256
```

<div dir="rtl">

2. **نصاب کامل ویندوز (`.exe`)**: پلاگین UXP فتوشاپ (از طریق Adobe UPIA)، پالت شناور C# WPF (`Ctrl+Alt+Space`)، همراه بی‌صدای System Tray و Node.js پرتابل را به‌صورت یکجا برای کاربر فعلی نصب می‌کند (بدون نیاز به Node.js سراسری یا AutoHotkey).
3. **پکیج فتوشاپ (`.ccx`)**: تنها پنل داخلی UXP را در فتوشاپ نصب می‌کند (بدون پالت شناور ویندوزی و میان‌بر سراسری).
4. **شفاف‌سازی امضای دیجیتال**: فایل‌های باینری فاقد گواهی تجاری Authenticode هستند؛ ممکن است Windows SmartScreen هشدار نمایش دهد. حتماً پیش از اجرا، هش SHA-256 را با `checksums.txt` تطبیق دهید.

---

## مثال کاربردی: هدف‌گیری لایه‌های هم‌نام

در سندی با دو لایه هم‌نام (`Brand / Header / Logo` و `Brand / Footer / Logo`)، جستجوی `@logo opacity 35` (یا برای لایه‌های فارسی `@لوگو شفافیت ۳۵`) هر دو مسیر را نمایش می‌دهد و تا زمان انتخاب صریح **Brand / Footer / Logo** (یا پین با `Tab`) از اجرای مبهم جلوگیری می‌کند. *(راستی‌آزمایی Undo واقعی در میزبان زنده فتوشاپ همچنان در انتظار انجام است.)*

---

## پیش‌نمایش‌های آف‌اسکرین پالت ویندوزی (داده‌های مصنوعی)

*تصاویر زیر رندر آف‌اسکرین از پالت C# WPF نسخه RC7 با داده‌های مصنوعی هستند و اسکرین‌شات زنده از داخل فتوشاپ نیستند.*

| پالت پیش‌فرض تیره (پیش‌نمایش آف‌اسکرین WPF) | انتخاب مسیر لایه‌های هم‌نام (پیش‌نمایش آف‌اسکرین WPF) |
| :---: | :---: |
| ![پیش‌نمایش تیره پالت ویندوزی](screenshots/rc7-wpf-preview-dark.png) | ![پیش‌نمایش انتخاب مسیر لایه‌های هم‌نام](screenshots/rc7-wpf-preview-duplicate-paths.png) |

---

## دستورهای تاییدشده و میان‌برها

| دستور / میان‌بر | عملکرد |
| :--- | :--- |
| `opacity 35` / `op 35%` / `شفافیت ۳۵٪` | تنظیم شفافیت لایه (`0–100%` با ارقام انگلیسی، فارسی و عربی) |
| `fill 70` / `فیل ۷۰` | تنظیم Fill Opacity لایه (`0–100%`) |
| `blur 2.5` / `gb 2.5px` / `تاری ۲٫۵` / `بلور ٢٫٥` | فیلتر Gaussian Blur (`0.1–250 px`) |
| `feather 5` | محوکردن لبه انتخاب فعال (`0.2–250 px`؛ فقط روی Selection فعال) |
| `@"Logo 35" rename "Brand 01"` | تغییر نام هدفمند لایه با نام‌های داخل گیومه |
| `@layer` / `#doc` | جستجوی لایه (`@`) یا سند (`#`)؛ کلید `Tab` برای پین هدف |
| `Ctrl + Alt + Space` | میان‌بر سراسری بازکردن پالت ویندوزی |
| `Ctrl + Shift + R` | میان‌بر اختیاری تکرار آخرین فرمان موفق |

---

## محدودیت‌های شناخته‌شده

- اجرای زنده در فتوشاپ `26.8.1` (`QT-RUN` و Undo واقعی)، تایپ زنده فارسی OS/IME و سازگاری `Photoshop 24.x` هنوز تایید نشده‌اند.
- چرخه نصب/ارتقا/حذف نصاب در VM ایزوله و استخراج مستقل payload هنوز انجام نشده است.
- تست پایداری ۹۰ دقیقه‌ای ویندوز در دقیقه ۷۲.۸ متوقف شد و تکمیل نشده است.
- فایل‌های باینری **بدون امضای دیجیتال (Unsigned)** منتشر شده‌اند.

</div>
