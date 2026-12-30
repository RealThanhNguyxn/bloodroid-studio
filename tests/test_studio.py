from pathlib import Path
import os
import tempfile
import threading
import unittest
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
