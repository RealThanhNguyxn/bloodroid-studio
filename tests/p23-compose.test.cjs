const {test} = require('node:test')
const assert = require('node:assert/strict')
const {execFileSync} = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const {app} = require('./session.cjs')
const {browserSuite} = require('./browser.cjs')

const sample = fs.readFileSync(path.join(__dirname,'preview','Compose.kt'), 'utf8')
function analyze(text) {
  return JSON.parse(execFileSync(path.join(app,'build','analysis'), ['analyze'], {
    input: JSON.stringify({path:'Orbit.kt',text}), timeout:5000, maxBuffer:16*1024*1024
  })).compose
}

test('Compose preview finds static roots, parameters, literals and nested modifiers', () => {
  const model = analyze(sample)
  const [screen, heading] = model.entries
  assert.deepEqual(model.entries.map(e => e.name), ['OrbitPreview','Heading'])
  const [column] = screen.children
  assert.equal(column.name, 'Column')
  assert.deepEqual(column.mods.map(m=>m.name), ['fillMaxSize','background','padding'])
  assert.equal(column.mods[1].args[0],'#FFF0EEFF')
  assert.equal(column.args.verticalArrangement, '16dp')
  const [title,caption,card] = column.children
  assert.equal(title.children[0].args[0], 'Focus clock')
  assert.equal(heading.children[0].args[0], 'Daily rhythm')
  assert.equal(caption.args[0], '@string/caption')
  assert.equal(caption.args.color, '@color/subtle')
  assert.equal(card.args.shape, '24dp')
  assert.doesNotMatch(JSON.stringify(model), /Do not run|println/)
})

test('Kotlin comments and strings stay inert and setContent needs no annotation', () => {
  assert.equal(analyze('// @Composable fun Fake() { Text("no") }'), null)
  assert.equal(analyze('fun help() = "setContent { Text() }"'), null)
  const model = analyze(`fun onCreate() {
    /* outer /* setContent { Text() } */ end */
    setContent { MaterialTheme { Text("""Crème 🌿 } )""") } }
  }`)
  assert.equal(model.entries[0].children[0].children[0].args[0], 'Crème 🌿 } )')
})

test('bounded expansion, malformed input and recovery', () => {
  for (const bad of ['Text("abc)', 'Text(4]', 'Text(', '/*']) {
    assert.ok(analyze('@Composable fun Test() { '+bad+' }').issue)
  }
  assert.match(analyze('@Composable fun Loop() { Loop() }').issue, /Recursive/)
  assert.match(analyze('@Composable fun Page() { '+ 'Text("a");'.repeat(500) +' }').issue, /oversized/)
  assert.match(analyze('@Composable '+ ' '.repeat(131072)).issue,/128 KiB/)
  assert.equal(analyze('@Composable fun A() = Text("Ready")').entries[0].children[0].args[0],'Ready')
})

browserSuite('static Compose layouts', browserTest => {
  async function show(page,text) {
    await page.evaluate(async model => {
      const {renderComposePreview} = await import('/preview.js')
      renderComposePreview(document.querySelector('main'),model,{
        '@string/caption':'One task at a time.', '@color/subtle':'#53556a'
      })
    }, analyze(text))
  }

  browserTest('Compose dimensions, resources, live edits, preview switch and rotation', async page => {
    await page.locator('main').evaluate(el => {
      el.style.cssText='width:420px;height:930px;background:#20222c;color:#eef0ff;color-scheme:dark'
    })
    await show(page,sample)
    const text = () => page.locator('.bp-screen').textContent()
    const rect = key => page.locator('[data-view="'+key+'"]').first().evaluate(el =>
      [el.offsetLeft,el.offsetTop,el.offsetWidth,el.offsetHeight])
    assert.match(await text(),/Focus clockOne task at a time\./)
    assert.equal(await page.locator('.bp-note').count(),0)
    assert.deepEqual(await rect('Column'),[0,0,360,720])
    assert.equal((await rect('Card'))[2],312)
    assert.equal((await rect('Button'))[2],264)
    assert.ok((await rect('Spacer'))[2] > 100)
    assert.equal(await page.locator('.bp-switch.bp-on').count(),1)
    assert.match(await page.locator('.bp-caption').textContent(),/Approximate/)
    if (process.env.BS_SCREENSHOTS) await page.locator('main').screenshot({
      path:path.join(process.env.BS_SCREENSHOTS,'compose.png')
    })
    await show(page,sample.replace('Focus clock','Orbit timer'))
    assert.match(await text(),/Orbit timer/)
    await page.locator('.bp-entry').selectOption('Heading')
    assert.equal(await text(),'Daily rhythm')
    await page.locator('.bp-rotate').click()
    await show(page,sample.replace('Daily rhythm','New title'))
    assert.equal(await text(),'New title')
    assert.equal(await page.locator('.bp-screen').evaluate(el => el.offsetWidth),720)
  })

  browserTest('incomplete and dynamic Kotlin, unknown calls, no script or network', async page => {
    await show(page,'@Composable fun Page() { Text(')
    assert.match(await page.locator('.bp-note').textContent(),/Finish/)
    await show(page,`@Composable fun Page() { Column {
      Text("""<img src=x onerror=alert(1)>""")
      Text(readSecret())
      MysteryWidget { Text("runtime only") }
      Button(onClick = { Text("callback only") }) { Text("Safe") }
    }}`)
    assert.equal(await page.locator('main img,main script,main [onclick]').count(),0)
    const message = await page.locator('.bp-note').textContent()
    assert.match(message,/Dynamic/)
    assert.match(message,/Unsupported Compose call/)
    const output = await page.locator('.bp-screen').textContent()
    assert.match(output,/<img src=x/)
    assert.match(output,/Safe/)
    assert.doesNotMatch(output,/runtime only|callback only/)
  })
})
