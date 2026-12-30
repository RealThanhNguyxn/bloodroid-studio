// Simulate a pending Electron IPC reply while editing or switching projects.
const assert = require('node:assert/strict')
const path = require('node:path')
const {browserSuite} = require('./browser.cjs')
const {app} = require('./session.cjs')

async function launch(page) {
  await page.route('http://workspace.test/**', route => {
    const file = new URL(route.request().url()).pathname.slice(1)
    if (!/^[\w.-]+\.(html|css|js|svg)$/.test(file)) return route.fallback()
    return route.fulfill({path:path.join(app,'web',file)})
  })
  await page.addInitScript(() => {
    let project = {name:'First',key:'first',root:'/First',files:['a.java','b.java']}
    window.writes = []
    window.bloodroid = {platform:'linux', async request(op, args) {
      switch (op) {
        case 'open':
          project = {...project,name:'Other',key:'other',root:'/Other'}
          return project
        case 'info':
        case 'refresh': return project
        case 'read': return {text:'original\r\n',revision:'initial'}
        case 'analyze':
        case 'index': return {tokens:[],diagnostics:[],symbols:[]}
        case 'devices': return {devices:[],avds:[],errors:[],virtual:{state:'stopped'}}
        case 'save':
          writes.push(args)
          if (writes.length === 1) await new Promise(resolve => { window.releaseSave = resolve })
          return {revision:String(writes.length)}
        default: throw Error('Unexpected request '+op)
      }
    }}
  })
  await page.goto('http://workspace.test/index.html')
  await page.waitForFunction(() => document.querySelector('#status').textContent === 'Ready')
}

browserSuite('Workspace IPC', browserTest => {
  browserTest('newer edits remain dirty and successive saves use the new revision', async page => {
    await launch(page)
    await page.keyboard.type('one')
    await page.keyboard.press('Control+s')
    await page.waitForFunction(() => writes.length === 1)
    await page.keyboard.type('two')
    await page.keyboard.press('Control+s')
    assert.equal(await page.textContent('#status'),'Unsaved changes')
    await page.evaluate(() => releaseSave())
    await page.waitForFunction(() => document.querySelector('#status').textContent === 'Saved')
    assert.deepEqual(await page.evaluate(() => writes.map(w => [w.revision,w.text])), [
      ['initial','oneoriginal\r\n'], ['1','onetwooriginal\r\n']
    ])
  })

  browserTest('save all cannot continue in the next project after a late reply', async page => {
    await launch(page)
    await page.keyboard.type('first')
    await page.locator('#list').getByText('b.java',{exact:true}).click()
    await page.waitForFunction(() => document.querySelector('#crumbs').textContent.includes('b.java'))
    await page.keyboard.type('second')
    await page.keyboard.press('Control+Shift+s')
    await page.waitForFunction(() => writes.length === 1)
    await page.click('#project')
    await page.click('#openProject')
    assert.match(await page.innerText('#fields'),/discard unsaved edits/)
    await page.fill('input[name=root]', '/Other')
    await page.click('#submit')
    await page.waitForFunction(() => document.title.startsWith('Other') && !document.querySelector('#dialog').open)
    await page.evaluate(() => releaseSave())
    assert.deepEqual(await page.evaluate(() => writes.map(w => [w.key,w.path])), [['first','a.java']])
    assert.equal(await page.textContent('#status'),'Ready')
  })
})
