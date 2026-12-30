from pathlib import Path
import os
import tempfile
import threading
import unittest
from unittest.mock import patch
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from android_build import create_project
from server import Studio
try:
    from playwright.sync_api import sync_playwright
except ImportError:
    sync_playwright = None


class StudioTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.project = Path(temp.name)/"Orbit"
        create_project(self.project,"Orbit","com.example.orbit")
        self.host = Studio(self.project,0)
        threading.Thread(target=self.host.serve_forever,daemon=True).start()
        self.addCleanup(self.host.server_close)
        self.addCleanup(self.host.shutdown)

    def test_welcome_does_not_scan_and_supports_both_languages(self):
        with patch("server.os.walk", side_effect=AssertionError("unrequested project scan")):
            host = Studio(None, 0)
            self.addCleanup(host.server_close)
            welcome = host.route("info", {})
            self.assertIsNone(welcome["root"])
            self.assertEqual(welcome["files"], [])
            with self.assertRaises(ValueError):
                host.route("read", dict(key=welcome["key"], path="secret.txt"))
        info = welcome
        for language, ext in (("java", ".java"), ("kotlin", ".kt")):
            info = host.route("create", dict(key=info["key"], name="Hello",
                              root=str(self.project.parent/language),
                              package="org.demo.app", language=language))
            self.assertTrue(any(path.endswith("MainActivity" + ext) for path in info["files"]))
        self.assertEqual(host.route("open", dict(key=info["key"], root=str(self.project)))["name"], "Orbit")

    def test_scope(self):
        p = self.host.project
        (p.root/"out").symlink_to(p.root.parent)
        for name in ["../a.java", "out/a.java", "/tmp/b.java", "bad.exe"]:
            with self.assertRaises(ValueError):
                p.save(name,"unsafe",None)
        old = p.save("Notes.md","new",None)
        (p.root/"Notes.md").write_text("external")
        with self.assertRaises(ValueError):
            p.save("Notes.md","overwrite",old["revision"])
        self.assertEqual((p.root/"Notes.md").read_text(),"external")
        self.host.route("open",dict(key=p.key,root=str(p.root)))
        with self.assertRaises(ValueError):
            self.host.route("save",dict(key=p.key,path="wrong.md",text="old tab"))

    def test_origin(self):
        for headers in ({},{"Origin":"https://example.com","X-Session":self.host.token}):
            with self.assertRaises(HTTPError) as exc:
                urlopen(Request(self.host.origin+"/api/info",b"{}",headers))
            self.assertEqual(exc.exception.code,403)

    @unittest.skipUnless(sync_playwright, "Optional Playwright GUI suite")
    def test_phone_setup_and_refresh(self):
        adb = self.project.parent / "platform-tools/adb"
        idle = dict(component="adb", active=False, ok=True, log="Fixture installed")

        def install(component, argv, cwd):
            self.assertEqual(component, "adb")
            self.assertIn("--agreements-accepted", argv)
            adb.parent.mkdir()
            state("phone unauthorized")
            return idle

        def state(value):
            adb.write_text("#!/bin/sh\necho 'List of devices attached'\necho '" + value + "'\n")
            adb.chmod(0o755)

        with patch("tool_setup._adb_candidates", return_value=[adb]), \
                patch("tool_setup.platform_terms", return_value="Sample agreement") as terms, \
                patch.object(self.host.tools.download, "start", side_effect=install) as start, \
                patch.object(self.host.tools.download, "snapshot", return_value=idle), \
                patch("studio_tools.managed", return_value=self.project.parent / "tools"), \
                sync_playwright() as pw:
            browser = pw.chromium.launch()
            page = browser.new_page(viewport={"width":1360, "height":880})
            page.set_default_timeout(8000)
            page.add_init_script("window.bloodroid = {platform:'darwin'}")
            page.goto(self.host.origin+"/?token="+self.host.token)
            page.wait_for_selector(".bp-screen")
            page.click("#showDevices")
            page.wait_for_selector("#output button:text-is('Studio setup')")
            self.assertEqual(page.get_by_text("Start virtual device").count(), 0)
            page.wait_for_selector("#output button:text-is('Install Platform Tools')")
            if os.getenv("STUDIO_USB_SCREEN"):
                page.screenshot(path=os.environ["STUDIO_USB_SCREEN"])
            page.click("#output button:text-is('Install Platform Tools')")
            terms.assert_not_called()
            page.click("#review .primary")
            page.wait_for_selector(".agreements")
            self.assertTrue(page.is_disabled("#review .primary"))
            page.check("#review input")
            start.assert_not_called()
            page.click("#review .primary")
            page.wait_for_selector("#output :text('allow USB debugging')")
            start.assert_called_once()
            self.assertEqual(page.input_value("#device"), "")
            page.click("#closeSetup")
            state("phone offline")
            page.click("#output button:text-is('Refresh devices')")
            page.wait_for_selector("#output :text('toggle USB debugging')")
            state("phone device model:Test")
            page.wait_for_selector("#device option[value=phone]", state="attached")
            self.assertEqual(page.input_value("#device"), "phone")
            state("")
            page.click("#output button:text-is('Refresh devices')")
            page.wait_for_selector("#output :text('No phone detected')")
            # The panel stays open. Plug in two identical models and wait for discovery.
            state("phone device model:Test\nsecond device model:Test")
            page.wait_for_selector("#output :text('Select a device in the toolbar')")
            self.assertEqual(page.input_value("#device"), "")
            self.assertEqual(page.locator("#device option").all_text_contents(),
                             ["Select device", "Test · phone", "Test · second"])
            page.select_option("#device", "second")
            button = page.wait_for_selector("#output button:text-is('View screen')")
            with page.expect_response(lambda r: r.url.endswith("/devices")):
                page.click("#output button:text-is('Refresh devices')")
            self.assertTrue(button.evaluate("b=>b.isConnected"))
            state("second device model:Test\nphone device model:Test")
            page.click("#output button:text-is('Refresh devices')")
            page.wait_for_selector("#device option:first-child[value=second]", state="attached")
            self.assertEqual(page.input_value("#device"), "second")
            state("phone device model:Test")
            page.click("#output button:text-is('Refresh devices')")
            page.wait_for_selector("#output :text('Select a device in the toolbar')")
            self.assertEqual(page.input_value("#device"), "")
            browser.close()

    @unittest.skipUnless(sync_playwright,"Optional Playwright GUI suite")
    def test_gui(self):
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            page = browser.new_page(viewport={"width":1440,"height":900})
            page.set_default_timeout(5000)
            errors = []
            page.on("pageerror",lambda e: errors.append(str(e)))
            page.on("console",lambda msg: print(msg.text) if msg.type=="error" else None)
            page.goto(self.host.origin+"/?token="+self.host.token)
            page.wait_for_selector(".tok-attribute")
            page.wait_for_selector(".bp-screen")
            self.assertIn("Focus timer",page.inner_text("#preview"))
            if os.getenv("STUDIO_SCREEN"):
                page.screenshot(path=os.environ["STUDIO_SCREEN"])
            page.click('[title="app/src/main/res/values/strings.xml"]')
            source = page.locator(".bs-input")
            page.wait_for_selector('.bs-input[aria-label$="strings.xml"]')
            source.fill(source.input_value().replace("Focus timer","New title"))
            self.assertIn("New title",page.inner_text("#preview"))
            page.keyboard.press("Control+Shift+f")
            page.fill("#query","new title")
            page.click(".hit")
            page.wait_for_selector(".bs-input:focus",timeout=5000)
            page.keyboard.press("Control+s")
            page.wait_for_selector("#status:text-is('Saved')",timeout=5000)
            self.assertIn("New title",(self.project/"app/src/main/res/values/strings.xml").read_text())
            page.click("#tabs button:has-text('MainActivity.java')")
            page.wait_for_selector('.bs-input[aria-label$="MainActivity.java"]')
            page.wait_for_selector(".tok-keyword")
            source.fill("class Test {")
            page.wait_for_selector("#count.red",timeout=5000)
            page.click("[data-tool=Problems]")
            page.wait_for_selector("#output .hit")
            page.click('[title="Close MainActivity.java"]')
            page.click("#submit")
            page.click("#project")
            page.click("#newProject")
            page.fill("[name=root]",str(self.project.parent/"Second"))
            page.click("#submit")
            page.wait_for_selector("#projectName:text-is('Second')",timeout=5000)
            page.wait_for_selector(".tok-attribute")
            if os.getenv("STUDIO_APK"):
                page.click("[data-action=build]")
                page.click("#submit")
                page.wait_for_selector("#status:text-matches('build completed|build failed')",timeout=120000)
                print(page.inner_text("#output"))
                self.assertEqual(page.inner_text("#status"),"build completed")
            self.assertFalse(errors)
            browser.close()
