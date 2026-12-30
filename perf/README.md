# Native performance

Use `perf/native.sh` for each standalone Blood tool. On the source snapshots below, the two executables totaled **99,584 bytes** with whole-program LLVM 18 optimization, down from **386,976 bytes** with the seed's `--release`. These sizes exclude the Electron runtime, Python host and build tools.

## Reproduce

Run from an integrated checkout on x86-64 Linux. Point `BLOOD_ROOT` at the [pinned jkindrix/blood revision](https://github.com/jkindrix/blood/tree/3ceccbd2d0a57d43bf6d45a197fdc90d553eddf2) with both `bootstrap` and `runtime/blood-runtime` checked out. The optimized build uses Python 3, `sha256sum`, `opt-18`, `llvm-link-18`, `clang-18` and the system linker. A bootstrap-only checkout or missing LLVM tools selects the seed's regular `--release` path, which still needs the seed's normal build dependencies.

```sh
set -eu
root=${BLOOD_ROOT:-"$PWD/.tools/blood"}
export BLOOD_RUST_RUNTIME="$root/bootstrap/libblood_runtime_blood.a"
mkdir -p build/perf
"$root/bootstrap/seed" build core.blood --no-cache --release -o build/perf/reference.ll
"$root/bootstrap/seed" build core/android_index.blood --no-cache --release -o build/perf/index.ll
perf/native.sh "$root" core.blood build/perf/core
perf/native.sh "$root" core/android_index.blood build/perf/android_index
taskset -c 2 python3 perf/bench.py --runs 101 build/perf/reference build/perf/core
taskset -c 2 python3 perf/bench.py --index --runs 101 build/perf/index build/perf/android_index
```

Choose an available CPU in place of 2 or omit `taskset -c 2`. The first executable supplies the reference. The harness checks stdout and stderr byte for byte and compares exit codes on every invocation. The 17 core and five index cases matched, including Unicode, malformed input, duplicate resources and invalid project and workflow requests. Equivalence alone cannot detect a bug shared by both builds. The optimized executables also passed the five engine and four index tests at the measured revisions.

## Build choices

The bootstrap archive places most runtime code in one text section. Section garbage collection alone leaves much of it in the executable. The helper compiles the pinned runtime with the same seed and upstream `build_runtime.py`, then caches the resulting bitcode in the output directory. It makes application symbols local except for `main` before linking the IR to avoid duplicate bootstrap stubs. LLVM can then inline across modules and delete unreachable functions. Clang links remaining dispatch support from the archive, drops unused sections and unneeded shared library references, and strips symbols.

The pinned seed reports warnings when compiling upstream runtime modules. The helper suppresses this log on success and prints it on failure. A fresh runtime build adds several seconds here. The second tool reuses `.runtime-*.bc` keyed by the seed, runtime sources and upstream script. Package only the resulting executables. Keep compilers, caches and reference builds out of the app. This helper assumes standalone executables with a single exported entry point.

## Measurements

Ubuntu 24.04 x86-64, AMD EPYC 9V74, LLVM/Clang 18.1.3, GNU ld 2.42, Python 3.12.3. Measured `core.blood` at Git blob `345fb1543b49` and `core/android_index.blood` at `a02b95e4aa6d`. The driver and children shared CPU 2 on a shared VM. Each sample starts a fresh process and includes pipe I/O, computation and exit. Fixture generation and comparison are outside the timer. Three warmups per executable and workload precede timed rounds with rotating order. The page cache was warm. These measurements exclude editor rendering and host-side parsing.

Paired run, 101 timed rounds per workload. Times are **median / nearest-rank p95 in ms**. Sizes are file lengths in bytes.

| Executable | Seed release | Whole-program O2 |
| --- | ---: | ---: |
| Document core | 191,440 | 47,744 |
| Android index | 195,536 | 51,840 |

| Request | Input bytes | Output bytes | Seed release | Whole-program O2 |
| --- | ---: | ---: | ---: | ---: |
| Empty Java request | 1 | 0 | 0.661 / 0.762 | 0.591 / 0.705 |
| Java, 128 methods | 9,598 | 12,122 | 14.903 / 16.552 | 2.784 / 3.611 |
| XML, 96 views | 13,895 | 11,962 | 5.188 / 6.514 | 1.582 / 1.771 |
| Search, 56 matches | 259,182 | 850 | 31.621 / 35.431 | 5.461 / 5.661 |
| One long line comment | 262,147 | 11 | 27.068 / 57.220 | 5.835 / 14.636 |
| Scan, 128 XML and 128 Java files | 22,893 | 8,776 | 35.135 / 36.196 | 8.870 / 9.221 |
| Link, 768 resource records | 12,727 | 768 | 32.603 / 34.933 | 7.691 / 8.708 |

Effective median input throughput on the comment rose from 9.24 to 42.85 MiB/s. This includes input storage and scanning. Search rose from 7.82 to 45.26 MiB/s. Tail latency varied on the shared VM, especially for the comment in this run and search in the sweep below.

### Compiler and I/O sweep

Same fixtures and timing method, 41 timed rounds per variant. The bootstrap IR row applies LLVM O2 to the application alone, with the original runtime archive. Whole-program variants use the indicated level in both the LLVM default pipeline and Clang. The unlocked experiment used a temporary single-threaded source copy with `getchar_unlocked` and `putchar_unlocked`.

| Core variant | Bytes | Java median / p95 ms | Search median / p95 ms |
| --- | ---: | ---: | ---: |
| Seed default | 250,600 | 15.764 / 16.113 | 35.233 / 85.014 |
| Seed default + GNU strip | 207,824 | 15.778 / 16.145 | 35.360 / 96.875 |
| Seed -O3 | 230,400 | 14.723 / 14.982 | 31.583 / 71.931 |
| Seed --release | 191,440 | 14.724 / 14.946 | 31.700 / 69.054 |
| Bootstrap IR O2 + section GC + strip | 179,144 | 12.113 / 12.289 | 29.064 / 65.811 |
| Whole-program O2 | 47,744 | 2.641 / 2.747 | 5.386 / 16.567 |
| Whole-program O3 | 51,840 | 2.558 / 2.622 | 5.222 / 14.363 |
| Whole-program Os | 43,648 | 2.735 / 2.797 | 5.958 / 13.769 |
| Whole-program Oz | 43,648 | 2.819 / 2.876 | 6.947 / 23.378 |
| Whole-program O2 + unlocked stdio | 47,744 | 2.592 / 2.674 | 5.071 / 13.028 |

O2 keeps the core 4,096 bytes smaller than O3 while staying close on median Java and search latency. Os and Oz saved a further 4,096 bytes at the cost of slower median search. The helper leaves stdio unchanged so the build makes no assumptions about stream ownership.
