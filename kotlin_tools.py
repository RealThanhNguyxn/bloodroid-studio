"""Verified per-user Kotlin/JVM compiler and D8 for direct Android builds."""

from functools import lru_cache
import hashlib
from http.client import HTTPException
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.request import urlopen


VERSION = "2.1.21"
_CENTRAL = "https://repo.maven.apache.org/maven2"
_GOOGLE = "https://dl.google.com/dl/android/maven2"

# Maven group, artifact, version, byte count, SHA-256. Pin every classpath
# entry, including transitive dependencies of kotlin-compiler-embeddable.
_ARTIFACTS = (
    ("org.jetbrains.kotlin", "kotlin-script-runtime", VERSION, 43365,
     "d8221f445854f30ac92c248d543609e0ecb5d85bb5ba34c043684b013cb5b897"),
    ("org.jetbrains.kotlin", "kotlin-reflect", "1.6.10", 3038560,
     "3277ac102ae17aad10a55abec75ff5696c8d109790396434b496e75087854203"),
    ("org.jetbrains.kotlin", "kotlin-stdlib", VERSION, 1724058,
     "263bdc679e1f62012db7b091796279b6d71cf36f4797a98ff1ace05835f201c8"),
    ("org.jetbrains.kotlin", "kotlin-daemon-embeddable", VERSION, 345429,
     "9401effd82de8606df3289308a275cc1d3573768665ca5edd09dc319c71715f4"),
    ("org.jetbrains.intellij.deps", "trove4j", "1.0.20200330", 572985,
     "c5fd725bffab51846bf3c77db1383c60aaaebfe1b7fe2f00d23fe1b7df0a439d"),
    ("org.jetbrains.kotlinx", "kotlinx-coroutines-core-jvm", "1.8.0", 1548360,
     "9860906a1937490bf5f3b06d2f0e10ef451e65b95b269f22daf68a3d1f5065c5"),
    ("org.jetbrains", "annotations", "13.0", 17536,
     "ace2a10dc8e2d5fd34925ecac03e4988b2c0f851650c94b8cef49ba1bd111478"),
    ("org.jetbrains.kotlin", "kotlin-compiler-embeddable", VERSION, 56958642,
     "67a2e3673765f097725608cc7c843b0d8fdd94bd9af41327211361614aa57d49"),
    ("com.android.tools", "r8", "8.7.18", 17650417,
     "58366f77067207c39a17d469de7b05701d2877212a9c55201bcb0af43e59e903"),
)


def _root():
    home = Path(os.getenv("XDG_DATA_HOME", ""))
    if not home.is_absolute():
        home = Path.home() / ".local/share"
    return home / "bloodroid-studio/kotlin" / VERSION


def jars():
    """The only jars allowed on the classpath. Never use a cache wildcard."""
    root = _root()
    return {name: root / f"{name}-{version}.jar" for _, name, version, _, _ in _ARTIFACTS}


@lru_cache(maxsize=32)
def _digest(path, identity):
    # Status polling shouldn't re-read 82 MB when the files haven't changed.
    with path.open("rb") as src:
        return hashlib.file_digest(src, "sha256").hexdigest()


def _valid(path, size, expected):
    try:
        stat = path.lstat()
        if path.is_symlink() or not path.is_file() or stat.st_size != size:
            return False
        identity = stat.st_dev, stat.st_ino, stat.st_ctime_ns, stat.st_mtime_ns
        return _digest(path, identity) == expected
    except OSError:
        return False


def ready() -> bool:
    paths = jars()
    return all(_valid(paths[name], size, pin) for _, name, _, size, pin in _ARTIFACTS)


def _download(url, path, size, pin):
    with TemporaryDirectory(dir=path.parent) as tmp:
        staged = Path(tmp) / path.name
        with urlopen(url, timeout=45) as response, staged.open("xb") as output:
            remaining = size
            while chunk := response.read(min(remaining + 1, 256 * 1024)):
                remaining -= len(chunk)
                if remaining < 0:
                    raise ValueError("unexpected download size")
                output.write(chunk)
        if not _valid(staged, size, pin):
            raise ValueError("incomplete download or SHA-256 mismatch")
        staged.replace(path)


def install() -> dict:
    """Called by Studio setup after confirmation. Reuse verified downloads."""
    paths = jars()
    current = "cache"
    try:
        _root().mkdir(parents=True, mode=0o700, exist_ok=True)
        for group, current, version, size, pin in _ARTIFACTS:
            path = paths[current]
            if not _valid(path, size, pin):
                host = _GOOGLE if current == "r8" else _CENTRAL
                url = f"{host}/{group.replace('.', '/')}/{current}/{version}/{path.name}"
                _download(url, path, size, pin)
        return dict(ok=True, log=f"Kotlin {VERSION} and D8 verified and ready.")
    except (OSError, ValueError, HTTPException) as error:
        return dict(ok=False, log=f"Kotlin setup failed for {current}. {error}. Retry setup.")
