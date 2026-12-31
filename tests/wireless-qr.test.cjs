// QR pairing with a scripted ADB. Nothing here listens on or probes the network.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {spawnSync} = require('node:child_process')
const {app, fixture} = require('./session.cjs')
const {browserSuite} = require('./browser.cjs')

const service = 'studio-ABCDEFGH23', secret = 'JKLMNPQRST45', guid = 'adb-ZF6526-AbCdEf'
const address = '192.168.1.23:39181', serial = guid + '._adb-tls-connect._tcp'
const qr = {action:'qr', service, secret, trust:true}, scan = {...qr, action:'scan'}
const row = (name, type = '_adb-tls-pairing._tcp', at = address) => [name,type,at].join('\t')
const heading = 'List of discovered mdns services'

function worker(t) {
  const {env, tools, write, dir} = fixture(t)
  const log = path.join(dir,'calls')
  env.LOG = log
  env.BS_ADB = write('adb', '#!' + process.execPath + '\n' + `
    const fs = require('node:fs'), args = process.argv.slice(2), e = process.env
    if (JSON.stringify([args,e]).includes('${secret}')) process.exit(9)
    fs.appendFileSync(e.LOG, args.join(' ')+'\\n')
    const input = fs.readFileSync(0,'utf8')
    const reply = {'mdns check':e.CHECK || 'mdns daemon version [Openscreen discovery 0.0.0]',
      'mdns services':['${heading}',e.SERVICES].join('\\n'),
      devices:'List of devices attached\\n'+(fs.readFileSync(e.LOG,'utf8').split('devices').length > 2 ? e.DEVICES : '${serial}\\toffline')}
    if (args[0] === 'pair') {
      if (args.length !== 2 || input !== '${secret}\\n' || !fs.fstatSync(0).isFIFO()) process.exit(10)
      console.log(e.PAIR || 'Enter pairing code: Successfully paired to '+args[1]+' [guid=${guid}]')
    } else if (input || !reply[args.join(' ')]) process.exit(11)
    else console.log(reply[args.join(' ')])
    if (e.FAIL === args.join(' ')) process.exitCode = 1
  `, tools)
  fs.chmodSync(env.BS_ADB,0o700)
  env.DEVICES = serial + '\tdevice'
  return (body, extra = {}) => {
    fs.rmSync(log,{force:true})
    const r = spawnSync(path.join(env.BS_BIN,'device'),['wireless'],{env:{...env,...extra},cwd:dir,encoding:'utf8',
      input:typeof body === 'string' ? body : JSON.stringify(body),timeout:22000})
    assert.ifError(r.error)
    assert.equal(r.status,0)
    assert.ok(!(r.stdout + r.stderr).includes(secret),'secret leaked in output')
    return {...JSON.parse(r.stdout), calls:fs.existsSync(log) ? fs.readFileSync(log,'utf8').trim().split('\n') : []}
  }
}

// Read the symbol independently: format bits, data path, checksum, then text.
function decode(rows) {
  assert.ok(rows.length === 29 && rows.every(r => /^[01]{29}$/.test(r)))
  const at = (x,y) => Number(rows[y][x])
  const level = [0,1,2,3,4,5,7].map(x => at(x,8)).join('') + [8,7,5,4,3,2,1,0].map(y => at(8,y)).join('')
  assert.equal(level,'111011111000100')
  assert.equal([28,27,26,25,24,23,22].map(y => at(8,y)).join('') + [21,22,23,24,25,26,27,28].map(x => at(x,8)).join(''),level)
  const fixed = (x,y) => (x < 9 && y < 9) || (x > 20 && y < 9) || (x < 9 && y > 20) || x === 6 || y === 6 ||
    (Math.abs(x-22) < 3 && Math.abs(y-22) < 3)
  let bits = '', up = true
  for (let right = 28; right > 0; right -= 2, up = !up) {
    if (right === 6) right--
    for (let i = 0; i < 29; i++) for (const x of [right,right-1]) {
      const y = up ? 28-i : i
      if (!fixed(x,y)) bits += at(x,y) ^ ((x+y) % 2 === 0)
    }
  }
  assert.equal(bits.length,567)
  const bytes = bits.slice(0,560).match(/.{8}/g).map(b => parseInt(b,2))
  const multiply = (a,b) => { let r = 0; for (; b; b >>= 1, a = a & 128 ? a*2 ^ 285 : a*2) if (b & 1) r ^= a; return r }
  for (let i = 0, root = 1; i < 15; i++, root = multiply(root,2)) {
    assert.equal(bytes.reduce((sum,byte) => multiply(sum,root) ^ byte, 0),0,'checksum '+i)
  }
  assert.equal(bits.slice(0,4),'0100')
  const length = parseInt(bits.slice(4,12),2)
  return Buffer.from(bits.slice(12,12+length*8).match(/.{8}/g).map(b => parseInt(b,2))).toString()
}

test('QR code holds the pairing text and needs working discovery', t => {
  const request = worker(t)
  const shown = request(qr)
  assert.equal(shown.ok,true)
  assert.deepEqual(shown.calls,['mdns check'])
  assert.equal(decode(shown.rows),`WIFI:T:ADB;S:${service};P:${secret};;`)
  const other = {...qr, service:'studio-zzzzzzzzzz', secret:'000000000000'}
  assert.equal(decode(request(other).rows),'WIFI:T:ADB;S:studio-zzzzzzzzzz;P:000000000000;;')
  for (const extra of [{CHECK:'ERROR: mdns discovery disabled'},{FAIL:'mdns check'}]) {
    assert.equal(request(qr,extra).reason,'discovery')
  }
})

test('QR requests reject malformed or mixed fields before invoking ADB', t => {
  const request = worker(t)
  const bad = [
    {...scan,trust:false}, {...qr,trust:undefined}, {...scan,endpoint:address}, {...scan,code:'012345'},
    ...[undefined,null,7,'','ABCDEFGHIJ','studio-','studio-ABCDEFGH2','studio-ABCDEFGH234','studio-ABCDEFG;:2',
      'other--ABCDEFGH23','studio-ABCDEFGH2\n'].map(service => ({...scan,service})),
    ...[undefined,null,123456789012,'','JKLMNPQRST4','JKLMNPQRST456','JKLMNPQRST;;','JKLMNPQRST4\n'].map(secret => ({...qr,secret})),
    ...['pair','connect','disconnect'].map(action => ({action,endpoint:address,trust:true,service,
      ...(action === 'pair' ? {code:'012345'} : {})})),
    {action:'connect',endpoint:address,trust:true,secret}
  ]
  for (const body of bad) {
    const result = request(body)
    assert.ok(result.error, JSON.stringify(body))
    assert.deepEqual(result.calls,[])
  }
  for (const body of [qr,scan]) {
    const result = request(body,{ADB_SERVER_SOCKET:'tcp:example.org:5037'})
    assert.equal(result.reason,'environment')
    assert.deepEqual(result.calls,[])
  }
})

test('scan pairs only with the phone that advertises this code', t => {
  const request = worker(t)
  const others = [row('adb-OTHER-phone'),row(service+'x'),row(service,'_adb-tls-connect._tcp'),row(service,'_adb._tcp'),
    'Living room TV\t_adb-tls-pairing._tcp\t192.168.1.9:4000','',service]
  const waiting = request(scan,{SERVICES:others.join('\n')})
  assert.equal(waiting.reason,'waiting')
  assert.deepEqual(waiting.calls,['mdns services'])
  for (const type of ['_adb-tls-pairing._tcp','_adb-tls-pairing._tcp.']) {
    const paired = request(scan,{SERVICES:[...others,row(service,type)].join('\n')})
    assert.equal(paired.ok,true,JSON.stringify(paired))
    assert.equal(paired.serial,serial)
    // Offline at first. ADB makes the connection, so Studio never adds another.
    assert.deepEqual(paired.calls,['mdns services','pair '+address,'devices','devices'])
  }
})

test('scan reports unsafe addresses, failed pairing and a missing connection', t => {
  const request = worker(t)
  for (const at of ['8.8.8.8:4000','127.0.0.1:4000','0.0.0.0:4000','192.168.1.2:0','[fe80::1]:4000','-s','10.0.0.1:1;id']) {
    const result = request(scan,{SERVICES:row(service,undefined,at)})
    assert.equal(result.reason,'address',at)
    assert.deepEqual(result.calls,['mdns services'])
  }
  const SERVICES = row(service)
  for (const PAIR of ['Failed: Wrong password or connection was dropped.',`Successfully paired to ${address}1 [guid=${guid}]`]) {
    const result = request(scan,{SERVICES,PAIR})
    assert.equal(result.reason,'scan')
    assert.equal(result.calls.length,2)
  }
  assert.equal(request(scan,{SERVICES,FAIL:'mdns services'}).reason,'response')
  const lost = request(scan,{SERVICES,FAIL:'devices'})
  assert.deepEqual([lost.ok,lost.serial],[true,''])
  const unnamed = request(scan,{SERVICES,PAIR:'Successfully paired to '+address})
  assert.deepEqual([unnamed.ok,unnamed.serial],[true,''])
})

browserSuite('Wireless QR pairing', check => {
  async function dialog(page) {
    await page.route('**/wireless.js',route => route.fulfill({contentType:'text/javascript',path:path.join(app,'web/wireless.js')}))
    for (const sheet of ['studio.css','wireless.css']) await page.addStyleTag({path:path.join(app,'web',sheet)})
    await page.clock.install()
    await page.evaluate(async () => {
      const {createWireless} = await import('/wireless.js')
      Object.assign(window,{calls:[],refreshes:0,reply:{ok:false,reason:'waiting'},
        shown:{ok:true,rows:Array(29).fill('10'.repeat(14)+'1')}})
      window.wireless = createWireless({
        async api(op,fields) {
          calls.push(fields)
          if (fields.action === 'qr') return shown
          if (window.hold) await new Promise(done => { window.release = done })
          return reply
        },
        refreshDevices() { refreshes++ }
      })
      wireless.open()
    })
    const button = name => page.getByRole('button',{name,exact:true})
    return {button, trust:page.getByRole('checkbox'), status:page.getByRole('status'), code:page.getByRole('img',{name:'Pairing QR code'}),
      scans:() => page.evaluate(() => calls.filter(c => c.action === 'scan').length)}
  }

  check('needs trust, shows a fresh code each time and connects once',async page => {
    const {button,trust,status,code,scans} = await dialog(page)
    assert.equal(await button('Scan QR').getAttribute('aria-pressed'),'true')
    assert.equal(await page.getByLabel(/IP address/).isVisible(),false)
    await button('Show QR code').click()
    assert.match(await status.textContent(),/Confirm/)
    assert.equal(await page.evaluate(() => calls.length),0)
    await trust.check()
    await button('Show QR code').click()
    await code.waitFor()
    assert.match(await status.textContent(),/Waiting/)
    await page.clock.runFor(2500)
    assert.equal(await scans(),2)
    await button('New QR code').click()
    await page.waitForFunction(() => calls.filter(c => c.action === 'qr').length === 2)
    await code.waitFor()
    await page.evaluate(() => { reply = {ok:true,serial:'adb-phone._adb-tls-connect._tcp'} })
    await page.clock.runFor(1100)
    await page.waitForFunction(() => refreshes === 1)
    assert.match(await status.textContent(),/Connected/)
    assert.equal(await code.count(),0)
    const calls = await page.evaluate(() => window.calls)
    const [first,second] = calls.filter(c => c.action === 'qr')
    assert.match(first.service,/^studio-[A-Z2-9]{10}$/)
    assert.match(first.secret,/^[A-Z2-9]{12}$/)
    assert.ok(first.service !== second.service && first.secret !== second.secret)
    assert.deepEqual(calls.at(-1),{...second,action:'scan'})
    await page.clock.runFor(5000)
    assert.equal(await page.evaluate(() => window.calls.length),calls.length)
    assert.equal(await page.evaluate(() => localStorage.length+sessionStorage.length),0)
  })

  check('waits while the window is hidden and still expires',async page => {
    const {button,trust,status,code,scans} = await dialog(page)
    const hide = value => page.evaluate(value => Object.defineProperty(document,'hidden',{configurable:true,value}),value)
    await trust.check()
    await button('Show QR code').click()
    await code.waitFor()
    await hide(true)
    for (let i = 0; i < 5; i++) await page.clock.runFor(1000)
    assert.equal(await scans(),0)
    assert.equal(await code.count(),1)
    await hide(false)
    await page.clock.runFor(1100)
    assert.equal(await scans(),1)
    await hide(true)
    for (let i = 0; i < 125 && await code.count(); i++) await page.clock.runFor(1000)
    assert.match(await status.textContent(),/expired/)
    assert.equal(await scans(),1)
  })

  check('stops looking when trust, mode or dialog changes and when the code expires',async page => {
    await page.setViewportSize({width:320,height:580})
    const {button,trust,status,code,scans} = await dialog(page)
    async function show() {
      if (!await trust.isChecked()) await trust.check()
      await page.getByRole('button',{name:/QR code$/}).click()
      await code.waitFor()
    }
    await show()
    assert.equal(await page.locator('dialog').evaluate(el => el.scrollWidth <= el.clientWidth),true)
    await trust.uncheck()
    assert.equal(await code.count(),0)
    assert.equal(await button('Show QR code').isVisible(),true)
    await show()
    await button('Pair').click()
    assert.equal(await code.count(),0)
    assert.equal(await page.getByLabel(/IP address/).isVisible(),true)
    await page.clock.runFor(3000)
    assert.equal(await scans(),0)

    await button('Scan QR').click()
    await show()
    for (let i = 0; i < 125 && await code.count(); i++) await page.clock.runFor(1000)
    assert.match(await status.textContent(),/expired/)
    for (const [reason,text] of [['address',/private IPv4/],['scan',/new QR code/],['unknown',/Request failed/]]) {
      await page.evaluate(reason => { reply = {ok:false,reason} },reason)
      await show()
      await page.clock.runFor(1100)
      await page.waitForFunction(() => document.querySelector('[role=status]').dataset.kind === 'error')
      assert.match(await status.textContent(),text)
      assert.equal(await code.count(),0)
    }
    await page.evaluate(() => { shown = {ok:false,reason:'discovery'} })
    await page.getByRole('button',{name:/QR code$/}).click()
    await page.waitForFunction(() => /type the code/.test(document.querySelector('[role=status]').textContent))

    // Remember that until ADB can look for phones again.
    const reopen = async () => {
      await page.keyboard.press('Escape')
      await page.evaluate(() => wireless.open())
    }
    await reopen()
    assert.equal(await button('Pair').getAttribute('aria-pressed'),'true')
    await button('Scan QR').click()
    await page.evaluate(() => { shown = {ok:true,rows:Array(29).fill('1'.repeat(29))} })
    await show()
    await reopen()
    assert.equal(await button('Scan QR').getAttribute('aria-pressed'),'true')

    // The phone can finish pairing just as the dialog closes. Show it in Devices.
    await page.evaluate(() => { hold = true; reply = {ok:true,serial:''} })
    await show()
    await page.clock.runFor(1100)
    await page.waitForFunction(() => window.release)
    await page.keyboard.press('Escape')
    assert.equal(await page.locator('dialog').count(),0)
    assert.equal(await page.evaluate(() => refreshes),0)
    await page.evaluate(() => release())
    await page.waitForFunction(() => refreshes === 1)
  })
})
