#!/bin/sh
# Cross-compile the synchronous Blood tools from the same LLVM IR as perf/native.sh.
set -eu
cd "$(dirname "$0")/../.."
root=$1
target=$2
out=$3
export BLOOD_RUST_RUNTIME="$root/bootstrap/libblood_runtime_blood.a"
mkdir -p "$out"
tmp=$(mktemp -d "$out/.cross.XXXXXXXX")
trap 'rm -rf "$tmp"' EXIT
rt="$root/runtime/blood-runtime"
seed="$root/bootstrap/seed"
"$seed" build "$rt/lib.blood" --no-cache --build-dir "$tmp" --emit llvm-ir -o "$tmp/lib.ll"
python3 "$rt/build_runtime.py" "$tmp/lib.ll" "$tmp/runtime.ll"
opt-18 -strip-debug "$tmp/runtime.ll" -o "$tmp/runtime.bc"
for source in core.blood core/android_index.blood; do
    name=$(basename "$source" .blood)
    "$seed" build "$source" --no-cache --build-dir "$tmp" --emit llvm-ir -o "$tmp/app.ll"
    opt-18 -strip-debug -passes='internalize,globaldce' -internalize-public-api-list=main \
        "$tmp/app.ll" -o "$tmp/app.bc"
    llvm-link-18 "$tmp/app.bc" "$tmp/runtime.bc" -o "$tmp/all.bc"
    opt-18 -passes='internalize,globaldce,default<O2>' -internalize-public-api-list=main \
        "$tmp/all.bc" -o "$tmp/optimized.bc"
    clang-18 -target "$target-apple-macos13.0" -O2 -c "$tmp/optimized.bc" -o "$tmp/$name.o"
    zig cc -target "$target-macos.13.0" -O2 -Wl,-headerpad,0x1000 \
        "$tmp/$name.o" packaging/macos/nosuspend.c -o "$out/$name"
done
