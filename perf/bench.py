"""Compare standalone Bloodroid executables, including process startup and pipe I/O."""

import argparse
import math
import statistics
import subprocess
import time
from pathlib import Path


def workloads():
    java = "".join(
        f'    public void show{i}(View v) {{ title.setText("Step {i}"); count += {i}; }}\n'
        for i in range(128)
    )
    xml = "".join(
        f'    <TextView android:id="@+id/item{i}" android:text="@string/item{i}" '
        'android:layout_width="match_parent" android:layout_height="wrap_content"/>\n'
        for i in range(96)
    )
    # Sparse hits keep the full search below the engine's result limit.
    block = b"    // " + b"activity " * 512 + b"MainActivity\n"
    return {
        "startup": b"J",
        "java": f"Jclass MainActivity extends Activity {{\n    int count; TextView title;\n{java}}}\n".encode(),
        "xml": ('X<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android">\n'
                + xml + '</LinearLayout>\n').encode(),
        "search": b"Smainactivity\n" + block * 56,
        # Long line comment generates just one record. Includes scanning and storage.
        "comment": b"J//" + b"x" * (256 * 1024),
    }


CHECKS = {
    "unicode-java": 'Jclass नमस्ते { String café = "😀"; }'.encode(),
    "unicode-xml": 'X<TextView android:text="東京 🕐"/>'.encode(),
    "unicode-search": 'S😀a\né😀A😀a'.encode(),
    "broken-java": b'Jclass A { void f(] { "no end\n/*',
    "broken-xml": b'X<TextView android:text="unfinished',
    "no-query": b"S\ntext",
    "overlap": b"Saa\naaaaa",
    "empty": b"",
    "project": b"Pcom.example.clock",
    "workflow": b"WD",
    "bad-project": b"Pbad..id",
    "bad-workflow": b"W?",
}


def index_workloads():
    scan = "".join(
        f'app/src/main/res/layout/screen{i}.xml\0'
        f'<TextView android:id="@+id/view{i}" android:text="@string/title{i}"/>\0'
        f'app/src/main/java/Screen{i}.java\0'
        f'class Screen{i} {{ int id = R.id.view{i}; }}\0'
        for i in range(128)
    )
    link = "".join(
        f"@string/title{i}\t0\n?string/title{i}\n?id/missing{i}\n"
        for i in range(256)
    )
    return {"scan": b"S" + scan.encode(), "link": b"L" + link.encode()}


INDEX_CHECKS = {
    "unicode": 'Sres/values/é.xml\0<resources>😀<string name="title">字</string></resources>\0'.encode(),
    "broken": b'Sres/layout/main.xml\0<View android:id="@+id/incomplete\0',
    "duplicate": b"L@string/item\t0\n@string/item\t0\n?string/absent\n",
}


def run(binary, payload):
    start = time.perf_counter_ns()
    proc = subprocess.run([binary], input=payload, capture_output=True)
    elapsed = time.perf_counter_ns() - start
    return (proc.returncode, proc.stdout, proc.stderr), elapsed


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("binaries", type=Path, nargs="+", help="reference first")
    parser.add_argument("--runs", type=int, default=41, help="timed rounds per fixture")
    parser.add_argument("--index", action="store_true", help="compare Android indexers instead of document cores")
    args = parser.parse_args()
    if args.runs < 1:
        parser.error("--runs must be positive")
    binaries = [path.resolve(strict=True) for path in args.binaries]
    if len(set(binaries)) != len(binaries):
        parser.error("provide distinct executable paths")

    cases = index_workloads() if args.index else workloads()
    checks = INDEX_CHECKS if args.index else CHECKS
    print(f"# {args.runs} timed rounds, 3 warmups per workload, nearest-rank p95")
    print("binary\tbytes\tcase\tstdin_B\tstdout_B\tmedian_ms\tp95_ms\tstdin_MiB/s")
    for name, payload in {**checks, **cases}.items():
        expected, _ = run(binaries[0], payload)
        status = 1 if name in ("bad-project", "bad-workflow") else 0
        needs_output = status == 0 and name not in ("empty", "startup", "no-query")
        if expected[0] != status or (needs_output and not expected[1]):
            raise SystemExit(f"invalid reference result on {name}: {expected[0]}, {expected[2][:160]!r}")
        samples = {core: [] for core in binaries}
        rounds = args.runs + 3 if name in cases else 1
        for i in range(rounds):
            offset = i % len(binaries)
            for core in binaries[offset:] + binaries[:offset]:
                actual, elapsed = run(core, payload)
                if actual != expected:
                    raise SystemExit(f"{core} differs on {name} (round {i + 1}, exit {actual[0]})")
                if i >= 3:
                    samples[core].append(elapsed)
        if name in cases:
            for core, times in samples.items():
                median = statistics.median(times) / 1e6
                p95 = sorted(times)[math.ceil(0.95 * len(times)) - 1] / 1e6
                rate = len(payload) * 1000 / (2**20 * median)
                print(f"{core.name}\t{core.stat().st_size}\t{name}\t{len(payload)}\t{len(expected[1])}"
                      f"\t{median:.3f}\t{p95:.3f}\t{rate:.2f}", flush=True)
    print(f"# Matched reference on {len(checks) + len(cases)} cases")


if __name__ == "__main__":
    main()
