import os
import shutil
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from zipfile import ZipFile
import xml.etree.ElementTree as ET

from android_build import _platform, _run, _tool, build_project, create_project


class ProjectTest(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name) / "app with spaces"
        self.main = self.root / "app/src/main"

    def test_scaffold(self):
        create_project(self.root, """@Bob's <test> & "friends" 日本""", "com.test.demo")
        for path in self.main.rglob("*.xml"):
            ET.parse(path)
        self.assertIn("package com.test.demo;",
                      (self.main / "java/com/test/demo/MainActivity.java").read_text())
        self.assertIn("applicationId 'com.test.demo'", (self.root / "app/build.gradle").read_text())
        self.assertIn("include ':app'", (self.root / "settings.gradle").read_text())
        self.assertIn("""@Bob's &lt;test&gt; &amp;""", (self.main / "res/values/strings.xml").read_text())

    def test_bad_inputs_leave_no_files(self):
        for package in ("", "app", ".x", "../x", "x..y", "a.class", "x.0", "a.b';println(1)"):
            with self.subTest(package=package), self.assertRaises(ValueError):
                create_project(self.root, "Demo", package)
        for name in ("", " ", "x\0"):
            with self.assertRaises(ValueError):
                create_project(self.root, name, "x.y")
        self.assertFalse(self.root.exists())

    def test_no_overwrite(self):
        self.root.mkdir()
        create_project(self.root, "Demo", "org.example")
        with self.assertRaises(FileExistsError):
            create_project(self.root, "Other", "org.other")
        self.assertFalse((self.main / "java/org/other").exists())

    def test_failed_gradle_does_not_return_stale_output(self):
        create_project(self.root, "Demo", "org.example")
        stale = self.root / "app/build/outputs/apk/debug/app-debug.apk"
        stale.parent.mkdir(parents=True)
        stale.touch()
        (self.root / "gradlew").write_text(
            'echo "$PWD $@" >&2\nexit 12\n')
        result = build_project(self.root)
        self.assertFalse(result["ok"])
        self.assertEqual(result["apk"], "")
        self.assertIn(f"{self.root} --console=plain :app:assembleDebug", result["log"])
        self.assertIn("12", result["log"])

    def test_no_apk(self):
        self.root.mkdir()
        (self.root / "gradlew").write_text("exit 0\n")
        result = build_project(self.root)
        self.assertFalse(result["ok"])
        self.assertIn("Missing debug APK", result["log"])

    def test_bounded_log(self):
        self.root.mkdir()
        (self.root / "gradlew").write_text('head -c 200000 /dev/zero\necho END\nexit 1')
        log = build_project(self.root)["log"]
        self.assertLessEqual(len(log), 65536)
        self.assertTrue(log.endswith("END\n"))

    def test_timeout(self):
        self.root.mkdir()
        with self.assertRaisesRegex(RuntimeError, "timed out"):
            _run(["/bin/sh", "-c", "sleep 5 & wait"], self.root, timeout=0.1)

    def test_bad_manifest(self):
        self.main.mkdir(parents=True)
        (self.main / "AndroidManifest.xml").write_text("<malformed")
        result = build_project(self.root)
        self.assertFalse(result["ok"])
        self.assertIn("line 1", result["log"])

    def test_output_symlink(self):
        create_project(self.root, "Demo", "com.example")
        (self.root / "app/build").symlink_to(self.main)
        result = build_project(self.root)
        self.assertFalse(result["ok"])
        self.assertIn("symlink", result["log"])
        self.assertFalse((self.main / "outputs").exists())

    @patch("android_build._gradle_command", return_value=[])
    def test_real_debug_apk_and_failed_rebuild(self, _command):
        try:
            _platform()
        except RuntimeError as error:
            self.skipTest(str(error))
        if not (all(_tool(t) for t in ("apksigner", "aapt", "zipalign")) and
                any(_tool(t) for t in ("dx", "dalvik-exchange", "d8")) and
                shutil.which("javac") and shutil.which("keytool")):
            self.skipTest("Android build tools and a JDK required")

        home = self.root.parent / "home"
        home.mkdir()
        self.enterContext(patch.dict(os.environ, HOME=str(home)))
        self.root = self.root.parent / "app; touch injected"
        self.main = self.root / "app/src/main"
        create_project(self.root, """@Bob's <test> & "friends" 日本""", "org.demo.app")
        assets = self.main / "assets"
        assets.mkdir()
        (assets / "demo.txt").write_text("data")

        def sources():
            return {p: p.read_bytes() for p in self.main.rglob("*") if p.is_file()}

        before = sources()
        result = build_project(self.root)
        self.assertTrue(result["ok"], result["log"])
        self.assertEqual(result["package"], "org.demo.app")
        self.assertEqual(result["activity"], "org.demo.app.MainActivity")
        apk = Path(result["apk"])
        self.assertTrue(apk.is_absolute())
        self.assertEqual(sources(), before)
        self.assertFalse(list(self.root.rglob("*.keystore")))
        self.assertEqual((home / ".android/debug.keystore").stat().st_mode & 0o777, 0o600)
        with ZipFile(apk) as archive:
            self.assertTrue(archive.read("classes.dex").startswith(b"dex\n"))
            self.assertEqual(archive.read("assets/demo.txt"), b"data")
        subprocess.run([_tool("apksigner"), "verify", apk], check=True)
        subprocess.run([_tool("zipalign"), "-c", "4", apk], check=True)
        info = subprocess.check_output([_tool("aapt"), "dump", "badging", apk], text=True)
        self.assertIn("application-debuggable", info)
        self.assertIn("targetSdkVersion:'35'", info)
        self.assertIn("@Bob's <test> &", info)

        original = apk.read_bytes()
        (self.main / "java/org/demo/app/MainActivity.java").write_text("bad java")
        failed = build_project(self.root)
        self.assertFalse(failed["ok"])
        self.assertEqual(failed["apk"], "")
        self.assertIn("MainActivity.java", failed["log"])
        self.assertEqual(apk.read_bytes(), original)
        self.assertEqual(list(apk.parent.iterdir()), [apk])
