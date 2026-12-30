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
