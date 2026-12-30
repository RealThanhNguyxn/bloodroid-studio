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


    def test_search_selection(self):
        self.js(r"""() => {
            editor.setText('a\n'.repeat(1000) + '😀 target!\nnext', 'Main.kt')
            editor.goTo(1001, 4, 10)
        }""")
        selected = 'field.value.slice(field.selectionStart, field.selectionEnd)'
        self.assertEqual(self.js(selected), 'target')
        self.assertEqual(self.js('cursor'), [1001, 10])
        self.js('editor.goTo(1001, 4, 999)')
        self.assertEqual(self.js(selected), 'target!')
        self.js('editor.goTo(1001, 4)')
        self.assertEqual(self.js(selected), '')
        self.assertFalse(self.js('changes'))

    def test_tab_view_state(self):
        self.js(r"""() => {
            window.source = 'a\n'.repeat(1000) + 'b'.repeat(200) + 'match\n' + 'c\n'.repeat(800)
            editor.setText(source, 'Main.java')
            editor.goTo(1001, 206, 201)
            window.view = editor.getViewState()
            editor.setText('other file', 'main.xml')
            editor.setText(source, 'Main.java', view)
        }""")
        self.assertGreater(self.js('view.scrollLeft'), 0)
        self.assertGreater(self.js('view.scrollTop'), 0)
        self.assertEqual(self.js('editor.getViewState()'), self.js('view'))
        self.assertEqual(self.js('field.selectionDirection'), 'backward')
        self.assertEqual(self.js('cursor'), [1001, 201])
        self.assertFalse(self.js('changes'))
        self.press('x')
        self.assertEqual(self.js("editor.getText().split('\\n')[1000]"), 'b' * 200 + 'x')
        self.js("editor.setText('abc', 'Main.java', view)")
        self.assertEqual(self.js('cursor'), [1, 4])
        self.assertEqual(self.js('[scroller.scrollTop, scroller.scrollLeft]'), [0, 0])

    def test_indent_history(self):
        self.js("editor.setText('    if (ok) {}', 'Activity.java'); editor.goTo(1,14)")
        self.press('Enter')
        self.assertEqual(self.js('editor.getText()'), '    if (ok) {\n        \n    }')
        self.assertEqual(self.js('cursor'), [2, 9])
        self.press('Shift+Tab')
        self.assertEqual(self.js('cursor'), [2, 5])
        self.press('Tab')
        self.page.keyboard.type('run')
        self.press('Control+z')
        self.assertEqual(self.js('editor.getText()'), '    if (ok) {\n        \n    }')
        self.press('Control+Shift+z')
        self.assertEqual(self.js('editor.getText()'), '    if (ok) {\n        run\n    }')
        self.press('Control+a')
        self.press('Tab')
        self.assertEqual(self.js('editor.getText()'), '        if (ok) {\n            run\n        }')
        self.press('Shift+Tab')
        self.assertEqual(self.js('editor.getText()'), '    if (ok) {\n        run\n    }')
        self.js("editor.setText('<layout></layout>', 'view.xml'); editor.goTo(1,9)")
        self.press('Control+z')
        self.press('Enter')
        self.assertEqual(self.js('editor.getText()'), '<layout>\n    \n</layout>')

    def test_cross_page(self):
        self.js(r"editor.setText('abc\n'.repeat(2000)); editor.focus()")
        self.press('Control+End')
        self.assertEqual(self.js('cursor'), [2001, 1])
        self.press('Control+Shift+Home')
        self.press('x')
        self.assertEqual(self.js('editor.getText()'), 'x')
        self.press('Control+z')
        self.assertEqual(self.js('editor.getText()'), 'abc\n' * 2000)
        self.press('Control+y')
        self.assertEqual(self.js('editor.getText()'), 'x')
        self.press('Control+z')
        self.press('Control+a')
        self.press('Backspace')
        self.assertEqual(self.js('editor.getText()'), '')
        self.press('Control+z')
        self.press('Control+Home')
        for _ in range(8):
            self.press('PageDown')
        self.press('x')
        row = self.js('cursor')[0]
        self.assertGreater(row, 100)
        self.assertEqual(self.js('editor.getText()').splitlines()[row - 1], 'xabc')


    def test_find_replace(self):
        self.js(r"editor.setText('foo\n'+'bar\n'.repeat(1000)+'foo'); editor.focus()")
        self.press('Control+h')
        self.page.get_by_placeholder('Find').fill('foo')
        self.assertEqual(self.js('cursor'), [1, 4])
        self.press('Shift+Enter')
        self.assertEqual(self.js('cursor'), [1002, 4])
        self.assertEqual(self.page.locator('.bs-match').text_content(), 'foo')
        self.page.get_by_placeholder('Replace').fill('$&x')
        self.press('Enter')
        self.assertTrue(self.js("editor.getText().endsWith('$&x')"))
        self.assertEqual(self.js('cursor'), [1, 4])
        self.page.get_by_placeholder('Find').fill('bar')
        self.page.get_by_role('button', name='Replace all').click()
        self.assertEqual(self.js("editor.getText()"), 'foo\n' + '$&x\n' * 1000 + '$&x')
        self.press('Escape')
        self.press('Control+z')
        self.assertEqual(self.js("editor.getText()"), 'foo\n' + 'bar\n' * 1000 + '$&x')
        self.press('Control+f')
        self.page.get_by_placeholder('Find').fill('missing')
        self.assertEqual(self.page.get_by_role('status').text_content(), 'No matches')

    def test_completion(self):
        self.js("editor.setText('setC','Main.java'); editor.goTo(1,5)")
        self.press('Control+Space')
        self.press('Enter')
        self.assertEqual(self.js('editor.getText()'), 'setContentView')
        self.js("editor.setText('android:lay','view.xml'); editor.goTo(1,12)")
        self.press('Control+Space')
        self.press('ArrowDown')
        self.press('Tab')
        self.assertEqual(self.js('editor.getText()'), 'android:layout_height')
        self.js(r"editor.setText('class MyApp {}\nMy','Main.kt'); editor.goTo(2,3)")
        self.press('Control+Space')
        self.page.get_by_role('option', name='MyApp').click()
        self.assertEqual(self.js('editor.getText()'), 'class MyApp {}\nMyApp')
        self.press('Control+z')
        self.assertEqual(self.js('editor.getText()'), 'class MyApp {}\nMy')


    def test_clipboard_and_shortcuts(self):
        self.js(r"""() => {
            editor.setText('abc\n'.repeat(2000))
            editor.goTo(2001)
            window.addEventListener('keydown', e => window.consumed = e.defaultPrevented)
        }""")
        self.press('Control+Shift+f')
        self.assertFalse(self.js('consumed'))
        self.press('Control+a')
        self.press('Control+x')
        self.assertEqual(self.js('editor.getText()'), '')
        self.press('Control+v')
        self.page.wait_for_function('editor.getText().length === 8000', timeout=3000)
        self.assertEqual(self.js('editor.getText()'), 'abc\n' * 2000)
        self.press('Control+z')
        self.assertEqual(self.js('editor.getText()'), '')

    def test_preserve_highlights(self):
        self.js("""() => {
            editor.setText('class Test')
            editor.setAnalysis({tokens:[{start:0,end:5,kind:'keyword'},{start:6,end:10,kind:'type'}]})
            editor.goTo(1, 6)
        }""")
        self.press('Space')
        self.assertEqual(self.page.locator('.tok-keyword').text_content(), 'class')
        self.assertEqual(self.page.locator('.tok-type').text_content(), 'Test')
        self.js("editor.goTo(1,10)")
        self.press('Backspace')
        self.assertEqual(self.page.locator('.tok-type').count(), 0)
        self.assertEqual(self.page.locator('.tok-keyword').text_content(), 'class')


    def test_large_document_latency(self):
        # Timing is informational. Bound rendered rows and verify edits even on slow CI.
        result = self.js(r"""async () => {
            const line = '    public void onCreate(Bundle savedInstanceState) {\n'
            const text = line.repeat(100000)
            const tokens = Array.from({length:100000}, (_, i) => ({
                start:i*line.length+4, end:i*line.length+10, kind:'keyword'
            }))
            function measure(action) {
                const start = performance.now()
                action()
                field.getBoundingClientRect() // flush pending style and layout
                return performance.now() - start
            }
            const load = measure(() => editor.setText(text, 'Large.java'))
            const analyze = measure(() => editor.setAnalysis({tokens}))
            const jump = measure(() => editor.goTo(50000, 5))
            const samples = []
            for (let i = 0; i < 40; i++) {
                await new Promise(requestAnimationFrame)
                samples.push(measure(() => document.execCommand('insertText', false, 'x')))
                changes.length = 0
            }
            samples.sort((a,b) => a-b)
            return {load, analyze, jump, median:(samples[19]+samples[20])/2, p95:samples[37],
                bytes:text.length, rows:document.querySelectorAll('.bs-row').length,
                correct:editor.getText().length === text.length+40 && cursor.join() === '50000,45'}
        }""")
        self.assertTrue(result['correct'])
        self.assertLess(result['rows'], 150)
        print(f"\nChromium {self.browser.version}, {result['bytes']} bytes, {result['rows']} rows mounted"
              f"\nMilliseconds for setText {result['load']:.1f}, setAnalysis {result['analyze']:.1f},"
              f" goTo {result['jump']:.1f}, edit p50 {result['median']:.1f}, p95 {result['p95']:.1f}")


if __name__ == '__main__':
    unittest.main()
