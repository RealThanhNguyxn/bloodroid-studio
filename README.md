# Bloodroid Studio

Bloodroid Studio is a desktop IDE for Android projects. Open an existing folder or create a Java or Kotlin focus timer with an XML layout. The editor, search, diagnostics and layout preview work offline without the Android SDK.

![Editing Orbit’s XML layout with a live preview](docs/workspace.png)

## Start on your computer

- **Ubuntu 24.04 x86-64** · Install `bloodroid-studio_0.2.0_amd64.deb` in App Center. Ubuntu supplies the JDK, Android API 23, build tools and ADB as dependencies. After installation you can build the Java starter offline. See [Ubuntu installation](docs/installer.md).
- **macOS 13 or newer** · Extract the preview archive for Apple Silicon (arm64) or Intel (x64) and drag **Bloodroid Studio.app** to Applications. The preview is signed ad hoc and lacks Apple notarization. Gatekeeper may block it. See [Mac builds](packaging/macos/README.md).

The repository contains source and packaging recipes. Review builds are distributed separately.

1. Select **New project**, choose a language, enter an app name and application ID, then choose a new or empty folder. **Open project** imports an existing folder in place.
2. Open **Manage tools** from the welcome screen or **Studio setup** in the editor. Select **Java & XML** or **Kotlin & XML** if your build tools are missing. Studio lists the missing components and estimated download. Review any terms before deciding whether to proceed.
3. Open `app/src/main/res/layout/activity_main.xml`, edit a label and check the preview. **Build** saves changes and asks you to trust the project. Only build code you trust. Project scripts can run commands with your permissions.
4. A successful build produces a signed debug APK under `app/build/outputs/apk/debug/`. Choose a device in the toolbar and select **Run**.

**ADB ready but Java or Kotlin missing on a Mac?** ADB handles the phone connection. Studio checks build tools separately. Choose the missing language in **Studio setup** and expand **Installation details** to inspect detected paths. Studio reuses installed tools and installs missing SDK archives directly. Paths such as `~/Library/Application Support/bloodroid-studio` stay intact. See [setup and recovery](docs/setup.md).

## Edit and navigate

- Open multiple files in tabs. Save one file or all edits. If a file changed on disk, Studio warns you before replacing it. See [editor shortcuts](docs/editor.md).
- **Search** includes unsaved edits. Select a result to jump to the match. The symbol picker navigates source declarations and Android resources.
- **Problems** links to delimiter errors, unterminated strings, malformed XML and [resource diagnostics](docs/index.md). Build output contains compiler diagnostics.
- **Layout preview** tracks unsaved XML, strings and supported shape drawables. Rotate the display and change the device size. This is an [approximate layout preview](docs/preview.md). Check the result on Android.

## Build, run and debug

The [Blood builder](docs/android-build.md) compiles the starter directly with Android and JDK tools. It verifies inputs and signed output before reusing an APK. Changing a label can reuse DEX. Changes to generated resource IDs trigger recompilation. A mid-build source change prevents publishing the stale direct result.

Generated projects support [local class JARs and a subset of Maven Central dependencies](docs/dependencies.md), including transitive dependencies and verified offline reuse. A project wrapper takes precedence. Install **Gradle compatibility** for custom projects without a wrapper. The fallback targets `:app:assembleDebug` and expects the standard debug output. Custom modules, flavors and renamed APKs may require an external workflow.

- **USB phone** · Connect an unlocked phone with a data cable, enable USB debugging and authorize the trusted computer. Select File Transfer if asked for a USB mode. Open **Devices → Refresh devices**. If ADB is missing, **Install Platform Tools** works independently of language setup. See [USB troubleshooting](docs/devices.md#connect-a-phone-over-usb).
- **Virtual device** · Start an existing Android Virtual Device or, on Ubuntu, install the optional [Android 9 image](guest/IMAGE.md) and choose **Start virtual device**. Software emulation can take several minutes. Stopping the disposable guest discards its data.
- **Run** installs the APK with replacement and launches its activity. **View screen** supports periodic screenshots, taps and navigation keys. **Logcat** reads logs for the running app. **Stop** ends that app.
- **Debug** attaches JDB through ADB forwarding. Place the cursor on a Java statement and choose **Breakpoint here**. Trigger the code and inspect it with `where`, `locals`, `next`, `step` and `cont`. Enter `exit` to detach. See [devices and debugging](docs/devices.md).

## Build Studio from source

Use Linux x86-64 with Git, Node.js 22.12 or later, npm, Clang and LLVM 18, awk, a system linker, standard build tools and a graphical desktop with Electron's dependencies and Chromium sandbox support. The build fetches the [pinned jkindrix/blood seed and runtime](https://github.com/jkindrix/blood/tree/3ceccbd2d0a57d43bf6d45a197fdc90d553eddf2). Set `BLOOD_ROOT` to an existing checkout of that revision to reuse it.

```sh
npm ci
npm run build:native
npm start
```

Use `npm start -- "/absolute/path/to/project"` to start in a project. Use `npm run package:deb` for Ubuntu or `npm run package:linux` for a portable Linux archive. Portable users supply the host libraries and Android build tools. See [desktop packaging](docs/electron.md) and [Mac cross-compilation](packaging/macos/README.md).

The sandboxed Electron window handles the interface, file picker and IPC. Each request goes over stdin to the [Blood router](native/router.blood). It scopes projects to a window, checks identity and trust, coordinates concurrent operations and starts the appropriate [native worker](native/). No web server is needed. The [Linux guest utilities](guest/) are also written in Blood. Android compilers, SDK tools, ADB, JDB, QEMU and optional Gradle remain external tools.

## Verify

```sh
npm test
npm run test:desktop
```

See [test prerequisites and live desktop checks](tests/README.md), [verification results and limits](docs/verification.md) and [performance measurements](perf/README.md).

## Merge order

1. [#1 Desktop IDE](https://github.com/mohakchakraborty2004/bloodroid-studio/pull/1) was merged.
2. [#2 USB discovery and Platform Tools](https://github.com/mohakchakraborty2004/bloodroid-studio/pull/2) was merged.
3. [#3 Native Blood backend](https://github.com/mohakchakraborty2004/bloodroid-studio/pull/3) contains the integrated rewrite for review against `main`.
