# Bloodroid Studio

A Linux x86-64 Android IDE with a native [Blood](https://github.com/jkindrix/blood/tree/3ceccbd2d0a57d43bf6d45a197fdc90d553eddf2) engine and an Electron desktop window. Create a Java/XML focus timer, open an existing Android project in place, or edit source without an SDK.

![Live layout editing and the timer preview](docs/workspace.png)

## Start

Use a Linux desktop with Chromium sandbox support, Git, Node.js 22.12+ with npm, Python 3.10+, LLVM 18, Clang 18, a system linker and standard build tools. Ubuntu 24.04 was used for development. The first build downloads Electron and the pinned Blood bootstrap and runtime. Set `BLOOD_ROOT` to an absolute checkout of the pinned revision to reuse it.

```sh
npm ci
npm run build:native
npm start
```

Choose a project folder. For a new app, choose an empty parent directory, click **New Android project**, and enter the name, application ID and a new or empty destination. To skip the opening chooser, run `npm start -- /absolute/path/to/project`. Use the project menu next to the logo to create or open another project, add files or save all changes.

Run `npm run package:linux` to build the local x64 directory and tar.xz package. Python must remain on PATH. See [Electron setup and packaging](docs/electron.md) for details.

## Work in the editor

- **Project** opens files in tabs. Ctrl+S saves the current tab and Ctrl+Shift+S saves all. The host checks for changes on disk before replacing a file. Copy any conflicting edits before closing and reopening a tab.
- **Search** with Ctrl+Shift+F includes unsaved tabs. Click a result to select its text. Ctrl+F and Ctrl+H find and replace within the active file. Ctrl+T lists current symbols and Android resources. Ctrl+G jumps to a line. See [editor shortcuts](docs/editor.md).
- **Problems** links to unfinished strings, delimiters, malformed XML and [resource diagnostics](docs/index.md). Resource indexing runs on open, refresh and save. Build output contains compiler diagnostics.
- **Layout preview** follows XML edits, including changes to string resources and shape drawables. Choose a screen size and rotate the device. See [preview coverage](docs/preview.md).

## Build, run and debug

Install a JDK including `javac`, `keytool` and `jdb`, Android SDK platform and build tools, and platform-tools for ADB. Set `ANDROID_HOME` and put the JDK tools on PATH.

1. **Build** or Ctrl+B saves files and builds a signed debug APK. Confirm trust only for projects whose build scripts you trust. A project wrapper takes precedence, followed by installed Gradle for Gradle projects. The starter uses AGP 8.7.3 and compile SDK 35. With neither Gradle command available, the [SDK builder](docs/android-build.md) handles simple Java/XML apps directly. Look in `app/build/outputs/apk/debug/app-debug.apk`.
2. **Devices** lists ADB devices and installed AVDs. Connect and authorize a USB device or start an AVD, then refresh and select it in the toolbar. **Run** or F5 builds, installs with replacement and launches the activity. **Logcat** retrieves a snapshot for the running app. **Stop** force-stops the selected package.
3. **Debug** builds, deploys and attaches JDB through ADB port forwarding. Place the cursor on a Java statement and choose **Breakpoint here**, then trigger the code on the device. Use **where**, **locals**, **next**, **step** and **cont**. Use **exit** to detach. Studio tracks forwards it created and leaves preexisting forwards alone. See [device setup](docs/devices.md).

![Java symbols and a successful build in packaged Electron](docs/debug-build.png)

## Implementation and limits

[core.blood](core.blood) scans Java, Kotlin and XML, extracts symbols and syntax diagnostics, searches batched text with a prefix table, validates package structure, generates file plans and sequences build and deployment actions. [android_index.blood](core/android_index.blood) scans and links Android resources. Both compile to native executables. The Python standard-library host uses a token-protected loopback API, translates UTF-8 offsets to UTF-16 and invokes local tools. The editor and preview are custom browser modules.

- Source files must be UTF-8 and at most 512 KiB. The workspace lists up to 10,000 supported files. Hidden directories, generated output and symlinks are excluded. Search uses ASCII case folding, up to 8 MiB of text and 200 matches. Tab switching retains scroll and selection and resets undo history.
- Highlighting and source diagnostics are lexical. Full semantic analysis, project refactoring, Compose preview, NDK debugging and Android Studio plugin compatibility are outside this version. XML rendering approximates a subset of Android views. The preview reads up to 100 default values and drawable files.
- Builds assume a single `app` debug APK. Use Gradle for Kotlin, external dependencies and manifest merging. Debugging attaches after launch, so early startup breakpoints may be missed.

## Verify

```sh
npm run build:native
npm run test:electron
npm run test:desktop
python3 -m venv /tmp/bloodroid-test
. /tmp/bloodroid-test/bin/activate
pip install playwright
python -m playwright install chromium
python -m unittest discover -s tests -v
python perf/workspace.py
```

Set `STUDIO_APK=1` for the GUI build check with the SDK installed. The desktop smoke test requires a graphical session or Xvfb. See [native benchmarks](perf/README.md) and [verification notes](docs/verification.md) for measurements, test coverage and gaps.

## Merge order

1. [PR #1 — Bloodroid Studio desktop IDE](https://github.com/mohakchakraborty2004/bloodroid-studio/pull/1) targets `main` directly. No prerequisite PRs are needed for the IDE.
