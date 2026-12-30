"""USB discovery and installation tests. No external downloads or device access."""
import hashlib
from io import BytesIO
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from zipfile import ZipFile

import devices
import server
import tool_setup as tools
from studio_tools import Tools


class UsbTests(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory(prefix="Phone setup ")
        self.addCleanup(temp.cleanup)
        self.home = Path(temp.name)
        env = patch.dict(os.environ, dict(HOME=temp.name, PATH="", XDG_DATA_HOME=temp.name), clear=True)
        env.start()
        self.addCleanup(env.stop)

    @staticmethod
    def executable(folder):
        path = folder / "adb"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text("#!/bin/sh\necho 'List of devices attached'\necho 'phone unauthorized'\n")
        path.chmod(0o755)
        return str(path)

    def test_partial_managed_sdk_found_after_launch(self):
        self.assertFalse(tools.status()["adb"])
        self.assertIn("Install Platform Tools", server.inventory()["adbError"])
        adb = self.executable(tools._root() / "android-sdk/platform-tools")
        self.assertTrue(tools.status()["adb"])
        self.assertEqual(devices._tool("adb"), adb)
        self.assertEqual(server.inventory()["devices"][0]["state"], "unauthorized")
        Path(adb).chmod(0o644)
        self.assertIn("cannot run", server.inventory()["adbError"])

    @patch("tool_setup.sys.platform", "darwin")
    def test_standalone_adb_and_separate_emulator(self):
        self.executable(tools._root() / "platform-tools")
        emulator = self.home / "Library/Android/sdk/emulator/emulator"
        emulator.parent.mkdir(parents=True)
        emulator.write_text("#!/bin/sh\necho Demo_API_35\n")
        emulator.chmod(0o755)
        self.assertEqual(server.inventory()["avds"], ["Demo_API_35"])

    @patch("tool_setup.sys.platform", "darwin")
    def test_mac_sdk_and_homebrew_without_jdk(self):
        sdk = self.executable(self.home / "Library/Android/sdk/platform-tools")
        self.assertEqual(tools.adb_path(), sdk)
        explicit = self.home / "custom sdk"
        os.environ["ANDROID_SDK_ROOT"] = str(explicit)
        self.assertEqual(self.executable(explicit / "platform-tools"), tools.adb_path())
        candidates = list(tools._adb_candidates())
        self.assertIn(Path("/opt/homebrew/bin/adb"), candidates)
        self.assertIn(Path("/usr/local/bin/adb"), candidates)

    def test_path_skips_relative_entries(self):
        path = self.home / "tools"
        os.environ["PATH"] = f".::{path}"
        self.assertEqual(self.executable(path), tools.adb_path())
        self.assertNotIn(Path("adb"), tools._adb_candidates())

    def test_platform_tools_consent_is_single_use_and_scoped(self):
        bridge = Tools()
        with patch("tool_setup.platform_terms", return_value="Mock only"), \
                patch.object(bridge.download, "start") as start:
            review = bridge.terms(dict(component="adb", network=True))["review"]
            req = dict(component="adb", network=True, review=review)
            with self.assertRaises(ValueError):
                bridge.install(req)
            with self.assertRaises(ValueError):
                bridge.install(dict(req, component="gradle", acceptDownload=True, acceptSDK=True))
            start.assert_not_called()
            req["acceptDownload"] = True
            bridge.install(req)
            self.assertEqual(start.call_args.args[1][-2:], ["adb", "--agreements-accepted"])
            with self.assertRaises(ValueError):
                bridge.install(req)
        with patch.object(tools, "urlopen") as fetch:
            for consent in (False, 1, "yes", None):
                self.assertFalse(tools.install("adb", consent)["ok"])
            fetch.assert_not_called()

    def test_reject_changed_platform_terms(self):
        with patch.object(tools, "_metadata", return_value="unexpected"):
            with self.assertRaisesRegex(RuntimeError, "terms"):
                tools.platform_terms()

    def fixture(self, program, corrupt=False, member="platform-tools/adb"):
        payload = BytesIO()
        with ZipFile(payload, "w") as bundle:
            bundle.writestr(member, "#!/bin/sh\n" + program)
        data = payload.getvalue()
        spec = ("https://example.invalid/tools", len(data), hashlib.sha256(data).hexdigest())
        if corrupt:
            data = data[:-1] + b"!"
        with patch.dict(tools._PLATFORM_TOOLS, {tools.sys.platform:spec}), \
                patch.object(tools, "platform_terms", return_value="Mock only"), \
                patch.object(tools, "urlopen", return_value=BytesIO(data)), \
                patch.object(tools, "_jdk", side_effect=AssertionError("JDK lookup")):
            return tools.install("adb", True)

    def test_install_restores_execute_bit_and_rechecks_before_activation(self):
        result = self.fixture("""case "$1" in
version) echo 'Android Debug Bridge version fixture';;
devices) echo 'List of devices attached';;
*) exit 2;;
esac""")
        self.assertTrue(result["ok"], result["log"])
        self.assertEqual(devices.devices(), [])
        self.assertEqual(Path(tools.adb_path()).stat().st_mode & 0o777, 0o755)
        self.assertIn("SHA-256", self.fixture("exit 0", corrupt=True)["log"])
        self.assertIn("could not run", self.fixture("exit 2")["log"])
        self.assertFalse(self.fixture("exit 0", member="platform-tools/../adb")["ok"])
        self.assertEqual(devices.devices(), [])
        self.assertFalse((tools._root()/"android-sdk").exists())
