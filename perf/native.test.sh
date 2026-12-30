#!/bin/sh
# Exercise module FFI, packed strings, argv and cross-target bitcode.
set -eu
root=${BLOOD_ROOT:?Set BLOOD_ROOT to the pinned Blood checkout}
here=$(dirname "$0")
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cat > "$tmp/other.blood" <<'END'
bridge "C" Second { fn getpid() -> i32; }
pub fn pid() -> i32 { Second.getpid() }
END
cat > "$tmp/check.blood" <<'END'
mod other;
bridge "C" First {
    fn getpid() -> i32;
    fn fcntl(fd: i32, cmd: i32, value: i32) -> i32;
}
fn main() -> i32 {
    if First.getpid() != other.pid() { return 1; }
    if First.fcntl(-1, 4, 384) != -1 { return 3; }
    let text = args_get(1);
    if str_len(text) != 6 { return 2; }
    println_str(text);
    0
}
END
"$here/native.sh" "$root" "$tmp/check.blood" "$tmp/check"
test "$("$tmp/check" 'é😀')" = 'é😀'
BS_EMIT_BC=1 "$here/native.sh" "$root" "$tmp/check.blood" "$tmp/cross"
llvm-dis-18 "$tmp/cross" -o "$tmp/code.ll"
grep -Fq "call i32 (i32, i32, ...) @fcntl(" "$tmp/code.ll"
for arch in arm64 x86_64; do
    clang-18 -target "$arch-apple-macos13.0" -Wno-override-module -x ir -c "$tmp/cross" -o "$tmp/$arch.o"
done
