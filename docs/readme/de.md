# <img src="../../web/mark.svg" width="32" alt=""> Bloodroid Studio

**Deutsch** · [English][en] · **[Alle 21 Sprachen][languages]**

Bloodroid Studio ist eine Desktop-IDE für die Entwicklung von Android-Apps. Die Electron-Oberfläche läuft in einer Sandbox und kommuniziert mit einem nativen Backend, das in Blood geschrieben ist.

Auch ohne Android SDK kannst du offline Java-, Kotlin- und XML-Dateien bearbeiten, ungespeicherte Änderungen durchsuchen, Diagnosemeldungen lesen und Layouts in der Vorschau ansehen.

## Downloads

| Plattform | Download | Installation |
| --- | --- | --- |
| Ubuntu 24.04 · amd64 · **0.3.1** | [`bloodroid-studio_0.3.1_amd64.deb`][ubuntu]<br>95.6 MiB | Öffne das Paket im [App Center][install]. Ubuntu installiert alle Werkzeuge, die du für einen Offline-Build des Java-Beispielprojekts brauchst. |
| macOS 13+ · Apple Silicon · **0.3.1** | [`Bloodroid-Studio-0.3.1-arm64.tar.xz`][mac-arm]<br>80.2 MiB | Entpacke das Archiv und ziehe **Bloodroid Studio.app** in den Ordner „Applications“. |
| macOS 13+ · Intel · **0.3.1** | [`Bloodroid-Studio-0.3.1-x64.tar.xz`][mac-intel]<br>89.0 MiB | Entpacke das Archiv und ziehe **Bloodroid Studio.app** in den Ordner „Applications“. |
| Windows · x64 · Portabel · **0.2.0** | [`Bloodroid-Studio-0.2.0-windows-x64.7z`][windows]<br>97.7 MiB | Entpacke das gesamte Archiv in einen kurzen lokalen Pfad, der nur ASCII-Zeichen enthält, etwa `C:\Bloodroid`. Verwende auch für Projektpfade nur ASCII-Zeichen. Starte `Bloodroid Studio.exe`. |

[SHA256SUMS · 0.3.1][checksums] · [SHA256SUMS · Windows 0.2.0][win-checksums] · [Quellcode (0.3.1 tar.gz)][source]

Aktualisiere manuell über [GitHub Releases][releases]. Version 0.3.1 für Ubuntu und macOS bietet die Wiederverwendung geprüfter Build-Schritte, Bildschirmspiegelung, verbesserte Bereitstellung, Codenavigation, Compose-Vorschauen und lokale Git-Commits. Das Bash-Terminal ist nur unter Linux verfügbar. Windows bleibt bei 0.2.0, bis der Windows-Build die neue Engine für große Projekte unterstützt.

**Vorabversionen.** Die [macOS-Apps][mac] haben eine Ad-hoc-Signatur und wurden von Apple nicht notarisiert. Gatekeeper kann sie blockieren. Die Windows-Version ist unsigniert und wurde nur unter Wine getestet. Öffne ausschließlich Versionen, denen du vertraust.

![XML-Layout von Orbit im Editor mit Live-Vorschau neben dem Quelltext][workspace]

## Große Projekte · Bloodroid Studio 0.3.1

Projekte jeder Größe lassen sich jetzt öffnen. Die Grenze von 10,000 Dateien entfällt. Studio speichert den Index auf der Festplatte, liest nur geänderte Dateien erneut ein und indexiert im Hintergrund, während du weiterarbeitest.

| Messung | 0.3.0 | 0.3.1 |
| --- | ---: | ---: |
| Größtes Projekt, das sich öffnen lässt | 10,000 Dateien | Keine Grenze. Getestet mit 100,000 Dateien |
| Erste Indexierung von Thunderbird für Android (8,695 Dateien) | 14.2 s | 1.33 s |
| Speicherbedarf der Indexierung für 22.8 MB Ressourcen-XML | 6,375 MiB | 84 MiB |
| Erste Indexierung von 100,000 Dateien | Nicht möglich | 37 s · 104 MiB |
| Erneuter Durchlauf über 100,000 unveränderte Dateien | Nicht möglich | 0.43 s |

![Bearbeiten einer Kotlin-Datei in einem Projekt mit 100,000 Dateien, während die Statusleiste die laufende Indexierung anzeigt][indexing]

Gemessen auf einer Linux-VM mit vier Kernen. Das Projekt mit 100,000 Dateien ist synthetisch. Windows 0.2.0 enthält diese Engine nicht. [Messverfahren und Ergebnisse][perf]

## Leistungsmessungen · Bloodroid Studio 0.2.0

Wir haben Orbit, eine kleine Java-App, nacheinander in Bloodroid Studio 0.2.0 und Android Studio Rabbit 3 (2026.2.3 Patch 1) geöffnet. Beide IDEs liefen einzeln auf derselben virtuellen Maschine mit Ubuntu 24.04 x64. Jeder Wert ist der Median aus drei Durchläufen. Nur die Größe nach dem Entpacken haben wir ein einziges Mal gemessen.

| Messgröße | Bloodroid Studio | Android Studio | Δ zu Android Studio |
| --- | ---: | ---: | ---: |
| Zeit bis zum einsatzbereiten Java-Editor beim Warmstart | 251.59 ms | 5,263.68 ms | −95.22% |
| Zeit bis zum einsatzbereiten Java-Editor beim Kaltstart | 304.60 ms | 6,802.78 ms | −95.52% |
| Arbeitsspeicher im Leerlauf (PSS) | 252.15 MiB | 1,967.23 MiB | −87.18% |
| CPU-Auslastung bei Cursorbewegungen (% eines Kerns) | 5.416% | 64.577% | −91.61% |
| Größe der IDE nach dem Entpacken | 279.49 MB | 3,748.08 MB | −92.54% |
| Gradle-Build nach Bereinigung | 1,018.43 ms | 1,018.78 ms | −0.03% |

Für die Kaltstarts haben wir das Profil oder den Cache der IDE zurückgesetzt. Die Caches des Betriebssystems blieben gefüllt. Die Größe der entpackten IDE umfasst weder das SDK noch Gradle oder das Projekt.

**Die Build-Zeiten mit Gradle waren nahezu identisch.** Bei jeweils geöffneter IDE haben wir denselben externen Build offline und ohne das Android Gradle Plugin ausgeführt. Die Ergebnisse beziehen sich auf ein einziges kleines Projekt und können bei größeren Apps abweichen.

[Messverfahren und Ergebnisse][perf] · [Rohdaten (JSON)][data] · [Überprüfung und Einschränkungen][verification]

## Deine erste App ausführen

1. Wähle **New project**, um in einem leeren Ordner einen Timer in Java oder Kotlin zu erstellen, oder **Open project**, um in einem vorhandenen Ordner zu arbeiten.
2. Öffne **Manage tools** oder **Studio setup**. Wähle **Java & XML** oder **Kotlin & XML**, prüfe, welche Werkzeuge fehlen, und lies die Nutzungsbedingungen des SDK. ADB stellt die Verbindung zu Geräten her. Für den Build brauchst du zusätzlich [JDK und Android SDK][setup].
3. Bearbeite `app/src/main/res/layout/activity_main.xml`. Die [Vorschau][preview] zeigt näherungsweise, wie Android das Layout darstellt. Prüfe das Ergebnis auf einem Gerät.
4. Wähle **Build**. Vertraue nur Projekten, die du geprüft hast. Build-Skripte können Befehle mit deinen Benutzerrechten ausführen. Die signierte Debug-APK findest du unter `app/build/outputs/apk/debug/`.
5. Aktiviere das USB-Debugging und autorisiere einen vertrauenswürdigen Computer oder starte ein virtuelles Gerät. Wähle das Zielgerät aus und klicke auf **Run**. Mit **Logcat** kannst du Protokolle einsehen und mit **Debug** Haltepunkte im Java-Code setzen.

[Tastenkürzel im Editor][editor] · [USB-Verbindung einrichten][usb] · [Geräte und Debugging][devices]

## Unterstützte Projekte

- **Direkte Builds** verwenden für generierte Projekte mit nur einem Modul und Standardskripten das [Build-System von Blood][build]. Es unterstützt lokale JAR-Dateien mit Klassen und [ausgewählte Abhängigkeiten aus Maven Central][deps].
- **Gradle** hat Vorrang, wenn das Projekt einen Wrapper enthält. Für benutzerdefinierte Builds ohne Wrapper installiere **Gradle compatibility**. Studio führt `:app:assembleDebug` aus und erwartet die standardmäßige Debug-APK. Andere Module, Produktvarianten oder umbenannte Ausgabedateien können einen separaten Gradle-Build erfordern.

## Studio kompilieren und testen

Installiere unter Linux x86-64 Git, Node.js 22.12+, npm, Clang und LLVM 18, GNU coreutils, awk, einen Linker und die üblichen Build-Werkzeuge. Verwende eine grafische Desktopumgebung mit den Electron-Bibliotheken und Unterstützung für die Chromium-Sandbox. Der Build lädt die [festgelegte Version der Blood-Toolchain][blood] herunter, sofern `BLOOD_ROOT` nicht auf eine lokale Kopie dieser Revision verweist.

```sh
npm ci
npm run build:native
npm start
```

Schließe Studio und führe die Tests im Stammverzeichnis des Repositorys aus.

```sh
npm test
npm run test:desktop
```

[Voraussetzungen für die Tests][tests] · [Architektur und Paketierung der Desktop-App][desktop] · [Nativer Router][router]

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
