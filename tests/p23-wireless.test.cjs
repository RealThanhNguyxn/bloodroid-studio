const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const net = require('node:net')
const path = require('node:path')
const {spawnSync, spawn} = require('node:child_process')
const {app, fixture} = require('./session.cjs')
const {browserSuite} = require('./browser.cjs')

const address = '192.168.1.23:39181'
const connect = {action:'connect', endpoint:address, trust:true}
const pair = {...connect, action:'pair', code:'012345'}
const disconnect = {...connect, action:'disconnect'}

function worker(t) {
  const {env, tools, write, dir} = fixture(t)
  const exe = path.join(env.BS_BIN,'device')
  const called = path.join(dir,'called')
  env.BS_ADB = write('adb', '#!' + process.execPath + '\n' + [
    "const fs = require('node:fs')",
    "fs.writeFileSync(process.env.CALLED, 'yes')",
    "const [action,endpoint] = process.argv.slice(2)",
    "if (process.argv.length !== 4 || JSON.stringify(process.env).includes('012345')) process.exit(9)",
    "const input = fs.readFileSync(0,'utf8')",
    "if (action === 'pair' && (!fs.fstatSync(0).isFIFO() || input !== '012345\\n')) process.exit(10)",
    "if (action !== 'pair' && input) process.exit(11)",
    "if (process.env.MODE === 'echo') { console.error(input); console.log(input); process.exit(1) }",
    "if (process.env.MODE === 'huge') fs.writeSync(1,'x'.repeat(9000))",
    "if (process.env.MODE === 'unsupported') { console.error('adb: unknown command pair'); process.exit(1) }",
    "if (process.env.MODE === 'timeout') setTimeout(()=>{}, 60000)",
    "console.log(process.env.REPLY || ({pair:'Enter pairing code: Successfully paired to '+endpoint+' [guid=adb-phone]',",
    "  connect:'connected to '+endpoint, disconnect:'disconnected '+endpoint})[action])",
    "if (process.env.MODE === 'nonzero') process.exitCode = 1"
  ].join('\n'), tools)
  fs.chmodSync(env.BS_ADB,0o700)
  env.CALLED = called
  function request(body, extra = {}) {
    const r = spawnSync(exe,['wireless'],{env:{...env,...extra},cwd:dir,encoding:'utf8',
      input:typeof body === 'string' ? body : JSON.stringify(body),timeout:22000})
    assert.ifError(r.error)
    assert.equal(r.status,0)
    assert.ok(!r.stdout.includes(pair.code) && !r.stderr.includes(pair.code), 'secret leaked in output')
    assert.equal(r.stderr,'')
    return JSON.parse(r.stdout)
  }
  return {request,called,exe,dir,env}
}

test('wireless rejects untrusted or ambiguous requests before invoking ADB', t => {
  const {request, called} = worker(t)
  const bad = [
    {...pair,trust:false}, {...pair,trust:'true'}, {...pair,trust:undefined}, {...pair,action:'tcpip'},
    {...pair,action:'PAIR'}, {...pair,serial:address}, {...pair,adb:'/tmp/tool'},
    {...connect,code:''}, {...disconnect,code:null}, {...pair,key:'a'.repeat(512)},
    '{"action":"connect","trust":true,"endpoint":"10.1.1.1:3333","tr\\u0075st":false}',
    ...[undefined,null,123456,'12345','1234567','１２３４５６','12345\n','1;1234'].map(code=>({...pair,code})),
    ...[undefined,42,{},'','10.0.0.2','0.0.0.0:1','127.0.0.1:15555','192.168.3.4:0','10.2.3.4:65536',
      '192.168.1.001:34','10.1.2.3:080','10.2.3.999:42','172.32.5.6:34','172.15.4.5:1','172.0.1.1:23',
      '192.169.1.23:34','8.8.8.8:53','hostname:85','@studio','[::1]:4567','-s','10.2.3.4:123 foo',
      '10.0.0.1:123;id','10.1.2.3:234\n','10.1.2.3:123:456','10.1.2.3:123\0'].map(endpoint=>({...disconnect,endpoint}))
  ]
  for (const body of bad) assert.ok(request(body).error)
  for (const extra of [{ADB_TRACE:'all'},{ADB_SERVER_SOCKET:'tcp:example.org:5037'},
    {ANDROID_ADB_SERVER_ADDRESS:'example.org'},{ANDROID_ADB_SERVER_PORT:'5038'}]) {
    assert.equal(request(pair,extra).reason,'environment')
  }
  assert.equal(request(pair,{BS_ADB:'',PATH:''}).reason,'tools')
  assert.equal(fs.existsSync(called),false)
})

test('wireless sends code only on pipe stdin and always targets one explicit address', t => {
  const {request} = worker(t)
  for (const body of [pair,connect,disconnect,{...connect,endpoint:'10.0.0.1:1'},
    {...pair,endpoint:'172.16.0.2:65535'},{...disconnect,endpoint:'172.31.255.5:3456'}]) {
    assert.deepEqual(request(body),{ok:true})
  }
  assert.equal(request(connect,{REPLY:'already connected to '+address}).ok,true)
  assert.equal(request(pair,{REPLY:'Successfully paired to '+address}).ok,true)
})

test('wireless checks the acknowledgement and suppresses raw ADB output', t => {
  const {request} = worker(t)
  for (const [body,REPLY] of [
    [pair,'Failed: Wrong password or connection was dropped'],
    [pair,'Successfully paired to '+address+'1 [guid=phone]'],
    [connect,'failed to connect to '+address], [connect,'connected to '+address+'1'],
    [connect,'connected to '+address+'\nfailed to authenticate to '+address],
    [disconnect,'disconnected everything'], [disconnect,'no such device '+address]
  ]) assert.deepEqual(request(body,{REPLY}),{ok:false,reason:body.action})
  for (const [MODE,reason] of [['echo','pair'],['nonzero','pair'],['huge','response'],['unsupported','tools']]) {
    assert.deepEqual(request(pair,{MODE}),{ok:false,reason})
  }
})

function invoke(exe, env, body) {
  return new Promise((resolve,reject) => {
    const child = spawn(exe,['wireless'],{env,timeout:22000})
    let result = '', err = ''
    child.stdout.on('data',data=>{result += data})
    child.stderr.on('data',data=>{err += data})
    child.on('error',reject)
    child.on('close',code=>{
      try {
        assert.equal(code,0)
        assert.ok(!result.includes(pair.code) && !err, 'unexpected diagnostic')
        resolve(JSON.parse(result))
      } catch (e) { reject(e) }
    })
    child.stdin.end(JSON.stringify(body))
  })
}

test('wireless serializes requests and times out a stalled client', {skip:!process.env.BS_WIRELESS_SLOW}, async t => {
  const {request,exe,env,called} = worker(t)
  const job = invoke(exe,{...env,MODE:'timeout'},pair)
  for (let i=0;i<100 && !fs.existsSync(called);i++) await new Promise(done=>setTimeout(done,50))
  assert.equal(request(connect).reason,'busy')
  assert.equal((await job).reason,'timeout')
  assert.equal(request(connect).ok,true)
})

// Optional real client, private Unix socket, deterministic ADB server replies.
// Only the test server sees the synthetic code. Never use the user's ADB daemon.
test('real ADB client pairs, connects and disconnects with an isolated server',
  {skip:!process.env.BS_TEST_ADB}, async t => {
    const {exe,dir,env} = worker(t)
    env.BS_ADB = process.env.BS_TEST_ADB
    assert.ok(path.isAbsolute(env.BS_ADB) && fs.existsSync(env.BS_ADB))
    const version = spawnSync(env.BS_ADB,['version'],{env,encoding:'utf8'}).stdout.match(/version 1\.0\.(\d+)/)
    assert.ok(version)
    const sock = path.join(dir,'adb.sock')
    env.ADB_SERVER_SOCKET = 'localfilesystem:'+sock
    const replies = [
      ['host:pair:'+pair.code+':'+address,'Successfully paired to '+address+' [guid=adb-phone]'],
      ['host:connect:'+address,'connected to '+address],
      ['host:disconnect:'+address,'disconnected '+address],
      ['host:pair:'+pair.code+':'+address,'Failed: Wrong password or connection was dropped']
    ]
    let valid = true
    const server = net.createServer(socket=>{
      let data = ''
      socket.on('data',chunk=>{
        data += chunk
        if (data.length < 4 || data.length < 4 + parseInt(data.slice(0,4),16)) return
        const command = data.slice(4)
        let answer = Number(version[1]).toString(16).padStart(4,'0')
        if (command !== 'host:version') {
          const next = replies.shift()
          if (command !== next?.[0]) { valid = false; socket.destroy(); return }
          answer = next[1]
        }
        socket.end('OKAY'+answer.length.toString(16).padStart(4,'0')+answer)
      })
    })
    await new Promise((resolve,reject)=>server.once('error',reject).listen(sock,resolve))
    t.after(()=>server.close())
    for (const body of [pair,connect,disconnect]) assert.deepEqual(await invoke(exe,env,body),{ok:true})
    assert.deepEqual(await invoke(exe,env,pair),{ok:false,reason:'pair'})
    assert.ok(valid && !replies.length)
  })

browserSuite('Wireless debugging', check=>{
  async function dialog(page) {
    await page.route('**/wireless.js',route=>route.fulfill({contentType:'text/javascript',
      path:path.join(app,'web/wireless.js')}))
    for (const sheet of ['studio.css','wireless.css']) await page.addStyleTag({path:path.join(app,'web',sheet)})
    await page.evaluate(async ()=>{
      const {createWireless} = await import('/wireless.js')
      window.calls = []
      window.refreshes = 0
      window.wireless = createWireless({
        api(op,fields) {
          const {code,...rest} = fields
          calls.push([op,rest,code === '012345'])
          return new Promise((resolve,reject)=>{window.finish = resolve; window.fail = reject})
        },
        refreshDevices() { window.refreshes++ }
      })
      wireless.open('@studio')
    })
    await page.getByRole('button',{name:'Pair',exact:true}).click()
    return {
      addressInput:page.getByLabel(/IP address and port/), code:page.locator('input[type=password]'),
      trust:page.getByRole('checkbox'), status:page.getByRole('status'),
      button:name=>page.getByRole('button',{name,exact:true})
    }
  }

  check('requires fresh trust, separates ports and refreshes inventory for each success',async page=>{
    const {addressInput,code,trust,status,button} = await dialog(page)
    assert.equal(await code.getAttribute('autocomplete'),'off')
    await addressInput.fill('10.1.2.3:65536')
    await button('Pair device').click()
    assert.match(await status.textContent(),/private IPv4/)
    await addressInput.fill(address)
    await code.fill('12345')
    await button('Pair device').click()
    assert.match(await status.textContent(),/six digits/)
    await trust.check()
    await code.fill(pair.code)
    assert.equal(await trust.isChecked(),false)
    await button('Pair device').click()
    assert.match(await status.textContent(),/Confirm/)
    assert.equal(await page.evaluate(()=>calls.length),0)
    await trust.check()
    await button('Pair device').click()
    assert.equal(await code.inputValue(),'')
    assert.equal(await button('Pair device').isDisabled(),true)
    await page.evaluate(()=>{ document.querySelector('form').requestSubmit(); finish({ok:true}) })
    assert.equal(await trust.isChecked(),false)
    assert.equal(await addressInput.inputValue(),'')
    assert.match(await status.textContent(),/Paired/)
    await addressInput.fill(address)
    await trust.check()
    await button('Connect device').click()
    assert.match(await status.textContent(),/connection port/)
    const endpoint = '192.168.1.23:39182'
    await addressInput.fill(endpoint)
    await trust.check()
    await button('Connect device').click()
    await page.evaluate(()=>finish({ok:true}))
    await button('Disconnect').click()
    assert.equal(await addressInput.inputValue(),endpoint)
    await trust.check()
    await button('Disconnect device').click()
    await page.evaluate(()=>finish({ok:true}))
    assert.match(await status.textContent(),/Disconnected/)
    assert.equal(await page.evaluate(()=>refreshes),3)
    assert.deepEqual(await page.evaluate(()=>calls),[
      ['wireless',{...connect,action:'pair'},true],
      ['wireless',{...connect,endpoint},false],
      ['wireless',{...disconnect,endpoint},false]
    ])
  })

  check('clears secrets on mode changes and close, ignores stale replies and hides unsafe errors',async page=>{
    await page.setViewportSize({width:320,height:580})
    const {addressInput,code,trust,status,button} = await dialog(page)
    assert.equal(await page.locator('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth),true)
    await code.fill(pair.code)
    await button('Connect').click()
    assert.equal(await code.inputValue(),'')
    await button('Pair').click()
    for (const outcome of ['pair','throw','late']) {
      await addressInput.fill(address)
      await code.fill(pair.code)
      await trust.check()
      await button('Pair device').click()
      if (outcome === 'pair') {
        await page.evaluate(()=>finish({ok:false,reason:'pair'}))
        assert.match(await status.textContent(),/fresh pairing/)
      } else if (outcome === 'throw') {
        await page.evaluate(()=>fail(new Error('012345')))
        assert.match(await status.textContent(),/Request failed/)
      } else {
        await page.keyboard.press('Escape')
        assert.equal(await page.locator('dialog').count(),0)
        await page.evaluate(serial=>{wireless.open(serial); finish({ok:true})},address)
        assert.equal(await addressInput.inputValue(),address)
        assert.equal(await status.textContent(),'')
      }
      assert.equal(await code.inputValue(),'')
      assert.equal(await trust.isChecked(),false)
    }
    assert.equal(await page.evaluate(()=>refreshes),0)
    assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0)
    await page.evaluate(()=>wireless.close())
    assert.equal(await page.locator('dialog').count(),0)
  })
})
