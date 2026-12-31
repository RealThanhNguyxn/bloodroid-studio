# <img src="../../web/mark.svg" width="32" alt=""> Bloodroid Studio

<div dir="rtl">

**العربية** · [English][en] · **[جميع اللغات الـ21][languages]**

تُعدّ Bloodroid Studio بيئة تطوير متكاملة لتطبيقات Android تعمل على سطح المكتب. تعمل واجهة Electron في بيئة معزولة وتتصل بواجهة خلفية أصلية مكتوبة بلغة Blood.

يمكنك تحرير ملفات Java وKotlin وXML والبحث في التغييرات التي لم تحفظها بعد، ومراجعة رسائل التشخيص ومعاينة التخطيطات دون اتصال بالإنترنت، حتى في غياب Android SDK.

## تنزيل الإصدار 0.2.0

| المنصة | التنزيل | التثبيت |
| --- | --- | --- |
| Ubuntu 24.04 · amd64 | [`bloodroid-studio_0.2.0_amd64.deb`][ubuntu]<br>95.4 MiB | افتح الحزمة في [App Center][install]. يثبّت Ubuntu الأدوات اللازمة لبناء مشروع Java المبدئي دون اتصال بالإنترنت. |
| macOS 13+ · Apple Silicon | [`Bloodroid-Studio-0.2.0-arm64.tar.xz`][mac-arm]<br>79.9 MiB | فكّ ضغط الأرشيف واسحب **Bloodroid Studio.app** إلى مجلد Applications. |
| macOS 13+ · Intel | [`Bloodroid-Studio-0.2.0-x64.tar.xz`][mac-intel]<br>88.6 MiB | فكّ ضغط الأرشيف واسحب **Bloodroid Studio.app** إلى مجلد Applications. |
| Windows · x64 · نسخة محمولة | [`Bloodroid-Studio-0.2.0-windows-x64.7z`][windows]<br>97.7 MiB | استخرج محتويات الأرشيف كاملة إلى مسار محلي قصير يقتصر على محارف ASCII مثل `C:\Bloodroid`. استخدم محارف ASCII فقط في مسارات المشاريع أيضًا. شغّل `Bloodroid Studio.exe`. |

[SHA256SUMS][checksums] · [الشيفرة المصدرية (ZIP)][source]

حدّث نسخة المعاينة العامة 0.2.0 يدويًا عبر [GitHub Releases][releases]. لا تشمل هذه النسخة [إعادة استخدام مراحل البناء في BloodForge (#5)][pr5] أو [عرض شاشة الجهاز مباشرةً وتحسينات النشر (#6)][pr6] أو [تحسينات المساعدة الذكية في المحرّر والمعاينات والطرفية وGit (#7)][pr7]. من المخطط إدراج هذه التغييرات في الإصدار التالي بشرط اجتياز الاختبارات ودمج الشيفرة.

**إصدارات المعاينة.** تحمل [تطبيقات macOS][mac] توقيعًا محليًا (ad hoc) ولم تحصل على توثيق Apple. قد يمنع Gatekeeper تشغيلها. إصدار Windows غير موقّع ولم يُختبر إلا باستخدام Wine. لا تفتح إلا الإصدارات التي تثق بها.

![تحرير تخطيط تطبيق Orbit بصيغة XML وإلى جانبه معاينة مباشرة للتخطيط][workspace]

## اختبارات الأداء

فتحنا تطبيق Orbit، وهو تطبيق صغير بلغة Java، في كلّ من Bloodroid Studio 0.2.0 وAndroid Studio Rabbit 3 (2026.2.3 Patch 1) على الجهاز الافتراضي نفسه بنظام Ubuntu 24.04 x64. شغّلنا كل بيئة على حدة. تعرض النتائج وسيط ثلاث تجارب لكل مقياس، باستثناء الحجم بعد فكّ الضغط الذي قسناه مرة واحدة.

<div dir="ltr">

| <span dir="rtl">المقياس</span> | Bloodroid Studio | Android Studio | الفرق مقارنةً بـ Android Studio |
| --- | ---: | ---: | ---: |
| <span dir="rtl">زمن جاهزية محرّر Java عند بدء التشغيل الدافئ</span> | 251.59 ms | 5,263.68 ms | −95.22% |
| <span dir="rtl">زمن جاهزية محرّر Java عند بدء التشغيل البارد</span> | 304.60 ms | 6,802.78 ms | −95.52% |
| <span dir="rtl">استهلاك الذاكرة في وضع الخمول (PSS)</span> | 252.15 MiB | 1,967.23 MiB | −87.18% |
| <span dir="rtl">استخدام المعالج (CPU) عند تحريك المؤشر (نسبة من نواة واحدة)</span> | 5.416% | 64.577% | −91.61% |
| <span dir="rtl">حجم بيئة التطوير وحدها بعد فكّ الضغط</span> | 279.49 MB | 3,748.08 MB | −92.54% |
| <span dir="rtl">بناء نظيف باستخدام Gradle</span> | 1,018.43 ms | 1,018.78 ms | −0.03% |

</div>

عند كل بدء تشغيل بارد، أعدنا ضبط ملف تعريف بيئة التطوير أو ذاكرة التخزين المؤقت الخاصة بها، مع إبقاء بيانات التخزين المؤقت لنظام التشغيل. لا يشمل الحجم بعد فكّ الضغط حزمة SDK أو Gradle أو المشروع.

**تقاربت أزمنة البناء باستخدام Gradle إلى حدّ كبير.** نفّذنا عملية البناء نفسها من خارج كل بيئة تطوير وهي مفتوحة، دون اتصال بالإنترنت ودون استخدام Android Gradle Plugin. تقتصر هذه النتائج على مشروع صغير واحد وقد تختلف مع التطبيقات الأكبر.

[المنهجية والنتائج][perf] · [البيانات الخام (JSON)][data] · [التحقق والقيود][verification]

## تشغيل تطبيقك الأول

1. اختر **New project** لإنشاء تطبيق للعدّ التنازلي بلغة Java أو Kotlin في مجلد فارغ، أو **Open project** للعمل في مجلد موجود.
2. افتح **Manage tools** أو **Studio setup**. اختر **Java & XML** أو **Kotlin & XML** وراجع قائمة الأدوات الناقصة وشروط حزمة SDK. تُستخدم أداة ADB للاتصال بالأجهزة. ويتطلب البناء أيضًا [JDK وAndroid SDK][setup].
3. عدّل ملف `app/src/main/res/layout/activity_main.xml`. تعطيك [المعاينة][preview] فكرة تقريبية عن شكل التخطيط على Android. تحقّق من النتيجة على جهاز.
4. اختر **Build**. لا تمنح ثقتك لأي مشروع قبل مراجعته، فبإمكان سكربتات البناء تنفيذ أوامر بصلاحياتك. ستجد ملف APK الموقّع المخصّص لتصحيح الأخطاء في المجلد <span dir="ltr">`app/build/outputs/apk/debug/`</span>.
5. فعّل تصحيح الأخطاء عبر USB واسمح بالاتصال بكمبيوتر موثوق، أو شغّل جهازًا افتراضيًا. حدّد الجهاز المستهدف واختر **Run**. استخدم **Logcat** لعرض السجلات أو **Debug** لوضع نقاط توقّف في شيفرة Java.

[اختصارات المحرّر][editor] · [إعداد اتصال USB][usb] · [الأجهزة وتصحيح الأخطاء][devices]

## المشاريع المدعومة

- **البناء المباشر** يعتمد على [أداة البناء Blood][build] للمشاريع التي ينشئها Studio بوحدة واحدة وسكربتات قياسية. تدعم الأداة ملفات JAR المحلية التي تحتوي على ملفات الأصناف و[مجموعة محددة من تبعيات Maven Central][deps].
- تُعطى الأولوية لـ **Gradle** إذا كان المشروع يتضمن Gradle Wrapper. للبناء المخصّص من دونه، ثبّت **Gradle compatibility**. ينفّذ Studio الأمر <span dir="ltr">`:app:assembleDebug`</span> ويتوقّع ملف APK القياسي لتصحيح الأخطاء. قد تحتاج إلى مسار بناء منفصل باستخدام Gradle إذا استخدمت وحدات أخرى أو نكهات مختلفة للتطبيق أو غيّرت أسماء ملفات الإخراج.

## بناء Studio واختباره

على Linux x86-64، ثبّت Git و<span dir="ltr">Node.js 22.12+</span> وnpm وClang وLLVM 18 وGNU coreutils وawk وأداة ربط وأدوات البناء القياسية. استخدم بيئة سطح مكتب رسومية تتوفر فيها مكتبات Electron وتدعم عزل Chromium. تجلب عملية البناء [الإصدار المحدّد من سلسلة أدوات Blood][blood] ما لم يُشِر `BLOOD_ROOT` إلى نسخة محلية من ذلك الإصدار.

<div dir="ltr">

```sh
npm ci
npm run build:native
npm start
```

</div>

بعد إغلاق Studio، شغّل الاختبارات من المجلد الجذر للمستودع.

<div dir="ltr">

```sh
npm test
npm run test:desktop
```

</div>

[متطلبات الاختبار][tests] · [بنية تطبيق سطح المكتب وتحزيمه][desktop] · [الموجّه الأصلي][router]

</div>

[en]: ../../README.md
[languages]: ../languages.md
[install]: ../installer.md
[mac]: ../../packaging/macos/README.md
[workspace]: ../workspace.png
[perf]: ../../perf/README.md
[data]: ../../perf/orbit.json
[verification]: ../verification.md
[setup]: ../setup.md
[preview]: ../preview.md
[editor]: ../editor.md
[usb]: ../devices.md#connect-a-phone-over-usb
[devices]: ../devices.md
[build]: ../android-build.md
[deps]: ../dependencies.md
[blood]: https://github.com/jkindrix/blood/tree/3ceccbd2d0a57d43bf6d45a197fdc90d553eddf2
[tests]: ../../tests/README.md
[desktop]: ../electron.md
[router]: ../../native/router.blood
[ubuntu]: https://github.com/mohakchakraborty2004/bloodroid-studio/releases/download/v0.2.0/bloodroid-studio_0.2.0_amd64.deb
[mac-arm]: https://github.com/mohakchakraborty2004/bloodroid-studio/releases/download/v0.2.0/Bloodroid-Studio-0.2.0-arm64.tar.xz
[mac-intel]: https://github.com/mohakchakraborty2004/bloodroid-studio/releases/download/v0.2.0/Bloodroid-Studio-0.2.0-x64.tar.xz
[windows]: https://github.com/mohakchakraborty2004/bloodroid-studio/releases/download/v0.2.0/Bloodroid-Studio-0.2.0-windows-x64.7z
[checksums]: https://github.com/mohakchakraborty2004/bloodroid-studio/releases/download/v0.2.0/SHA256SUMS
[source]: https://github.com/mohakchakraborty2004/bloodroid-studio/archive/d2797401d1e6c0885ffd64c738a3eec31300a5ab.zip
[releases]: https://github.com/mohakchakraborty2004/bloodroid-studio/releases
[pr5]: https://github.com/mohakchakraborty2004/bloodroid-studio/pull/5
[pr6]: https://github.com/mohakchakraborty2004/bloodroid-studio/pull/6
[pr7]: https://github.com/mohakchakraborty2004/bloodroid-studio/pull/7
