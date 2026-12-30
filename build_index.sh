#!/bin/sh
set -eu
cd "$(dirname "$0")"
root=${BLOOD_ROOT:-"$PWD/.tools/blood"}
if [ ! -x "$root/bootstrap/seed" ]; then
    echo "Run ./build.sh first or set BLOOD_ROOT to the Blood checkout." >&2
    exit 1
fi
perf/native.sh "$root" core/android_index.blood build/android_index
