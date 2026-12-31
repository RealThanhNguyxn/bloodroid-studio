# <img src="../../web/mark.svg" width="32" alt=""> Bloodroid Studio

**Українська** · [English][en] · **[Усі мови (21)][languages]**

Bloodroid Studio — настільне середовище розробки застосунків для Android. Інтерфейс на Electron працює в пісочниці й взаємодіє з нативною частиною IDE, написаною на Blood.

Навіть без інтернету й Android SDK можна редагувати код на Java, Kotlin і XML, шукати текст у незбережених змінах, переглядати діагностичні повідомлення й бачити, як виглядатиме макет.

## Завантажити версію 0.2.0

| Платформа | Завантаження | Установлення |
| --- | --- | --- |
| Ubuntu 24.04 · amd64 | [`bloodroid-studio_0.2.0_amd64.deb`][ubuntu]<br>95.4 MiB | Відкрийте пакунок в [App Center][install]. Ubuntu встановить інструменти, щоб ви могли збирати початковий проєкт на Java без інтернету. |
| macOS 13+ · Apple Silicon | [`Bloodroid-Studio-0.2.0-arm64.tar.xz`][mac-arm]<br>79.9 MiB | Розпакуйте архів і перетягніть **Bloodroid Studio.app** до папки Applications. |
| macOS 13+ · Intel | [`Bloodroid-Studio-0.2.0-x64.tar.xz`][mac-intel]<br>88.6 MiB | Розпакуйте архів і перетягніть **Bloodroid Studio.app** до папки Applications. |
| Windows · x64 · Портативна версія | [`Bloodroid-Studio-0.2.0-windows-x64.7z`][windows]<br>97.7 MiB | Розпакуйте весь архів у локальну папку з коротким шляхом із символів ASCII, наприклад `C:\Bloodroid`. У шляхах до проєктів теж використовуйте лише символи ASCII. Запустіть `Bloodroid Studio.exe`. |

[SHA256SUMS][checksums] · [Вихідний код (ZIP)][source]

Оновлюйте публічну попередню версію 0.2.0 вручну через [GitHub Releases][releases]. До неї не входять [повторне використання етапів збірки BloodForge (#5)][pr5], [трансляція екрана пристрою наживо й удосконалення розгортання (#6)][pr6] та [покращення інтелектуальних підказок редактора, попереднього перегляду, термінала й Git (#7)][pr7]. Ці зміни заплановано на наступний випуск за умови успішного тестування та злиття.

**Попередні збірки.** [Застосунки для macOS][mac] мають підпис ad hoc без нотаризації Apple. Gatekeeper може заблокувати їх запуск. Збірку для Windows не підписано. Її перевіряли лише у Wine. Запускайте тільки ті збірки, яким довіряєте.

![Редагування XML-макета Orbit й попередній перегляд змін у реальному часі на сусідній панелі][workspace]

## Швидкодія

Ми по черзі запускали Bloodroid Studio 0.2.0 та Android Studio Rabbit 3 (2026.2.3 Patch 1) на одній віртуальній машині з Ubuntu 24.04 x64. Для тесту взяли Orbit, невеликий застосунок на Java. У таблиці подано медіани трьох вимірювань. Розмір після розпакування вимірювали один раз.

| Показник | Bloodroid Studio | Android Studio | Різниця з Android Studio |
| --- | ---: | ---: | ---: |
| Час до готовності редактора Java за теплого запуску | 251.59 ms | 5,263.68 ms | −95.22% |
| Час до готовності редактора Java за холодного запуску | 304.60 ms | 6,802.78 ms | −95.52% |
| Використання пам’яті під час простою (PSS) | 252.15 MiB | 1,967.23 MiB | −87.18% |
| Завантаження процесора під час переміщення курсора (% одного ядра) | 5.416% | 64.577% | −91.61% |
| Розмір самої IDE після розпакування | 279.49 MB | 3,748.08 MB | −92.54% |
| Збирання з нуля за допомогою Gradle | 1,018.43 ms | 1,018.78 ms | −0.03% |

Перед холодним запуском ми скидали профіль IDE або очищали її кеш, а кеші ОС залишалися прогрітими. Розмір не враховує SDK, Gradle і проєкт.

**Час збирання в Gradle був майже однаковим.** Для кожної IDE ми виконували те саме збирання поза IDE, без підключення до мережі й без Android Gradle Plugin. Під час збирання IDE залишалася відкритою. Цей невеликий тест не дає змоги передбачити швидкодію на більших проєктах.

[Методика й результати][perf] · [Первинні дані (JSON)][data] · [Перевірки й обмеження][verification]

## Запуск першого застосунку

1. Виберіть **New project**, щоб створити таймер на Java або Kotlin у порожній папці, або **Open project**, щоб працювати з наявною папкою проєкту.
2. Відкрийте **Manage tools** або **Studio setup**. Виберіть **Java & XML** або **Kotlin & XML**, перегляньте перелік відсутніх інструментів й ознайомтеся з умовами використання SDK. Для підключення пристроїв використовується ADB. Для збирання також потрібні [JDK і Android SDK][setup].
3. Відредагуйте `app/src/main/res/layout/activity_main.xml`. [Попередній перегляд][preview] лише приблизно відтворює вигляд інтерфейсу в Android. Перевірте результат на пристрої.
4. Натисніть **Build**. Довіряйте лише тим проєктам, які ви перевірили. Сценарії збирання можуть виконувати команди з вашими правами. Підписаний APK для налагодження з’явиться в `app/build/outputs/apk/debug/`.
5. Увімкніть налагодження через USB і дозвольте підключення з довіреного комп’ютера або запустіть віртуальний пристрій. Виберіть цільовий пристрій і натисніть **Run**. Для перегляду журналів відкрийте **Logcat**, а для роботи з точками зупину в коді Java — **Debug**.

[Сполучення клавіш у редакторі][editor] · [Налаштування USB][usb] · [Пристрої та налагодження][devices]

## Підтримувані проєкти

- **Пряме збирання** за допомогою [збирача на Blood][build] доступне для створених у Studio одномодульних проєктів зі стандартними сценаріями. Збирач підтримує локальні JAR-файли з класами й [окремі залежності з Maven Central][deps].
- **Gradle** має пріоритет, якщо в проєкті є Gradle Wrapper. Для нестандартного збирання без нього встановіть **Gradle compatibility**. Studio запускає `:app:assembleDebug` й очікує стандартний APK для налагодження. Для інших модулів, варіантів продукту (flavors) або перейменованих вихідних файлів може знадобитися окремий процес збирання в Gradle.

## Збирання й тестування Studio

У Linux x86-64 установіть Git, Node.js 22.12+, npm, Clang і LLVM версії 18, GNU coreutils, awk, компонувальник і стандартні інструменти збирання. Потрібне графічне середовище з бібліотеками Electron і підтримкою пісочниці Chromium. Під час збирання завантажується [зафіксована версія інструментів Blood][blood], якщо `BLOOD_ROOT` не вказує на локальну копію цієї версії.

```sh
npm ci
npm run build:native
npm start
```

Закрийте Studio й запустіть тести з кореневого каталогу репозиторію.

```sh
npm test
npm run test:desktop
```

[Вимоги для запуску тестів][tests] · [Архітектура й пакування настільного застосунку][desktop] · [Нативний маршрутизатор][router]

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
