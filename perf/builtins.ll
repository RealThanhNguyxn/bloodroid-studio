; ABI glue for builtins missing from the pinned Blood runtime IR.
; Only referenced definitions survive whole-program optimization.
target datalayout = "e-m:e-p270:32:32-p271:32:32-p272:64:64-i64:64-i128:128-f80:128-n8:16:32:64-S128"
target triple = "x86_64-unknown-linux-gnu"

define i64 @call_handler_op(ptr %fn, ptr %state, ptr %args, i64 %argc, i64 %continuation) {
  %value = call i64 %fn(ptr %state, ptr %args, i64 %argc, i64 %continuation)
  ret i64 %value
}

; Blood packs the byte count into the low 32 bits.
define i64 @str_len({ ptr, i64 } %s) {
  %word = extractvalue { ptr, i64 } %s, 1
  %len = and i64 %word, 4294967295
  ret i64 %len
}

declare ptr @calloc(i64, i64)
declare void @free(ptr)
declare void @llvm.memcpy.p0.p0.i64(ptr, ptr, i64, i1)
declare i32 @unlink(ptr)
declare i32 @printf(ptr, ...)
declare i32 @fflush(ptr)

define i1 @file_delete({ ptr, i64 } %path) {
  %ptr = extractvalue { ptr, i64 } %path, 0
  %size = call i64 @str_len({ ptr, i64 } %path)
  %cap = add i64 %size, 1
  %copy = call ptr @calloc(i64 1, i64 %cap)
  %oom = icmp eq ptr %copy, null
  br i1 %oom, label %failed, label %remove
failed:
  ret i1 false
remove:
  call void @llvm.memcpy.p0.p0.i64(ptr %copy, ptr %ptr, i64 %size, i1 false)
  %code = call i32 @unlink(ptr %copy)
  call void @free(ptr %copy)
  %ok = icmp eq i32 %code, 0
  ret i1 %ok
}

@line = private constant [5 x i8] c"%ld\0A\00"
define void @println_i64(i64 %number) {
  call i32 (ptr, ...) @printf(ptr @line, i64 %number)
  call i32 @fflush(ptr null)
  ret void
}

; A borrowed string from raw parts. Building the pair in Blood would
; allocate a descriptor that the runtime never releases.
define { ptr, i64 } @bs_view(ptr %data, i64 %size) {
  %first = insertvalue { ptr, i64 } poison, ptr %data, 0
  %both = insertvalue { ptr, i64 } %first, i64 %size, 1
  ret { ptr, i64 } %both
}
