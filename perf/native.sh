#!/bin/sh
# Build one standalone Blood executable. Only main is visible to the linker.
set -eu
if [ "$#" -ne 3 ]; then
    echo "Usage: $0 BLOOD_ROOT source.blood output" >&2
    exit 2
fi
seed=$1/bootstrap/seed
rt=$1/runtime/blood-runtime
export BLOOD_RUST_RUNTIME="$1/bootstrap/libblood_runtime_blood.a"
dir=$(dirname "$3")
mkdir -p "$dir"
tmp=$(mktemp -d "$dir/.native.XXXXXXXX")
trap 'rm -rf "$tmp"' EXIT
trap 'exit 1' HUP INT TERM

# A bootstrap-only checkout or a minimal toolchain can still build a release.
if [ ! -f "$rt/lib.blood" ] || ! command -v llvm-link-18 >/dev/null ||
   ! command -v opt-18 >/dev/null || ! command -v clang-18 >/dev/null; then
    echo "Using seed --release (full Blood runtime source or LLVM 18 unavailable)" >&2
    "$seed" build "$2" --release --no-cache --build-dir "$tmp" -o "$tmp/program.ll"
else
    # Share the runtime between the two tools. Publish only complete bitcode.
    sha256sum "$seed" "$rt"/*.blood "$rt/build_runtime.py" > "$tmp/inputs"
    key=$(sha256sum "$tmp/inputs" | cut -d' ' -f1)
    runtime="$dir/.runtime-$key.bc"
    if [ ! -f "$runtime" ]; then
        # The pinned seed emits warnings for imported upstream runtime modules.
        if ! "$seed" build "$rt/lib.blood" --no-cache --build-dir "$tmp" \
             --emit llvm-ir -o "$tmp/lib.ll" > "$tmp/seed.log" 2>&1; then
            cat "$tmp/seed.log" >&2
            exit 1
        fi
        python3 "$rt/build_runtime.py" "$tmp/lib.ll" "$tmp/runtime.ll"
        opt-18 -strip-debug "$tmp/runtime.ll" -o "$tmp/runtime.bc"
        mv "$tmp/runtime.bc" "$runtime"
    fi

    "$seed" build "$2" --no-cache --build-dir "$tmp" --emit llvm-ir -o "$tmp/app.ll"
    # Both modules define bootstrap stubs. Localize them before combining IR.
    opt-18 -strip-debug -passes='internalize,globaldce' -internalize-public-api-list=main \
        "$tmp/app.ll" -o "$tmp/app.bc"
    llvm-link-18 "$tmp/app.bc" "$runtime" -o "$tmp/all.bc"
    opt-18 -passes='internalize,globaldce,default<O2>' -internalize-public-api-list=main \
        "$tmp/all.bc" -o "$tmp/optimized.bc"
    # The archive supplies the remaining C/assembly dispatch support.
    clang-18 -O2 -Wno-override-module -ffunction-sections -fdata-sections \
        -Wl,--gc-sections,--as-needed,-s "$tmp/optimized.bc" "$BLOOD_RUST_RUNTIME" -lm -o "$tmp/program"
fi
test -x "$tmp/program"
mv "$tmp/program" "$3"
