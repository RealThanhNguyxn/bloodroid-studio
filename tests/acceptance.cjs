// Explicit live desktop run. BLOODROID_APP points to a packaged executable.
// Without it, use Electron against BS_APP or the current checkout.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {test} = require('node:test')
const {spawn} = require('node:child_process')
const {once} = require('node:events')
const {setTimeout:delay} = require('node:timers/promises')
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')
const {app, fixture} = require('./session.cjs')

const packaged = process.env.BLOODROID_APP
const executable = packaged || process.env.BLOODROID_ELECTRON || require('electron')
const shots = process.env.BS_SCREENSHOTS

async function desktop(f, project, run) {
  const args = ['--remote-debugging-port=0', '--user-data-dir=' + path.join(f.dir, 'profile')]
  if (process.env.BLOODROID_TEST_NO_SANDBOX === '1') args.push('--no-sandbox')
  if (!packaged) args.push(app)
  if (project) args.push('--project', project)
  const env = {...process.env, ...f.env}
  for (const key of ['BS_APP','BS_BIN','BS_DATA','BS_SESSION','BS_PROJECT','BS_KEY',
    'ANDROID_HOME','ANDROID_SDK_ROOT','JAVA_HOME','ELECTRON_RUN_AS_NODE']) delete env[key]
  const child = spawn(executable, args, {cwd:f.dir, env, stdio:['ignore','ignore','pipe']})
  const closed = once(child, 'close')
  let log = ''
  child.stderr.on('data', data => { log = (log + data).slice(-16384) })
  let browser, page
  const screenshot = async name => {
    if (shots) await page.screenshot({path:path.join(shots, name + '.png'), animations:'disabled'})
  }
  try {
    let endpoint
    for (let i = 0; i < 300 && child.exitCode == null; i++) {
      endpoint = log.match(/DevTools listening on (ws:\/\/[^\s]+)/)?.[1]
      if (endpoint) break
      await delay(50)
    }
    assert.ok(endpoint, 'Missing Electron debugging endpoint\n' + log)
    browser = await chromium.connectOverCDP(endpoint, {timeout:15000})
    const context = browser.contexts()[0]
    page = context.pages()[0] || await context.waitForEvent('page', {timeout:15000})
    page.setDefaultTimeout(10000)
    const errors = []
    page.on('pageerror', err => errors.push(err.message))
    await page.waitForURL('app://studio/index.html')
    assert.deepEqual(await page.evaluate(() => [typeof require, typeof process, typeof window.bloodroid.request]),
      ['undefined','undefined','function'])
    await run(page, screenshot)
    assert.deepEqual(errors, [])
  } catch (error) {
    if (page && !page.isClosed()) {
      await screenshot('failure').catch(() => {})
      console.error(await page.locator('body').innerText({timeout:1000}).catch(() => ''))
    }
    console.error(log.slice(-1500))
    throw error
  } finally {
    await browser?.close()
    if (child.exitCode == null) child.kill('SIGTERM')
    const timeout = setTimeout(() => child.kill('SIGKILL'), 10000)
    const [code,signal] = await closed.finally(() => clearTimeout(timeout))
    assert.equal(signal, null, 'Unclean shutdown ' + signal)
    assert.equal(code, 0, log)
  }
}

test('live Electron + Blood acceptance', {timeout:240000}, async t => {
  const f = fixture(t)
  const kotlin = path.join(f.dir, 'Kotlin Timer')
  const strings = 'app/src/main/res/values/strings.xml'
  const appName = 'Orbit'
  // Never talk to a physical device in acceptance runs.
  const adb = f.write('platform-tools/adb', '#!' + process.execPath + `
    if (process.argv[2] === 'devices') console.log('List of devices attached')
    else if (process.argv[2] === 'version') console.log('Android Debug Bridge version 1.0.41')
    else process.exit(1)
  `, f.env.BS_DATA)
  fs.chmodSync(adb, 0o700)
  await desktop(f, null, async (page, screenshot) => {
    await page.waitForSelector('#homeList .option')
    await screenshot('welcome')
    await page.click('#startSetup')
    await page.waitForSelector('#components .option')
    await screenshot('setup')
    await page.click('#closeSetup')
    await page.click('#startNew')
    await page.fill('[name=name]', 'Timer')
    assert.ok((await page.inputValue('[name=root]')).endsWith('/Timer'))
    await page.selectOption('[name=language]', 'kotlin')
    await page.fill('[name=root]', kotlin)
    await page.click('#submit')
    await page.waitForSelector('#tabs button:has-text("MainActivity.kt")')
    await page.waitForSelector('.bp-screen')
    await screenshot('kotlin')
    t.diagnostic('welcome, setup, Kotlin creation and XML preview')
    await page.click('#project')
    await page.click('#newProject')
    await page.fill('[name=name]', appName)
    await page.fill('[name=root]', f.project)
    await page.click('#submit')
    await page.waitForSelector('#projectName:text-is("Orbit")')
    await page.waitForSelector('.tok-attribute')
    await page.waitForSelector('#preview .bp-screen:has-text("Focus timer")')
    await screenshot('editor')
    await page.click('#list [title="' + strings + '"]')
    const field = page.locator('.bs-input')
    await page.waitForSelector('.bs-input[aria-label$="strings.xml"]')
    await field.fill((await field.inputValue()).replace('Focus timer', 'New title'))
    await page.waitForSelector('#preview .bp-screen:has-text("New title")')
    await page.keyboard.press('Control+Shift+f')
    await page.fill('#query', 'new title')
    await page.click('#list .hit')
    await page.waitForSelector('.bs-input:focus')
    await page.keyboard.press('Control+s')
    await page.waitForSelector('#status:text-is("Saved")')
    assert.ok(f.read(strings).includes('New title'))
    await page.click('[data-side=Symbols]')
    await page.fill('#query', '@string/heading')
    await page.waitForSelector('#list .hit')
    await screenshot('symbols')
    t.diagnostic('Java template, live preview, unsaved search, disk save and resource navigation')
    await page.click('#tabs button:has-text("MainActivity.java")')
    await page.waitForSelector('.bs-input[aria-label$="MainActivity.java"]')
    await page.waitForSelector('.tok-keyword')
    await field.fill('class Test {')
    await page.waitForSelector('#count.red')
    await page.click('[data-tool=Problems]')
    await page.waitForSelector('#output .hit')
    await screenshot('diagnostics')
    await page.click('[title="Close MainActivity.java"]')
    await page.click('#submit')
    await page.click('#project')
    await page.click('#openProject')
    await page.fill('[name=root]', kotlin)
    await page.click('#submit')
    await page.waitForSelector('#tabs button:has-text("MainActivity.kt")')
    await page.waitForSelector('.bp-screen')
    t.diagnostic('diagnostics, discard dirty tab and import existing Kotlin project')
  })

  await desktop(f, f.project, async (page, screenshot) => {
    await page.waitForSelector('#preview .bp-screen:has-text("New title")')
    await page.click('[data-action=build]')
    await page.waitForSelector('#title:has-text("Trust")')
    await screenshot('trust')
    await page.click('#cancel')
    const apk = path.join(f.project, 'app/build/outputs/apk/debug/app-debug.apk')
    assert.equal(fs.existsSync(apk), false)
    t.diagnostic('project launch, persisted edits and cancelled trust prompt')
    if (process.env.BS_APK === '1') {
      await page.click('[data-action=build]')
      await page.click('#submit')
      await page.waitForSelector('#status:text-matches("build completed|build failed")', {timeout:150000})
      assert.equal(await page.innerText('#status'), 'build completed', await page.innerText('#output'))
      assert.ok(fs.statSync(apk).size > 0)
      await screenshot('build')
      t.diagnostic('trusted build produced a debug APK')
    }
  })
})
