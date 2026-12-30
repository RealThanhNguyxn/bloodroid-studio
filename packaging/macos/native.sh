#!/bin/sh
# Compile shared Blood IR once, then link the selected macOS targets.
set -eu
cd "$(dirname "$0")/../.."
root=$1
work=$2
shift 2
mkdir -p "$work/ir"
while read -r source; do
    case "$source" in guest/*) continue ;; esac
    name=${source##*/}
    perf/native.sh "$root" "$source.blood" "$work/ir/$name.bc" </dev/null
    for arch do
        case "$arch" in
            arm64) target=aarch64 ;;
            x64) target=x86_64 ;;
            *) exit 2 ;;
        esac
        mkdir -p "$work/$arch"
        clang-18 -target "$target-apple-macos13.0" -Wno-override-module -O2 -c \
            "$work/ir/$name.bc" -o "$work/ir/$name.o"
        zig cc -target "$target-macos.13.0" -Os -Wl,-headerpad,0x1000 \
            "$work/ir/$name.o" packaging/macos/nosuspend.c -o "$work/$arch/$name"
    done
done < packaging/native.list
