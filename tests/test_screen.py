"""Exercise private ADB selection and screen input without a physical device."""
import os
from pathlib import Path
import socket
import subprocess
import tempfile
import unittest
from unittest.mock import patch

import devices
from server import Studio


class ScreenTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.guest = self.root / "bloodroid-studio/guest"
        self.guest.mkdir(parents=True)
        env = patch.dict(os.environ, XDG_DATA_HOME=temp.name)
        env.start()
        self.addCleanup(env.stop)
        self.host = Studio(self.root, 0)
        self.addCleanup(self.host.server_close)
        self.req = dict(key=self.host.project.key, serial=devices.VIRTUAL, action="capture")

    def test_disconnected_guest_never_uses_default_transport(self):
        with patch.object(self.host.tools, "device_state", return_value={"state":"stopped"}), \
                patch("devices.screen") as capture:
            with self.assertRaisesRegex(ValueError, "not ready"):
                self.host.route("screen", self.req)
            capture.assert_not_called()
        with devices.target(devices.VIRTUAL), self.assertRaisesRegex(RuntimeError, "disconnected"):
            devices._transport()
        self.assertEqual(devices._transport(), {})

    def test_selected_guest_and_cleanup(self):
        with socket.socket(socket.AF_UNIX) as sock, \
                patch.object(self.host.tools, "device_state", return_value={"state":"ready"}), \
                patch("server.inventory", return_value=dict(devices=[])), \
                patch("devices.shutil.which", return_value="/usr/bin/adb"), \
                patch("devices.subprocess.run") as run:
            sock.bind(str(self.guest / "guest-adb.sock"))
            self.assertEqual(self.host.route("devices", {})["devices"][0]["serial"], devices.VIRTUAL)
            run.side_effect = [
                subprocess.CompletedProcess([], 0, "List of devices attached\n127.0.0.1:15555 device"),
                subprocess.CompletedProcess([], 0, b"\x89PNG\r\n\x1a\n"),
                subprocess.CompletedProcess([], 0, "")]
            self.assertEqual(self.host.route("screen", self.req)["image"], "iVBORw0KGgo=")
            debugger = self.host.project.debugger
            debugger.forward = devices.VIRTUAL, 8585
            debugger.close()
            self.assertEqual(run.call_count, 3)
            for request in run.call_args_list:
                self.assertEqual(request.kwargs["cwd"], self.guest)
                self.assertEqual(request.kwargs["env"]["ADB_SERVER_SOCKET"], "localfilesystem:./guest-adb.sock")
            self.assertEqual(run.call_args.args[0][1:], ["-s", "127.0.0.1:15555", "forward", "--remove", "tcp:8585"])
        self.assertEqual(devices._transport(), {})

    def test_constrained_input(self):
        with patch("devices._selected_adb", return_value=("adb","-s","phone")), patch("devices._call") as run:
            for x in (-1, 50000, True, "9; exit", 1.2):
                with self.assertRaises(ValueError):
                    devices.screen("phone", dict(action="tap", x=x, y=2))
            with self.assertRaises(ValueError):
                devices.screen("phone", dict(action="shell"))
            run.assert_not_called()
            devices.screen("phone", dict(action="tap", x=41, y=81))
            run.assert_called_once_with("adb","-s","phone","shell","input","tap","41","81",timeout=30)
