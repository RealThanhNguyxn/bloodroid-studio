# <img src="../../web/mark.svg" width="32" alt=""> Bloodroid Studio

**Nederlands** · [English][en] · **[Alle 21 talen][languages]**

Bloodroid Studio is een desktop-IDE voor het ontwikkelen van Android-apps. De Electron-interface draait in een sandbox en communiceert met een native backend die in Blood is geschreven.

Ook zonder internetverbinding en zonder de Android SDK kun je Java-, Kotlin- en XML-bestanden bewerken, in niet-opgeslagen wijzigingen zoeken, diagnostische meldingen bekijken en een voorbeeld van de schermindeling zien.

## Versie 0.2.0 downloaden

| Platform | Download | Installatie |
| --- | --- | --- |
| Ubuntu 24.04 · amd64 | [`bloodroid-studio_0.2.0_amd64.deb`][ubuntu]<br>95.4 MiB | Open het pakket in [App Center][install]. Ubuntu installeert de hulpmiddelen waarmee je het Java-voorbeeldproject offline kunt bouwen. |
| macOS 13+ · Apple Silicon | [`Bloodroid-Studio-0.2.0-arm64.tar.xz`][mac-arm]<br>79.9 MiB | Pak het archief uit en sleep **Bloodroid Studio.app** naar de map Applications. |
| macOS 13+ · Intel | [`Bloodroid-Studio-0.2.0-x64.tar.xz`][mac-intel]<br>88.6 MiB | Pak het archief uit en sleep **Bloodroid Studio.app** naar de map Applications. |
| Windows · x64 · Draagbaar | [`Bloodroid-Studio-0.2.0-windows-x64.7z`][windows]<br>97.7 MiB | Pak het hele archief uit in een lokale map met een kort pad dat alleen ASCII-tekens bevat, bijvoorbeeld `C:\Bloodroid`. Gebruik ook in projectpaden alleen ASCII-tekens. Start `Bloodroid Studio.exe`. |

[SHA256SUMS][checksums] · [Broncode (ZIP)][source]

Werk de openbare previewversie 0.2.0 handmatig bij via [GitHub Releases][releases]. Deze versie bevat nog geen [hergebruik van bouwstappen in BloodForge (#5)][pr5], [live schermspiegeling en verbeteringen in de uitrol (#6)][pr6] of [verbeteringen in slimme editorhulp, voorvertoningen, terminal en Git (#7)][pr7]. Deze wijzigingen staan gepland voor de volgende versie, mits ze de tests doorstaan en worden samengevoegd.

**Testversies.** De [macOS-apps][mac] zijn ad hoc ondertekend en zijn niet door Apple genotariseerd. Gatekeeper kan ze blokkeren. De Windows-versie is niet ondertekend en is alleen onder Wine getest. Open alleen versies die je vertrouwt.

![De XML-code voor de schermindeling van Orbit met daarnaast een voorbeeld dat direct meeverandert][workspace]

## Prestatiemetingen

We openden Orbit, een kleine Java-app, achtereenvolgens in Bloodroid Studio 0.2.0 en Android Studio Rabbit 3 (2026.2.3 Patch 1) op dezelfde virtuele machine met Ubuntu 24.04 x64. Er draaide steeds maar één IDE tegelijk. Elk resultaat is de mediaan van drie metingen, behalve de grootte na het uitpakken. Die hebben we één keer gemeten.

| Meetwaarde | Bloodroid Studio | Android Studio | Verschil met Android Studio |
| --- | ---: | ---: | ---: |
| Tijd tot de Java-editor klaar is bij een warme start | 251.59 ms | 5,263.68 ms | −95.22% |
| Tijd tot de Java-editor klaar is bij een koude start | 304.60 ms | 6,802.78 ms | −95.52% |
| Geheugengebruik in rust (PSS) | 252.15 MiB | 1,967.23 MiB | −87.18% |
| CPU-gebruik bij het verplaatsen van de cursor (% van één kern) | 5.416% | 64.577% | −91.61% |
| Grootte van alleen de uitgepakte IDE | 279.49 MB | 3,748.08 MB | −92.54% |
| Volledige Gradle-build na opschonen | 1,018.43 ms | 1,018.78 ms | −0.03% |

Voor een koude start stelden we het IDE-profiel opnieuw in of wisten we de cache van de IDE. De caches van het besturingssysteem bleven warm. De grootte is exclusief de SDK, Gradle en het project.

**De buildtijden met Gradle waren vrijwel gelijk.** Voor beide IDE’s voerden we dezelfde offline build uit buiten de IDE, zonder de Android Gradle Plugin. De geteste IDE bleef daarbij open. De resultaten gelden voor één klein project en kunnen bij grotere apps anders uitvallen.

[Methode en resultaten][perf] · [Ruwe gegevens (JSON)][data] · [Verificatie en beperkingen][verification]

## Je eerste app uitvoeren

1. Kies **New project** om in een lege map een timer in Java of Kotlin te maken, of **Open project** om in een bestaande map te werken.
2. Open **Manage tools** of **Studio setup**. Kies **Java & XML** of **Kotlin & XML**, kijk welke hulpmiddelen ontbreken en lees de gebruiksvoorwaarden van de SDK. ADB maakt verbinding met apparaten. Om apps te bouwen heb je ook [een JDK en de Android SDK][setup] nodig.
3. Bewerk `app/src/main/res/layout/activity_main.xml`. Het [voorbeeld][preview] geeft bij benadering weer hoe de schermindeling eruitziet op Android. Controleer het resultaat op een apparaat.
4. Kies **Build**. Vertrouw alleen projecten die je hebt gecontroleerd. Buildscripts kunnen opdrachten uitvoeren met jouw toegangsrechten. Je vindt de ondertekende debug-APK in `app/build/outputs/apk/debug/`.
5. Schakel USB-foutopsporing in en geef een vertrouwde computer toegang, of start een virtueel apparaat. Selecteer het doelapparaat en kies **Run**. Gebruik **Logcat** om logboeken te bekijken en **Debug** om breekpunten in Java-code in te stellen.

[Sneltoetsen in de editor][editor] · [USB instellen][usb] · [Apparaten en foutopsporing][devices]

## Ondersteunde projecten

- **Rechtstreeks bouwen** kan met de [in Blood geschreven buildtool][build] voor gegenereerde projecten met één module en standaardscripts voor de build. Deze tool ondersteunt lokale JAR-bestanden met klassen en [bepaalde afhankelijkheden uit Maven Central][deps].
- **Gradle** krijgt voorrang als het project een Gradle Wrapper bevat. Installeer **Gradle compatibility** voor aangepaste builds zonder wrapper. Studio voert `:app:assembleDebug` uit en verwacht de standaard debug-APK. Voor andere modules, productvarianten (flavors) of uitvoerbestanden met een andere naam kan een aparte Gradle-workflow nodig zijn.

## Studio bouwen en testen

Installeer op Linux x86-64 Git, Node.js 22.12+, npm, Clang en LLVM versie 18, GNU coreutils, awk, een linker en de gebruikelijke buildtools. Gebruik een grafische desktopomgeving met de bibliotheken voor Electron en ondersteuning voor de sandbox van Chromium. Tijdens het bouwen wordt de [vastgelegde versie van de Blood-toolchain][blood] opgehaald, tenzij `BLOOD_ROOT` naar een lokale kopie van die versie verwijst.

```sh
npm ci
npm run build:native
npm start
```

Sluit Studio en voer de tests uit vanuit de hoofdmap van de repository.

```sh
npm test
npm run test:desktop
```

[Vereisten voor de tests][tests] · [Architectuur en verpakking van de desktopapp][desktop] · [Native router][router]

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
