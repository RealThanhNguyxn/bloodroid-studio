# Native performance

The standalone build uses the [pinned Blood seed](https://github.com/jkindrix/blood/tree/3ceccbd2d0a57d43bf6d45a197fdc90d553eddf2) and its runtime sources on Linux x86-64. Set BLOOD_ROOT to that checkout and install LLVM and Clang 18. Run the following from the repository root.

```sh
perf/native.test.sh
perf/native.sh "$BLOOD_ROOT" native/analysis.blood build/analysis
RUNS=31 node perf/bench.cjs build/analysis
```

The helper builds the runtime IR once per output directory. The key covers the seed, runtime sources, and local ABI adapters. The adapters remove duplicate declarations and the runtime entry point, supply missing intrinsics and restore variadic POSIX signatures for Darwin arm64. LLVM internalizes everything except main, removes unused code and runs O2 across modules. Clang links dispatch support from the upstream archive and strips unused sections and symbols. Use BS_EMIT_BC=1 or a .bc destination to stop before linking. Package only executables. The minimal seed release fallback lacks the FFI normalization required by multi-module workers.

Use Node 22 or newer for the measurements. Each analysis sample includes process creation, request and response pipes and exit. The fixture includes Java and XML editing, a 256 KiB comment, UTF-16 and malformed input checks, a 56-hit search, unsaved edits and 128 layout files. Three warmups precede each timed series. Pass additional executables to rotate their order each round. Every response must match the first executable byte for byte and pass a workload-specific check. The output includes file lengths, raw milliseconds, medians and nearest-rank p95. Pin to an available CPU with taskset for less scheduler noise.

## Direct Android builds

```sh
RUNS=3 node perf/builds.cjs build/builder /path/to/standard/Orbit
```

Use the standard Java Orbit project (com.example.orbit, Focus timer) with no custom tasks. Set JAVA_HOME, ANDROID_HOME and PATH for the Android toolchain. Use trusted fixtures only. The harness copies sources and Gradle descriptors to a disposable directory, runs the builder with an empty app/build, edits Focus timer to Focus clock for DEX reuse, then repeats the identical build for APK reuse. It checks cache messages, verifies signatures and alignment and inspects package identity and resources outside the timer. Each sample covers a complete native builder request. The first run can include signing key creation. These are separate from external Gradle timings.

## Packaged Linux comparison

`orbit.json` contains measured baselines from three launches per condition on one Ubuntu 24.04 x86-64 VM (four AMD EPYC 9V74 vCPUs, 31.3 GiB RAM). Android Studio build AI-262.10968.63.2623.17261753 and Bloodroid Studio 0.1.0 ran sequentially on that VM. Warm startup comes from dedicated, frame-confirmed trials. Other warm measurements come from the activity trials. Each unpacked app size is a single observation. The desktop script compares against these saved runs. On different hardware, use the raw samples and remeasure local baselines before drawing comparisons.

Create the Java Orbit template with package `com.example.orbit`. Keep a standard copy for direct builds. For the matched Gradle comparison, use another copy with the same six files in `app/src` (5,575 bytes). The driver checks a combined source hash before running. The Gradle fixture uses Ubuntu's SDK 23, Build Tools 29.0.3 and OpenJDK 17 at the paths in `orbit.gradle`. Install the required tools independently. This is a small offline build without the Android Gradle Plugin. Use a separate debug-only keystore and an already available Gradle 8.9 installation and distribution zip.

```sh
export JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64
export ANDROID_HOME=/usr/lib/android-sdk ANDROID_SDK_ROOT=/usr/lib/android-sdk
export PATH="$JAVA_HOME/bin:$PATH"
export GRADLE_USER_HOME=/path/to/benchmark-gradle-home
# Set ORBIT to a disposable Gradle fixture and ZIP to the local Gradle 8.9 bin zip.
cp perf/orbit.gradle "$ORBIT/app/build.gradle"
(
  cd "$ORBIT" || exit 1
  printf "rootProject.name = 'Orbit'\\ninclude ':app'\\n" > settings.gradle
  echo "plugins { id 'base' }" > build.gradle
  echo "sdk.dir=$ANDROID_HOME" > local.properties
  cat > gradle.properties <<PROPERTIES
org.gradle.java.home=$JAVA_HOME
org.gradle.jvmargs=-Xmx768m -Dfile.encoding=UTF-8
org.gradle.workers.max=2
org.gradle.caching=false
org.gradle.daemon=true
PROPERTIES
  gradle --offline wrapper --gradle-distribution-url "file://$ZIP" \
    --gradle-distribution-sha256-sum d725d707bfabd4dfdc958c624003b3c80accc03f7037b5122c4b1d0ef15cecab
  keytool -genkeypair -keystore ../debug.keystore -alias androiddebugkey -storepass android \
    -keypass android -keyalg RSA -keysize 2048 -validity 10000 -dname 'CN=Android Debug'
)
```

Use a private display with Xvfb, xdotool and Node 22. Export DEB with the Linux package path to also record archive size. The reference archive lengths are from the Google Linux tar.gz response (2026.2.3.7) and the 0.1.0 .deb on disk. Their compression and packaging formats differ. The initial pilot calibrates the package-line pixels using the fixed window size and fonts. Review the compressed XWD frames if changing fonts or display geometry. The baseline VM required `NO_SANDBOX=1` for the test launches. Only use that option for a trusted package and fixture in an isolated test environment.

```sh
node --test perf/bench.test.cjs
work=$(mktemp -d)
dpkg-deb -x "$DEB" "$work/app"
export DISPLAY=:139
Xvfb "$DISPLAY" -screen 0 1440x960x24 -nolisten tcp -noreset -fbdir "$work" &
server=$!
trap 'kill "$server"' EXIT
sleep 1
RUNS=3 node perf/desktop.cjs "$work/app" "$ORBIT" "$work/Xvfb_screen0" "$work/results"
```

- The driver warms Gradle, then launches a new process for every trial. Cold clears the IDE profile. Warm reuses it. OS file caches and Gradle stay warm. Studio previously retained first-run setup and cleared its IDE cache.
- Startup ends at the first detected Java package line after selecting MainActivity.java. Five matching rows, a second frame at least 40 ms later and editor text confirm the result. Screen polling is approximately every 15 ms. Previous cold runs used a saved frame check. Small differences can fall within polling noise.
- Indexing times cover different work. Bloodroid measures its initial Android resource index request including IPC. The 0.1.0 baseline used its local HTTP request. Studio diagnostics span the first scan start through the last index activity, including library work (27,540 files scanned cold). Timings can overlap startup.
- Warm trials settle for 20 s, focus the editor and rest for 2 s. Each 12 s measurement samples process-tree PSS once per second and divides CPU seconds by elapsed seconds (100% is one core). The activity window uses 120 arrow presses at 10 Hz and must end at Java line 41. Shared services outside the tree are excluded.
- With the IDE still open, the driver runs `./gradlew --offline --console=plain clean :app:assembleDebug`, edits the string, then runs the same command without clean. It verifies both APKs outside the timer. The direct builder and Gradle execute different pipelines and are reported separately.
- Installed bytes come from `du -sb` of the extracted distribution, excluding the SDK, project and Gradle. Profile bytes include the cache subdirectory. The results directory contains raw records, frames and a summary. The signed percentage is 100 × (new median / baseline median − 1). A negative value means a reduction. With only three runs, p95 is the maximum.
