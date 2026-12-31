# <img src="../../web/mark.svg" width="32" alt=""> Bloodroid Studio

**Nederlands** · [English][en] · **[Alle 21 talen][languages]**

Bloodroid Studio is een desktop-IDE voor het ontwikkelen van Android-apps. De Electron-interface draait in een sandbox en communiceert met een native backend die in Blood is geschreven.

Ook zonder internetverbinding en zonder de Android SDK kun je Java-, Kotlin- en XML-bestanden bewerken, in niet-opgeslagen wijzigingen zoeken, diagnostische meldingen bekijken en een voorbeeld van de schermindeling zien.

## Downloads

| Platform | Download | Installatie |
| --- | --- | --- |
| Ubuntu 24.04 · amd64 · **0.3.1** | [`bloodroid-studio_0.3.1_amd64.deb`][ubuntu]<br>95.6 MiB | Open het pakket in [App Center][install]. Ubuntu installeert de hulpmiddelen waarmee je het Java-voorbeeldproject offline kunt bouwen. |
| macOS 13+ · Apple Silicon · **0.3.1** | [`Bloodroid-Studio-0.3.1-arm64.tar.xz`][mac-arm]<br>80.2 MiB | Pak het archief uit en sleep **Bloodroid Studio.app** naar de map Applications. |
| macOS 13+ · Intel · **0.3.1** | [`Bloodroid-Studio-0.3.1-x64.tar.xz`][mac-intel]<br>89.0 MiB | Pak het archief uit en sleep **Bloodroid Studio.app** naar de map Applications. |
| Windows · x64 · Portable · **0.2.0** | [`Bloodroid-Studio-0.2.0-windows-x64.7z`][windows]<br>97.7 MiB | Pak het hele archief uit in een lokale map met een kort pad dat alleen ASCII-tekens bevat, bijvoorbeeld `C:\Bloodroid`. Gebruik ook in projectpaden alleen ASCII-tekens. Start `Bloodroid Studio.exe`. |

[SHA256SUMS · 0.3.1][checksums] · [SHA256SUMS · Windows 0.2.0][win-checksums] · [Broncode (0.3.1 tar.gz)][source]

Werk handmatig bij via [GitHub Releases][releases]. Versie 0.3.1 voor Ubuntu en macOS biedt hergebruik van gecontroleerde bouwstappen, schermspiegeling, verbeterde uitrol, codenavigatie, Compose-voorbeelden en lokale Git-commits. De Bash-terminal is alleen beschikbaar op Linux. Windows blijft op 0.2.0 totdat de Windows-build de nieuwe engine voor grote projecten ondersteunt.

**Testversies.** De [macOS-apps][mac] zijn ad hoc ondertekend en zijn niet door Apple genotariseerd. Gatekeeper kan ze blokkeren. De Windows-versie is niet ondertekend en is alleen onder Wine getest. Open alleen versies die je vertrouwt.

![De XML-code voor de schermindeling van Orbit met daarnaast een voorbeeld dat direct meeverandert][workspace]

## Grote projecten · Bloodroid Studio 0.3.1

Projecten van elke omvang kunnen nu worden geopend. De limiet van 10,000 bestanden is verdwenen. Studio slaat de index op schijf op, leest alleen gewijzigde bestanden opnieuw in en indexeert op de achtergrond terwijl je doorwerkt.

| Meting | 0.3.0 | 0.3.1 |
| --- | ---: | ---: |
| Grootste project dat kan worden geopend | 10,000 bestanden | Geen limiet. Getest met 100,000 bestanden |
| Eerste indexering van Thunderbird voor Android (8,695 bestanden) | 14.2 s | 1.33 s |
| Geheugengebruik bij het indexeren van 22.8 MB resource-XML | 6,375 MiB | 84 MiB |
| Eerste indexering van 100,000 bestanden | Niet mogelijk | 37 s · 104 MiB |
| Volgende doorloop over 100,000 ongewijzigde bestanden | Niet mogelijk | 0.43 s |

![Een Kotlin-bestand bewerken in een project met 100,000 bestanden terwijl de statusbalk laat zien dat het indexeren bezig is][indexing]

Gemeten op één Linux-VM met vier kernen. Het project met 100,000 bestanden is synthetisch. Windows 0.2.0 bevat deze engine niet. [Methode en resultaten][perf]

## Prestatiemetingen · Bloodroid Studio 0.2.0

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
[indexing]: ../images/large-project/editing-while-indexing.png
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
[ubuntu]: https://github.com/mohakchakraborty2004/bloodroid-studio/releases/download/v0.3.1/bloodroid-studio_0.3.1_amd64.deb
[mac-arm]: https://github.com/mohakchakraborty2004/bloodroid-studio/releases/download/v0.3.1/Bloodroid-Studio-0.3.1-arm64.tar.xz
[mac-intel]: https://github.com/mohakchakraborty2004/bloodroid-studio/releases/download/v0.3.1/Bloodroid-Studio-0.3.1-x64.tar.xz
[windows]: https://github.com/mohakchakraborty2004/bloodroid-studio/releases/download/v0.2.0/Bloodroid-Studio-0.2.0-windows-x64.7z
[checksums]: https://github.com/mohakchakraborty2004/bloodroid-studio/releases/download/v0.3.1/SHA256SUMS
[source]: https://github.com/mohakchakraborty2004/bloodroid-studio/releases/download/v0.3.1/bloodroid-studio-0.3.1-source.tar.gz
[releases]: https://github.com/mohakchakraborty2004/bloodroid-studio/releases
[win-checksums]: https://github.com/mohakchakraborty2004/bloodroid-studio/releases/download/v0.2.0/SHA256SUMS
