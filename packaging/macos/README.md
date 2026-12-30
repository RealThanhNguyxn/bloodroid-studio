# Bloodroid Studio for macOS

Choose **arm64** for Apple Silicon or **x64** for Intel. The preview targets macOS 13 or newer. Extract the matching archive and drag **Bloodroid Studio.app** to Applications. The application is signed ad hoc without an Apple Developer ID or notarization. Gatekeeper may block it. Only open a build you trust.

Use Studio setup to install Android tools. Managed data lives in `~/Library/Application Support/bloodroid-studio`. Connect a phone using the [USB setup instructions](../../docs/devices.md#connect-a-phone-over-usb). The disposable Android-x86 guest requires Linux.

## Cross-build on Linux x86-64

Use Node.js 22.12 or newer, npm, Clang and LLVM 18, awk, GNU tar, XZ, unzip, Zig 0.13.0 and [rcodesign 0.29.0](https://github.com/indygreg/apple-platform-rs/releases/tag/apple-codesign/0.29.0) on PATH. Point `BLOOD_ROOT` at a [jkindrix/blood checkout](https://github.com/jkindrix/blood/tree/3ceccbd2d0a57d43bf6d45a197fdc90d553eddf2) at the revision pinned by `build.sh`, with bootstrap, runtime and license files present.

Place the [Electron 45.8.3](https://github.com/electron/electron/releases/tag/v45.8.3) archive for each desired target in a cache outside the repository. Keep the upstream filenames `electron-v45.8.3-darwin-arm64.zip` and `electron-v45.8.3-darwin-x64.zip`. The packager checks their SHA-256 hashes before extraction.

```sh
export BLOOD_ROOT=/path/to/blood
npm run package:mac -- all /path/to/cache dist
```

Replace `all` with `arm64` or `x64` to build one architecture. The build emits optimized bitcode once per Blood worker and links it for each target. The synchronous runtime adapter traps unexpected suspension. Each bundle includes the same eight native workers, UI assets, project templates and license notices. The packager trims Electron locales to English, updates the app and helper names, and signs the assembled bundle. It writes `Bloodroid-Studio-<version>-<arch>.tar.xz` to the output directory.

## Verification

Extract each archive into a separate empty directory. From the repository root, run the following with the extracted path and matching architecture.

```sh
node tests/installer-mac.cjs "/path/to/Bloodroid Studio.app" arm64
```

The Node check examines Mach-O architectures, ad-hoc CodeDirectory page hashes, sealed resource hashes, helper names, links and worker presence. On macOS, also run `codesign --verify --deep --strict --verbose=2 "Bloodroid Studio.app"`, launch from Finder and exercise the Android tool setup and USB flow. Linux cross-build checks cannot establish Gatekeeper acceptance or native macOS runtime behavior.
