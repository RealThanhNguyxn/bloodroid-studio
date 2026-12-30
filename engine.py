"""Translate native Blood records to editor coordinates and workspace hits."""
from bisect import bisect_right
from pathlib import Path
import subprocess
import xml.etree.ElementTree as ET

CORE = Path(__file__).resolve().parent / "build/core"
KINDS = ("", "keyword", "type", "string", "comment", "number", "call", "attribute", "element")
ERRORS = ("Unexpected closing delimiter", "Unclosed delimiter", "Unterminated string", "Unterminated comment")


def native(payload):
    result = subprocess.run([CORE], input=payload, capture_output=True, timeout=12, check=True)
    return result.stdout.decode().splitlines()


def records(payload):
    for row in native(payload):
        yield tuple(map(int, row.split()))


def units(text):
    return len(text) if text.isascii() else len(text.encode("utf-16-le")) // 2


def location(data, start):
    return dict(line=data.count(b"\n", 0, start) + 1,
                column=units(data[data.rfind(b"\n", 0, start) + 1:start].decode()) + 1)


def analyze(path, text):
    data = text.encode()
    xml = path.endswith(".xml")
    tokens, diagnostics, symbols = [], [], []
    # Map offsets in one pass, even in a large document with non-BMP characters.
    prior = pos = 0
    for kind, start, end in records((b"X" if xml else b"J") + data):
        if kind >= 10:
            if len(diagnostics) < 100:
                diagnostics.append(dict(**location(data, start), message=ERRORS[kind-10]))
        elif kind == 9:
            if len(symbols) < 500:
                symbols.append(dict(**location(data, start), name=data[start:end].decode(), kind="element" if xml else "symbol"))
        else:
            pos += units(data[prior:start].decode())
            length = units(data[start:end].decode())
            tokens.append(dict(kind=KINDS[kind], start=pos, end=pos+length))
            pos += length
            prior = end
    if xml:
        try:
            ET.fromstring(data)
        except (LookupError, ValueError) as exc:
            diagnostics.append(dict(line=1, column=1, message=str(exc)))
        except ET.ParseError as exc:
            line, column = exc.position
            diagnostics.append(dict(line=line, column=column+1, message=str(exc)))
    return dict(tokens=tokens, diagnostics=diagnostics, symbols=symbols)


def search(query, documents):
    if not query or any(c in query for c in "\r\n\0"):
        return []
    # NUL is excluded from text files and queries, so hits can't span files.
    positions, files = [], []
    data = bytearray()
    for path, text in documents:
        positions.append(len(data))
        files.append(path)
        data.extend(text.encode())
        data.append(0)
    hits = []
    for _, start, end in records(b"S" + query.encode() + b"\n" + data):
        index = bisect_right(positions, start)-1
        left = positions[index]
        right = positions[index+1]-1 if index+1 < len(files) else len(data)-1
        stop = data.find(b"\n", end, right)
        line_start = data.rfind(b"\n", left, start)+1
        line_start = max(line_start, left)
        line = data[line_start:right if stop < 0 else stop].decode()
        hits.append(dict(path=files[index], line=data.count(b"\n", left, start)+1,
                         column=units(data[line_start:start].decode())+1, length=units(query),
                         text=line.strip()[:200]))
    return hits
