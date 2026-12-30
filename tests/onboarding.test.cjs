// Renderer-only fixtures. No real license text, contact with vendors, or installs.
// tests/acceptance.cjs exercises the real Electron bridge and native workers.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {browserSuite} = require('./browser.cjs')
const {app} = require('./session.cjs')

const terms = 'Sample only\n' + 'x'.repeat(34000) + '\nEnd of fixture'
const image = fs.readFileSync(path.join(app, 'electron/icon.png'), 'base64')

async function launch(page, platform) {
  await page.route('http://ui.test/**', route => {
    const file = new URL(route.request().url()).pathname.slice(1)
    if (!/^[\w.-]+\.(html|css|js|svg)$/.test(file)) return route.fallback()
    return route.fulfill({path:path.join(app, 'web', file)})
  })
  await page.addInitScript(({platform, image, terms}) => {
    const info = {root:'/Orbit', name:'Orbit', key:'fixture', projects:'/Projects',
      files:['app/src/main/res/layout/home.xml']}
    const snapshot = {active:false, component:'', ok:null}
    window.calls = []
    window.inventory = {devices:[], avds:[], errors:[], virtual:{state:'stopped'},
      adbError:'Install Platform Tools'}
    window.bloodroid = {platform, async request(op, args) {
      calls.push({op, ...structuredClone(args)})
      switch (op) {
        case 'info': return platform === 'darwin' ? info : {...info, root:null, files:[]}
        case 'tools': return {gradleNeedsSDK:true, javaNeedsSDK:true, kotlinNeedsSDK:true}
        case 'license': return {review:'fixture-only', text:terms}
        case 'install':
          if (args.component === 'adb') {
            inventory = {...inventory, adbError:'', devices:[{serial:'phone',state:'unauthorized'}]}
          }
          Object.assign(snapshot, {component:args.component, ok:args.component === 'adb', log:'Test response'})
          return snapshot
        case 'progress': return snapshot
        case 'refresh': return info
        case 'read': return {text:'<TextView text="Fixture"/>', revision:'1'}
        case 'analyze': return {tokens:[], diagnostics:[], symbols:[]}
        case 'index': return {symbols:[], diagnostics:[]}
        case 'devices': return structuredClone(inventory)
        case 'screen': return {image}
        default: throw Error('Unexpected fixture call ' + op)
      }
    }}
  }, {platform, image, terms})
  await page.goto('http://ui.test/index.html')
}

browserSuite('Studio onboarding', browserTest => {
  browserTest('welcome, two independent checks, failed install and fresh retry', async page => {
    await launch(page, 'linux')
    await page.waitForSelector('#homeList .option')
    assert.equal(await page.evaluate(() => calls.some(c => c.op === 'devices')), false)
    await page.click('#startSetup')
    await page.click('[data-setup=gradle]')
    assert.equal(await page.evaluate(() => calls.some(c => c.op === 'license')), false)
    const next = page.locator('#review .primary')
    await next.click()
    assert.equal(await page.textContent('.agreements'), terms)
    assert.ok(await next.isDisabled())
    const checks = page.locator('#review input')
    await checks.nth(0).check()
    assert.ok(await next.isDisabled())
    await checks.nth(1).check()
    assert.equal(await page.evaluate(() => calls.some(c => c.op === 'install')), false)
    await next.click()
    await page.click('[data-setup=gradle]:text-is("Retry")')
    await next.click()
    await page.waitForSelector('.agreements')
    assert.ok(!await checks.nth(0).isChecked())
    assert.ok(!await checks.nth(1).isChecked())
    assert.equal(await page.evaluate(() => calls.filter(c => c.op === 'install').length), 1)
    await page.click('#review button:text-is("Back")')
    await page.click('[data-setup=guest]')
    assert.match(await page.innerText('#review'), /966 MB/)
  })

  browserTest('macOS Platform Tools, reconnects, stable selection and screen input', async page => {
    await launch(page, 'darwin')
    await page.waitForSelector('.bp-screen')
    await page.click('#showDevices')
    const button = text => page.locator('#output').getByRole('button', {name:text, exact:true})
    await button('Studio setup').waitFor()
    assert.equal(await button('Start virtual device').count(), 0)
    await button('Install Platform Tools').click()
    assert.ok(!await page.evaluate(() => calls.some(c => c.op === 'license')))
    await page.click('#review .primary')
    await page.waitForSelector('.agreements')
    assert.ok(await page.isDisabled('#review .primary'))
    await page.check('#review input')
    assert.ok(!await page.evaluate(() => calls.some(c => c.op === 'install')))
    await page.click('#review .primary')
    await page.waitForSelector('#output :text("allow USB debugging")')
    assert.equal(await page.evaluate(() => calls.filter(c => c.op === 'install').length), 1)
    assert.equal(await page.inputValue('#device'), '')
    await page.click('#closeSetup')
    const set = devices => page.evaluate(devices => { inventory.devices = devices }, devices)
    const refresh = () => button('Refresh devices').click()
    await set([{serial:'phone', state:'offline'}])
    await refresh()
    await page.waitForSelector('#output :text("toggle USB debugging")')
    const phone = {serial:'phone', state:'device', model:'Test'}
    const second = {...phone, serial:'second'}
    await set([phone])
    await page.waitForSelector('#device option[value=phone]', {state:'attached', timeout:10000})
    assert.equal(await page.inputValue('#device'), 'phone')
    await set([])
    await refresh()
    await page.waitForSelector('#output :text("No phone detected")')
    await set([phone, second])
    await page.waitForSelector('#output :text("Select a device in the toolbar")', {timeout:10000})
    assert.equal(await page.inputValue('#device'), '')
    assert.deepEqual(await page.locator('#device option').allTextContents(),
      ['Select device','Test · phone','Test · second'])
    await page.selectOption('#device','second')
    const previous = await button('View screen').elementHandle()
    await refresh()
    assert.ok(await previous.evaluate(b => b.isConnected))
    await set([second,phone])
    await refresh()
    await page.waitForSelector('#device option:first-child[value=second]', {state:'attached'})
    assert.equal(await page.inputValue('#device'), 'second')
    await button('View screen').click()
    await page.click('#capture')
    await page.waitForFunction(() => calls.some(c => c.op === 'screen' && c.action === 'tap'))
    const events = await page.evaluate(() => calls.filter(c => c.op === 'screen'))
    assert.ok(events.every(c => c.serial === 'second'))
    await page.click('#closeScreen')
    await page.waitForSelector('.bp-screen')
    await set([phone])
    await refresh()
    await page.waitForSelector('#output :text("Select a device in the toolbar")')
    assert.equal(await page.inputValue('#device'), '')
  })
})
