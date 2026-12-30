"""Offline check for an installed Ubuntu package. Run as a non-root test user."""
import os
from pathlib import Path
import stat
import subprocess
import sys
from tempfile import TemporaryDirectory


def main():
    assert os.getuid() != 0, "Run as an ordinary desktop user"
    install = Path("/opt/bloodroid-studio")
    resources = install / "resources/app"
    helper = (install / "chrome-sandbox").stat()
    assert helper.st_uid == 0 and stat.S_IMODE(helper.st_mode) == 0o4755
    assert Path("/usr/bin/bloodroid-studio").resolve() == install / "bloodroid-studio"
    desktop = Path("/usr/share/applications/bloodroid-studio.desktop").read_text().splitlines()
    assert f"Exec={install}/bloodroid-studio" in desktop
    assert "Icon=bloodroid-studio" in desktop
    assert Path("/usr/share/icons/hicolor/256x256/apps/bloodroid-studio.png").is_file()
    for tool in ("sbin/debugfs", "sbin/mke2fs", "bin/qemu-system-x86_64", "bin/curl", "bin/unzip"):
        assert os.access(Path("/usr") / tool, os.X_OK), tool
    for asset in ("web/setup.js", "setup/settings.gradle", "setup/build.gradle", "template/MainActivity.kt"):
        assert (resources / asset).is_file(), asset
    for tool in ("core", "android_index", "image", "provision", "runner"):
        assert os.access(resources / "build" / tool, os.X_OK), tool

    with TemporaryDirectory() as home:
        os.environ.clear()
        os.environ.update(HOME=home, PATH="/usr/bin:/bin", LANG="C.UTF-8")
        sys.path.insert(0, str(resources))
        from server import Studio
        import tool_setup

        with Studio(None, 0) as studio:
            info = studio.route("info", {})
            assert info["root"] is None
            tools = tool_setup.status()
            assert tools["java"] and tools["adb"], tools
            print(tools["details"], flush=True)
            project = studio.route("create", {
                "key": info["key"], "root": str(Path(home) / "Sample Project"),
                "name": "Sample", "package": "example.sample", "language": "java"
            })
            result = studio.route("execute", {
                "key": project["key"], "action": "build", "trust": True
            })
            print(result["log"], flush=True)
            assert result["ok"] and result["package"] == "example.sample"
            subprocess.run(["apksigner", "verify", "--verbose", result["apk"]], check=True)


if __name__ == "__main__":
    main()
