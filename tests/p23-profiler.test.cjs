const {test} = require('node:test')
const assert = require('node:assert/strict')
const {spawnSync} = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const {fixture} = require('./session.cjs')

const app = 'dev.orbit'
const target = {serial:'phone', package:app}

function setup(t) {
  const {env, write, tools} = fixture(t)
  const events = path.join(tools,'calls')
  env.BS_ADB = write('adb', '#!'+process.execPath+'\n'+String.raw`
    const args = process.argv.slice(2)
    const {PHONES, SNAPSHOT, FAIL, LARGE} = process.env
    require('node:fs').appendFileSync(__dirname+'/calls',JSON.stringify(args)+'\n')
    if (args.join(' ')==='devices -l') console.log('List of devices attached\r\n'+(PHONES ?? 'phone device\nother device'))
    else if (FAIL) { console.error('private error'); process.exit(1) }
    else if (LARGE) process.stdout.write('x'.repeat(70000))
    else console.log(SNAPSHOT || '')
  `,tools)
  fs.chmodSync(env.BS_ADB,0o700)
  function call(req=target, fresh=true, op='profileSample') {
    if (fresh) fs.rmSync(path.join(env.BS_SESSION,'profiler.time'),{force:true})
    const r = spawnSync(path.join(process.env.BS_BIN || env.BS_BIN,'profiler'),[op],{
      env,input:JSON.stringify(req),encoding:'utf8',timeout:10000
    })
    assert.ifError(r.error)
    assert.equal(r.status,0,r.stderr || r.signal)
    return JSON.parse(r.stdout)
  }
  const calls = () => fs.existsSync(events) ? fs.readFileSync(events,'utf8').trim().split('\n').map(JSON.parse) : []
  return {call,calls,env,artifact:x=>write('artifact.json',JSON.stringify(x),env.BS_SESSION)}
}

function proc(pid, name, rss, user, system, start=123) {
  return `proc ${pid} 10050 ${rss} ${name}\r\nstat ${pid} S 1 2 3 4 5 6 7 8 9 10 ${user} ${system} 0 0 10 0 1 0 ${start} 0 0`
}

test('artifact fallback, scoped shell, app processes and elapsed CPU/network rates', t=>{
  const {call,calls,env,artifact} = setup(t)
  artifact({ok:true,package:app})
  const snapshot = (up,ticks,rx,tx) => [
    'up '+up,'hz 100',proc(100,app,32768,ticks,5),proc(200,app+':sync',4096,120,7),
    proc(300,app+'2',1111,200,7),'bpf 10050 '+rx+' 10 '+tx+' 20','bpf 30000 0 0 0 0'
  ].join('\r\n')
  env.SNAPSHOT = snapshot('500.50',100,9000000000,0)
  assert.deepEqual(call({serial:'phone'}),{package:app,uid:10050,processes:2,uptimeCs:50050,
    rssKiB:36864,cpuSource:'proc',networkSource:'bpf',cpuPermille:null,rxBps:null,txBps:null})
  const events = calls()
  assert.deepEqual(events[0],['devices','-l'])
  assert.equal(events.length,2)
  assert.deepEqual(events[1].slice(0,3),['-s','phone','shell'])
  assert.doesNotMatch(events[1][3],/screencap|tcpdump|logcat|cmdline|\bsu\b|\broot\b/)
  assert.ok(call(target,false).retryMs > 0)
  assert.deepEqual(calls(),events)
  env.SNAPSHOT = snapshot('503.00',425,9000001250,100)
  const next = call()
  assert.equal(next.cpuPermille,1300)
  assert.equal(next.rxBps,500)
  assert.equal(next.txBps,40)
  env.SNAPSHOT = snapshot('506.00',425,9000001250,100)
  const idle = call()
  assert.deepEqual([idle.cpuPermille,idle.rxBps,idle.txBps],[0,0,0])
})

test('xt_qtaguid totals exclude tagged duplicates and other UIDs', t=>{
  const {call,env} = setup(t)
  for (const i of [0,1]) {
    env.SNAPSHOT = ['up '+(100+i*2)+'.00','proc 21 10050 321 '+app,
      'qtag 1 wlan0 0x0 10050 0 '+(100+i*50)+' 1 10 2',
      'qtag 2 rmnet0 0x0 10050 1 '+(500+i*100)+' 1 '+(100+i*42)+' 2',
      'qtag 3 wlan0 0xab 10050 0 '+(300*i)+' 0 0 0',
      'qtag 4 wlan0 0x0 10051 0 '+(200*i)+' 0 0 0'].join('\n')
    const s = call()
    assert.equal(s.networkSource,'xt_qtaguid')
    assert.equal(s.rxBps,i ? 75 : null)
    assert.equal(s.txBps,i ? 21 : null)
    assert.equal(s.cpuPermille,null)
    assert.equal(s.cpuSource,undefined)
  }
})

test('PID reuse, resets, counter rollback and serial changes do not create spikes', t=>{
  const {call,env} = setup(t)
  function read(i,req=target) {
    env.SNAPSHOT = ['up '+(100+i*3)+'.00','hz 100',proc(123,app,789,10+i,2,i===0 ? 123 : 456),
      'bpf 10050 '+(i===0 ? 100 : i)+' 5 5 5'].join('\n')
    const s = call(req)
    assert.equal(s.cpuPermille,null)
    assert.equal(s.rxBps,null)
    assert.equal(s.txBps,null)
    assert.equal(s.rssKiB,789)
  }
  read(0)
  read(1)
  read(2,{...target,reset:true})
  read(3,{...target,serial:'other'})
  read(40,{...target,serial:'other'})
})

test('restricted metrics stay unavailable, malformed or excessive data never leaks', t=>{
  const {call,env} = setup(t)
  env.SNAPSHOT = 'up 10.70\nhz 100\nproc 21 10050 - '+app+'\nstat 21 denied\nbpf 10050 ? 0 0 0'
  const s = call()
  assert.deepEqual([s.cpuPermille,s.rssKiB,s.rxBps,s.txBps],[null,null,null,null])
  assert.ok(!s.cpuSource && !s.networkSource)
  env.SNAPSHOT = 'proc 21 10050 22 '+app+'\nproc 22 110050 123 '+app+':worker'
  assert.match(call().error,/Ambiguous/)
  env.SNAPSHOT = 'proc 21 10050 22 '+app+'.other\n'
  assert.match(call().error,/not running/)
  env.LARGE = '1'
  assert.match(call().error,/could not read/)
  env.FAIL = '1'
  assert.doesNotMatch(call().error,/private/)
})

test('malformed input, unsafe artifact or unready device cannot invoke a shell', t=>{
  const {call,calls,env,artifact} = setup(t)
  for (const bad of ['',42,'dev.app;id','a.b\nreboot','a.b$()','a.b\0','dev.'+'a'.repeat(254)]) {
    assert.ok(call({...target,package:bad}).error)
  }
  artifact({ok:true,package:'dev.app && reboot'})
  assert.ok(call({serial:'phone'}).error)
  for (const serial of ['','--help','x;id','@studio',true]) assert.ok(call({...target,serial}).error)
  assert.ok(call(target,true,'shell').error)
  assert.deepEqual(calls(),[])
  for (const [phones,why] of [['phone offline',/offline/],['phone unauthorized',/unauthorized/],
    ['other device',/missing/],['phone device\nphone device',/ambiguous/]]) {
    env.PHONES = phones
    assert.match(call().error,why)
  }
  assert.deepEqual(calls(),Array(4).fill(['devices','-l']))
})

const {browserSuite} = require('./browser.cjs')
browserSuite('profiler dock', browserTest=>{
  async function dock(page, serial='phone') {
    const web = name=>path.resolve(__dirname,'../web',name)
    await page.route('http://studio.test/profiler.js',route=>route.fulfill({
      path:web('profiler.js'),contentType:'text/javascript'
    }))
    await page.clock.install()
    await page.clock.pauseAt(new Date(Date.now()+1000))
    await page.addStyleTag({path:web('studio.css')})
    await page.addStyleTag({path:web('profiler.css')})
    await page.evaluate(async serial=>{
      const {createProfiler} = await import('/profiler.js')
      const node = (tag,text='',cls='')=>{
        const el = document.createElement(tag)
        el.textContent = text
        el.className = cls
        return el
      }
      window.serial = serial
      window.calls = []
      window.sample = {package:'dev.orbit',uid:10050,processes:2,rssKiB:32768,cpuSource:'proc',
        cpuPermille:null,rxBps:null,txBps:null,networkSource:'bpf'}
      window.profiler = createProfiler({node,button:(text,onclick,cls)=>Object.assign(node('button',text,cls),{onclick}),
        api:(op,request)=>new Promise(resolve=>{ calls.push({op,request}); window.reply = resolve }),
        getSerial:()=>window.serial})
      window.hide = hidden=>{
        Object.defineProperty(document,'hidden',{value:hidden,configurable:true})
        document.dispatchEvent(new Event('visibilitychange'))
      }
      const root = document.querySelector('main')
      root.style.width='100vw'
      root.style.display='block'
      profiler.mount(root)
    },serial)
  }

  browserTest('initial baseline, trends and gaps for unavailable data',async page=>{
    await dock(page)
    assert.deepEqual(await page.evaluate(()=>calls),[{op:'profileSample',request:{serial:'phone',package:'',reset:true}}])
    await page.evaluate(()=>reply(sample))
    assert.equal(await page.locator('input').inputValue(),app)
    const values = page.locator('.prof-head strong')
    assert.deepEqual(await values.allTextContents(),['Measuring…','32.0 MiB','Measuring…'])
    for (const n of [1,2,3]) {
      await page.clock.fastForward(2500)
      await page.evaluate(n=>reply({...sample,rssKiB:32768+n*1024,cpuPermille:250*n,rxBps:1024*n,txBps:500}),n)
    }
    assert.deepEqual(await values.allTextContents(),['75.0%','35.0 MiB','↓ 3.0 KiB/s↑ 500 B/s'])
    assert.equal(await page.locator('.prof-chart path[d*="L"]').count(),4)
    assert.match(await page.locator('.prof-row').textContent(),/BPF.*UID 10050/)
    assert.equal(await page.locator('.prof-row').evaluate(el=>el.scrollWidth<=el.clientWidth),true)
    await page.clock.fastForward(2500)
    await page.evaluate(()=>reply({...sample,rssKiB:null,cpuSource:null,networkSource:null}))
    assert.deepEqual(await values.allTextContents(),Array(3).fill('Unavailable'))
    await page.clock.fastForward(2500)
    await page.evaluate(()=>reply({...sample,cpuPermille:0}))
    assert.equal(await page.locator('.prof-chart path').first().evaluate(p=>p.getAttribute('d').split('M').length),3)
  })

  browserTest('one request at a time, visibility, pause, remount, reset and stale replies',async page=>{
    await dock(page)
    const count = ()=>page.evaluate(()=>calls.length)
    await page.clock.fastForward(30000)
    assert.equal(await count(),1)
    await page.evaluate(()=>{hide(true); reply(sample)})
    await page.clock.fastForward(30000)
    assert.equal(await page.locator('input').inputValue(),'')
    assert.equal(await count(),1)
    await page.evaluate(()=>hide(false))
    assert.equal(await count(),2)
    await page.evaluate(()=>reply(sample))
    await page.evaluate(()=>document.querySelector('button').click())
    await page.clock.fastForward(30000)
    assert.equal(await count(),2)
    await page.evaluate(()=>{
      const input = document.querySelector('input')
      input.value='dev.other'
      input.dispatchEvent(new Event('input'))
      input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'}))
    })
    assert.deepEqual(await page.evaluate(()=>calls.at(-1).request),{serial:'phone',package:'dev.other',reset:true})
    await page.evaluate(()=>{
      profiler.reset()
      window.serial='second'
      profiler.mount(document.querySelector('main'))
      reply(sample)
    })
    assert.equal(await count(),4)
    assert.equal(await page.locator('input').inputValue(),'')
    await page.evaluate(()=>reply({error:'Device unauthorized'}))
    assert.match(await page.locator('.prof-status').textContent(),/unauthorized/)
    await page.clock.fastForward(30000)
    assert.equal(await count(),4)
    await page.evaluate(()=>{document.querySelector('button').click(); profiler.reset(); reply(sample)})
    await page.clock.fastForward(30000)
    assert.equal(await page.locator('.profiler').count(),0)
    assert.equal(await count(),5)
  })

  browserTest('missing serial never contacts a device',async page=>{
    await dock(page,'')
    assert.match(await page.locator('.prof-status').textContent(),/Select a connected device/)
    assert.equal(await page.evaluate(()=>calls.length),0)
  })
})

// Exercise the actual fixed Android shell query with synthetic procfs files.
// No host /proc data, device or Android SDK needed.
test('device query strips process names from stat and filters other UIDs before transport', t=>{
  const {call,calls,env} = setup(t)
  call()
  const shell = calls()[1][3].replaceAll('/proc/','./proc/')
  const cwd = env.BS_SESSION
  fs.mkdirSync(path.join(cwd,'proc/123'),{recursive:true})
  fs.writeFileSync(path.join(cwd,'proc/uptime'),'12.34 5.67\n')
  fs.writeFileSync(path.join(cwd,'proc/123/stat'),'123 (arbitrary ) name) S 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20\n')
  const stubs = `
    getconf() { return 1; }
    ps() { printf '%s\\n' '123 10050 321 dev.orbit' '987 10080 555 dev.orbitclone'; }
    getprop() { echo 35; }
    dumpsys() {
      [ "$*" = '-t 2 connectivity trafficcontroller' ] || exit 1
      printf '%s\\n' 'mAppUidStatsMap:' '  uid rxBytes rxPackets txBytes txPackets' '  10050 700 1 600 3' '  100501 900 9 800 8' '' '  10050 10 10 10 10'
    }
  `
  const run = () => {
    const r = spawnSync('/bin/sh',['-c',stubs+shell],{cwd,env:{PATH:'/usr/bin:/bin'},encoding:'utf8',timeout:2000})
    assert.equal(r.status,0,r.stderr)
    return r.stdout.trim().split('\n')
  }
  const rows = ['up 12.34','hz 100','proc 123 10050 321 dev.orbit','stat 123 S 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20']
  assert.deepEqual(run(),[...rows,'bpf 10050 700 1 600 3'])
  fs.mkdirSync(path.join(cwd,'proc/net/xt_qtaguid'),{recursive:true})
  fs.writeFileSync(path.join(cwd,'proc/net/xt_qtaguid/stats'),'1 wlan0 0x0 10050 0 200 1 40 2\n2 wlan0 0x0 10051 0 222 1 22 1\n')
  assert.deepEqual(run(),[...rows,'qtag 1 wlan0 0x0 10050 0 200 1 40 2'])
})
