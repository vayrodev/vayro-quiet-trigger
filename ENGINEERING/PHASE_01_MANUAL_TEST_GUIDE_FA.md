# راهنمای گام‌به‌گام تست دستی روی Adobe Photoshop 2025 (فاز 01-V / نهایی)

> **هدف این راهنما**: تأیید واقعی اصلاحات فاز 01 روی **Adobe Photoshop 2025 (نسخه 26.8)** بدون آسیب به فایل‌های واقعی شما، بدون تغییر در فایل‌های انتشار `dist/` و بدون تداخل با نسخه قدیمی `2.1.0` که هم‌اکنون در فتوشاپ نصب است.
>
> **شفافیت اجرایی**: محیط خط فرمان این دستیار امکان کنترل مستقیم پنجره گرافیکی فتوشاپ یا نصب خودکار Adobe UXP Developer Tool را ندارد؛ بنابراین اجرای ۶ گام کوتاه زیر توسط شما روی **اسناد یک‌بارمصرف** آخرین دروازه تأیید فاز 01 است.

## خلاصه چک‌لیست ۶ مرحله‌ای اولویت‌دار (حدود ۵ دقیقه)
- [ ] **گام ۱ (بارگذاری نسخه درست فاز 01)**: ابتدا بکاپ مرحله ۰ را بگیرید، سپس با روش پیشنهادی **Adobe UXP Developer Tool (روش A)** فایل `vayro-quiet-trigger\photoshop-plugin\manifest.json` را بارگذاری کنید (بدون حذف نسخه تولید بدون اجازه شما) و مطمئن شوید خطای آیکون (`PACK-001`) وجود ندارد.
- [ ] **گام ۲ (ساخت تم، ماندگاری و ری‌استارت — `BUG-001` / `DATA-003`)**: دو تم `A-B` و `A B` و تم `QT Phase 01 Verification` (`#FF3D3D` / `#FF8A32` / `0.90` / `24` / `Spacious`) را ذخیره کنید، ببینید هیچ‌کدام دیگری را پاک نمی‌کند، فتوشاپ را کامل ری‌استارت کنید و از حفظ دقیق مقادیر مطمئن شوید.
- [ ] **گام ۳ (ایمنی چرخش بوم دو سند — `DOM-001`)**: دو سند یک‌بارمصرف `Doc_A_DoNotFlip` (تب اول) و `Doc_B_Target` (تب فعال) بسازید، `Flip Canvas Horizontal/Vertical` بزنید و مطمئن شوید فقط `Doc_B_Target` می‌چرخد و `Ctrl+Z` درست عمل می‌کند.
- [ ] **گام ۴ (تشخیص و اجرای ماسک لایه — `CTX-001`)**: روی لایه پیکسلی بدون ماسک (باید مسدود باشد)، با ماسک (باید فعال و اجرا شود)، و روی Smart Object / Text / Group / قفل‌شده / چندلایه (همگی مسدود) دستور `Apply Layer Mask` را چک کنید.
- [ ] **گام ۵ (همگام‌سازی Bridge توسعه‌ای — `BUG-009`)**: `QuietTriggerHelper` نسخه قدیمی را از Tray ببندید، `bridge-server.js` داخل مخزن توسعه را اجرا کنید و انتقال Favorite و حذف تم سفارشی را بین پنل UXP و پالت شناور بررسی کنید.
- [ ] **گام ۶ (تست دود دستورات پایه)**: از پنل اصلی UXP دستورات `New Layer`، `Duplicate Layer`، `Rename Layer`، `Create/Apply Layer Mask`، `Select All/Deselect`، `Canvas Flip`، `Zoom`، جستجو و تم را روی سند یک‌بارمصرف تست کنید و سپس تنظیمات را از بکاپ بازیابی کنید.

---

## ۰. نکته بسیار مهم پیش از شروع (جلوگیری از تداخل نسخه قدیمی و فایل‌های شخصی)

بررسی سیستم نشان داد که در حال حاضر:
1. نسخه **قدیمی (تولید) `Quiet Trigger 2.1.0`** در فتوشاپ نصب و فعال (`Enabled`) است.
2. ابزار **Adobe UXP Developer Tool (UDT)** روی سیستم نصب نیست.
3. پوشه تنظیمات فعلی شما در دو مسیر زیر قرار دارد:
   - تنظیمات پلاگین فتوشاپ: `%APPDATA%\Adobe\UXP\PluginsStorage\PHSP\26\External\com.zau.photoshop.console\PluginData\`
   - تنظیمات برنامه همراه (Companion): `%LOCALAPPDATA%\VAYRO\Quiet Trigger\`

### گام امنیتی اول: بکاپ گرفتن از تنظیمات فعلی (بدون دست زدن به فایل‌های کاری)
یک پنجره **PowerShell** باز کنید و این دستور امن (فقط کپی‌برداری) را اجرا کنید تا نسخه پشتیبان تنظیمات شما در یک پوشه موقت ذخیره شود:

```powershell
$bk = Join-Path $env:TEMP "QT_Phase01V_SettingsBackup"
New-Item -ItemType Directory -Force -Path "$bk\PluginData", "$bk\CompanionData" | Out-Null
Copy-Item "$env:APPDATA\Adobe\UXP\PluginsStorage\PHSP\26\External\com.zau.photoshop.console\PluginData\*" "$bk\PluginData" -Force -ErrorAction SilentlyContinue
Copy-Item "$env:LOCALAPPDATA\VAYRO\Quiet Trigger\*" "$bk\CompanionData" -Force -ErrorAction SilentlyContinue
Write-Host "Backup saved safely to: $bk"
```

> **قانون طلایی**: در تمام مراحل زیر، **هیچ فایل واقعی یا پروژه شخصی خود را باز نکنید.** فقط دو سند جدید و خالی (یک‌بارمصرف) بسازید و پس از تست بدون ذخیره (`Don't Save`) ببندید.

---

## ۱. بارگذاری نسخه توسعه‌ای فاز 01 (به‌جای نسخه قدیمی 2.1.0) — مقایسه روش A و روش B و تست `PACK-001`

برای جلوگیری از تداخل با نسخه قدیمی `2.1.0` که هم‌اکنون در فتوشاپ نصب است، دو روش امن وجود دارد (هیچ‌کدام بدون تأیید شما به‌صورت خودکار انجام نشده‌اند):

| ویژگی | **روش A: ابزار رسمی Adobe UXP Developer Tool (پیشنهادی)** | **روش B: تست با فایل `.ccx` ایزوله (جایگزین در صورت نبود UDT)** |
|---|---|---|
| **امنیت نسبت به نسخه نصب‌شده** | بسیار بالا (نیازی به حذف نسخه تولید نیست؛ فایل `manifest.json` مستقیم بارگذاری می‌شود) | متوسط (نیاز به تأیید صریح شما برای جایگزینی موقت پلاگین نصب‌شده و بازگردانی پس از تست دارد) |
| **تست واقعی `PACK-001` (آیکون‌های بازشده)** | **بله — کامل** (مستقیماً `photoshop-plugin/assets/icons/` را بررسی می‌کند) | ناقص (فقط بسته `.ccx` را تست می‌کند نه حالت بازشده UDT) |
| **دیدن لاگ و خطاهای زنده UXP** | **بله — کامل** (کنسول DevTools و هشدارهای UDT) | محدود (فقط لاگ متنی) |
| **پیش‌نیاز** | نصب رایگان `UXP Developer Tool` از Creative Cloud Desktop | بدون نیاز به نصب ابزار جدید |

### روش A (پیشنهادی و امن‌ترین مسیر): با Adobe UXP Developer Tool
1. اپلیکیشن **Adobe Creative Cloud Desktop** را باز کنید، به بخش **Apps** بروید و **UXP Developer Tool** را نصب و باز کنید.
2. در فتوشاپ یا Creative Cloud مطمئن شوید نسخه تولید قدیمی موقتاً غیرفعال (**Disable**) است تا با نسخه توسعه‌ای تداخل نکند (**فعلاً آن را Uninstall نکنید**).
3. **Adobe Photoshop 2025** را باز کنید (`Edit → Preferences → Plugins` → تیک **Enable Developer Mode** را بزنید و یک بار فتوشاپ را ری‌استارت کنید).
4. در **Adobe UXP Developer Tool**:
   - روی **Add Plugin** کلیک کنید و دقیقاً این فایل را انتخاب کنید:
     `d:\Photoshop console (Plug-ins) by ME\vayro-quiet-trigger\photoshop-plugin\manifest.json`
   - روی **Load** کلیک کنید.

### روش B (جایگزین — فقط در صورت نبود دسترسی به Creative Cloud / UDT و با تأیید صریح شما)
> **هشدار**: این روش نسخه `com.zau.photoshop.console` نصب‌شده در فتوشاپ را موقتاً با نسخه تستی جایگزین می‌کند. **حتماً ابتدا گام ۰ (بکاپ تنظیمات) را اجرا کرده باشید.**
1. یک فایل `.ccx` تستی در پوشه موقت بسازید (بدون دست زدن به `dist/`):
   ```powershell
   cd "d:\Photoshop console (Plug-ins) by ME\vayro-quiet-trigger"
   node scripts/build/build-ccx.js --out-dir "$env:TEMP\QT_Phase01V2_TestCCX"
   ```
2. در صورت تأیید شخصی شما، فایل `$env:TEMP\QT_Phase01V2_TestCCX\VAYRO-Quiet-Trigger-Photoshop-2.1.0.ccx` را از طریق UPIA نصب کنید و پس از اتمام تست، نسخه تولید را از `dist\VAYRO-Quiet-Trigger-Photoshop-2.1.0.ccx` و تنظیمات را از بکاپ مرحله ۰ بازگردانید.

### چه چیزی را بررسی و گزارش کنید؟
- آیا پلاگین بدون خطای «آیکون پیدا نشد / missing asset» بارگذاری شد؟
- در منوی `Plugins → Quiet Trigger → Quiet Trigger` پنل باز می‌شود؟
- آیکون **VAYRO** در حالت تاریک (`Dark`) و حالت روشن (`Light` از `Edit → Preferences → Interface`) واضح و سالم نمایش داده می‌شود؟
- **خروجی مورد نیاز برای ارسال**: اسکرین‌شات از پنل **UXP Developer Tool** (بخش Logs / Warnings) و آیکون پلاگین در فتوشاپ.

---

## ۲. تست ماندگاری تم سفارشی پس از ری‌استارت کامل فتوشاپ — تست `BUG-001`

1. در فتوشاپ، پنل **Quiet Trigger** را باز کنید و روی دکمه **Theme Studio** (آیکون پالت رنگ) کلیک کنید.
2. روی گزینه **Custom** کلیک کنید و دقیقاً این مقادیر را وارد کنید:
   - **Primary Accent**: `#FF3D3D`
   - **Secondary Accent**: `#FF8A32`
   - **Opacity**: `0.90`
   - **Corner Radius**: `24`
   - **Density / Spacing**: `Spacious`
3. روی **Save Custom** کلیک کنید و نام آن را دقیقاً بگذارید:
   `QT Phase 01 Verification`
4. روی **Apply Theme** کلیک کنید.
5. به یک تم آماده دیگر (مثلاً **Arctic** یا **Aurora**) سوییچ کنید، سپس دوباره روی چیپ **`QT Phase 01 Verification`** کلیک کنید.
6. پنل Quiet Trigger را ببندید (`×`) و دوباره از `Plugins → Quiet Trigger` باز کنید.
7. **فتوشاپ را کامل ببندید و دوباره باز کنید** (سپس از UDT دوباره پلاگین را Load کنید).
8. پنل Quiet Trigger → **Theme Studio** را باز کنید و روی **`QT Phase 01 Verification`** کلیک کنید.

### رفتار مورد انتظار
- رنگ اصلی دقیقاً **`#FF3D3D`** و رنگ دوم **`#FF8A32`** باقی مانده باشد (به آبی پیش‌فرض `#4EA5FF` برنگشته باشد!).
- مقادیر **Opacity = 0.90**، **Radius = 24** و **Spacious** دقیقاً حفظ شده باشند و سایر تم‌های ذخیره‌شده خراب نشده باشند.
- **خروجی مورد نیاز برای ارسال**: اسکرین‌شات از Theme Studio پس از ری‌استارت فتوشاپ (که مقادیر `#FF3D3D` و `#FF8A32` و `24` و `Spacious` دیده شوند).

---

## ۳. تست چرخش بوم روی دو سند یک‌بارمصرف — تست `DOM-001`

1. در فتوشاپ با `File → New` دو سند جدید یک‌بارمصرف (`800×600` پیکسل) بسازید:
   - سند اول با نام دقیق: **`Doc_A_DoNotFlip`** — با براش یا ابزار متن، حرف نامتقارن **`R`** را در **سمت چپ** بوم بکشید.
   - سند دوم با نام دقیق: **`Doc_B_Target`** — حرف نامتقارن **`F`** را در **سمت چپ** بوم بکشید.
2. مطمئن شوید **هر دو تب باز هستند**، `Doc_A_DoNotFlip` تب اول است و هم‌اکنون **`Doc_B_Target` فعال (Active)** است.
3. در پنل Quiet Trigger عبارت `Flip Canvas Horizontal` را جستجو و اجرا کنید.
4. تب **`Doc_A_DoNotFlip`** را چک کنید.
5. دوباره به تب **`Doc_B_Target`** برگردید و **`Flip Canvas Vertical`** را اجرا کنید.
6. کلید **`Ctrl + Z`** را بزنید و بررسی کنید Undo درست عمل می‌کند.

### رفتار مورد انتظار
- فقط **`Doc_B_Target`** قرینه افقی و سپس عمودی شود.
- **`Doc_A_DoNotFlip`** به هیچ وجه تغییر نکند (`R` همچنان در سمت چپ و درست باشد).
- **خروجی مورد نیاز برای ارسال**: تأیید متنی + (در صورت امکان) اسکرین‌شات از هر دو سند بعد از اجرا.

---

## ۴. تست تشخیص ماسک لایه و دستور `Apply Layer Mask` در ۱۱ حالت — تست `CTX-001`

روی همان سند یک‌بارمصرف `Doc_B_Target`، حالت‌های زیر را تست کنید و هر بار در Quiet Trigger عبارت **`Apply Layer Mask`** را جستجو کنید:

| ردیف | وضعیت لایه انتخاب‌شده | وضعیت مورد انتظار برای `Apply Layer Mask` |
|---|---|---|
| ۱ | لایه پیکسلی **بدون ماسک** | **غیرفعال (Blocked)** با پیام نبود ماسک |
| ۲ | لایه پیکسلی **دارای ماسک لایه** (`Create Layer Mask` بزنید و با مشکی کمی روی آن بکشید) | **فعال (Allowed)** — پس از تأیید، ماسک روی لایه اعمال (Bake) شود |
| ۳ | لایه پیکسلی با **ماسک غیرفعال‌شده** (`Shift + Click` روی بندانگشتی ماسک تا ضربدر قرمز بیفتد) | بررسی کنید فعال یا مسدود می‌شود و نتیجه واقعی را گزارش دهید |
| ۴ | لایه پیکسلی با **ماسک Linked و Unlinked** (کلیک روی آیکون زنجیر بین لایه و ماسک) | در هر دو حالت **فعال (Allowed)** |
| ۵ | لایه پیکسلی که فقط **Vector Mask** دارد (نه Raster Mask) | **غیرفعال (Blocked)** |
| ۶ | **Smart Object** (حتی اگر ماسک داشته باشد) | **غیرفعال (Blocked)** |
| ۷ | **Text Layer** (حتی اگر ماسک داشته باشد) | **غیرفعال (Blocked)** |
| ۸ | **Group / Folder** (حتی اگر ماسک داشته باشد) | **غیرفعال (Blocked)** |
| ۹ | لایه **Background** (قفل پیش‌فرض) | **غیرفعال (Blocked)** |
| ۱۰ | لایه پیکسلی **قفل‌شده (Locked)** | **غیرفعال (Blocked)** |
| ۱۱ | انتخاب **۲ لایه هم‌زمان** (`Ctrl + Click` روی دو لایه) | **غیرفعال (Blocked)** |

- **خروجی مورد نیاز برای ارسال**: اعلام کنید در کدام ردیف‌ها (۱ تا ۱۱) دقیقاً مطابق جدول عمل کرد و اگر در هر ردیفی (به‌ویژه ردیف‌های ۱، ۲، ۳ و ۵) رفتار غیرمنتظره دیدید، پیام دقیق فتوشاپ/پلاگین را بفرستید.

---

## ۵. تست همگام‌سازی با Bridge توسعه‌ای فاز 01 — تست `BUG-009` و `BUG-007`

> **مهم**: ابتدا اگر آیکون `Quiet Trigger` در کنار ساعت ویندوز (System Tray) باز است، روی آن راست‌کلیک کرده و **Quit** بزنید تا Bridge نسخه قدیمی `2.1.0` بسته شود.

1. در یک پنجره PowerShell، **نسخه توسعه‌ای فاز 01 Bridge** را اجرا کنید:
   ```powershell
   cd "d:\Photoshop console (Plug-ins) by ME\vayro-quiet-trigger"
   .\installer\stage\runtime\node.exe .\companion\bridge\bridge-server.js
   ```
2. در پنل Quiet Trigger در فتوشاپ چک کنید نقطه وضعیت اتصال سبز (`Connected`) شود.
3. موارد زیر را تست کنید:
   - یک دستور را در پنل UXP ستاره‌دار (**Favorite**) کنید → پالت شناور توسعه‌ای را با این دستور باز کنید و ببینید ستاره منتقل شده است:
     ```powershell
     powershell -NoProfile -ExecutionPolicy Bypass -File "d:\Photoshop console (Plug-ins) by ME\vayro-quiet-trigger\companion\windows-helper\quiet-trigger-palette.ps1" -Once
     ```
   - یک تم سفارشی در پنل UXP بسازید و سپس **حذف (Delete)** کنید → بررسی کنید در Theme Studio پالت شناور هم حذف شده باشد.
   - پنل UXP را ببندید و دوباره باز کنید؛ مطمئن شوید اتصال برقرار می‌ماند و تنظیمات از بین نمی‌رود.
   - در پایان، پنجره PowerShell مربوط به `bridge-server.js` را با `Ctrl + C` ببندید.

> **توجه درباره محدودیت‌های موکول‌شده به فاز 03**: در فاز 01 هنوز اجرای دستورات مخرب (`Delete Layer`) و `Rename Layer` از طریق پالت شناور WPF (`BUG-002` / `BUG-003`) اصلاح **نشده** و قرار است در فاز 03 انجام شود؛ بنابراین در فاز 01 این دستورات را فقط از **پنل اصلی UXP در فتوشاپ** تست کنید.

---

## ۶. تست دود (Smoke Test) دستورات پایه روی سند یک‌بارمصرف

از **پنل اصلی UXP داخل فتوشاپ**، روی سند یک‌بارمصرف موارد زیر را اجرا و تیک بزنید:
- [ ] `New Layer` (ساخت لایه جدید)
- [ ] `Duplicate Layer` (کپی لایه)
- [ ] `Rename Layer` (تغییر نام لایه از پنل اصلی UXP)
- [ ] `Create Layer Mask` و سپس `Apply Layer Mask` (با تأیید پنجره Confirm — Confirm را غیرفعال نکنید)
- [ ] `Select All` و `Deselect`
- [ ] `Flip Canvas Horizontal` و `Flip Canvas Vertical`
- [ ] دستورات `Zoom` (مثلاً `Fit on Screen` / `Zoom In`)
- [ ] سوییچ تم، جستجوی انگلیسی و فارسی (مثلاً `بلور` یا `ماسک`)، و پین کردن Favorite

---

## ۷. بازگردانی تنظیمات اولیه شما پس از پایان تست (تمیزکاری امن)

پس از اتمام تست‌ها:
1. دو سند یک‌بارمصرف (`Doc_A_DoNotFlip` و `Doc_B_Target`) را **بدون ذخیره (`Don't Save`)** ببندید.
2. پلاگین توسعه‌ای را در UXP Developer Tool روی **Unload** بزنید (و اگر نسخه تولید `2.1.0` را موقتاً غیرفعال کرده بودید، دوباره فعال کنید).
3. برای بازگردانی دقیق تنظیمات شخصی قبلی خود از بکاپ مرحله ۰:
   ```powershell
   $bk = Join-Path $env:TEMP "QT_Phase01V_SettingsBackup"
   Copy-Item "$bk\PluginData\*" "$env:APPDATA\Adobe\UXP\PluginsStorage\PHSP\26\External\com.zau.photoshop.console\PluginData\" -Force -ErrorAction SilentlyContinue
   Copy-Item "$bk\CompanionData\*" "$env:LOCALAPPDATA\VAYRO\Quiet Trigger\" -Force -ErrorAction SilentlyContinue
   Write-Host "Original settings restored."
   ```

---

## ۸. اطلاعاتی که پس از انجام تست برگردانید

فقط کافی است نتیجه کوتاه موارد زیر را ارسال کنید:
1. نتیجه تست **`PACK-001`** (اسکرین‌شات یا متن هشدارهای UDT).
2. نتیجه تست **`BUG-001`** (آیا `#FF3D3D` / `#FF8A32` / `0.90` / `24` / `Spacious` بعد از ری‌استارت فتوشاپ حفظ شد؟).
3. نتیجه تست **`DOM-001`** (آیا `Doc_A_DoNotFlip` دست‌نخورده ماند و فقط `Doc_B_Target` چرخید؟).
4. نتیجه جدول ۱۱ حالت **`CTX-001`** (آیا همه ۱۱ حالت مطابق انتظار بودند یا موردی خطا داد؟).
5. نتیجه همگام‌سازی **`BUG-009`** و تست دود بخش ۶.
