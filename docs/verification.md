# Bloodroid Studio 0.2.0 verification

The packaged source is [dfb81d6](https://github.com/mohakchakraborty2004/bloodroid-studio/tree/dfb81d64363808f6ba2aebcb3a9200707b388f6a). The checks below distinguish desktop behavior, real builds, fixture-based device tests and platform-specific gaps.

## Linux desktop and build checks

The Ubuntu 24.04 amd64 package was 99,995,324 bytes (95.4 MiB), SHA-256 `08aed9a6536c274a62a8ed51cdc0d06cb6c1d935444b746a9badbfa7fb8658f3`. The application under `/opt/bloodroid-studio` occupied 279,481,199 bytes. The whole unpacked installer payload, including the desktop entry, launcher and icon, measured 279,489,462 bytes by `du -sb`. These figures exclude Ubuntu dependencies. The container can vary with timestamps. A separate clean build of the same source reproduced all 11 packaged Blood executables byte for byte. The 31 application files were checked against the build and tracked sources.

The [test suites](../tests/README.md) passed 125 checks with zero failures and zero skips before the Studio comparison. The updated three-test benchmark suite then passed separately, including the new indexing timeline test. Run the standard checks with `npm test` after building. To reproduce the expanded run, supply the pinned Blood source checkout, an installed Android SDK and JDK, matching Playwright Core and Chromium, and the verified Kotlin cache and SDK command-line tools described in the test guide. Set `BS_KOTLIN_CP`, `BS_KOTLIN_STDLIB` and `BS_R8` as described in [Android builds](android-build.md). The network options fetch test dependencies from Maven Central and public license texts.

```sh
BS_APK=1 BS_LIVE_TERMS=1 BS_DEPS_NETWORK=1 BS_DEPS_APK=1 \
  node --test --test-concurrency=2 native/*.test.cjs perf/*.test.cjs tests/*.test.cjs
```

The [Electron smoke test](electron.md) passed. The [desktop acceptance test](../tests/README.md#live-electron) launched the actual application extracted from the package under Xvfb. It created both starter projects, edited XML and string resources, searched unsaved buffers, saved and reopened the project, checked diagnostics, imported a folder, cancelled a trust prompt and built a signed Java APK. The headless development harness ran with sandbox restrictions relaxed for testing. The packaged launcher retains its sandbox settings.

A separate clean Ubuntu 24.04 minimal installation used APT with recommendations disabled. The complete install including dependencies fetched 360 MB and added 1,080 MB on that image. The desktop entry launched as an ordinary user with Chromium sandboxing enabled, Java 17 and ADB ready and no system Node installation. The editor highlighted source, opened the trust prompt and built the Java app offline. The signed APK passed v1/v2/v3 checks. The separate installer smoke test and package audit passed.

![Live layout editing in the Ubuntu package](workspace.png)

![Completed direct build in the Ubuntu package](debug-build.png)

## Tool installation and compilation

- Direct Java and mixed Kotlin/Java APKs passed signing checks. The mixed build included the Kotlin runtime in DEX. Tests covered APK and DEX reuse, resource ID changes, a mid-build edit, cache tampering and stale output after failed builds.
- Real Maven Central dependencies compiled and ran in Java. Online and offline APK checks found both a declared library and its transitive dependency in DEX. Local class JAR changes invalidated the cache.
- Linux tests exercised Gradle 8.9 with a custom task, an up-to-date rerun, a failing wrapper and a long diagnostic tail. These tests do not establish compatibility with arbitrary Gradle plugins or project layouts.
- SDK Manager 12 and 19 returned version information from paths containing spaces on Linux. The controlled Mac layout used `Library/Application Support`. Separate checks exercised Kotlin 2.1.21, API 35, Build Tools 34, D8 8.7.18, alignment and v1/v2/v3 signature verification.
- Setup reads existing tools before offering downloads. Live Google agreement retrieval passed. Acceptance, expiry, changed text, damaged archives, interrupted installs and retries were exercised with fixtures. **No Google SDK license was accepted during verification.**

![Independent setup choices in the Linux application](setup.png)

## Android run and debug

The native JSON, system and guest tests and `build/runner --self-test` passed. Fixture transports covered device selection, unauthorized and offline states, screen images and taps, Logcat filtering, debugger launch failures and cleanup of owned forwards. A real JDB session reached a breakpoint, inspected locals and stepped through a local Java process.

The Linux guest worker started a real Android-x86 9.0-r2 session. Cold boot took 809 seconds with QEMU software emulation under concurrent load. The first activity launch reported an Android timeout during a System UI stall. The retry succeeded. This test used the native device worker and the [Orbit benchmark project](../perf/README.md) with its modified “Focus clock” label.

- Installed and launched the signed APK. Its SHA-256 was 5e0a918b9e7593075629e648d19ff95b6cd389884cc0dd9e03c811c423957ac9.
- Attached JDB, inspected threads, tapped Start and hit a breakpoint at MainActivity.java line 43. The stack showed the click handler. Continued execution and detached. The debugger removed its ADB forward.
- Captured the screen through the guest's private ADB connection, observed the timer count down from 25:00 to 24:53 and read PID-filtered Logcat output.
- Ran the app again, stopped it and verified that the app process had exited. Closing the guest left no QEMU process or private socket.

![Orbit running on the Android 9 guest after a Start tap](orbit-android.png)

## Mac package checks

Each archive passed the [Mac installer checks](../packaging/macos/README.md#verification) on Linux. Each app included eight native Blood workers, 36 signed Mach-O binaries and 63 sealed resources. Both payloads had 28 application files. The checks covered architecture, signing page digests, sealed resources and packaged source assets.

| Mac | Archive bytes | SHA-256 |
| --- | ---: | --- |
| Apple Silicon | 83,737,540 | b383e8a832eb2f23805960b636f8d643de3e89813c0195df4bb40ad87c24fcb5 |
| Intel | 92,868,156 | 1f59dcf7522b5ec4243c3d28dd3b7c5eb18647dcb3ad8fbbbff251371b749fd1 |

The [Mac previews](../packaging/macos/README.md) use ad-hoc signing. No physical Mac or USB phone was available. Linux path tests and cross-linking cannot establish Gatekeeper behavior, Finder launch, device authorization or runtime performance on macOS. The disposable Android-x86 guest is Linux only.

## Coverage limits

The editor uses lexical and structural checks. Compiler diagnostics and on-device results remain necessary. Layout preview is approximate, and the direct builder has a [defined project subset](android-build.md#how-studio-chooses-a-build).

## Fresh Linux comparison

The [benchmark report](../perf/README.md) and [trial data](../perf/orbit.json) cover the same Orbit sources on one VM. Three cold and three warm launches per editor gave median warm startup times of 252 ms for Bloodroid and 5,264 ms for Android Studio. External Gradle clean builds were within 1 ms of each other at about 1.02 seconds. Indexing covers different scopes. All 21 benchmark APK checks passed, including the separate direct builder trials.
