import os
import shutil
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock, patch
from zipfile import ZipFile
import xml.etree.ElementTree as ET

import android_build
import kotlin_tools
from android_build import _debug_manifest, _platform, _run, _tool, build_project, create_project

requires_core = unittest.skipUnless(
    (Path(android_build.__file__).resolve().parent / "build/core").is_file(),
    "Run ./build.sh to enable native template tests")


class ProjectTest(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name) / "app with spaces"
        self.main = self.root / "app/src/main"

    @requires_core
    def test_scaffold(self):
        create_project(self.root, """@Bob's <test> & "friends" 日本""", "com.test.demo")
        for path in self.main.rglob("*.xml"):
            ET.parse(path)
        self.assertIn("package com.test.demo;",
                      (self.main / "java/com/test/demo/MainActivity.java").read_text())
        self.assertIn("applicationId 'com.test.demo'", (self.root / "app/build.gradle").read_text())
        self.assertIn("include ':app'", (self.root / "settings.gradle").read_text())
        self.assertIn("""@Bob's &lt;test&gt; &amp;""", (self.main / "res/values/strings.xml").read_text())
        for name in ("button", "panel"):
            self.assertTrue((self.main / f"res/drawable/{name}.xml").is_file())
        self.assertNotIn("package", ET.parse(self.main / "AndroidManifest.xml").getroot().attrib)

    @requires_core
    @patch("kotlin_tools.urlopen", side_effect=AssertionError("unexpected download"))
    def test_kotlin_scaffold_without_tools(self, _fetch):
        with patch.dict(os.environ, XDG_DATA_HOME=str(self.root.parent / "empty")):
            create_project(self.root, "Clock", "com.test.clock", language="kotlin")
        source = self.main / "java/com/test/clock/MainActivity.kt"
        self.assertIn("package com.test.clock", source.read_text())
        self.assertFalse(list(self.main.rglob("*.java")))
        self.assertIn("org.jetbrains.kotlin.android", (self.root / "app/build.gradle").read_text())
        self.assertTrue((self.main / "res/layout/activity_main.xml").exists())

    def test_invalid_native_plan(self):
        with patch.object(Path, "is_file", return_value=True), patch(
                "android_build.subprocess.check_output", return_value=b"bad.xml ../bad.xml") as plan:
            with self.assertRaisesRegex(ValueError, "Invalid path"):
                create_project(self.root, "Demo", "com.example")
            self.assertEqual(plan.call_args.kwargs["input"], b"Pcom.example")
        self.assertFalse(self.root.exists())

    def test_managed_gradle_only(self):
        self.root.mkdir()
        (self.root / "settings.gradle").touch()
        setup = Mock()
        with patch.dict(sys.modules, tool_setup=setup), patch("shutil.which", return_value="/bin/gradle"):
            setup.gradle_path.return_value = None
            self.assertEqual(android_build._gradle_command(self.root), [])
            setup.gradle_path.return_value = "/managed/gradle"
            self.assertEqual(android_build._gradle_command(self.root), ["/managed/gradle"])

    def test_missing_kotlin_is_actionable_and_offline(self):
        (self.main / "kotlin").mkdir(parents=True)
        (self.main / "kotlin/Clock.kt").touch()
        (self.main / "AndroidManifest.xml").write_text('<manifest package="org.demo"><application/></manifest>')
        with patch("android_build._platform", return_value="android.jar"), \
                patch("kotlin_tools.urlopen", side_effect=AssertionError("unexpected download")), \
                patch.dict(os.environ, XDG_DATA_HOME=str(self.root.parent / "empty")):
            result = build_project(self.root)
        self.assertFalse(result["ok"])
        self.assertIn("Install Kotlin tools", result["log"])
        self.assertEqual(result["apk"], "")

    @requires_core
    def test_real_kotlin_apk(self):
        if not kotlin_tools.ready():
            self.skipTest("Studio Kotlin setup is required for this offline test")
        cache = kotlin_tools.jars()["r8"].parents[3]
        create_project(self.root, "Kotlin Timer", "org.demo.clock", "kotlin")
        # Exercise Kotlin reading Java declarations and javac reading Kotlin.
        (self.main / "java/org/demo/clock/Helper.java").write_text(
            "package org.demo.clock; public class Helper { MainActivity activity; }")
        (self.main / "kotlin").mkdir()
        (self.main / "kotlin/Extra.kt").write_text("package org.demo.clock\nclass Extra(val helper: Helper)")
        with patch.dict(os.environ, HOME=str(self.root.parent), XDG_DATA_HOME=str(cache)), \
                patch("android_build._gradle_command", return_value=[]), \
                patch("kotlin_tools.urlopen", side_effect=AssertionError("unexpected download")):
            result = build_project(self.root)
        self.assertTrue(result["ok"], result["log"])
        self.assertEqual(result["activity"], "org.demo.clock.MainActivity")
        with ZipFile(result["apk"]) as archive:
            dex = archive.read("classes.dex")
            for name in (b"Lorg/demo/clock/MainActivity;", b"Lorg/demo/clock/Extra;",
                         b"Lorg/demo/clock/Helper;", b"Lkotlin/jvm/internal/Intrinsics;"):
                self.assertTrue(name in dex, name)
        subprocess.run([_tool("zipalign"), "-c", "4", result["apk"]], check=True)

    def test_bad_inputs_leave_no_files(self):
        with self.assertRaises(ValueError):
            create_project(self.root, "Demo", "org.test", "other")
        with self.assertRaises(ValueError):
            create_project(self.root, "Demo", "org.when", "kotlin")
        for package in ("", "app", ".x", "../x", "x..y", "a.class", "x.0", "a.b';println(1)"):
            with self.subTest(package=package), self.assertRaises(ValueError):
                create_project(self.root, "Demo", package)
        for name in ("", " ", "x\0"):
            with self.assertRaises(ValueError):
                create_project(self.root, name, "x.y")
        self.assertFalse(self.root.exists())

    @requires_core
    def test_no_overwrite(self):
        self.root.mkdir()
        create_project(self.root, "Demo", "org.example")
        with self.assertRaises(FileExistsError):
            create_project(self.root, "Other", "org.other")
        self.assertFalse((self.main / "java/org/other").exists())

    def test_failed_gradle_does_not_return_stale_output(self):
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
        self.main.mkdir(parents=True)
        (self.root / "app/build").symlink_to(self.main)
        result = build_project(self.root)
        self.assertFalse(result["ok"])
        self.assertIn("symlink", result["log"])
        self.assertFalse((self.main / "outputs").exists())

    def test_manifest_defaults_from_gradle(self):
        self.main.mkdir(parents=True)
        (self.main / "AndroidManifest.xml").write_text("<manifest><application /></manifest>")
        app = self.root / "app"
        staged = self.root / "staged"
        staged.mkdir()
        for filename, script in [
            ("build.gradle", "namespace 'com.example'\nminSdkVersion 24\nversionName '1.2-beta'"),
            ("build.gradle.kts", 'namespace = "com.example"\nminSdk = 24\nversionName = "1.2-beta"'),
        ]:
            with self.subTest(filename=filename):
                (app / filename).write_text(script)
                self.assertEqual(_debug_manifest(app, staged), "24")
                manifest = ET.parse(staged / "AndroidManifest.xml").getroot()
                self.assertEqual(manifest.get("package"), "com.example")
                self.assertIn("1.2-beta", manifest.attrib.values())
                (app / filename).unlink()

    @requires_core
    def test_real_debug_apk_and_failed_rebuild(self):
        try:
            platform = _platform()
        except RuntimeError as error:
            self.skipTest(str(error))
        if not (all(_tool(t) for t in ("apksigner", "aapt", "zipalign")) and
                any(_tool(t) for t in ("dx", "dalvik-exchange", "d8")) and
                shutil.which("javac") and shutil.which("keytool")):
            self.skipTest("Android build tools and a JDK required")

        home = self.root.parent / "home"
        home.mkdir()
        env = patch.dict(os.environ, HOME=str(home), ANDROID_HOME=str(platform.parents[2]))
        env.start()
        self.addCleanup(env.stop)
        self.root = self.root.parent / "app; touch injected"
        self.main = self.root / "app/src/main"
        create_project(self.root, """@Bob's <test> & "friends" 日本""", "org.demo.app")
        assets = self.main / "assets"
        assets.mkdir()
        (assets / "demo.txt").write_text("data")

        def sources():
            return {p: p.read_bytes() for p in self.main.rglob("*") if p.is_file()}

        before = sources()
        with patch("android_build._gradle_command", return_value=[]):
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
        with patch("android_build._gradle_command", return_value=[]):
            failed = build_project(self.root)
        self.assertFalse(failed["ok"])
        self.assertEqual(failed["apk"], "")
        self.assertIn("MainActivity.java", failed["log"])
        self.assertEqual(apk.read_bytes(), original)
        self.assertEqual(list(apk.parent.iterdir()), [apk])

        # A wrapper fixture supplies the real APK so both paths exercise the
        # signature check and metadata extraction without fetching Gradle.
        apk.rename(self.root / "fixture.apk")
        (self.root / "gradlew").write_text("cp fixture.apk app/build/outputs/apk/debug/app-debug.apk\n")
        wrapped = build_project(self.root)
        self.assertTrue(wrapped["ok"], wrapped["log"])
        self.assertEqual(wrapped["activity"], result["activity"])
        (self.root / "fixture.apk").write_bytes(original[:200])
        damaged = build_project(self.root)
        self.assertFalse(damaged["ok"])
        self.assertEqual(damaged["apk"], "")
        self.assertIn("apksigner", damaged["log"])
