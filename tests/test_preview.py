"""Browser tests for the standalone layout preview. Requires Playwright Chromium."""
from pathlib import Path
import unittest

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    sync_playwright = None

FIXTURES = Path(__file__).parent / 'preview'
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

    def test_relative_forward_references(self):
        self.render((FIXTURES / 'relative.xml').read_text())
        self.assertEqual(self.rect('[data-id=title]'), [110, 340, 140, 40])
        self.assertEqual(self.rect('[data-id=status]'), [186, 388, 64, 24])
        self.assertEqual(self.rect('[data-id=dot]'), [250, 388, 8, 8])

    def test_constraint_bias_stretch_and_guideline(self):
        self.render((FIXTURES / 'constraints.xml').read_text())
        self.assertEqual(self.rect('[data-id=title]'), [80, 20, 80, 40])
        self.assertEqual(self.rect('[data-id=detail]'), [80, 68, 248, 32])
        self.assertEqual(self.rect('[data-id=action]'), [180, 652, 100, 48])
        self.assertEqual(self.page.locator('.bp-note').count(), 0)

    def test_anchor_errors(self):
        self.render(f"""<RelativeLayout {ANDROID} {MATCH}>
           <View android:id="@+id/a" android:layout_below="@id/b" />
           <View android:id="@+id/b" android:layout_below="@id/a"
              android:layout_alignStart="@id/missing" />
        </RelativeLayout>""")
        self.assertIn('Cyclic', self.page.locator('.bp-note').text_content())
        self.assertIn('Missing target', self.page.locator('.bp-note').text_content())

    def test_widget_fixture(self):
        self.render((FIXTURES / 'widgets.xml').read_text())
        self.assertEqual(self.page.locator('.bp-mark.bp-on').count(), 3)
        self.assertEqual(self.page.locator('.bp-input').text_content(), 'Display name')
        self.assertEqual(self.page.locator('.bp-button').text_content(), 'Save changes')
        self.assertEqual(self.page.locator('.bp-bar').evaluate_all(
            "els => els.map(el => getComputedStyle(el).getPropertyValue('--progress'))"),
            ['75%', '40%'])
        self.assertEqual(self.page.locator('.bp-note').count(), 0)
        self.assertEqual(self.page.locator('.bp-screen input, .bp-screen button').count(), 0)

    def test_device_controls_and_fit(self):
        self.page.locator('main').evaluate(
            "el => el.style.cssText = 'display:grid;place-items:center;width:230px;height:400px'")
        self.render((FIXTURES / 'constraints.xml').read_text())
        phone = self.page.locator('.bp-phone')
        self.assertLessEqual(phone.bounding_box()['width'], 230)
        self.assertLessEqual(phone.bounding_box()['height'], 370)
        self.page.locator('.bp-size').select_option(index=2)
        self.assertEqual(self.rect('.bp-screen')[2:], [412, 892])
        self.page.locator('.bp-rotate').click()
        self.assertEqual(self.rect('.bp-screen')[2:], [892, 412])
        self.assertEqual(self.rect('[data-id=action]'), [446, 344, 100, 48])
        self.assertLessEqual(phone.bounding_box()['width'], 230)
        self.render('<TextView text="Edited"/>')
        self.assertEqual(self.rect('.bp-screen')[2:], [892, 412])
        self.assertEqual(phone.count(), 1)

    def test_bad_input_and_recovery(self):
        for xml, message in [('', 'Open a layout'), ('<resources/>', 'Open a layout'),
                             ((FIXTURES / 'malformed.xml').read_text(), 'Invalid XML'),
                             ('<!DOCTYPE x><x/>', 'disabled'), ('<CustomView/>', 'Unsupported')]:
            self.render(xml)
            self.assertIn(message, self.page.locator('.bp-note').text_content())
        self.render('<TextView text="Ready"/>')
        self.assertEqual(self.page.locator('.bp-note').count(), 0)
        self.assertEqual(self.page.locator('.bp-screen').text_content(), 'Ready')

    def test_bounded_inputs(self):
        for xml in [
            '<FrameLayout>' + '<View/>' * 500 + '</FrameLayout>',
            '<FrameLayout>' * 43 + '</FrameLayout>' * 43,
            '<View/>' + ' ' * (256 * 1024),
        ]:
            self.render(xml)
            self.assertIn('preview', self.page.locator('.bp-note').text_content())
            self.assertEqual(self.page.locator('.bp-screen').count(), 0)
        self.render('<TextView style="@style/A" text="@string/a"/>', {
            '@style/A': {'parent': '@style/B'}, '@style/B': {'parent': '@style/A'},
            '@string/a': '@string/b', '@string/b': '@string/a',
        })
        self.assertIn('cycle', self.page.locator('.bp-note').text_content())

    def test_untrusted_content_stays_inert(self):
        self.render((FIXTURES / 'untrusted.xml').read_text(), {
            '@string/title': '<img src=x onerror=alert(1)>',
            '@color/untrusted': 'red; background: url(https://example.invalid/',
            '@drawable/button': '<!DOCTYPE x SYSTEM "https://example.invalid/"><x/>',
        })
        self.page.evaluate("() => new Promise(resolve => requestAnimationFrame(() => resolve()))")
        self.assertEqual(self.page.locator('main script, main img, main svg, main [onclick]').count(), 0)
        self.assertIn('<img src=x', self.page.locator('.bp-screen').text_content())
        self.assertFalse(self.page.evaluate('window.compromised'))
        self.assertEqual(self.requests, [])


if __name__ == '__main__':
    unittest.main()
