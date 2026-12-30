"""Assemble an ad-hoc signed, single-architecture macOS preview on Linux."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import plistlib
import shutil
import struct
import subprocess
import tempfile

SOURCE = Path(__file__).resolve().parents[2]
VERSION = "0.1.2"
TITLE = "Bloodroid Studio"
APP_ID = "com.mohakchakraborty2004.bloodroidstudio"
ARCHIVES = {
    "arm64": ("aarch64", "84f1ec67f762bcdefc201c230cbbf289259e9e095ff7327094f6a3c9776a9cb2",
              "608715a9847420a9928bdf8d2fb8138b85fdd688880a5f957c25513160597255"),
    "x64": ("x86_64", "f95e531c5e2c6ecc4f867b9b8f3e5d636115e4f4cd55b34acc74ff43e6119a5b",
            "c6383b7e07bfda82bde259e716b1a66b57e794601bc883c4a60a14d5685fa995"),
}


def verified(path, digest):
    with path.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != digest:
            raise ValueError(f"Checksum mismatch for {path}")
    return path


def customize(app):
    contents = app / "Contents"
    for folder in [app, *list((contents / "Frameworks").glob("Electron*.app"))]:
        plist = folder / "Contents/Info.plist"
        data = plistlib.loads(plist.read_bytes())
        old = data["CFBundleName"]
        name = old.replace("Electron", TITLE)
        exe = folder / "Contents/MacOS" / old
        exe.rename(exe.with_name(name))
        suffix = "" if folder == app else ".helper"
        if "(" in old:
            suffix += "." + old.split("(")[1][:-1].lower()
        data.update(CFBundleName=name, CFBundleExecutable=name, CFBundleDisplayName=name,
                    CFBundleShortVersionString=VERSION, CFBundleVersion=VERSION,
                    CFBundleIdentifier=APP_ID + suffix)
        data.pop("ElectronAsarIntegrity", None)
        plist.write_bytes(plistlib.dumps(data))
        if folder != app:
            folder.rename(folder.with_name(name + ".app"))
    for language in contents.rglob("*.lproj"):
        if language.name != "en.lproj":
            shutil.rmtree(language)
    resources = contents / "Resources"
    (resources / "default_app.asar").unlink()
    png = (SOURCE / "electron/icon.png").read_bytes()
    (resources / "electron.icns").write_bytes(
        struct.pack(">4sI4sI", b"icns", len(png) + 16, b"ic08", len(png) + 8) + png)
    return resources


def stage(resources, root, arch, target, work, certs):
    notices = resources / "Notices"
    notices.mkdir()
    for source, name in [(work / "LICENSE", "Electron-LICENSE"),
                         (work / "LICENSES.chromium.html", "LICENSES.chromium.html"),
                         (next(certs.rglob("LICENSE")), "Certifi-LICENSE"),
                         (root / "LICENSE-APACHE", "Blood-APACHE"),
                         (root / "LICENSE-MIT", "Blood-MIT")]:
        shutil.copy2(source, notices / name)
    shutil.copy2(verified(certs / "certifi/cacert.pem",
                          "bb92c6ac31c92f4f553bffd6bf093db02c858c23e111b0b4df9bafa3fdbe00d1"),
                 resources / "cacert.pem")
    python = resources / ("python-" + arch)
    (python / "bin").mkdir(parents=True)
    shutil.copy2(work / "python/bin/python3.12", python / "bin/python3.12")
    lib = "lib/python3.12"
    skip = shutil.ignore_patterns("site-packages", "__pycache__", "config-3.12-darwin",
                                  "_tkinter*", "tkinter", "idlelib", "ensurepip")
    shutil.copytree(work / "python" / lib, python / lib, symlinks=True, ignore=skip)
    for file in python.rglob("*"):
        if file.is_symlink():
            if not file.resolve(strict=True).is_relative_to(python):
                raise ValueError(f"Unexpected external link {file}")
        else:
            file.chmod(file.stat().st_mode & 0o755)
    app = resources / "app"
    app.mkdir()
    manifest = json.loads((SOURCE / "package.json").read_text())
    manifest["version"] = VERSION
    keys = ("name", "version", "productName", "main")
    (app / "package.json").write_text(json.dumps({key: manifest[key] for key in keys}))
    for file in ("server.py", "android_build.py", "android_index.py", "devices.py", "engine.py",
                 "kotlin_tools.py", "studio_tools.py", "tool_setup.py", "electron/main.cjs",
                 "electron/host.cjs", "electron/preload.cjs", "electron/icon.png",
                 "setup/build.gradle", "setup/settings.gradle"):
        (app / file).parent.mkdir(exist_ok=True)
        shutil.copy2(SOURCE / file, app / file)
    for folder in ("web", "template"):
        shutil.copytree(SOURCE / folder, app / folder)
    subprocess.run(["sh", SOURCE / "packaging/macos/native.sh", root, target, app / "build"], check=True)


def build(arch, cache, out, work):
    target, electron_hash, python_hash = ARCHIVES[arch]
    electron = verified(cache / f"electron-v45.8.3-darwin-{arch}.zip", electron_hash)
    python = verified(cache / f"cpython-3.12.16+20261215-{target}-apple-darwin-install_only_stripped.tar.gz",
                      python_hash)
    subprocess.run(["unzip", "-q", electron], cwd=work, check=True)
    subprocess.run(["tar", "-xf", python], cwd=work, check=True)
    app = work / (TITLE + ".app")
    (work / "Electron.app").rename(app)
    stage(customize(app), Path(os.environ["BLOOD_ROOT"]).resolve(), arch, target, work, cache / "certs")
    subprocess.run(["rcodesign", "sign", app], check=True)
    archive = out / f"Bloodroid-Studio-{VERSION}-{arch}.tar.xz"
    subprocess.run(["tar", "-cJf", work / "app.tar.xz", app.name], cwd=work, check=True,
                   env=dict(os.environ, XZ_OPT="-T1 -7"))
    (work / "app.tar.xz").replace(archive)
    print(archive)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("arch", choices=ARCHIVES)
    parser.add_argument("cache", type=Path)
    parser.add_argument("out", type=Path)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=args.out.resolve()) as tmp:
        build(args.arch, args.cache.resolve(), args.out.resolve(), Path(tmp))
