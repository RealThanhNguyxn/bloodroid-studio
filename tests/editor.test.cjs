const assert = require('node:assert/strict')
const {browserSuite} = require('./browser.cjs')

browserSuite('editor', browserTest => {
  function editorTest(name, run) {
    browserTest(name, async (page, t) => {
      await page.evaluate(async () => {
        const {createEditor} = await import('/editor.js')
        window.changes = []
        window.saves = 0
        window.editor = createEditor(document.querySelector('#root'), {
          onChange: text => changes.push(text), onSave: () => saves++,
          onCursor: (line, column) => window.cursor = [line, column]
        })
        window.field = document.querySelector('textarea')
        window.scroller = document.querySelector('.bs-scroll')
      })
      await run(page, code => page.evaluate(code), key => page.keyboard.press(key), t)
    })
  }

  editorTest("analysis", async (page, js, press, t) => {
    await js(() => {
        editor.setText('😀 class <img>\r\n/* foo\nbar */', 'Main.java')
        editor.setAnalysis({
            tokens:[{start:3,end:8,kind:'keyword'},{start:15,end:28,kind:4}],
            diagnostics:[{line:1,column:10,message:'Unexpected <'}]
        })
    })
    assert.deepEqual(await page.locator('.tok-keyword').textContent(), 'class')
    assert.deepEqual(await page.locator('.tok-comment').allTextContents(), ['/* foo', 'bar */'])
    assert.deepEqual(await page.locator('.bs-error').textContent(), '<')
    assert.deepEqual(await page.locator('.bs-issue').getAttribute('title'), 'Unexpected <')
    assert.deepEqual(await page.locator('img').count(), 0)
    await js('editor.goTo(1, 4)')
    await press('X')
    await press('Control+s')
    assert.deepEqual(await js('changes'), ['😀 Xclass <img>\n/* foo\nbar */'])
    assert.deepEqual(await js('[saves,cursor]'), [1, [1, 5]])
    assert.deepEqual(await page.locator('.bs-issue').count(), 0)
  })

  editorTest("viewport", async (page, js, press, t) => {
    await js(() => {
        const text = 'abc\n'.repeat(9999) + 'z'.repeat(200)
        editor.setText(text)
        editor.setAnalysis({tokens:[{start:39996,end:40196,kind:'type'}]})
        editor.goTo(10001, 999)
    })
    assert.deepEqual(await js('cursor'), [10000, 201])
    assert.deepEqual(await page.locator('.tok-type').textContent(), 'z'.repeat(200))
    assert.ok(await page.locator('.bs-num').count() < 150)
    assert.ok(await js('scroller.scrollLeft') > 0)
    assert.deepEqual(await js(() => document.querySelector('.bs-num.bs-current').getBoundingClientRect().top -
        document.querySelector('.bs-row.bs-current').getBoundingClientRect().top), 0)
    await press('x')
    assert.ok(await js("editor.getText().endsWith('zzx')"))
    await js('scroller.scrollTop = 100000')
    await page.waitForFunction("Number(document.querySelector('.bs-num').textContent) < 5000")
    await js('editor.goTo(5000, 2)')
    await press('y')
    assert.deepEqual(await js("editor.getText().split('\\n')[4999]"), 'aybc')
    assert.deepEqual(await js('scroller.scrollLeft'), 0)
  })

  editorTest("search selection", async (page, js, press, t) => {
    await js(() => {
        editor.setText('a\n'.repeat(1000) + '😀 target!\nnext', 'Main.kt')
        editor.goTo(1001, 4, 10)
    })
    const selected = 'field.value.slice(field.selectionStart, field.selectionEnd)'
    assert.deepEqual(await js(selected), 'target')
    assert.deepEqual(await js('cursor'), [1001, 10])
    await js('editor.goTo(1001, 4, 999)')
    assert.deepEqual(await js(selected), 'target!')
    await js('editor.goTo(1001, 4)')
    assert.deepEqual(await js(selected), '')
    assert.deepEqual(await js('changes'), [])
  })

  editorTest("tab view state", async (page, js, press, t) => {
    await js(() => {
        window.source = 'a\n'.repeat(1000) + 'b'.repeat(200) + 'match\n' + 'c\n'.repeat(800)
        editor.setText(source, 'Main.java')
        editor.goTo(1001, 206, 201)
        window.view = editor.getViewState()
        editor.setText('other file', 'main.xml')
        editor.setText(source, 'Main.java', view)
    })
    assert.ok(await js('view.scrollLeft') > 0)
    assert.ok(await js('view.scrollTop') > 0)
    assert.deepEqual(await js('editor.getViewState()'), await js('view'))
    assert.deepEqual(await js('field.selectionDirection'), 'backward')
    assert.deepEqual(await js('cursor'), [1001, 201])
    assert.deepEqual(await js('changes'), [])
    await press('x')
    assert.deepEqual(await js("editor.getText().split('\\n')[1000]"), 'b'.repeat(200) + 'x')
    await js("editor.setText('abc', 'Main.java', view)")
    assert.deepEqual(await js('cursor'), [1, 4])
    assert.deepEqual(await js('[scroller.scrollTop, scroller.scrollLeft]'), [0, 0])
  })

  editorTest("indent history", async (page, js, press, t) => {
    await js("editor.setText('    if (ok) {}', 'Activity.java'); editor.goTo(1,14)")
    await press('Enter')
    assert.deepEqual(await js('editor.getText()'), '    if (ok) {\n        \n    }')
    assert.deepEqual(await js('cursor'), [2, 9])
    await press('Shift+Tab')
    assert.deepEqual(await js('cursor'), [2, 5])
    await press('Tab')
    await page.keyboard.type('run')
    await press('Control+z')
    assert.deepEqual(await js('editor.getText()'), '    if (ok) {\n        \n    }')
    await press('Control+Shift+z')
    assert.deepEqual(await js('editor.getText()'), '    if (ok) {\n        run\n    }')
    await press('Control+a')
    await press('Tab')
    assert.deepEqual(await js('editor.getText()'), '        if (ok) {\n            run\n        }')
    await press('Shift+Tab')
    assert.deepEqual(await js('editor.getText()'), '    if (ok) {\n        run\n    }')
    await js("editor.setText('<layout></layout>', 'view.xml'); editor.goTo(1,9)")
    await press('Control+z')
    await press('Enter')
    assert.deepEqual(await js('editor.getText()'), '<layout>\n    \n</layout>')
  })

  editorTest("cross page", async (page, js, press, t) => {
    await js("editor.setText('abc\\n'.repeat(2000)); editor.focus()")
    await press('Control+End')
    assert.deepEqual(await js('cursor'), [2001, 1])
    await press('Control+Shift+Home')
    await press('x')
    assert.deepEqual(await js('editor.getText()'), 'x')
    await press('Control+z')
    assert.deepEqual(await js('editor.getText()'), 'abc\n'.repeat(2000))
    await press('Control+y')
    assert.deepEqual(await js('editor.getText()'), 'x')
    await press('Control+z')
    await press('Control+a')
    await press('Backspace')
    assert.deepEqual(await js('editor.getText()'), '')
    await press('Control+z')
    await press('Control+Home')
    for (let i = 0; i < 8; i++)
        await press('PageDown')
    await press('x')
    const row = (await js('cursor'))[0]
    assert.ok(row > 100)
    assert.deepEqual((await js('editor.getText()')).split('\n')[row - 1], 'xabc')
  })

  editorTest("find replace", async (page, js, press, t) => {
    await js("editor.setText('foo\\n'+'bar\\n'.repeat(1000)+'foo'); editor.focus()")
    await press('Control+h')
    await page.getByPlaceholder('Find').fill('foo')
    assert.deepEqual(await js('cursor'), [1, 4])
    await press('Shift+Enter')
    assert.deepEqual(await js('cursor'), [1002, 4])
    assert.deepEqual(await page.locator('.bs-match').textContent(), 'foo')
    await page.getByPlaceholder('Replace').fill('$&x')
    await press('Enter')
    assert.ok(await js("editor.getText().endsWith('$&x')"))
    assert.deepEqual(await js('cursor'), [1, 4])
    await page.getByPlaceholder('Find').fill('bar')
    await page.getByRole('button', {name:'Replace all'}).click()
    assert.deepEqual(await js("editor.getText()"), 'foo\n' + '$&x\n'.repeat(1000) + '$&x')
    await press('Escape')
    await press('Control+z')
    assert.deepEqual(await js("editor.getText()"), 'foo\n' + 'bar\n'.repeat(1000) + '$&x')
    await press('Control+f')
    await page.getByPlaceholder('Find').fill('missing')
    assert.deepEqual(await page.getByRole('status').textContent(), 'No matches')
  })

  editorTest("completion", async (page, js, press, t) => {
    await js("editor.setText('setC','Main.java'); editor.goTo(1,5)")
    await press('Control+Space')
    await press('Enter')
    assert.deepEqual(await js('editor.getText()'), 'setContentView')
    await js("editor.setText('android:lay','view.xml'); editor.goTo(1,12)")
    await press('Control+Space')
    await press('ArrowDown')
    await press('Tab')
    assert.deepEqual(await js('editor.getText()'), 'android:layout_height')
    await js("editor.setText('class MyApp {}\\nMy','Main.kt'); editor.goTo(2,3)")
    await press('Control+Space')
    await page.getByRole('option', {name:'MyApp'}).click()
    assert.deepEqual(await js('editor.getText()'), 'class MyApp {}\nMyApp')
    await press('Control+z')
    assert.deepEqual(await js('editor.getText()'), 'class MyApp {}\nMy')
  })

  editorTest("clipboard and shortcuts", async (page, js, press, t) => {
    await js(() => {
        editor.setText('abc\n'.repeat(2000))
        editor.goTo(2001)
        window.addEventListener('keydown', e => window.consumed = e.defaultPrevented)
    })
    await press('Control+Shift+f')
    assert.ok(!await js('consumed'))
    await press('Control+a')
    await press('Control+x')
    assert.deepEqual(await js('editor.getText()'), '')
    await press('Control+v')
    await page.waitForFunction('editor.getText().length === 8000', null, {timeout:3000})
    assert.deepEqual(await js('editor.getText()'), 'abc\n'.repeat(2000))
    await press('Control+z')
    assert.deepEqual(await js('editor.getText()'), '')
  })

  editorTest("preserve highlights", async (page, js, press, t) => {
    await js(() => {
        editor.setText('class Test')
        editor.setAnalysis({tokens:[{start:0,end:5,kind:'keyword'},{start:6,end:10,kind:'type'}]})
        editor.goTo(1, 6)
    })
    await press('Space')
    assert.deepEqual(await page.locator('.tok-keyword').textContent(), 'class')
    assert.deepEqual(await page.locator('.tok-type').textContent(), 'Test')
    await js("editor.goTo(1,10)")
    await press('Backspace')
    assert.deepEqual(await page.locator('.tok-type').count(), 0)
    assert.deepEqual(await page.locator('.tok-keyword').textContent(), 'class')
  })

  editorTest("large document latency", async (page, js, press, t) => {
    // Timing is informational. Bound rendered rows and verify edits even on slow CI.
    const result = await js(async () => {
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
    })
    assert.ok(result['correct'])
    assert.ok(result['rows'] < 150)
    t.diagnostic(JSON.stringify(result))
  })
})
