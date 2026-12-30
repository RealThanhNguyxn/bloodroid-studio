#!/bin/sh
set -eu
cd "$(dirname "$0")"
rev=3ceccbd2d0a57d43bf6d45a197fdc90d553eddf2
root=${BLOOD_ROOT:-"$PWD/.tools/blood"}
if [ ! -x "$root/bootstrap/seed" ]; then
    mkdir -p "$root"
    git -C "$root" init -q
    git -C "$root" fetch -q --depth=1 https://github.com/jkindrix/blood.git "$rev"
    git -C "$root" checkout -q FETCH_HEAD -- bootstrap runtime/blood-runtime LICENSE-APACHE LICENSE-MIT
fi
mkdir -p build
while read -r source; do
    perf/native.sh "$root" "$source.blood" "build/${source##*/}" </dev/null
done < packaging/native.list
