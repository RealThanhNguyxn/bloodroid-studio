"""Device tests use temporary SDK tools only, even on hosts with phones attached."""

import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

import devices as studio


class DeviceTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(prefix="test sdk ")
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        env = patch.dict(os.environ, {"ANDROID_HOME": str(self.root),
                                      "ANDROID_SDK_ROOT": "", "PATH": ""})
        env.start()
        self.addCleanup(env.stop)

    def tool(self, name, script):
        path = self.root / ("platform-tools" if name == "adb" else "emulator") / name
        path.parent.mkdir(exist_ok=True)
        path.write_text("#!/bin/sh\n" + script)
        path.chmod(0o700)
        return path

    def test_streaming_jdwp(self):
        partial = subprocess.TimeoutExpired("adb", 2, output=b"142\n175\n")
        with patch("subprocess.run", side_effect=partial):
            self.assertEqual(studio._call("adb", "-s", "phone", "jdwp"), "142\n175")
            with self.assertRaisesRegex(RuntimeError, "timed out"):
                studio._call("adb", "-s", "phone", "install", "app.apk")

    def test_discovery(self):
        self.tool("adb", """
            [ "$*" = "devices -l" ] || exit 1
            echo '* daemon started successfully' >&2
            echo 'List of devices attached'
            echo 'emulator-5554 device product:sdk model:Pixel_6 device:emu transport_id:1'
            echo '192.0.2.1:5555    offline transport_id:2'
            echo 'abc unauthorized'
            echo '???????????? no permissions (check udev rules)'
        """)
        self.assertEqual(studio.devices(), [
            {"serial": "emulator-5554", "state": "device", "model": "Pixel_6"},
            {"serial": "192.0.2.1:5555", "state": "offline", "model": ""},
            {"serial": "abc", "state": "unauthorized", "model": ""},
            {"serial": "????????????", "state": "no permissions", "model": ""},
        ])

    def test_discovery_errors_are_distinct_from_no_devices(self):
        with self.assertRaisesRegex(RuntimeError, "adb not found"):
            studio.devices()
        self.tool("adb", "echo 'List of devices attached'")
        self.assertEqual(studio.devices(), [])
        self.tool("adb", "echo 'cannot connect to daemon' >&2; exit 1")
        with self.assertRaisesRegex(RuntimeError, "cannot connect"):
            studio.devices()
        with patch("subprocess.run", side_effect=subprocess.TimeoutExpired("adb", 5)):
            with self.assertRaisesRegex(RuntimeError, "timed out"):
                studio.devices()

    def adb(self, handler="", transports="phone device\nother device"):
        self.tool("adb", f"""
            if [ "$*" = 'devices -l' ]; then
                echo 'List of devices attached'
                echo '{transports}'
                exit
            fi
            echo "$*" >> "$ANDROID_HOME/actions"
            [ "$1" = "-s" ] && [ "$2" = phone ] || exit 2
            shift 2
            {handler}
            exit 3
        """)
        self.apk = self.root / "example app.apk"
        self.apk.touch()

    def actions(self):
        path = self.root / "actions"
        return path.read_text().splitlines() if path.exists() else []

    def run_app(self, **overrides):
        args = dict(action="run", serial="phone", apk=str(self.apk),
                    package="app.demo", activity=".MainActivity")
        return studio.device_action(**{**args, **overrides})

    def test_run_and_stop_selected_app(self):
        self.adb("""
            case "$1" in
                install) [ "$#" -eq 3 ] && echo Success; exit ;;
                shell) [ "$3" != start ] || echo 'Status: ok'; exit ;;
            esac
        """)
        self.assertTrue(self.run_app()["ok"])
        self.assertTrue(self.run_app(action="stop", apk="", activity="")["ok"])
        self.assertEqual(self.actions(), [
            f"-s phone install -r {self.apk}",
            "-s phone shell am start -W -n app.demo/.MainActivity",
            "-s phone shell am force-stop --user current app.demo",
        ])

    def test_refuse_invalid_inputs_before_mutation(self):
        self.adb()
        for args in (dict(serial=""), dict(serial="absent"), dict(package="a.b;id"),
                     dict(activity="x.y/.Main"), dict(activity=".Main$(id)"),
                     dict(apk="missing.apk"), dict(action="wipe")):
            with self.subTest(**args):
                self.assertFalse(self.run_app(**args)["ok"])
        for devices in ("phone unauthorized", "phone offline", "phone device\nphone device"):
            self.adb(transports=devices)
            self.assertFalse(self.run_app()["ok"])
        self.assertEqual(self.actions(), [])

    def test_failed_install_does_not_launch(self):
        self.adb("echo 'Failure [INSTALL_FAILED_UPDATE_INCOMPATIBLE]'; exit 0")
        result = self.run_app()
        self.assertFalse(result["ok"])
        self.assertIn("INSTALL_FAILED", result["log"])
        self.assertEqual(len(self.actions()), 1)

    def test_failed_launch_reports_partial_success(self):
        self.adb("""
            if [ "$1" = install ]; then echo Success; exit; fi
            echo 'Error type 3' >&2; exit 0
        """)
        result = self.run_app(activity="app.demo.MainActivity")
        self.assertFalse(result["ok"])
        self.assertIn("Success", result["log"])
        self.assertIn("Error type 3", result["log"])
        self.assertTrue(self.actions()[-1].endswith("app.demo/app.demo.MainActivity"))

    def test_logcat_filters_by_app_pid(self):
        self.adb("""
            case "$1" in
                shell) echo 42; exit ;;
                logcat) echo 'I Studio: Hello'; exit ;;
            esac
        """)
        result = self.run_app(action="logcat", apk="")
        self.assertEqual(result, {"ok": True, "log": "I Studio: Hello"})
        self.assertEqual(self.actions(), [
            "-s phone shell pidof app.demo",
            "-s phone logcat -d -t 300 -v threadtime --pid=42",
        ])

    def test_no_unfiltered_fallback_or_forward_for_unknown_pid(self):
        for response in ("exit 1", "echo '42 43'; exit", "echo '0'; exit"):
            self.adb(response)
            for action in ("logcat", "debug"):
                self.assertFalse(self.run_app(action=action, apk="")["ok"])
        self.assertEqual(self.actions(), ["-s phone shell pidof app.demo"] * 6)

    def test_debug_requests_new_port_for_debuggable_app_only(self):
        self.adb("""
            case "$*" in
                'shell pidof app.demo') echo 42 ;;
                jdwp) echo '123
42' ;;
                'forward --list') echo 'other tcp:5678 jdwp:42
phone tcp:6789 jdwp:142' ;;
                'forward --no-rebind tcp:0 jdwp:42') echo 45678 ;;
                *) exit 1 ;;
            esac
            exit
        """)
        result = self.run_app(action="debug", apk="")
        self.assertTrue(result["ok"], result)
        self.assertIn("jdb -attach localhost:45678", result["log"])
        self.assertIn("adb -s phone forward --remove tcp:45678", result["log"])
        self.assertEqual(len(self.actions()), 4)

    def test_debug_deploys_supplied_build_before_forwarding(self):
        self.adb("""
            case "$*" in
                'install -r '*) echo Success ;;
                'shell am start -W -n app.demo/.MainActivity') echo 'Status: ok' ;;
                'shell pidof app.demo'|jdwp) echo 42 ;;
                'forward --list') exit 0 ;;
                'forward --no-rebind tcp:0 jdwp:42') echo 23456 ;;
                *) exit 1 ;;
            esac
            exit
        """)
        result = self.run_app(action="debug")
        self.assertTrue(result["ok"], result)
        self.assertIn("jdb -attach localhost:23456", result["log"])
        self.assertEqual((result["port"],result["owned"]), (23456, True))
        self.assertEqual(self.actions()[:3], [
            f"-s phone install -r {self.apk}",
            "-s phone shell am start -W -n app.demo/.MainActivity",
            "-s phone shell pidof app.demo",
        ])

    def test_debug_reuses_existing_forward(self):
        self.adb("""
            case "$1" in
                shell|jdwp) echo 42; exit ;;
                forward) echo 'phone tcp:5678 jdwp:42'; exit ;;
            esac
        """)
        result = self.run_app(action="debug", apk="")
        self.assertTrue(result["ok"])
        self.assertIn("jdb -attach localhost:5678", result["log"])
        self.assertEqual((result["port"],result["owned"]), (5678, False))
        self.assertNotIn("--remove", result["log"])
        self.assertEqual(self.actions()[-1], "-s phone forward --list")

    def test_debug_rejects_non_debuggable_app(self):
        self.adb("""
            case "$1" in
                shell) echo 42; exit ;;
                jdwp) echo 142; exit ;;
            esac
        """)
        result = self.run_app(action="debug", apk="")
        self.assertFalse(result["ok"])
        self.assertIn("debuggable", result["log"])
        self.assertEqual(self.actions()[-1], "-s phone jdwp")

    def test_optional_emulator_missing(self):
        self.assertEqual(studio.avds(), [])
        result = studio.start_avd("Pixel")
        self.assertFalse(result["ok"])
        self.assertIn("emulator not found", result["log"])

    def test_list_and_validate_avds_before_starting(self):
        self.tool("emulator", """
            if [ "$*" = "-list-avds" ]; then
                echo 'Pixel_API_34'
                echo 'INFO | Android emulator'
                echo 'test-15.0'
                exit
            fi
            echo "$*" >> "$ANDROID_HOME/actions"
            echo "PANIC: Missing system image" >&2
            exit 1
        """)
        self.assertEqual(studio.avds(), ["Pixel_API_34", "test-15.0"])
        for name in ("", "-wipe-data", "Pixel", "Pixel_API_34;id"):
            self.assertFalse(studio.start_avd(name)["ok"])
        result = studio.start_avd("Pixel_API_34")
        self.assertFalse(result["ok"])
        self.assertIn("Missing system image", result["log"])
        self.assertEqual(self.actions(), ["-avd Pixel_API_34"])

    def test_launch_returns_before_emulator_exits(self):
        self.tool("emulator", """
            if [ "$*" = "-list-avds" ]; then echo Pixel; exit; fi
            [ "$*" = "-avd Pixel" ] || exit 1
            exec /bin/sleep 0.6
        """)
        result = studio.start_avd("Pixel")
        self.assertTrue(result["ok"], result)
        self.assertIn("Starting Pixel", result["log"])
