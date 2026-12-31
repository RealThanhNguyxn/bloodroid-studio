// Run with stock Electron, as in electron-smoke.cjs, but load the production
// renderer, preload, IPC handlers and Blood workers. Only ADB is a fixture.
const {app, dialog, nativeImage} = require('electron')
const assert = require('node:assert/strict')
const {once} = require('node:events')
const fs = require('node:fs')
const path = require('node:path')
const {setTimeout:delay} = require('node:timers/promises')
const {app:root, fixture} = require('./session.cjs')
const {measure} = require('./mirror-desktop-metrics.cjs')

const shots = process.env.BS_SCREENSHOTS
let cleanup
const f = fixture({after(fn) { cleanup = fn }})
// This opt-in path creates only a disposable scaffold. It never edits the
// caller's BS_MIRROR_GUEST_PROJECT or deploys to a physical ADB serial.
const deployGuest = process.env.BS_TEST_GUEST_APPLY === '1'
const appId = 'org.example.studiocheck'
function createGuestProject() {
  const {execFileSync} = require('node:child_process')
  const result = JSON.parse(execFileSync(path.join(root,'build/builder'),['create'],{
    env:{...f.env,BS_APP:root},input:JSON.stringify({language:'java',name:'Orbit',root:f.project,package:appId})
  }))
  assert.ok(result.ok,result.error)
  return f.project
}
async function verifyDeployment() {
  const {execFileSync} = require('node:child_process')
  const adb = (...args) => execFileSync(process.env.BS_ADB || 'adb',['-s','127.0.0.1:15555','shell',...args],{
    cwd:path.join(process.env.XDG_DATA_HOME,'bloodroid-studio/guest'),
    env:{...process.env,ADB_SERVER_SOCKET:'localfilesystem:./guest-adb.sock'},
    timeout:30000,encoding:'utf8'
  }).trim()
  const pid = () => adb('pidof',appId)
  const installed = () => {
    const base = adb('pm','path',appId).match(/^package:(\/data\/app\/[\w./+=-]+\/base\.apk)$/)
    assert.ok(base,'missing guest APK')
    const hash = adb('sha256sum',base[1]).split(' ')[0]
    assert.match(hash,/^[0-9a-f]{64}$/)
    return hash
  }
  async function execute(action) {
    assert.equal(await js("document.querySelector('#device').value"),'@studio')
    const started = now()
    await click('[data-action='+action+']')
    if (action==='run') {
      await until('trust dialog',()=>js("document.querySelector('#dialog').open"))
      await click('#submit')
    }
    await until('deploy finished',()=>js("!document.body.classList.contains('busy') && !document.querySelector('#dialog').open"),540000)
    const log = await js("document.querySelector('#output').innerText")
    console.log(action, 'to completion ms', now()-started, log)
    assert.equal(await js("document.querySelector('#status').textContent"),action+' completed')
    return log
  }
  await execute('run')
  const original = installed(), first = pid()
  assert.match(first,/^\d+$/)
  assert.match(await execute('apply'),/Left the running app untouched/)
  assert.equal(pid(),first)
  const strings = 'app/src/main/res/values/strings.xml'
  const caption = f.read(strings)
  assert.match(caption,/One task at a time\./)
  const editStarted = now()
  f.write(strings,caption.replace('One task at a time.','Time to focus.'))
  assert.match(await execute('apply'),/Apply requires installation and app relaunch/)
  console.log('Edit to confirmed launch ms',now()-editStarted)
  // Android-x86 has no controlling tty. Keep the hierarchy on the guest.
  const ui = adb(`file=$(mktemp /data/local/tmp/studio-check-XXXXXX) || exit 1
    trap 'rm "$file"' EXIT
    uiautomator dump "$file" >/dev/null && grep -qF 'Time to focus.' "$file" && echo changed`)
  assert.equal(ui,'changed','Changed caption missing from Android UI')
  console.log('Edit to UI verification including hierarchy dump ms',now()-editStarted)
  assert.notEqual(installed(),original)
  assert.notEqual(pid(),first)
  await click('[data-tool=Profiler]')
  await until('live profiler',()=>js("document.querySelector('.prof-status')?.textContent.startsWith('Live')"),30000)
  await delay(6500)
  const metrics = await js("document.querySelector('#output').innerText")
  console.log('Guest profiler',metrics)
  assert.match(metrics,/MiB/)
  assert.match(metrics,/%/)
  await shot('guest-profiler')
  await click('[data-tool=Devices]')
}

const guest = deployGuest ? createGuestProject() : process.env.BS_MIRROR_GUEST_PROJECT
app.setPath('userData', f.dir)
app.getAppPath = () => root
if (!guest) {
  f.write('app/src/main/java/MainActivity.java', 'class MainActivity {}\n')
  const adb = f.write('platform-tools/adb', fs.readFileSync(path.join(__dirname,'mirror-desktop-adb.cjs')), f.env.BS_DATA)
  fs.chmodSync(adb, 0o700)
  Object.assign(process.env, {HOME:f.env.HOME, XDG_DATA_HOME:f.env.XDG_DATA_HOME, MIRROR_FIXTURE:f.dir})
  fs.writeFileSync(f.dir + '/events', '')
} else {
  assert.ok(path.isAbsolute(guest) && fs.statSync(guest).isDirectory())
}
process.argv.push('--project', guest || f.project)
dialog.showErrorBox = (title, message) => console.error(title, message)

const now = () => Number(process.hrtime.bigint()) / 1e6
const events = () => fs.readFileSync(f.dir + '/events','utf8').split('\n').slice(0,-1).map(JSON.parse)
async function until(label, check, timeout = 12000) {
  const end = now() + timeout
  do {
    const result = await check()
    if (result) return result
    await delay(40)
  } while (now() < end)
  throw Error('Timed out waiting for ' + label)
}

let web, passed = false
const js = code => web.executeJavaScript(code, true)
const click = selector => js('document.querySelector(' + JSON.stringify(selector) + ').click()')
async function shot(name) {
  if (shots) fs.writeFileSync(path.join(shots,name+'.png'), (await web.capturePage()).toPNG())
}
async function select(serial) {
  await until('device ' + serial, () => js(`Array.from(document.querySelector('#device').options).some(o=>o.value==='${serial}')`))
  await js(`{const d=document.querySelector('#device'); d.value='${serial}'; d.dispatchEvent(new Event('change'))}`)
}
async function view() {
  await js(`Array.from(document.querySelectorAll('#output button')).find(b=>b.textContent==='View screen').click()`)
  await until('mirror mode', () => js(`['Live','Snapshots','Unavailable'].includes(document.querySelector('#mirrorMode')?.textContent)`))
  const mode = await js(`document.querySelector('#mirrorMode').textContent`)
  const selector = mode === 'Live' ? '#mirrorVideo' : '#capture'
  assert.notEqual(mode,'Unavailable')
  await until('visible screen', () => js(`document.querySelector('${selector}').offsetWidth`))
  return mode
}
async function rect() {
  return js(`document.querySelector('#screen .frame :is(canvas,img):not([hidden])').getBoundingClientRect().toJSON()`)
}
function point(r,x,y) {
  return {x:Math.round(r.left+r.width*x),y:Math.round(r.top+r.height*y)}
}
async function gesture(start, end = start) {
  const event = (type,p) => web.sendInputEvent({type,...p,button:'left',clickCount:1})
  event('mouseDown',start)
  if (end !== start) {
    await delay(80)
    event('mouseMove',end)
  }
  event('mouseUp',end)
}

async function guestScreen() {
  await select('@studio')
  if (deployGuest) await verifyDeployment()
  const mode = await view()
  await click('[data-tool=Devices]')
  await delay(800)
  console.log('Studio guest mode:',mode,await rect())
  await shot('guest-before')
  const tap = process.env.BS_MIRROR_GUEST_TAP
  if (tap) {
    const xy = tap.split(',').map(Number)
    assert.ok(xy.length === 2 && xy.every(n => n > 0 && n < 1))
    await gesture(point(await rect(),...xy))
    await delay(3500)
    await shot('guest-after')
  }
  await click('#closeScreen')
}

async function run(win) {
  web = win.webContents
  await Promise.all([once(win,'show'), once(web,'did-finish-load')])
  assert.equal(web.getURL(), 'app://studio/index.html')
  assert.deepEqual(await js('[typeof require,typeof process,typeof bloodroid.mirrorRead]'), ['undefined','undefined','function'])
  await until('opened project', () => js("!!document.querySelector('#projectName').textContent && !document.body.classList.contains('starting')"))
  await click('[data-tool=Devices]')
  if (guest) await guestScreen()
  else await fixtureScreen()
  passed = true
  win.close()
}

async function fail(error) {
  console.error(error)
  if (web && !web.isDestroyed()) {
    console.error(await js(`[document.querySelector('#toast')?.textContent,document.querySelector('#screen')?.innerText,document.querySelector('#mirrorMode')?.title]`).catch(()=>[]))
    await shot('mirror-failure').catch(()=>{})
  }
  if (!guest) console.error(events().filter(e=>e.args).slice(-10))
  app.quit()
}
app.once('browser-window-created', (_event,win) => run(win).catch(fail))
app.on('quit', () => {
  if (passed && !guest) passed = stopped(recorder("video").pid)
  cleanup()
  if (!passed) return process.exit(1)
  console.log('Desktop mirror checks passed')
})
setTimeout(() => fail(Error('Mirror desktop timeout')), deployGuest ? 1800000 : 75000)

async function fixtureScreen() {
  const size = {width:144,height:256}
  const pixels = Buffer.alloc(size.width*size.height*4)
  for (let y = 0; y < size.height; y++) {
    const color = y%64 < 32 ? [170,220,98,255] : [112,70,45,255]
    pixels.fill(Buffer.from(color), y*size.width*4, (y+1)*size.width*4)
  }
  const still = nativeImage.createFromBitmap(pixels,size)
  fs.writeFileSync(f.dir + '/still.png', still.toPNG())
  await select('video')
  const opened = now()
  assert.equal(await view(),'Live')
  const video = recorder('video')
  assert.deepEqual(await js("[document.querySelector('#mirrorVideo').width,document.querySelector('#mirrorVideo').height]"),[720,1280])
  const box = await rect()
  const first = await until('first visible marker', () => readId(box,true))
  console.log('View screen to first observed fixture ID',first,'ms',now()-opened)
  await sampleFrames(box, video.pid)
  await shot('mirror-video')
  await until('last source frame', () => events().some(e => e.id === 96))
  await delay(10500)
  assert.equal(await js("document.querySelector('#mirrorMode').textContent"), 'Live')
  assert.equal(recorder('video').pid,video.pid)
  assert.ok(await readId(box) >= 90, 'last picture is stale')
  await touch(box,'video')

  await select('snapshots')
  await until('old stream stopped', () => stopped(video.pid))
  assert.equal(await js("document.querySelector('#screen').hidden"), true)
  assert.equal(await view(),'Snapshots')
  await until('second fallback capture', () => events().filter(e => e.args?.[3] === 'screencap').length >= 2)
  assert.equal(await js("document.querySelector('#capture').naturalWidth"),144)
  await shot('mirror-snapshots')
  await touch(await rect(),'snapshots')
  // Hold an old PNG response across a device change, then let it complete.
  fs.writeFileSync(f.dir + '/hold','')
  await until('pending snapshot', () => events().some(e => e.pending))
  await select('video')
  assert.equal(await view(),'Live')
  const replacement = recorder('video')
  fs.unlinkSync(f.dir + '/hold')
  await until('delayed response', () => events().some(e => e.released))
  await delay(400)
  assert.equal(await js("document.querySelector('#capture').getAttribute('src')"),null)
  assert.equal(await js("document.querySelector('#mirrorMode').textContent"),'Live')
  await click('#closeScreen')
  await until('panel stream stopped', () => stopped(replacement.pid))
  const count = events().length
  await delay(1200)
  assert.equal(events().slice(count).filter(e => e.args?.[3] === 'screencap').length,0)
  await pressure()
  // Leave the final stream playing through the production window close.
  await select('video')
  assert.equal(await view(),'Live')
}

function recorder(serial) {
  return events().findLast(e => e.args?.[1] === serial && e.args[3] === 'screenrecord')
}
function stopped(pid) {
  try { process.kill(pid,0); return false }
  catch (error) { return error.code === 'ESRCH' }
}

// Sample a scan line of the composited window, not decoder callbacks or
// draw requests. The measurement includes readback and observer overhead.
async function readId(box, starting = false) {
  const image = await web.capturePage({x:Math.round(box.left),y:Math.round(box.top+box.height/2),
    width:Math.round(box.width),height:1})
  const pixels = image.toBitmap()
  const bright = i => pixels[4*Math.floor((i+.5)*image.getSize().width/9)+1] > 128
  if (starting && (!bright(0) || !bright(8))) return 0
  assert.ok(bright(0) && bright(8), 'missing frame markers')
  let id = 0
  for (let i = 0; i < 7; i++) if (bright(i+1)) id |= 1<<i
  assert.ok(id > 0 && id <= 96, 'unexpected frame ID ' + id)
  return id
}

async function sampleFrames(box,pid) {
  const mirror = []
  await delay(50)
  const hz = process.env.BS_MIRROR_HZ === '60' ? 60 : 30
  const start = now()+150, end = start+60000/hz
  while (now() < end+500) {
    const id = await readId(box)
    mirror.push([id,now()])
    await delay(1)
  }
  const source = events().filter(e => e.pid === pid && e.id).map(e => [e.id,e.ms])
  const trace = {source,mirror,start,end}
  const result = measure(trace)
  console.log('Synthetic ADB write to Electron readback',result)
  if (shots) fs.writeFileSync(path.join(shots,'fixture-trace.json'),JSON.stringify(trace))
  assert.ok(result.matched >= 3, 'no sustained video')
}

async function touch(box, serial) {
  const start = point(box,.27,.69), end = point(box,.75,.15)
  const scale = serial === 'video' ? 10 : 1
  const expected = p => [Math.floor((p.x-box.left)*144*scale/box.width),Math.floor((p.y-box.top)*256*scale/box.height)]
  const inputs = () => events().filter(e => e.args?.[3] === 'input').map(e => e.args)
  const n = inputs().length
  const sent = now()
  await gesture(start)
  while (inputs().length <= n) {
    assert.ok(now()-sent < 12000,'Missing tap')
    await delay(2)
  }
  assert.deepEqual(inputs()[n], ['-s',serial,'shell','input','tap',...expected(start).map(String)])
  if (serial === 'video') {
    const received = events().filter(e=>e.args?.[3]==='input')[n].ms
    console.log('Synthetic tap to ADB fixture entry ms',received-sent)
    while ((await readId(box)) >= 25) {
      assert.ok(now()-sent < 12000,'No response to tap')
      await delay(1)
    }
    console.log('Synthetic tap to observed fixture response ms',now()-sent)
  }
  await gesture(start,end)
  await until('swipe', () => inputs().length > n+1)
  const swipe = inputs()[n+1]
  assert.deepEqual(swipe.slice(0,-1), ['-s',serial,'shell','input','swipe',...expected(start).map(String),...expected(end).map(String)])
  assert.ok(+swipe.at(-1) >= 1 && +swipe.at(-1) <= 5000)
}

async function pressure() {
  // Deliberately pull just one access unit from the real preload.
  const id = await js(`(async () => {
    const {key} = await bloodroid.request('info')
    const id = await bloodroid.mirrorStart({key,serial:'pressure'})
    const first = await bloodroid.mirrorRead(id)
    if (!first.key || !first.data.length) throw Error('Missing keyframe')
    return id
  })()`)
  const pid = recorder('pressure').pid
  const progress = () => events().findLast(e => e.pid === pid && e.written)?.written
  await until('producer writes', progress)
  await delay(600)
  const bytes = progress()
  await delay(500)
  assert.ok(!stopped(pid) && bytes < 8*1024*1024, 'burst producer did not block')
  assert.equal(progress(),bytes)
  await until('stalled consumer teardown', () => stopped(pid))
  await assert.rejects(js(`bloodroid.mirrorRead(${id})`))
}

require(path.join(root,'electron/main.cjs'))
