#!/bin/sh
set -eu
cd "$(dirname "$0")"
root=${BLOOD_ROOT:-"$PWD/.tools/blood"}
if [ ! -x "$root/bootstrap/seed" ]; then
    echo "Run ./build.sh first or set BLOOD_ROOT to the Blood checkout." >&2
    exit 1
fi
export BLOOD_RUST_RUNTIME="$root/bootstrap/libblood_runtime_blood.a"
mkdir -p build
"$root/bootstrap/seed" build core/android_index.blood --release --no-cache -o build/android_index.ll
test -x build/android_index
