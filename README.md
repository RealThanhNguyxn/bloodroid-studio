# <img src="web/mark.svg" width="32" alt=""> Bloodroid Studio

**English** · [简体中文][zh] · [日本語][ja] · [Español][es] · [Português][pt] · [हिन्दी][hi] · **[All 21 languages][languages]**

Bloodroid Studio is a desktop IDE for Android. A sandboxed Electron interface connects to a native backend written in Blood.

Edit Java, Kotlin and XML, search unsaved changes, check diagnostics and preview layouts offline, even without the Android SDK.

## Download 0.2.0

| Platform | Download | Installation |
| --- | --- | --- |
| Ubuntu 24.04 · amd64 | [`bloodroid-studio_0.2.0_amd64.deb`][ubuntu]<br>95.4 MiB | Open in [App Center][install]. Ubuntu installs the tools for offline Java starter builds. |
| macOS 13+ · Apple Silicon | [`Bloodroid-Studio-0.2.0-arm64.tar.xz`][mac-arm]<br>79.9 MiB | Extract and drag **Bloodroid Studio.app** to Applications. |
| macOS 13+ · Intel | [`Bloodroid-Studio-0.2.0-x64.tar.xz`][mac-intel]<br>88.6 MiB | Extract and drag **Bloodroid Studio.app** to Applications. |
| Windows · x64 · Portable | [`Bloodroid-Studio-0.2.0-windows-x64.7z`][windows]<br>97.7 MiB | Extract the entire archive to a short local ASCII path such as `C:\Bloodroid`. Use ASCII project paths too. Launch `Bloodroid Studio.exe`. |

[SHA256SUMS][checksums] · [Source code (ZIP)][source]

Update the public 0.2.0 preview manually via [GitHub Releases][releases]. It excludes [BloodForge build stage reuse (#5)][pr5], [live device mirroring and deployment improvements (#6)][pr6] and [editor intelligence, preview, terminal and Git improvements (#7)][pr7]. These changes are planned for the next release, pending testing and merge.

**Preview builds.** The [macOS apps][mac] are signed ad hoc and lack Apple notarization. Gatekeeper may block them. The Windows build is unsigned and has only been tested under Wine. Only open builds you trust.

![Editing the Orbit XML layout alongside its live preview][workspace]

## Benchmarks

We opened Orbit, a small Java app, in Bloodroid Studio 0.2.0 and Android Studio Rabbit 3 (2026.2.3 Patch 1) on the same Ubuntu 24.04 x64 VM. We ran one IDE at a time. Each result is the median of three trials, except for unpacked size, measured once.

| Metric | Bloodroid Studio | Android Studio | Δ vs Android Studio |
| --- | ---: | ---: | ---: |
| Java editor ready, warm | 251.59 ms | 5,263.68 ms | −95.22% |
| Java editor ready, cold | 304.60 ms | 6,802.78 ms | −95.52% |
| Idle memory (PSS) | 252.15 MiB | 1,967.23 MiB | −87.18% |
| CPU during cursor movement (% of one core) | 5.416% | 64.577% | −91.61% |
| Unpacked IDE only | 279.49 MB | 3,748.08 MB | −92.54% |
| Gradle clean build | 1,018.43 ms | 1,018.78 ms | −0.03% |

For cold starts, we reset the IDE profile or cache and kept OS caches warm. Unpacked size excludes the SDK, Gradle and the project.

**Gradle build times were nearly identical.** We ran the same external offline build with each IDE open, without the Android Gradle Plugin. These results cover one small project and may differ on larger apps.

[Method and results][perf] · [Raw data (JSON)][data] · [Verification and limitations][verification]

## Run your first app

1. Choose **New project** to create a Java or Kotlin timer in an empty folder, or **Open project** to work in an existing folder.
2. Open **Manage tools** or **Studio setup**. Select **Java & XML** or **Kotlin & XML** and review missing tools and SDK terms. ADB connects to devices. Building also requires a [JDK and Android SDK][setup].
3. Edit `app/src/main/res/layout/activity_main.xml`. The [preview][preview] approximates Android rendering. Check the result on a device.
4. Select **Build**. Only trust projects you have reviewed. Build scripts can run commands with your permissions. Find the signed debug APK in `app/build/outputs/apk/debug/`.
5. Enable USB debugging and authorize a trusted computer, or start a virtual device. Select the target and choose **Run**. Use **Logcat** for logs or **Debug** for Java breakpoints.

[Editor shortcuts][editor] · [USB setup][usb] · [Devices and debugging][devices]

## Project support

- **Direct builds** use the [Blood builder][build] for generated single-module projects with standard scripts. It supports local class JARs and [selected Maven Central dependencies][deps].
- **Gradle** takes precedence when a project has a wrapper. For custom builds without one, install **Gradle compatibility**. Studio runs `:app:assembleDebug` and expects the standard debug APK. Other modules, flavors or renamed outputs may need a separate Gradle workflow.

## Build and test Studio

On Linux x86-64, install Git, Node.js 22.12+, npm, Clang and LLVM 18, GNU coreutils, awk, a linker and standard build tools. Use a graphical desktop with Electron libraries and Chromium sandbox support. The build fetches the [pinned Blood toolchain][blood] unless `BLOOD_ROOT` points to that checkout.

```sh
npm ci
npm run build:native
npm start
```

After closing Studio, run the tests from the repository root.

```sh
npm test
npm run test:desktop
```

[Test prerequisites][tests] · [Desktop architecture and packaging][desktop] · [Native router][router]

[zh]: docs/readme/zh-CN.md
[ja]: docs/readme/ja.md
[es]: docs/readme/es.md
[pt]: docs/readme/pt-BR.md
[hi]: docs/readme/hi.md
[languages]: docs/languages.md
[install]: docs/installer.md
[mac]: packaging/macos/README.md
[workspace]: docs/workspace.png
[perf]: perf/README.md
[data]: perf/orbit.json
[verification]: docs/verification.md
[setup]: docs/setup.md
[preview]: docs/preview.md
[editor]: docs/editor.md
[usb]: docs/devices.md#connect-a-phone-over-usb
[devices]: docs/devices.md
[build]: docs/android-build.md
[deps]: docs/dependencies.md
[blood]: https://github.com/jkindrix/blood/tree/3ceccbd2d0a57d43bf6d45a197fdc90d553eddf2
[tests]: tests/README.md
[desktop]: docs/electron.md
[router]: native/router.blood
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
