# Bloodroid Studio

An Android IDE for Linux x86-64 with a [macOS preview](packaging/macos/README.md). It uses a native [Blood](https://github.com/jkindrix/blood/tree/3ceccbd2d0a57d43bf6d45a197fdc90d553eddf2) engine and an Electron desktop window. Create a Java or Kotlin focus timer with an XML layout, open an existing Android project in place, or edit source without an SDK.

![Live layout editing and the timer preview](docs/workspace.png)

## Install on Ubuntu 24.04 x86-64

1. Open the provided `bloodroid-studio_0.1.0_amd64.deb` with Ubuntu App Center. Choose **Install**. Ubuntu downloads missing dependencies from Main and Universe. Launch **Bloodroid Studio** from Applications.
2. Choose **New project**, enter an app name and application ID, and select a new or empty folder. Leave **Java · XML** selected to work offline. **Open project** opens an existing folder in place. Studio waits for your selection before scanning files.
3. Choose **Build** and review the trust prompt. The build panel reports the signed debug APK path. Project scripts can run commands and access the network. Only trust code you know.

![Welcome screen showing local and optional development tools](docs/welcome.png)

**Manage tools** on the welcome screen and **Studio setup** on the toolbar show the same options. Installation is per user. You can close the panel during a download, reopen it to see progress, cancel or retry. Keep Studio running during setup.

| Optional component | Download | Use |
|---|---|---|
| Kotlin & XML | About 82 MB | Build simple Kotlin or mixed Java/Kotlin projects locally. If prompted on the first build, finish setup and click Build again. |
| Gradle & Android SDK | About 500 MB plus 200 MB of plugin dependencies | Use Gradle 8.9, Android Gradle Plugin 8.7.3 and Android API 35. Review both Google agreements before deciding to install. |
| Virtual device | 966 MB | Run isolated Android 9 tests. Allow 4 GiB of free disk and 4 GiB of guest RAM. |

See [Ubuntu installation](docs/installer.md) and [tool setup and recovery](docs/setup.md). The installer is a separate review artifact. This repository contains source and package recipes.

## Build Studio from source

Use a Linux desktop with Chromium sandbox support, Git, Node.js 22.12+ with npm, Python 3.10+, LLVM 18, Clang 18, a system linker and standard build tools. Ubuntu 24.04 was used for development. The first build downloads Electron and the pinned Blood bootstrap and runtime. Set `BLOOD_ROOT` to an absolute checkout of the pinned revision to reuse it.

```sh
npm ci
npm run build:native
npm start
```

Pass a project to `npm start -- /absolute/path/to/project` to skip the welcome screen. Run `npm run package:deb` to build the Ubuntu installer or `npm run package:linux` for the local x64 directory and tar.xz archive. The portable version needs Python and Android tools on the host. See [Electron setup and packaging](docs/electron.md).

## Work in the editor

- **Project** opens files in tabs. Ctrl+S saves the current tab and Ctrl+Shift+S saves all. The host checks for changes on disk before replacing a file. Copy any conflicting edits before closing and reopening a tab.
- **Search** with Ctrl+Shift+F includes unsaved tabs. Click a result to select its text. Ctrl+F and Ctrl+H find and replace within the active file. Ctrl+T lists current symbols and Android resources. Ctrl+G jumps to a line. See [editor shortcuts](docs/editor.md).
- **Problems** links to unfinished strings, delimiters, malformed XML and [resource diagnostics](docs/index.md). Resource indexing runs on open, refresh and save. Build output contains compiler diagnostics.
- **Layout preview** follows XML edits, including changes to string resources and shape drawables. Choose a screen size and rotate the device. See [preview coverage](docs/preview.md).

## Build, run and debug

For a USB phone, open **Devices → Refresh devices**. If ADB is missing, select **Install Platform Tools** and review Google’s terms. A phone connection works independently of the Android build setup. See [USB setup and troubleshooting](docs/devices.md#connect-a-phone-over-usb).

1. **Build** or Ctrl+B saves files and builds a signed debug APK at `app/build/outputs/apk/debug/app-debug.apk`. A project wrapper takes precedence. Studio uses managed Gradle for projects with Gradle settings when setup is complete. Otherwise the [direct builder](docs/android-build.md) handles simple Java or Kotlin projects against the installed Android platform. The Ubuntu package provides API 23.
2. **Devices → Start virtual device** offers [image setup](guest/IMAGE.md) if needed. Start it after setup and wait for **Android 9 · Studio** in the toolbar. Software emulation can take several minutes to boot and install the first APK. You can also authorize a USB device or start an existing Android Virtual Device and refresh. **Run** or F5 builds, installs with replacement and launches the activity. Choose **View screen** for periodic screenshots, taps, Back, Home and Wake. **Logcat** reads logs for the running app. **Stop** stops that app. **Stop virtual device** discards the entire guest session.
3. **Debug** builds, deploys and attaches JDB through ADB port forwarding. Place the cursor on a Java statement and choose **Breakpoint here**, then trigger the code on the device. Use **where**, **locals**, **next**, **step** and **cont**. Use **exit** to detach. Studio tracks forwards it created and leaves preexisting forwards alone. See [device setup](docs/devices.md).

![Orbit running on Android 9 inside Studio’s device panel](docs/device-panel.png)

## Implementation and limits

[core.blood](core.blood) scans Java, Kotlin and XML, extracts symbols and syntax diagnostics, searches batched text with a prefix table, validates package structure, generates file plans and sequences build and deployment actions. [android_index.blood](core/android_index.blood) scans and links Android resources. The [image builder](guest/image.blood), [provisioner](guest/provision.blood) and [guest runner](guest/runner.blood) are also written in Blood. They use a verified Android-x86 distribution, Linux filesystem tools, QEMU and ADB. All five compile to native executables. The Python standard-library host uses a token-protected loopback API, translates UTF-8 offsets to UTF-16 and invokes local tools. The editor and preview are custom browser modules.

- Source files must be UTF-8 and at most 512 KiB. The workspace lists up to 10,000 supported files. Hidden directories, generated output and symlinks are excluded. Search uses ASCII case folding, up to 8 MiB of text and 200 matches. Tab switching retains scroll and selection and resets undo history.
- Highlighting and source diagnostics are lexical. Full semantic analysis, project refactoring, Compose preview, NDK debugging and Android Studio plugin compatibility are outside this version. XML rendering approximates a subset of Android views. The preview reads up to 100 default values and drawable files.
- Builds assume a single `app` debug APK. Use Gradle for external dependencies and manifest merging. The disposable [virtual device](guest/RUN.md) runs an old Android release for local testing only. It has restricted networking and a loopback ADB port. Keep sensitive data out of it. Debugging attaches after launch, so early startup breakpoints may be missed.

## Verify

```sh
npm run build:native
npm run test:electron
npm run test:desktop
build/runner --self-test
python3 -m venv /tmp/bloodroid-test
. /tmp/bloodroid-test/bin/activate
pip install playwright
python -m playwright install chromium
python -m unittest discover -s tests -v
python perf/workspace.py
```

Set `STUDIO_APK=1` for the GUI APK build check. The real Kotlin build test uses tools installed from Studio setup. The [guest tests](guest/RUN.md) include a separate cold boot and UI check. The desktop smoke test requires a graphical session or Xvfb. See [native benchmarks](perf/README.md) and [verification notes](docs/verification.md) for measurements, test coverage and gaps.

## Merge order

1. [PR #1 — Bloodroid Studio desktop IDE](https://github.com/mohakchakraborty2004/bloodroid-studio/pull/1) targets `main` directly. No prerequisite PRs are needed for the IDE.
2. [PR #2 — USB discovery and standalone Platform Tools setup](https://github.com/mohakchakraborty2004/bloodroid-studio/pull/2) follows the merged desktop IDE changes in #1.
