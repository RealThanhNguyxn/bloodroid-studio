"""Browser integration tests. Playwright and Chromium are test-only dependencies."""
import unittest
from pathlib import Path

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    sync_playwright = None


@unittest.skipUnless(sync_playwright, "Install Playwright and its Chromium browser")
class EditorTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pw = sync_playwright().start()
        cls.browser = cls.pw.chromium.launch()
        cls.module = Path(__file__).resolve().parents[1] / 'web' / 'editor.js'

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.pw.stop()

    def setUp(self):
        self.page = self.browser.new_page()
        self.errors = []
        self.page.on('pageerror', lambda error: self.errors.append(str(error)))
        self.page.route('http://editor.test/**', lambda route:
                        route.fulfill(path=self.module, content_type='text/javascript')
                        if route.request.url.endswith('.js') else
                        route.fulfill(body='<div id="root" style="height:420px;width:620px"></div>',
                                      content_type='text/html'))
        self.page.goto('http://editor.test/')
        self.js = self.page.evaluate
        self.js("""async () => {
            const {createEditor} = await import('/editor.js')
            window.changes = []
            window.saves = 0
            window.editor = createEditor(document.querySelector('#root'), {
                onChange: text => changes.push(text), onSave: () => saves++,
                onCursor: (line, column) => window.cursor = [line, column]
            })
            window.field = document.querySelector('textarea')
            window.scroller = document.querySelector('.bs-scroll')
        }""")
        self.press = self.page.keyboard.press

    def tearDown(self):
        self.page.close()
        self.assertFalse(self.errors)

    def test_analysis(self):
        self.js(r"""() => {
            editor.setText('😀 class <img>\r\n/* foo\nbar */', 'Main.java')
            editor.setAnalysis({
                tokens:[{start:3,end:8,kind:'keyword'},{start:15,end:28,kind:4}],
                diagnostics:[{line:1,column:10,message:'Unexpected <'}]
            })
        }""")
        self.assertEqual(self.page.locator('.tok-keyword').text_content(), 'class')
        self.assertEqual(self.page.locator('.tok-comment').all_text_contents(), ['/* foo', 'bar */'])
        self.assertEqual(self.page.locator('.bs-error').text_content(), '<')
        self.assertEqual(self.page.locator('.bs-issue').get_attribute('title'), 'Unexpected <')
        self.assertEqual(self.page.locator('img').count(), 0)
        self.js('editor.goTo(1, 4)')
        self.press('X')
        self.press('Control+s')
        self.assertEqual(self.js('changes'), ['😀 Xclass <img>\n/* foo\nbar */'])
        self.assertEqual(self.js('[saves,cursor]'), [1, [1, 5]])
        self.assertEqual(self.page.locator('.bs-issue').count(), 0)

    def test_viewport(self):
        self.js(r"""() => {
            const text = 'abc\n'.repeat(9999) + 'z'.repeat(200)
            editor.setText(text)
            editor.setAnalysis({tokens:[{start:39996,end:40196,kind:'type'}]})
            editor.goTo(10001, 999)
        }""")
        self.assertEqual(self.js('cursor'), [10000, 201])
        self.assertEqual(self.page.locator('.tok-type').text_content(), 'z' * 200)
        self.assertLess(self.page.locator('.bs-num').count(), 150)
        self.assertGreater(self.js('scroller.scrollLeft'), 0)
        self.assertEqual(self.js("""document.querySelector('.bs-num.bs-current').getBoundingClientRect().top -
            document.querySelector('.bs-row.bs-current').getBoundingClientRect().top"""), 0)
        self.press('x')
        self.assertTrue(self.js("editor.getText().endsWith('zzx')"))
        self.js('scroller.scrollTop = 100000')
        self.page.wait_for_function("Number(document.querySelector('.bs-num').textContent) < 5000")
        self.js('editor.goTo(5000, 2)')
        self.press('y')
        self.assertEqual(self.js("editor.getText().split('\\n')[4999]"), 'aybc')
        self.assertEqual(self.js('scroller.scrollLeft'), 0)


if __name__ == '__main__':
    unittest.main()
