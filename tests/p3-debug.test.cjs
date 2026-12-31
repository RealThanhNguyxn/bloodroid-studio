const assert = require('node:assert/strict')
const path = require('node:path')
const {browserSuite} = require('./browser.cjs')
const {app} = require('./session.cjs')

browserSuite('Debugger polling',browserTest=>{
  browserTest('commands stay ordered, hidden dock backs off, exit ends polling',async page=>{
    await page.route('http://debug.test/**',route=>{
      const file=new URL(route.request().url()).pathname.slice(1)
      if (!/^[\w.-]+\.(html|css|js|svg)$/.test(file)) return route.fallback()
      return route.fulfill({path:path.join(app,'web',file)})
    })
    await page.addInitScript(()=>{
      const info={root:'/Orbit',name:'Orbit',files:[],projects:'/Projects',key:'test'}
      window.calls=[]
      window.bloodroid={platform:'linux',async request(op,args){
        if (op==='info' || op==='refresh') return info
        if (op==='index') return {symbols:[],diagnostics:[]}
        if (op==='devices') return {devices:[],avds:[],errors:[]}
        if (op==='debug') {
          calls.push(args.command)
          if (args.command==='suspend') await new Promise(resolve=>{window.release=resolve})
          return {log:'Ready',active:args.command!=='exit'}
        }
        throw Error('Unexpected call '+op)
      }}
    })
    await page.goto('http://debug.test/index.html')
    await page.click('[data-tool=Debug]')
    await page.clock.install()
    await page.clock.pauseAt(new Date(Date.now()+1000))
    const command = text=>page.getByRole('button',{name:text,exact:true}).evaluate(b=>b.click())
    const toggle = ()=>page.locator('[data-tool=Debug]').evaluate(b=>b.click())
    await command('suspend')
    await command('resume')
    assert.deepEqual(await page.evaluate(()=>calls),['suspend'])
    await page.evaluate(()=>release())
    await page.clock.runFor(71)
    assert.deepEqual(await page.evaluate(()=>calls),['suspend','resume',''])
    await toggle()
    await page.clock.runFor(1450)
    assert.equal(await page.evaluate(()=>calls.length),4)
    await toggle()
    await command('exit')
    await page.clock.runFor(3000)
    assert.deepEqual(await page.evaluate(()=>calls),['suspend','resume','','','exit'])
  })
})
