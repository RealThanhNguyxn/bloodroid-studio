"""Project-wide Android resource navigation for the Studio host."""
from pathlib import Path
import os
import subprocess


_INDEX = Path(__file__).resolve().parent / "build" / "android_index"
_EXCLUDE = {"build", "out", "node_modules", "generated", "target"}
_SOURCE = {".xml", ".java", ".kt"}


def _files(directory):
    with os.scandir(directory) as entries:
        for entry in sorted(entries, key=lambda item: item.name):
            if entry.name.startswith(".") or entry.is_symlink():
                continue
            path = Path(entry.path)
            if entry.is_dir(follow_symlinks=False):
                if entry.name not in _EXCLUDE:
                    yield from _files(path)
            elif entry.is_file(follow_symlinks=False) and (
                path.suffix in _SOURCE or path.parent.parent.name == "res"
            ):
                yield path


def _locations(data, records):
    """Convert ordered UTF-8 byte offsets to the editor's UTF-16 coordinates."""
    previous, line, column = 0, 1, 1
    positions = (record.split(b" ", 1) for record in records)
    for offset, value in sorted((int(pos), name) for pos, name in positions):
        span = data[previous:offset]
        previous = offset
        if b"\n" in span:
            line += span.count(b"\n")
            column = 1
            span = span.rsplit(b"\n", 1)[1]
        column += len(span) if span.isascii() else len(span.decode().encode("utf-16-le")) // 2
        yield line, column, value.decode()


def _native(request):
    return subprocess.run([_INDEX], input=request, capture_output=True,
                          check=True, timeout=10).stdout


def _scan(files):
    request = bytearray(b"S")
    for path, data in files.items():
        request.extend(os.fsencode(path) + b"\0" + data + b"\0")
    records = iter(_native(request).splitlines())
    for path, data in files.items():
        yield path, list(_locations(data, iter(lambda: next(records), b"")))


def _link(index):
    folders = {}
    request = bytearray(b"L")
    records = []
    for path, items in index.items():
        folder = folders.setdefault(path.rpartition("/")[0], len(folders))
        for line, column, name in items:
            records.append((path, line, column, name))
            request.extend(name.encode())
            if name.startswith("@"):
                request.extend(f"\t{folder}".encode())
            request.append(10)

    symbols, diagnostics = [], []
    status = _native(request)
    if len(status) != len(records):
        raise ValueError("Invalid Android index response")
    for code, (path, line, column, name) in zip(status, records):
        pos = dict(path=path, line=line, column=column)
        if name.startswith("@"):
            symbols.append(dict(**pos, name=name, kind=name[1:name.index("/")]))
        if code == ord("U"):
            diagnostics.append(dict(**pos, message=f"Unresolved resource @{name[1:]}"))
        if code == ord("D"):
            diagnostics.append(dict(**pos, message=f"Duplicate resource {name}"))
    return {"symbols": symbols, "diagnostics": diagnostics}


def analyze_project(root: Path) -> dict:
    """Index saved Android sources. Call from a background host thread."""
    root = root.resolve()
    files = {}
    for path in _files(root):
        data = path.read_bytes() if path.suffix in _SOURCE else b""
        if b"\0" not in data:
            files[path.relative_to(root).as_posix()] = data
    return _link(dict(_scan(files)))
