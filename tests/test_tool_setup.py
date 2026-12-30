import fcntl
import hashlib
from io import BytesIO
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock, patch
from zipfile import ZipFile

import tool_setup as tools


def executable(path):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("#!/bin/sh\nexit 99\n")
    path.chmod(0o755)


def sdk_fixture(sdk):
    platform = sdk / "platforms/android-35"
    platform.mkdir(parents=True)
    for name in ("android.jar", "core-for-system-modules.jar"):
        (platform / name).touch()
    for version in ("34.0.0", "35.0.0"):
        for name in ("aapt", "aapt2", "apksigner", "zipalign", "d8"):
            executable(sdk / "build-tools" / version / name)
    executable(sdk / "platform-tools/adb")


class SetupTest(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory(prefix="Studio data ")
        self.addCleanup(temp.cleanup)
        self.home = Path(temp.name)
        self.root = self.home / "data/bloodroid-studio"
        self.sdk = self.root / "android-sdk"
        self.gradle = self.root / "gradle-8.9/bin/gradle"
        self.jdk = self.home / "jdk"
        for name in ("java", "keytool", "javac", "gradle"):
            executable(self.jdk / "bin" / name)
        env = dict(HOME=str(self.home), PATH=str(self.jdk / "bin"),
                   XDG_DATA_HOME=str(self.home / "data"))
        for context in (patch.dict(os.environ, env, clear=True),
                        patch("tool_setup._jdk", return_value=self.jdk),
                        patch("android_build._sdks", return_value=[self.home / "Android/Sdk"])):
            context.start()
            self.addCleanup(context.stop)

    def mark_gradle(self):
        executable(self.gradle)
        (self.gradle.parents[1] / (".verified-" + tools._GRADLE[2])).touch()
        for path in (self.root / "gradle-home/.agp-8.7.3-ready",
                     self.root / "gradle-8.9/lib/gradle-launcher-8.9.jar"):
            path.parent.mkdir(parents=True)
            path.touch()

    def test_offline_status_no_setup_or_system_gradle(self):
        sdk_fixture(self.home / "Android/Sdk")
        original = dict(os.environ)
        tools.configure()
        report = tools.status()
        self.assertEqual(dict(os.environ), original)
        self.assertTrue(report["java"])
        self.assertTrue(report["adb"])
        self.assertFalse(report["gradle"])
        self.assertIn("Android/Sdk", report["details"])
        self.assertIsNone(tools.gradle_path())
        self.assertFalse(self.root.exists())
        del os.environ["XDG_DATA_HOME"]
        self.assertEqual(tools._root(), self.home / ".local/share/bloodroid-studio")

    def test_gradle_requires_complete_sdk_and_jdk(self):
        self.mark_gradle()
        sdk_fixture(self.sdk)
        with patch("tool_setup._jdk", return_value=None):
            self.assertIsNone(tools.gradle_path())
        stamp = self.gradle.parents[1] / (".verified-" + tools._GRADLE[2])
        stamp.unlink()
        self.assertIsNone(tools.gradle_path())
        stamp.touch()
        (self.sdk / "build-tools/34.0.0/aapt2").unlink()
        self.assertIsNone(tools.gradle_path())
        tools.configure()
        self.assertNotIn("ANDROID_HOME", os.environ)

    def test_activate_only_complete_install_and_reuse_existing_sdk(self):
        for sdk in (self.home / "Android/Sdk", self.sdk):
            sdk_fixture(sdk)
            if sdk != self.sdk:
                self.mark_gradle()
            tools.configure()
            self.assertEqual(tools.gradle_path(), str(self.gradle))
            self.assertEqual(os.environ["ANDROID_HOME"], str(sdk))
            self.assertEqual(os.environ["ANDROID_SDK_ROOT"], str(sdk))
            self.assertEqual(os.environ["GRADLE_USER_HOME"], str(self.root / "gradle-home"))
            self.assertEqual(os.environ["JAVA_HOME"], str(self.jdk))
            tools.configure()
            self.assertEqual(os.environ["PATH"].split(":").count(str(self.gradle.parent)), 1)

    def test_decline_or_ambiguous_consent_cannot_start_setup(self):
        with patch.object(tools, "urlopen") as request:
            for consent in (None, False, "true", "yes", 1):
                self.assertFalse(tools.install("gradle", consent)["ok"])
            self.assertFalse(tools.install("unknown", True)["ok"])
            self.assertFalse(tools.install("gradle")["ok"])
            request.assert_not_called()
            self.assertFalse(self.root.exists())

    def test_kotlin_delegation(self):
        result = dict(ok=True, log="fixture installed")
        with patch.dict("sys.modules", kotlin_tools=Mock(install=Mock(return_value=result),
                                                       ready=Mock(return_value=True))):
            self.assertEqual(tools.install("kotlin"), result)
            self.assertTrue(tools.status()["kotlin"])
            self.assertFalse(self.root.exists())

    def install_fixture(self, manager_body, gradle_body="exit 0"):
        def distribution(spec, stage, prefix, destination, program):
            entry = destination / "bin" / program
            executable(entry)
            if program == "sdkmanager":
                # Simulated SDK manager checks the exact receipt and sees EOF.
                receipt = hashlib.sha1(b"Fixture package terms", usedforsecurity=False).hexdigest()
                self.assertFalse((destination.parents[1] / "licenses").exists())
                body = f"""
set -eu
test "$1" = "--sdk_root=$ANDROID_HOME"
test "$2" = "--channel=0"
test "$3" = "--install"
test "$4" = "platforms;android-35"
test "$5" = "build-tools;34.0.0"
test "$6" = "build-tools;35.0.0"
test "$7" = "platform-tools"
read -r receipt < "$ANDROID_HOME/licenses/android-sdk-license"
test "$receipt" = "{receipt}"
if read -r input; then exit 11; fi
{manager_body}
"""
                sdk_fixture(destination.parents[1])
            else:
                body = f"""
set -eu
test -f settings.gradle
test -f build.gradle
test "$1" = "--no-daemon"
test "$4" = "studioDependencies"
test "$GRADLE_USER_HOME" = "$XDG_DATA_HOME/bloodroid-studio/gradle-home"
{gradle_body}
"""
                (destination / (".verified-" + spec[2])).touch()
                (destination / "lib").mkdir(exist_ok=True)
                (destination / "lib/gradle-launcher-8.9.jar").touch()
            entry.write_text("#!/bin/sh\n" + body)
            return entry

        with patch.object(tools, "_agreements", return_value=("Fixture", "Fixture package terms")), \
                patch.object(tools, "_distribution", side_effect=distribution):
            return tools.install("gradle", True)

    def test_full_fixture_flow_and_retry_after_failed_dependency_download(self):
        failed = self.install_fixture("exit 0", "echo download-failed; exit 8")
        self.assertFalse(failed["ok"])
        self.assertIn("download-failed", failed["log"])
        self.assertFalse(tools.status()["gradle"])
        self.assertNotIn("ANDROID_HOME", os.environ)
        result = self.install_fixture("exit 10")
        self.assertTrue(result["ok"], result["log"])
        self.assertEqual(os.environ["ANDROID_HOME"], str(self.sdk))
        self.assertTrue(tools.status()["gradle"])
        self.assertEqual(list(self.root.glob(".sdk-stage-*")), [])

    def test_prompt_even_on_exit_zero_is_never_accepted(self):
        result = self.install_fixture("echo 'Accept? (y/N):'; exit 0")
        self.assertFalse(result["ok"])
        self.assertIn("Additional Android SDK terms", result["log"])
        self.assertFalse(self.sdk.exists())
        self.assertIsNone(tools.gradle_path())

    def test_skip_and_retry_preserve_existing_files(self):
        self.sdk.mkdir(parents=True)
        (self.sdk / "local").write_text("keep")
        failed = self.install_fixture('/bin/rm "$ANDROID_HOME/platform-tools/adb"')
        self.assertFalse(failed["ok"])
        self.assertIn("skipped", failed["log"])
        self.assertTrue((self.sdk / "local").is_file())
        result = self.install_fixture("exit 0")
        self.assertTrue(result["ok"], result["log"])
        self.assertEqual(next(self.root.glob("previous-sdk-*/android-sdk/local")).read_text(), "keep")

    def test_busy_installer_preserves_staging(self):
        stage = self.root / ".sdk-stage-active"
        stage.mkdir(parents=True)
        with (self.root / ".sdk.lock").open("a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            result = tools.install("gradle", True)
            self.assertFalse(result["ok"])
            self.assertIn("already running", result["log"])
            self.assertTrue(stage.exists())

    def test_reuse_external_sdk_without_writing_consent(self):
        external = self.home / "Android/Sdk"
        sdk_fixture(external)
        result = self.install_fixture("exit 10")
        self.assertTrue(result["ok"], result["log"])
        self.assertEqual(os.environ["ANDROID_HOME"], str(external))
        self.assertFalse((external / "licenses").exists())
        self.assertFalse(self.sdk.exists())


class DownloadTest(unittest.TestCase):
    def setUp(self):
        self.page = '<div class="sdk-terms">Download &amp; run\n<em>date</em></div>'
        self.repo = ('<repository><license id="android-sdk-license">Package terms\n</license>'
                     + "".join(f'<remotePackage path="{name}"><channelRef ref="channel-0"/>'
                               '<uses-license ref="android-sdk-license"/></remotePackage>'
                               for name in ("cmdline-tools;19.0", *tools._PACKAGES))
                     + "</repository>")
        terms = patch.multiple(tools,
                               _DOWNLOAD_TERMS=hashlib.sha256(b"Download & run\ndate").hexdigest(),
                               _PACKAGE_TERMS=hashlib.sha256(b"Package terms\n").hexdigest())
        terms.start()
        self.addCleanup(terms.stop)

    def test_license_text_complete_and_pinned(self):
        with patch.object(tools, "_metadata", side_effect=[self.page, self.repo]):
            text = tools.license_text()
            self.assertIn("Download & run\ndate", text)
            self.assertTrue(text.endswith("Package terms\n"))
        for page, repo in ((self.page.replace("date", "new"), self.repo),
                           (self.page, self.repo.replace("terms", "other")),
                           (self.page, self.repo.replace('ref="android-sdk-license"', 'ref="new"', 1))):
            with patch.object(tools, "_metadata", side_effect=[page, repo]):
                with self.assertRaises(RuntimeError):
                    tools.license_text()

    def test_only_verified_distribution_published(self):
        stream = BytesIO()
        with ZipFile(stream, "w") as archive:
            archive.writestr("example/bin/program", b"hello")
        data = stream.getvalue()
        spec = ("https://example.invalid/tools", len(data), hashlib.sha256(data).hexdigest())
        with TemporaryDirectory() as tmp:
            stage = Path(tmp)
            target = stage / "installed"
            with patch.object(tools, "urlopen", return_value=BytesIO(data[:-1] + b"!")):
                with self.assertRaisesRegex(RuntimeError, "SHA-256"):
                    tools._distribution(spec, stage, "example", target, "program")
                self.assertFalse(target.exists())
            with patch.object(tools, "urlopen", return_value=BytesIO(data)) as request:
                path = tools._distribution(spec, stage, "example", target, "program")
                self.assertTrue(os.access(path, os.X_OK))
                self.assertEqual(path, tools._distribution(spec, stage, "example", target, "program"))
                request.assert_called_once()
