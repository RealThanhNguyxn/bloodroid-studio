# macOS preview 0.1.2

Choose `arm64` for an Apple chip and `x64` for an Intel processor under **About This Mac**. The preview targets macOS 13 or newer. Extract the matching `.tar.xz` file and drag **Bloodroid Studio.app** to Applications. The app is signed ad hoc, without an Apple Developer ID or notarization. Gatekeeper may block it. Only open a build you trust.

Open or create a project, then follow the [USB setup steps](../../docs/devices.md#connect-a-phone-over-usb). The app embeds Python 3.12, Electron and two native Blood executables. Android Platform Tools can be installed independently with your consent. **Studio setup → Android build tools** can install a JDK, the Android SDK and Gradle. Studio uses the per-user directory `~/Library/Application Support/bloodroid-studio`. Existing SDK emulators are supported. The disposable Linux Android-x86 guest is unavailable on macOS.

## Build on x86-64 Linux

Use Python 3.12, Clang and LLVM 18, GNU tar, XZ, unzip, Zig 0.13.0 and [rcodesign 0.29.0](https://github.com/indygreg/apple-platform-rs/releases/tag/apple-codesign/0.29.0) on PATH. From the repository root, point `BLOOD_ROOT` at a full [jkindrix/blood checkout](https://github.com/jkindrix/blood/tree/3ceccbd2d0a57d43bf6d45a197fdc90d553eddf2) at `3ceccbd2d0a57d43bf6d45a197fdc90d553eddf2` including bootstrap, runtime and license files.

Prepare a cache outside the repository. Download these upstream archives unchanged. The packager checks their SHA-256 values and the Certifi CA bundle before use.

- [Electron 45.8.3](https://github.com/electron/electron/releases/tag/v45.8.3) with `electron-v45.8.3-darwin-arm64.zip` and `electron-v45.8.3-darwin-x64.zip`
- [Python Build Standalone 20261215](https://github.com/astral-sh/python-build-standalone/releases/tag/20261215) with `cpython-3.12.16+20261215-aarch64-apple-darwin-install_only_stripped.tar.gz` and `cpython-3.12.16+20261215-x86_64-apple-darwin-install_only_stripped.tar.gz`

```sh
export BLOOD_ROOT=/path/to/blood
cache=/path/to/cache
python3 -m pip install --no-deps --target "$cache/certs" certifi==2026.11.20
python3 packaging/macos/package.py arm64 "$cache" dist
python3 packaging/macos/package.py x64 "$cache" dist
```

Each invocation builds `core.blood` and `core/android_index.blood` with the pinned Blood seed and its runtime. LLVM optimizes the linked IR and Zig links the target executable. The two synchronous programs use no continuation handlers. The small C adapter traps unexpected suspension. Packaging copies the shared host and editor from this checkout, trims Electron locales to English, signs the bundle ad hoc and writes `dist/Bloodroid-Studio-0.1.2-ARCH.tar.xz`. The archive includes timestamps, so the output hash may differ between builds.

## Check a build

Run the [shared tests](../../README.md#verify), including `test_usb.py` and the Playwright phone test in `test_studio.py`. On a Mac, unpack the archive, run `codesign --verify --deep --strict --verbose=2 "Bloodroid Studio.app"`, launch through Finder, and test a phone with the Devices panel open. Check unauthorized, connected, screen capture and disconnect. Confirm a previously selected phone disappearing leaves the toolbar without a target. Reconnect and choose the serial again.

The cross-build and automated checks on Linux cover packaging, simulated Finder paths, the Mac renderer, real Linux ADB discovery and synthetic phone responses. Native macOS startup, an actual USB phone, and the complete Mac tool download and build flow still require hardware testing.
