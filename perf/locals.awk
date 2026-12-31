# The seed moves every local whose address is taken to a tracked heap cell
# that is never released. Make those cells plain allocations so LLVM can
# prove which ones stay inside their frame and put them on the stack.
/= call i64 @blood_alloc_or_abort\(i64 [0-9]+, ptr %[A-Za-z0-9_.]+\)/ {
    line = $0
    name = line; sub(/^ */, "", name); sub(/ =.*/, "", name)
    size = line; sub(/^.*\(i64 /, "", size); sub(/,.*/, "", size)
    gen = line; sub(/^.*, ptr /, "", gen); sub(/\).*/, "", gen)
    print "    " name ".cell = call noalias ptr @calloc(i64 1, i64 " size ")"
    print "    store i32 0, ptr " gen ", align 4"
    print "    " name " = ptrtoint ptr " name ".cell to i64"
    used = 1
    next
}
# The runtime reads the length word through an untyped pointer; do the same
# here so the call does not hide the cell from the optimizer.
/= call i64 @slice_len\(\{ ptr, i32 \} %[A-Za-z0-9_.]+\)/ {
    line = $0
    name = line; sub(/^ */, "", name); sub(/ =.*/, "", name)
    ref = line; sub(/^.*\} /, "", ref); sub(/\).*/, "", ref)
    print "    " name ".at = extractvalue { ptr, i32 } " ref ", 0"
    print "    " name ".word = getelementptr i8, ptr " name ".at, i64 8"
    print "    " name ".raw = load i64, ptr " name ".word, align 8"
    print "    " name " = and i64 " name ".raw, 4294967295"
    next
}
/^declare .*@calloc\(/ { declared = 1 }
{ print }
END { if (used && !declared) print "declare noalias ptr @calloc(i64, i64)" }
