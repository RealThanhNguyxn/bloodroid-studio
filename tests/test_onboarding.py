"""First launch, consent and project templates. No SDK or network access."""
import base64
import os
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch

from server import Studio
try:
    from playwright.sync_api import sync_playwright
except ImportError:
    sync_playwright = None


@unittest.skipUnless(sync_playwright, "Optional Playwright GUI suite")
class Onboarding(unittest.TestCase):
    def test_first_launch(self):
        with tempfile.TemporaryDirectory() as temp, patch.dict(os.environ, XDG_DATA_HOME=temp), \
                Studio(None, 0) as host, sync_playwright() as pw:
            threading.Thread(target=host.serve_forever, daemon=True).start()
            self.addCleanup(host.shutdown)
            browser = pw.chromium.launch()
            page = browser.new_page(viewport={"width":1280, "height":800})
            page.set_default_timeout(7000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            failed = dict(component="gradle", active=False, ok=False, log="Connection interrupted")
            with patch("tool_setup.license_text", return_value="download\n" + "x"*34000 + "\nSDK") as terms, \
                    patch.object(host.tools.download, "start", return_value=failed) as start, \
                    patch("server.inventory", return_value=dict(devices=[], avds=[], errors=[])) as inventory:
                page.goto(host.origin+"/?token="+host.token)
                page.wait_for_selector("#homeList .option")
                inventory.assert_not_called()
                if os.getenv("STUDIO_HOME_SCREEN"):
                    page.screenshot(path=os.environ["STUDIO_HOME_SCREEN"])
                page.click("#startSetup")
                page.click("[data-setup=gradle]")
                terms.assert_not_called()
                page.click("#review .primary")
                page.wait_for_selector(".agreements")
                self.assertEqual(page.text_content(".agreements"), terms.return_value)
                self.assertTrue(page.is_disabled("#review .primary"))
                inputs = page.locator("#review input")
                inputs.nth(0).check()
                self.assertTrue(page.is_disabled("#review .primary"))
                inputs.nth(1).check()
                start.assert_not_called()
                with patch.object(host.tools.download, "snapshot", return_value=failed):
                    page.click("#review .primary")
                    page.wait_for_selector("[data-setup=gradle]:text-is('Retry')")
                    page.click("[data-setup=gradle]")
                    page.click("#review .primary")
                    page.wait_for_selector(".agreements")
                    self.assertFalse(inputs.nth(0).is_checked())
                    self.assertFalse(inputs.nth(1).is_checked())
                    start.assert_called_once()
                page.click("#closeSetup")
                page.click("#startNew")
                page.fill("[name=name]", "Timer")
                self.assertTrue(page.input_value("[name=root]").endswith("/Timer"))
                page.select_option("[name=language]", "kotlin")
                folder = Path(temp)/"Timer"
                page.fill("[name=root]", str(folder))
                page.click("#submit")
                page.wait_for_selector("#tabs button:has-text('MainActivity.kt')")
                page.wait_for_selector(".bp-screen")
                page.click("#openSetup")
                page.click("[data-setup=guest]")
                self.assertIn("966 MB", page.inner_text("#review"))
                page.click("#closeSetup")
                page.click("#project")
                page.click("#openProject")
                page.fill("[name=root]", str(folder))
                page.click("#submit")
                page.wait_for_selector(".bp-screen")
                page.wait_for_load_state("networkidle")
                image = Path(__file__).resolve().parents[1] / "electron/icon.png"
                fake = dict(image=base64.b64encode(image.read_bytes()).decode("ascii"))
                inventory.side_effect = lambda: dict(devices=[], avds=[], errors=[])
                with patch.object(host.tools, "device_state", return_value={"state":"ready"}), \
                        patch("devices.screen", return_value=fake) as screen:
                    page.click("#showDevices")
                    page.click("#output button:text-is('View screen')")
                    page.wait_for_selector("#capture")
                    self.assertEqual(screen.call_args.args[0], "127.0.0.1:15555")
                    with page.expect_response("**/api/screen"):
                        page.click("#capture")
                    self.assertTrue(any(call.args[1]["action"] == "tap" for call in screen.call_args_list))
                    page.click("#closeScreen")
                    page.wait_for_selector(".bp-screen")
                inventory.side_effect = lambda: dict(devices=[dict(serial="phone",state="device")], avds=[], errors=[])
                page.click("#output button:text-is('Refresh devices')")
                page.wait_for_selector("#device option[value=phone]", state="attached")
                self.assertEqual(page.input_value("#device"), "")
                self.assertFalse(errors)
            browser.close()
