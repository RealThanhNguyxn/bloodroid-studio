# Read the seed's runtime IR twice. Forward declarations are redundant
# (and rejected by LLVM) when a definition appears later.
function symbol(line) {
    sub(/^[^@]*@/, "", line)
    sub(/\(.*/, "", line)
    return line
}
NR == FNR {
    if (/^define /) defined[symbol($0)] = 1
    next
}
# Keep only the application's entry point.
/^define .*@(blood_main|main)\(/ { skip = 1 }
skip { if (/^}/) skip = 0; next }
/^declare / {
    name = symbol($0)
    if (name in defined) next
    # The seed passes addresses as i64. Use the declared return / value
    # type for loads and stores, including double and unsigned types.
    if (name ~ /^ptr_(read|write)_/) {
        if ($2 == "void") {
            t = $NF
            sub(/\)$/, "", t)
            print "define void @" name "(i64 %a, " t " %v) {"
            print "  %p = inttoptr i64 %a to ptr"
            print "  store " t " %v, ptr %p, align 1"
            print "  ret void"
        } else {
            print "define " $2 " @" name "(i64 %a) {"
            print "  %p = inttoptr i64 %a to ptr"
            print "  %v = load " $2 ", ptr %p, align 1"
            print "  ret " $2 " %v"
        }
        print "}"
        next
    }
}
{ print }
