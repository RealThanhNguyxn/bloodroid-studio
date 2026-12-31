# <img src="../../web/mark.svg" width="32" alt=""> Bloodroid Studio

**Polski** · [English][en] · **[Wszystkie języki (21)][languages]**

Bloodroid Studio to desktopowe środowisko programistyczne do tworzenia aplikacji na Androida. Interfejs oparty na Electronie działa w piaskownicy i komunikuje się z natywnym backendem napisanym w języku Blood.

Nawet bez internetu i pakietu Android SDK możesz edytować kod w językach Java, Kotlin i XML, przeszukiwać niezapisane zmiany, przeglądać komunikaty diagnostyczne i korzystać z podglądu układu ekranu.

## Pobierz wersję 0.2.0

| Platforma | Do pobrania | Instalacja |
| --- | --- | --- |
| Ubuntu 24.04 · amd64 | [`bloodroid-studio_0.2.0_amd64.deb`][ubuntu]<br>95.4 MiB | Otwórz pakiet w [App Center][install]. Ubuntu zainstaluje narzędzia potrzebne do zbudowania przykładowego projektu w Javie bez dostępu do internetu. |
| macOS 13+ · Apple Silicon | [`Bloodroid-Studio-0.2.0-arm64.tar.xz`][mac-arm]<br>79.9 MiB | Rozpakuj archiwum i przeciągnij **Bloodroid Studio.app** do folderu Applications. |
| macOS 13+ · Intel | [`Bloodroid-Studio-0.2.0-x64.tar.xz`][mac-intel]<br>88.6 MiB | Rozpakuj archiwum i przeciągnij **Bloodroid Studio.app** do folderu Applications. |
| Windows · x64 · Wersja przenośna | [`Bloodroid-Studio-0.2.0-windows-x64.7z`][windows]<br>97.7 MiB | Rozpakuj całe archiwum do folderu lokalnego o krótkiej ścieżce zawierającej wyłącznie znaki ASCII, np. `C:\Bloodroid`. W ścieżkach projektów również używaj tylko znaków ASCII. Uruchom `Bloodroid Studio.exe`. |

[SHA256SUMS][checksums] · [Kod źródłowy (ZIP)][source]

Aktualizuj publiczną wersję zapoznawczą 0.2.0 ręcznie przez [GitHub Releases][releases]. Nie obejmuje ona [ponownego wykorzystania etapów kompilacji BloodForge (#5)][pr5], [podglądu ekranu urządzenia na żywo i ulepszeń wdrażania (#6)][pr6] ani [ulepszeń inteligentnych podpowiedzi edytora, podglądów, terminala i obsługi Git (#7)][pr7]. Zmiany te są planowane na kolejne wydanie pod warunkiem pomyślnego zakończenia testów i scalenia kodu.

**Wersje testowe.** [Aplikacje na macOS][mac] mają podpis ad hoc i nie mają poświadczenia Apple. Gatekeeper może zablokować ich uruchomienie. Wersja na Windows nie ma podpisu i była testowana wyłącznie w środowisku Wine. Uruchamiaj tylko wersje, którym ufasz.

![Edycja układu ekranu aplikacji Orbit w XML z podglądem zmian na żywo w sąsiednim panelu][workspace]

## Testy wydajności

Na tej samej maszynie wirtualnej z Ubuntu 24.04 x64 otwieraliśmy projekt Orbit, niewielką aplikację w Javie, kolejno w Bloodroid Studio 0.2.0 i Android Studio Rabbit 3 (2026.2.3 Patch 1). Każdy wynik to mediana z trzech prób. Wyjątkiem jest rozmiar po rozpakowaniu, który zmierzyliśmy raz.

| Mierzona wielkość | Bloodroid Studio | Android Studio | Zmiana względem Android Studio |
| --- | ---: | ---: | ---: |
| Czas do gotowości edytora Javy przy ciepłym starcie | 251.59 ms | 5,263.68 ms | −95.22% |
| Czas do gotowości edytora Javy przy zimnym starcie | 304.60 ms | 6,802.78 ms | −95.52% |
| Zużycie pamięci w stanie bezczynności (PSS) | 252.15 MiB | 1,967.23 MiB | −87.18% |
| Obciążenie procesora podczas przesuwania kursora (% jednego rdzenia) | 5.416% | 64.577% | −91.61% |
| Rozmiar samego IDE po rozpakowaniu | 279.49 MB | 3,748.08 MB | −92.54% |
| Budowanie od zera w Gradle | 1,018.43 ms | 1,018.78 ms | −0.03% |

Przed zimnym startem resetowaliśmy profil IDE lub czyściliśmy jego pamięć podręczną. Pamięć podręczna systemu operacyjnego pozostawała rozgrzana. Podany rozmiar nie obejmuje SDK, Gradle ani projektu.

**Czasy budowania w Gradle były niemal identyczne.** W obu przypadkach uruchamialiśmy ten sam proces budowania poza IDE, w trybie offline i bez wtyczki Android Gradle Plugin. Podczas budowania badane środowisko pozostawało otwarte. Wyniki dotyczą jednego małego projektu i mogą się różnić w przypadku większych aplikacji.

[Metodyka i wyniki][perf] · [Dane źródłowe (JSON)][data] · [Weryfikacja i ograniczenia][verification]

## Uruchom pierwszą aplikację

1. Wybierz **New project**, aby w pustym folderze utworzyć aplikację z minutnikiem w Javie lub Kotlinie. Aby pracować w istniejącym folderze, wybierz **Open project**.
2. Otwórz **Manage tools** lub **Studio setup**. Wybierz **Java & XML** lub **Kotlin & XML** i zapoznaj się z listą brakujących narzędzi oraz warunkami korzystania z SDK. ADB służy do komunikacji z urządzeniami. Do zbudowania aplikacji potrzebujesz również [JDK i Android SDK][setup].
3. Edytuj plik `app/src/main/res/layout/activity_main.xml`. [Podgląd][preview] pokazuje jedynie przybliżony wygląd interfejsu na Androidzie. Sprawdź efekt na urządzeniu.
4. Wybierz **Build**. Oznaczaj jako zaufane tylko sprawdzone projekty. Skrypty budowania mogą wykonywać polecenia z Twoimi uprawnieniami. Podpisany plik APK do debugowania znajdziesz w `app/build/outputs/apk/debug/`.
5. Włącz debugowanie USB i zezwól na połączenie z zaufanym komputerem albo uruchom urządzenie wirtualne. Wybierz urządzenie docelowe i kliknij **Run**. W panelu **Logcat** możesz przeglądać logi, a w **Debug** ustawiać punkty przerwania w kodzie Javy.

[Skróty klawiszowe edytora][editor] · [Konfiguracja USB][usb] · [Urządzenia i debugowanie][devices]

## Obsługiwane projekty

- **Budowanie bezpośrednie** za pomocą [narzędzia napisanego w języku Blood][build] jest dostępne dla wygenerowanych projektów jednomodułowych ze standardowymi skryptami. Narzędzie obsługuje lokalne pliki JAR z klasami oraz [wybrane zależności z Maven Central][deps].
- **Gradle** ma pierwszeństwo, jeśli projekt zawiera Gradle Wrapper. Jeśli projekt ma niestandardowe skrypty i nie zawiera wrappera, zainstaluj **Gradle compatibility**. Studio uruchamia `:app:assembleDebug` i oczekuje standardowego pliku APK do debugowania. Inne moduły, warianty produktu (flavors) lub zmienione nazwy plików wynikowych mogą wymagać osobnego procesu budowania w Gradle.

## Budowanie i testowanie Studio

W systemie Linux x86-64 zainstaluj Git, Node.js 22.12+, npm, Clang i LLVM w wersji 18, GNU coreutils, awk, konsolidator oraz standardowe narzędzia do budowania. Użyj środowiska graficznego z bibliotekami Electrona i obsługą piaskownicy Chromium. Podczas budowania pobierana jest [ustalona wersja zestawu narzędzi Blood][blood], chyba że `BLOOD_ROOT` wskazuje już na lokalną kopię tej wersji.

```sh
npm ci
npm run build:native
npm start
```

Po zamknięciu Studio uruchom testy z katalogu głównego repozytorium.

```sh
npm test
npm run test:desktop
```

[Wymagania do uruchomienia testów][tests] · [Architektura i pakowanie aplikacji desktopowej][desktop] · [Natywny router][router]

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
