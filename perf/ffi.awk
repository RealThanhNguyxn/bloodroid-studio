# The pinned seed emits fixed signatures, even for variadic C calls.
# On Darwin arm64 optional arguments must go on the stack.
BEGIN {
    args["open"] = "ptr, i32"
    args["openat"] = "i32, ptr, i32"
    args["fcntl"] = "i32, i32"
}
/^declare i32 @(open|openat|fcntl)\(/ || /call i32 @(open|openat|fcntl)\(/ {
    fn = $0
    sub(/^.*@/, "", fn)
    sub(/\(.*/, "", fn)
    signature = "(" args[fn] ", ...)"
    if (/^declare /) {
        if ($0 != "declare i32 @" fn "(" args[fn] ", i32)") {
            print "Unexpected FFI signature: " $0 > "/dev/stderr"
            exit 1
        }
        $0 = "declare i32 @" fn signature
    } else {
        sub(/call i32 @/, "call i32 " signature " @")
    }
}
# Multiple modules may import the same C function.
!/^declare / || !seen[$0]++
