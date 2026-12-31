# <img src="../../web/mark.svg" width="32" alt=""> Bloodroid Studio

**Русский** · [English][en] · **[Все языки (21)][languages]**

Bloodroid Studio — настольная среда разработки приложений для Android. Интерфейс на Electron работает в песочнице и взаимодействует с нативной частью IDE, написанной на Blood.

Даже без подключения к интернету и без Android SDK можно редактировать код на Java, Kotlin и XML, искать текст в несохранённых изменениях, изучать сообщения диагностики и просматривать макеты.

## Скачать версию 0.2.0

| Платформа | Скачать | Установка |
| --- | --- | --- |
| Ubuntu 24.04 · amd64 | [`bloodroid-studio_0.2.0_amd64.deb`][ubuntu]<br>95.4 MiB | Откройте пакет в [App Center][install]. Ubuntu установит инструменты для сборки стартового проекта на Java без подключения к интернету. |
| macOS 13+ · Apple Silicon | [`Bloodroid-Studio-0.2.0-arm64.tar.xz`][mac-arm]<br>79.9 MiB | Распакуйте архив и перетащите **Bloodroid Studio.app** в папку Applications. |
| macOS 13+ · Intel | [`Bloodroid-Studio-0.2.0-x64.tar.xz`][mac-intel]<br>88.6 MiB | Распакуйте архив и перетащите **Bloodroid Studio.app** в папку Applications. |
| Windows · x64 · Портативная версия | [`Bloodroid-Studio-0.2.0-windows-x64.7z`][windows]<br>97.7 MiB | Распакуйте весь архив в локальную папку с коротким путём из символов ASCII, например `C:\Bloodroid`. В путях к проектам тоже используйте только символы ASCII. Запустите `Bloodroid Studio.exe`. |

[SHA256SUMS][checksums] · [Исходный код (ZIP)][source]

Обновляйте общедоступную предварительную версию 0.2.0 вручную через [GitHub Releases][releases]. В неё не входят [повторное использование этапов сборки BloodForge (#5)][pr5], [трансляция экрана устройства в реальном времени и улучшения развёртывания (#6)][pr6] и [улучшения интеллектуальных подсказок редактора, предпросмотра, терминала и Git (#7)][pr7]. Эти изменения запланированы на следующий выпуск при условии успешного тестирования и слияния.

**Предварительные сборки.** [Приложения для macOS][mac] имеют подпись ad hoc без нотарификации Apple. Gatekeeper может заблокировать их запуск. Сборка для Windows не подписана и проверена только в Wine. Запускайте лишь те сборки, которым доверяете.

![Редактирование XML-макета Orbit с предварительным просмотром изменений в реальном времени на соседней панели][workspace]

## Производительность

Мы по очереди запускали Bloodroid Studio 0.2.0 и Android Studio Rabbit 3 (2026.2.3 Patch 1) на одной и той же виртуальной машине с Ubuntu 24.04 x64. Для теста использовали Orbit, небольшое приложение на Java. В таблице приведены медианы трёх замеров. Размер после распаковки измеряли один раз.

| Показатель | Bloodroid Studio | Android Studio | Разница с Android Studio |
| --- | ---: | ---: | ---: |
| Время до готовности редактора Java при тёплом запуске | 251.59 ms | 5,263.68 ms | −95.22% |
| Время до готовности редактора Java при холодном запуске | 304.60 ms | 6,802.78 ms | −95.52% |
| Потребление памяти в простое (PSS) | 252.15 MiB | 1,967.23 MiB | −87.18% |
| Загрузка процессора при перемещении курсора (% одного ядра) | 5.416% | 64.577% | −91.61% |
| Размер самой IDE после распаковки | 279.49 MB | 3,748.08 MB | −92.54% |
| Сборка с нуля в Gradle | 1,018.43 ms | 1,018.78 ms | −0.03% |

Перед холодным запуском мы сбрасывали профиль IDE или очищали её кеш, сохраняя прогретые кеши ОС. Размер указан без учёта SDK, Gradle и проекта.

**Время сборки в Gradle оказалось практически одинаковым.** Для каждой IDE мы запускали одну и ту же сборку вне IDE, без подключения к сети и без Android Gradle Plugin. Во время сборки IDE оставалась открытой. По этому небольшому тесту нельзя судить о производительности на более крупных проектах.

[Методика и результаты][perf] · [Исходные данные (JSON)][data] · [Проверки и ограничения][verification]

## Запуск первого приложения

1. Выберите **New project**, чтобы создать приложение-таймер на Java или Kotlin в пустой папке, или **Open project**, чтобы открыть существующую папку проекта.
2. Откройте **Manage tools** или **Studio setup**. Выберите **Java & XML** или **Kotlin & XML**, проверьте, каких инструментов не хватает, и ознакомьтесь с условиями использования SDK. Для подключения устройств служит ADB. Для сборки также нужны [JDK и Android SDK][setup].
3. Внесите изменения в `app/src/main/res/layout/activity_main.xml`. [Предварительный просмотр][preview] лишь приблизительно передаёт вид интерфейса в Android. Проверьте результат на устройстве.
4. Нажмите **Build**. Доверяйте только тем проектам, которые вы проверили. Сценарии сборки могут выполнять команды с вашими правами. Подписанный отладочный APK появится в `app/build/outputs/apk/debug/`.
5. Включите отладку по USB и разрешите подключение с доверенного компьютера, или запустите виртуальное устройство. Выберите целевое устройство и нажмите **Run**. Для просмотра журналов откройте **Logcat**, а для работы с точками останова в коде Java — **Debug**.

[Сочетания клавиш в редакторе][editor] · [Настройка USB][usb] · [Устройства и отладка][devices]

## Поддерживаемые проекты

- **Прямая сборка** с помощью [сборщика на Blood][build] доступна для созданных в Studio одномодульных проектов со стандартными сценариями сборки. Сборщик поддерживает локальные JAR-файлы с классами и [некоторые зависимости из Maven Central][deps].
- **Gradle** имеет приоритет, если в проекте есть Gradle Wrapper. Для нестандартной сборки без него установите **Gradle compatibility**. Studio запускает `:app:assembleDebug` и ожидает стандартный отладочный APK. Для других модулей, вариантов продукта (flavors) или переименованных файлов сборки может потребоваться отдельный процесс сборки в Gradle.

## Сборка и тестирование Studio

В Linux x86-64 установите Git, Node.js 22.12+, npm, Clang и LLVM версии 18, GNU coreutils, awk, компоновщик и стандартные инструменты сборки. Используйте графическую среду с библиотеками Electron и поддержкой песочницы Chromium. При сборке загружается [зафиксированная версия инструментов Blood][blood], если только `BLOOD_ROOT` не указывает на локальную копию этой версии.

```sh
npm ci
npm run build:native
npm start
```

Закройте Studio и запустите тесты из корневого каталога репозитория.

```sh
npm test
npm run test:desktop
```

[Требования для запуска тестов][tests] · [Архитектура и упаковка настольного приложения][desktop] · [Нативный маршрутизатор][router]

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
