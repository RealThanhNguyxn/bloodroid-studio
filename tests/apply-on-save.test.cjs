// Simulated IPC replies control when a save, build or deployment finishes.
// The device worker's own Apply checks live in p23-deploy.test.cjs.
const assert = require('node:assert/strict')
const path = require('node:path')
const {browserSuite} = require('./browser.cjs')
const {app} = require('./session.cjs')

async function launch(page, devices = [{serial:'phone',model:'Phone',state:'device'}]) {
  await page.route('http://apply.test/**', route => {
    const file = new URL(route.request().url()).pathname.slice(1)
    if (!/^[\w.-]+\.(html|css|js|svg)$/.test(file)) return route.fallback()
    return route.fulfill({path:path.join(app,'web',file)})
  })
  await page.addInitScript(devices => {
    let project = {name:'First',key:'first',root:'/First',files:['a.java','b.java']}, revision = 0
    Object.assign(window, {devices, writes:[], runs:[], hold:false, reply:{ok:true,log:'Deployed'}, debugActive:true})
    window.bloodroid = {platform:'linux', async request(op, args) {
      switch (op) {
        case 'open':
          project = {...project,name:'Other',key:'other',root:'/Other'}
          return project
        case 'info':
        case 'refresh': return project
        case 'read': return {text:'original\n',revision:'initial'}
        case 'analyze':
        case 'index': return {tokens:[],diagnostics:[],symbols:[]}
        case 'devices': return {devices:window.devices,avds:[],errors:[],virtual:{state:'stopped'}}
        case 'debug': return {active:debugActive,log:'jdb'}
        case 'save':
          if (window.saveError) throw Error(saveError)
          writes.push(args.path)
          return {revision:String(++revision)}
        case 'execute':
          runs.push(args)
          if (hold) await new Promise(resolve => { window.release = resolve })
          return reply
        default: throw Error('Unexpected request '+op)
      }
    }}
  }, devices)
  await page.goto('http://apply.test/index.html')
  await page.waitForFunction(() => document.querySelector('#status').textContent === 'Ready')
  await page.waitForFunction(serial => document.querySelector('#device').value === serial, devices[0]?.serial || '')
}
const pressed = page => page.getAttribute('#applyOnSave','aria-pressed')
const actions = page => page.evaluate(() => runs.map(r => r.action))
const idle = (page, count) => page.waitForFunction(count =>
  runs.length === count && !document.body.classList.contains('busy'), count)
async function enable(page) {
  await page.click('#applyOnSave')
  await page.click('#submit')
  await page.waitForFunction(() => !document.querySelector('#dialog').open)
  assert.equal(await pressed(page),'true')
  await page.focus('#editor textarea')
}
async function edit(page, text = 'x') {
  await page.keyboard.type(text)
  await page.keyboard.press('Control+s')
}
// Let queued microtasks and timers run before checking that nothing started.
const settle = page => page.waitForTimeout(150)

browserSuite('Apply on save', browserTest => {
  browserTest('is off by default and requires a device and build trust', async page => {
    await launch(page, [])
    assert.equal(await pressed(page),'false')
    await page.click('#applyOnSave')
    assert.match(await page.textContent('#toast'),/Select a connected device/)
    assert.equal(await pressed(page),'false')
    await page.evaluate(() => { devices = [{serial:'phone',model:'Phone',state:'device'}] })
    await page.click('#showDevices')
    await page.waitForFunction(() => document.querySelector('#device').value === 'phone')

    await page.click('#applyOnSave')
    assert.match(await page.innerText('#fields'),/execute scripts in \/First/)
    await page.click('#cancel')
    assert.equal(await pressed(page),'false')
    await page.focus('#editor textarea')
    await edit(page)
    await page.waitForFunction(() => writes.length === 1)
    await settle(page)
    assert.deepEqual(await actions(page),[])
  })

  browserTest('applies only what was saved, and only when a file changed', async page => {
    await launch(page)
    await page.keyboard.type('unsaved')
    await page.locator('#list').getByText('b.java',{exact:true}).click()
    await page.waitForFunction(() => document.querySelector('#crumbs').textContent.includes('b.java'))
    await enable(page)
    assert.deepEqual(await actions(page),[])
    await edit(page)
    await idle(page,1)
    assert.deepEqual(await page.evaluate(() => runs.map(({action,serial,trust,key}) => ({action,serial,trust,key}))),
      [{action:'apply',serial:'phone',trust:true,key:'first'}])
    assert.deepEqual(await page.evaluate(() => writes),['b.java'])

    await page.keyboard.press('Control+s')
    await settle(page)
    assert.equal((await actions(page)).length,1)

    await page.click('#project')
    await page.click('#saveAll')
    await idle(page,2)
    assert.deepEqual(await page.evaluate(() => writes),['b.java','a.java'])

    await page.click('#applyOnSave')
    await page.focus('#editor textarea')
    await edit(page)
    await page.waitForFunction(() => writes.length === 3)
    await settle(page)
    assert.equal((await actions(page)).length,2)
  })

  browserTest('saves during a task share one follow-up, which turning it off cancels', async page => {
    await launch(page)
    await enable(page)
    await page.evaluate(() => { hold = true })
    await edit(page)
    await page.waitForFunction(() => runs.length === 1)
    for (const count of [2,3,4]) {
      await edit(page)
      await page.waitForFunction(count => writes.length === count, count)
    }
    assert.equal((await actions(page)).length,1)
    await page.evaluate(() => release())
    await page.waitForFunction(() => runs.length === 2)
    await page.evaluate(() => { hold = false; release() })
    await idle(page,2)
    await settle(page)
    assert.deepEqual(await actions(page),['apply','apply'])

    await page.evaluate(() => { hold = true })
    await edit(page)
    await page.waitForFunction(() => runs.length === 3)
    await edit(page)
    await page.waitForFunction(() => writes.length === 6)
    await page.click('#applyOnSave')
    await page.evaluate(() => release())
    await idle(page,3)
    await settle(page)
    assert.equal((await actions(page)).length,3)
  })

  browserTest('keeps the open panel on success and shows the build log on failure', async page => {
    await launch(page)
    await enable(page)
    await page.click('[data-tool=Problems]')
    await page.focus('#editor textarea')
    await edit(page)
    await idle(page,1)
    assert.equal(await page.textContent('#status'),'apply completed')
    assert.equal(await page.locator('[data-tool].active').getAttribute('data-tool'),'Problems')
    await page.evaluate(() => { reply = {ok:false,log:'a.java:1: error'} })
    await edit(page)
    await idle(page,2)
    assert.equal(await page.locator('[data-tool].active').getAttribute('data-tool'),'Build')
    assert.match(await page.innerText('#output'),/a\.java:1: error/)
    await settle(page)
    assert.equal((await actions(page)).length,2)

    // Studio reports a rejected save in the toast. Keep it out of pageerror.
    await page.evaluate(() => {
      addEventListener('unhandledrejection',event => event.preventDefault())
      saveError = 'Changed on disk'
    })
    await edit(page)
    await page.waitForFunction(() => /Changed on disk/.test(document.querySelector('#toast').textContent))
    await settle(page)
    assert.equal((await actions(page)).length,2)
  })

  browserTest('leaves a debug session attached and resumes when it ends', async page => {
    await launch(page)
    await enable(page)
    await page.click('[data-action=debug]')
    await idle(page,1)
    await page.focus('#editor textarea')
    await edit(page)
    await page.waitForFunction(() => /paused while debugging/.test(document.querySelector('#status').textContent))
    await settle(page)
    assert.deepEqual(await actions(page),['debug'])
    await page.evaluate(() => { debugActive = false })
    await settle(page)
    await settle(page)
    await edit(page)
    await idle(page,2)
    assert.deepEqual(await actions(page),['debug','apply'])
  })

  browserTest('never picks a replacement device and turns off with the project', async page => {
    await launch(page)
    await enable(page)
    await page.evaluate(() => { devices = [{serial:'other',model:'Other',state:'device'}] })
    await page.click('#showDevices')
    await page.waitForFunction(() => document.querySelector('#device').value === '')
    await page.focus('#editor textarea')
    await edit(page)
    await page.waitForFunction(() => /Saved\. Select a connected device/.test(document.querySelector('#toast').textContent))
    await settle(page)
    assert.deepEqual(await actions(page),[])

    await page.click('#project')
    await page.click('#openProject')
    await page.fill('input[name=root]','/Other')
    await page.click('#submit')
    await page.waitForFunction(() => document.title.startsWith('Other') && !document.querySelector('#dialog').open)
    assert.equal(await pressed(page),'false')
  })
})
