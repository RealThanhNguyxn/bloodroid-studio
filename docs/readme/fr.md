# <img src="../../web/mark.svg" width="32" alt=""> Bloodroid Studio

**Français** · [English][en] · **[Les 21 langues][languages]**

Bloodroid Studio est un environnement de développement intégré (IDE) pour créer des applications Android sur ordinateur. Son interface Electron s’exécute dans un bac à sable et communique avec un moteur natif écrit en Blood.

Hors ligne, même sans le SDK Android, vous pouvez modifier du code Java, Kotlin et XML, rechercher du texte dans les modifications non enregistrées, consulter les diagnostics et prévisualiser les interfaces.

## Télécharger la version 0.2.0

| Plateforme | Téléchargement | Installation |
| --- | --- | --- |
| Ubuntu 24.04 · amd64 | [`bloodroid-studio_0.2.0_amd64.deb`][ubuntu]<br>95.4 MiB | Ouvrez le paquet dans [App Center][install]. Ubuntu installe les outils nécessaires pour compiler le projet d’exemple Java hors ligne. |
| macOS 13+ · Apple Silicon | [`Bloodroid-Studio-0.2.0-arm64.tar.xz`][mac-arm]<br>79.9 MiB | Décompressez l’archive et faites glisser **Bloodroid Studio.app** dans le dossier Applications. |
| macOS 13+ · Intel | [`Bloodroid-Studio-0.2.0-x64.tar.xz`][mac-intel]<br>88.6 MiB | Décompressez l’archive et faites glisser **Bloodroid Studio.app** dans le dossier Applications. |
| Windows · x64 · Portable | [`Bloodroid-Studio-0.2.0-windows-x64.7z`][windows]<br>97.7 MiB | Décompressez toute l’archive dans un dossier local dont le chemin est court et ne contient que des caractères ASCII, comme `C:\Bloodroid`. Cette règle vaut aussi pour les chemins des projets. Lancez `Bloodroid Studio.exe`. |

[SHA256SUMS][checksums] · [Code source (ZIP)][source]

Mettez à jour manuellement la préversion publique 0.2.0 depuis [GitHub Releases][releases]. Elle ne comprend ni [la réutilisation des étapes de compilation de BloodForge (#5)][pr5], ni [la recopie d’écran en direct et les améliorations du déploiement (#6)][pr6], ni [les améliorations de l’assistance intelligente de l’éditeur, des aperçus, du terminal et de Git (#7)][pr7]. Ces changements sont prévus pour la prochaine version sous réserve des tests et de la fusion.

**Préversions.** Les [applications pour macOS][mac] portent une signature ad hoc et n’ont pas été notariées par Apple. Gatekeeper peut les bloquer. La version Windows n’est pas signée et n’a été testée que sous Wine. N’ouvrez que les versions auxquelles vous faites confiance.

![Interface d’Orbit en cours de modification dans l’éditeur XML, avec un aperçu en temps réel à droite][workspace]

## Mesures de performances

Nous avons ouvert Orbit, une petite application Java, tour à tour dans Bloodroid Studio 0.2.0 et Android Studio Rabbit 3 (2026.2.3 Patch 1), sur la même machine virtuelle Ubuntu 24.04 x64. Chaque valeur est la médiane de trois essais, sauf la taille après décompression, mesurée une seule fois.

| Indicateur | Bloodroid Studio | Android Studio | Écart avec Android Studio |
| --- | ---: | ---: | ---: |
| Temps d’ouverture de l’éditeur Java à chaud | 251.59 ms | 5,263.68 ms | −95.22% |
| Temps d’ouverture de l’éditeur Java à froid | 304.60 ms | 6,802.78 ms | −95.52% |
| Mémoire au repos (PSS) | 252.15 MiB | 1,967.23 MiB | −87.18% |
| Utilisation du processeur lors du déplacement du curseur (% d’un cœur) | 5.416% | 64.577% | −91.61% |
| Taille de l’IDE seul après décompression | 279.49 MB | 3,748.08 MB | −92.54% |
| Compilation complète avec Gradle après nettoyage | 1,018.43 ms | 1,018.78 ms | −0.03% |

Pour les démarrages à froid, nous avons réinitialisé le profil ou le cache de l’IDE tout en conservant le contenu des caches du système d’exploitation. La taille après décompression exclut le SDK, Gradle et le projet.

**Les temps de compilation avec Gradle étaient presque identiques.** Nous avons lancé la même compilation externe hors ligne avec chaque IDE ouvert à tour de rôle, sans le plug-in Android pour Gradle. Ces résultats portent sur un seul petit projet et peuvent varier pour des applications plus volumineuses.

[Méthode et résultats][perf] · [Données brutes (JSON)][data] · [Vérification et limites][verification]

## Exécuter votre première application

1. Choisissez **New project** pour créer un minuteur en Java ou en Kotlin dans un dossier vide, ou **Open project** pour travailler dans un dossier existant.
2. Ouvrez **Manage tools** ou **Studio setup**. Sélectionnez **Java & XML** ou **Kotlin & XML**, vérifiez quels outils manquent et lisez les conditions d’utilisation du SDK. ADB permet de se connecter aux appareils. La compilation nécessite aussi [un JDK et le SDK Android][setup].
3. Modifiez `app/src/main/res/layout/activity_main.xml`. L’[aperçu][preview] donne une approximation du rendu sous Android. Vérifiez le résultat sur un appareil.
4. Sélectionnez **Build**. Ne faites confiance qu’aux projets que vous avez examinés. Les scripts de compilation peuvent exécuter des commandes avec vos droits d’accès. Vous trouverez l’APK de débogage signé dans `app/build/outputs/apk/debug/`.
5. Activez le débogage USB et autorisez un ordinateur de confiance, ou démarrez un appareil virtuel. Sélectionnez l’appareil cible et cliquez sur **Run**. Utilisez **Logcat** pour consulter les journaux ou **Debug** pour définir des points d’arrêt en Java.

[Raccourcis de l’éditeur][editor] · [Configuration USB][usb] · [Appareils et débogage][devices]

## Projets pris en charge

- La **compilation directe** utilise le [moteur de compilation de Blood][build] pour les projets générés qui comportent un seul module et des scripts standard. Ce moteur prend en charge les fichiers JAR locaux contenant des classes et [certaines dépendances de Maven Central][deps].
- **Gradle** est prioritaire si le projet inclut un wrapper. Pour les compilations personnalisées sans wrapper, installez **Gradle compatibility**. Studio exécute `:app:assembleDebug` et attend l’APK de débogage standard. D’autres modules, des variantes de produit ou des fichiers de sortie renommés peuvent nécessiter une procédure de compilation Gradle distincte.

## Compiler et tester Studio

Sous Linux x86-64, installez Git, Node.js 22.12+, npm, Clang et LLVM 18, GNU coreutils, awk, un éditeur de liens et les outils de compilation habituels. Utilisez un environnement de bureau graphique disposant des bibliothèques d’Electron et prenant en charge le bac à sable de Chromium. La compilation télécharge la [version spécifiée de la chaîne d’outils Blood][blood], sauf si `BLOOD_ROOT` pointe vers une copie locale de cette révision.

```sh
npm ci
npm run build:native
npm start
```

Après avoir fermé Studio, lancez les tests depuis la racine du dépôt.

```sh
npm test
npm run test:desktop
```

[Prérequis pour les tests][tests] · [Architecture et création des paquets de l’application de bureau][desktop] · [Routeur natif][router]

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
