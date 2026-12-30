# Integration checks

## Ubuntu 24.04 x86-64

The verification build used the feature branch at `9c0ee2f`. A clean export from GitHub compiled with the pinned Blood compiler produced five native programs byte-for-byte identical to those extracted from the installer. The 99,689,060-byte review package has SHA-256 `52f15e9546cf763213537b0f59a8385fa455bca57b28ea4a712fa6c2d45d1325`. Rebuilding the archive can change container timestamps.

- **95 Python and Chromium tests** passed with Playwright, `STUDIO_APK=1` and a local Kotlin tool cache. They cover host authorization, edits, unsaved search, navigation, diagnostics, XML preview, project switching, both templates, actual signed APK builds, setup cancellation and retry, simulated SDK installation, and device routing. The [README](../README.md#verify) gives the commands.
- **Seven Node tests** and the Electron smoke test passed. A disposable Xvfb development harness disabled the OS sandbox externally because the host disallowed user namespaces. The packaged launcher keeps the sandbox enabled. The exact archive above passed a separate [clean Ubuntu APT install](installer.md) with recommendations disabled. The non-root desktop entry launched a sandboxed renderer, the welcome screen detected Java and ADB, and a Java project built and passed v1, v2 and v3 signature checks offline. The installed host smoke test also passed. App Center itself was not exercised.
- **Fresh-profile Kotlin setup** was exercised using the extracted Electron application. The initial direct build offered setup. The user-initiated download verified Kotlin 2.1.21 and D8. The second build produced a zip-aligned APK with v1, v2 and v3 signatures. D8 warned about newer Java types missing from Ubuntu's Android 23 platform. See [direct builder limits](android-build.md).
- **SDK and Gradle** review fetched and showed both verified Google agreements. Acceptance was disabled initially. Consent and SDK installation were tested with fixtures. No real Google SDK licenses were accepted. The Gradle distribution and command-line tools ZIP checksums and online/offline plugin resolution were verified separately. Task discovery, manifest processing, resource generation and signing checks passed. Full Gradle assembly requires the licensed API 35 platform and remains unverified.
- **Native guest** checks passed for the provisioner, image builder and runner self-test. The [provisioning tests](../guest/IMAGE.md) exercised failed and interrupted transfers, retries, corrupt input, file hashes, overwrite refusal, and read/write access to the ext4 image. The verified 966 MB distribution was downloaded and assembled locally. The ISO and virtual disk are excluded from both Git and the installer.

## Android run and debug

The initial host lacked Google's emulator executable and configured AVDs. The [Blood runner](../guest/RUN.md) booted Android-x86 9.0-r2 on QEMU with software emulation and a private ADB server. A standalone cold boot took about 251 seconds and the first APK installation took about 140 seconds. A second boot overlapping another software emulator took 602 seconds. The staged Electron app selected the ready guest, built and installed Orbit, then Android reported a 6.147-second activity launch. Clicking **Start session** on the embedded device screen changed the timer to 24:59 and the button to **Pause**.

- Java and Kotlin starter APKs installed and launched. The installed Java APK matched the input SHA-256. The timer counted down from 25:00, paused and reset to 25:00.
- The Studio host attached JDB to the Android app over JDWP, listed the main thread and retrieved Logcat. Stop removed the app process and the owned forward. A separate JVM test hit a breakpoint, read locals, stepped and detached.
- The first graphical automation session terminated during a reinstall. After that install finished, the app extracted from the exact review package reconnected to the isolated guest. **Debug** built and deployed the Java project and **threads** listed the running main thread. **Exit**, **Stop** and **Stop virtual device** completed. The runner reported stopped, QEMU and its ADB server exited, and the private socket was gone.
- Physical USB, KVM acceleration and Google AVD execution were not tested. Android 9 is suitable for isolated compatibility tests only. Test current Android behavior on an appropriate newer device.

![Orbit counting down on the Android-x86 guest](orbit-android.png)

![Java symbols and build in the earlier portable app](debug-build.png)

![JDB listing threads for the Android guest in the packaged app](android-debug.png)

## Performance

The two final optimized executables measured **47,744 bytes** for the document engine and **55,936 bytes** for the Android index. All 17 core and five index comparison fixtures matched the seed release builds. Earlier benchmark snapshots in [perf](../perf/README.md) identify their specific revisions. An earlier portable Linux build measured 87.0 MiB compressed and 265.3 MiB unpacked, including Electron.

`python perf/workspace.py` measured 21 iterations after two warmups on Chromium 161 with a generated eight-file project, 1,963 bytes of Java and a 1440 × 900 viewport. Median and p95 were 36.0 and 37.9 ms for an input event through updated keyword markup, and 64.2 and 65.5 ms for a query change through new search results. These include the 20 ms and 60 ms delays used for small inputs, loopback requests, native work and DOM updates. They exclude physical input, screen presentation and Electron startup. Hardware and workload affect these results.
