"""Browser tests for the standalone layout preview. Requires Playwright Chromium."""
from pathlib import Path
import unittest

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    sync_playwright = None

MODULE = Path(__file__).resolve().parents[1] / 'web' / 'preview.js'
ANDROID = 'xmlns:android="http://schemas.android.com/apk/res/android"'
MATCH = 'android:layout_width="match_parent" android:layout_height="match_parent"'


@unittest.skipUnless(sync_playwright, 'Install Playwright and Chromium for browser tests')
class PreviewTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.playwright = sync_playwright().start()
        cls.addClassCleanup(cls.playwright.stop)
        cls.browser = cls.playwright.chromium.launch()
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        self.page = self.browser.new_page()
        self.addCleanup(self.page.close)
        self.requests = []
        self.page.route('**/*', self.route)
        self.page.goto('http://preview.test/')

    def route(self, route):
        if route.request.url == 'http://preview.test/':
            route.fulfill(content_type='text/html', body="""
                <!doctype html><main style="width:460px;height:840px"></main>
                <script type="module">
                  import {renderPreview} from './preview.js'
                  window.render = (xml, res) => renderPreview(document.querySelector('main'), xml, res)
                </script>""")
        elif route.request.url == 'http://preview.test/preview.js':
            route.fulfill(content_type='text/javascript', path=MODULE)
        else:
            self.requests.append(route.request.url)
            route.abort()

    def render(self, xml, resources=None):
        self.page.evaluate('args => window.render(...args)', [xml, resources or {}])

    def rect(self, selector):
        return self.page.locator(selector).evaluate(
            'el => [el.offsetLeft, el.offsetTop, el.offsetWidth, el.offsetHeight]')

    def test_linear_frame_and_resources(self):
        self.render(f"""<LinearLayout {ANDROID} {MATCH} android:orientation="vertical"
            android:padding="@dimen/inset">
            <TextView android:text="@string/title" android:textColor="#8f00"
                android:layout_height="40dp" />
            <FrameLayout android:layout_height="0dp" android:layout_weight="1"
                android:layout_width="match_parent">
                <Button android:layout_gravity="center" android:layout_width="100dp"
                    android:layout_height="48dp" android:text="OK" />
            </FrameLayout>
        </LinearLayout>""", {'@dimen/inset': '20dp', '@string/title': 'Preview'})
        title = self.page.locator('[data-view=TextView]')
        self.assertEqual(title.text_content(), 'Preview')
        self.assertEqual(title.evaluate('el => el.style.color'), 'rgba(255, 0, 0, 0.533)')
        self.assertEqual(self.rect('[data-view=FrameLayout]'), [20, 60, 320, 640])
        self.assertEqual(self.rect('[data-view=Button]'), [110, 296, 100, 48])

    def test_styles_drawables_and_overrides(self):
        self.render(f"""<TextView {ANDROID} style="@style/Title.Emphasis"
                android:textSize="24sp" android:background="@drawable/panel" />""", {
            '@style/Title': {'android:text': '@string/title', 'textSize': '12sp'},
            '@style/Title.Emphasis': {'textColor': '@color/ink'},
            '@color/ink': '#123456', '@string/title': 'Reviewed',
            '@drawable/panel': f"""<shape {ANDROID}><solid android:color="@color/panel"/>
                <corners android:radius="24dp"/><stroke android:color="#fff" android:width="2dp"/>
                </shape>""",
            '@color/panel': '@color/lilac', '@color/lilac': '#F0EEFF',
        })
        v = self.page.locator('[data-view=TextView]')
        self.assertEqual(v.text_content(), 'Reviewed')
        self.assertEqual(v.evaluate("""el => [el.style.fontSize, el.style.color,
            el.style.backgroundColor, el.style.borderRadius, el.style.borderWidth]"""),
            ['24px', 'rgb(18, 52, 86)', 'rgb(240, 238, 255)', '24px', '2px'])
        self.assertEqual(self.page.locator('.bp-note').count(), 0)

    def test_bad_input_and_recovery(self):
        for xml, message in [('', 'Open a layout'), ('<TextView>', 'Invalid XML'),
                             ('<!DOCTYPE x><x/>', 'disabled'), ('<CustomView/>', 'Unsupported')]:
            self.render(xml)
            self.assertIn(message, self.page.locator('.bp-note').text_content())
        self.render('<TextView text="Ready"/>')
        self.assertEqual(self.page.locator('.bp-note').count(), 0)
        self.assertEqual(self.page.locator('.bp-screen').text_content(), 'Ready')

    def test_untrusted_content_stays_inert(self):
        self.render(f"""<FrameLayout {ANDROID} {MATCH}>
          <script>window.compromised=true</script>
          <img src="https://example.invalid" onerror="window.compromised=true"/>
          <TextView android:text="@string/title" android:background="url(https://example.invalid)" />
        </FrameLayout>""", {'@string/title': '<img src=x onerror=alert(1)>'})
        self.assertEqual(self.page.locator('main script, main img').count(), 0)
        self.assertIn('<img src=x', self.page.locator('.bp-screen').text_content())
        self.assertFalse(self.page.evaluate('window.compromised'))
        self.assertEqual(self.requests, [])


if __name__ == '__main__':
    unittest.main()
