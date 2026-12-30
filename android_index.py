"""Project-wide Android resource navigation for the Studio host."""
from functools import lru_cache
from itertools import takewhile
from pathlib import Path
from threading import Lock
from xml.parsers import expat
import os
import subprocess


_INDEX = Path(__file__).resolve().parent / "build" / "android_index"
_EXCLUDE = {"build", "out", "node_modules", "generated", "target", "dist", "__pycache__"}
_SOURCE = (".xml", ".java", ".kt")
_LIMIT = 512 * 1024
_LOCK = Lock()


def _files(directory, prefix=""):
    with os.scandir(directory) as entries:
        for entry in sorted(entries, key=lambda item: item.name):
            if entry.name.startswith(".") or entry.is_symlink():
                continue
            path = prefix + entry.name
            try:
                if entry.is_dir(follow_symlinks=False):
                    if entry.name not in _EXCLUDE:
                        yield from _files(entry.path, path + "/")
                elif entry.is_file(follow_symlinks=False) and (
                    path.endswith(_SOURCE) or path.split("/")[-3:-2] == ["res"]
                ):
                    stat = entry.stat(follow_symlinks=False)
                    yield path, (stat.st_ino, stat.st_ctime_ns, stat.st_mtime_ns, stat.st_size)
            except (FileNotFoundError, PermissionError):
                continue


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


def _reject_doctype(*args):
    raise ValueError("Unsupported XML document type")


def _scan(files):
    request = bytearray(b"S")
    for path, data in files.items():
        request.extend(os.fsencode(path) + b"\0" + data + b"\0")
    records = iter(_native(request).splitlines())
    for path, data in files.items():
        items = list(takewhile(bool, records))
        # Check well-formedness without building a DOM. Preserve partial
        # navigation records when an XML file is in the middle of an edit.
        if path.endswith(".xml") and not _is_raw(path):
            parser = expat.ParserCreate("UTF-8")
            parser.StartDoctypeDeclHandler = _reject_doctype
            try:
                parser.Parse(data, True)
            except (expat.ExpatError, ValueError) as error:
                offset = max(0, parser.ErrorByteIndex)
                items.append(f"{offset} !Invalid XML: {error}".encode())
        yield path, list(_locations(data, items))


def _link(index):
    folders = {}
    request = bytearray(b"L")
    records = []
    symbols, diagnostics = [], []
    for path, items in index.items():
        folder = folders.setdefault(path.rpartition("/")[0], len(folders))
        for line, column, name in items:
            if name.startswith("!"):
                diagnostics.append(dict(path=path, line=line, column=column, message=name[1:]))
                continue
            records.append((path, line, column, name))
            request.extend(name.encode())
            if name.startswith("@"):
                request.extend(f"\t{folder}".encode())
            request.append(10)

    status = _native(request) if records else b""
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


def _is_raw(path):
    parts = path.split("/")
    return len(parts) >= 3 and parts[-3] == "res" and parts[-2].split("-")[0] == "raw"


def _changed(root, changes):
    """Batch new or modified files without retaining the project source."""
    batch, size = {}, 0
    for path in changes:
        data = b""
        if path.endswith(_SOURCE) and not _is_raw(path):
            try:
                with (root / path).open("rb") as stream:
                    data = stream.read(_LIMIT + 1)
                if len(data) > _LIMIT:
                    yield path, [(1, 1, "!Source exceeds 512 KiB")]
                    continue
                data.decode()
                if b"\0" in data:
                    yield path, [(1, 1, "!NUL byte in source")]
                    continue
            except UnicodeDecodeError:
                yield path, [(1, 1, "!Invalid UTF-8 source")]
                continue
            except OSError as error:
                yield path, [(1, 1, f"!Cannot read source: {error.strerror}")]
                continue
        batch[path] = data
        size += len(data)
        if size >= 2 * 1024 * 1024 or len(batch) >= 1024:
            yield from _scan(batch)
            batch, size = {}, 0
    if batch:
        yield from _scan(batch)


class _ProjectIndex:
    def __init__(self):
        self.stamps = {}
        self.records = {}
        self.result = {"symbols": [], "diagnostics": []}

    def update(self, root):
        stamps = dict(_files(root))
        if stamps != self.stamps:
            changes = (p for p in stamps if stamps[p] != self.stamps.get(p))
            changed = dict(_changed(root, changes))
            records = {p: changed[p] if p in changed else self.records[p] for p in stamps}
            # An ordinary edit to code or string contents may not affect
            # resource names or locations. In that case skip linking too.
            if records != self.records:
                self.result = _link(records)
                self.records = records
            self.stamps = stamps
        return {key: [item.copy() for item in rows] for key, rows in self.result.items()}


@lru_cache(maxsize=1)
def _project(root):
    return _ProjectIndex()


def analyze_project(root: Path) -> dict:
    """Index saved Android sources. Call from a background host thread."""
    root = root.resolve()
    with _LOCK:
        return _project(root).update(root)
