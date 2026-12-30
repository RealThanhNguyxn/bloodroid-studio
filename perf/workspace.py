"""Measure GUI input to highlighted DOM or search results in local Chromium."""
from pathlib import Path
from statistics import median
import sys
import tempfile
from threading import Thread

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from android_build import create_project
from server import Studio


def measure(page, selector, changed, target):
    # Time the real input listener, debounce, localhost request and DOM update.
    values = page.evaluate("""async ([selector,changed,target]) => {
      const input = document.querySelector(selector)
      const original = input.value
      const times = []
      for (let i = 0; i < 23; ++i) {
        const next = i%2 ? original : changed
        const elapsed = await new Promise((resolve, reject) => {
          const deadline = setTimeout(() => reject(Error(target)), 4000)
          const observer = new MutationObserver(() => {
            const match = document.querySelector(target)
            if (match && (target !== ".tok-keyword" || match.parentElement === document.querySelector(".bs-row") && match.textContent === next.split(" ")[0])) {
              observer.disconnect()
              clearTimeout(deadline)
              resolve(performance.now()-start)
            }
          })
          observer.observe(document.body,{childList:true, subtree:true})
          const start = performance.now()
          input.value = next
          input.dispatchEvent(new InputEvent('input',{bubbles:true}))
        })
        times.push(elapsed)
      }
      return times.slice(2)
    }""", [selector, changed, target])
    print(selector, "median %.1f ms, p95 %.1f ms" % (median(values), sorted(values)[-2]))


with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    root = Path(tmp) / "Orbit"
    create_project(root, "Orbit", "com.example.orbit")
    with Studio(root, 0) as host:
        Thread(target=host.serve_forever, daemon=True).start()
        browser = pw.chromium.launch()
        page = browser.new_page(viewport=dict(width=1440, height=900))
        page.goto(host.origin + "/?token=" + host.token)
        page.wait_for_selector(".tok-attribute")
        page.click("#tabs button:has-text('MainActivity.java')")
        page.wait_for_selector(".tok-keyword")
        print("Chromium", browser.version, len(host.project.files), "files")
        java = page.input_value(".bs-input")
        print(len(java.encode()), "bytes of Java")
        measure(page, ".bs-input", java.replace("package", "public", 1), ".tok-keyword")
        page.keyboard.press("Control+Shift+f")
        page.fill("#query", "timer")
        page.wait_for_selector(".hit")
        measure(page, "#query", "session", ".hit")
        browser.close()
        host.shutdown()
