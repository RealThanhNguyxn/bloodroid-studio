// No phone, SDK, network, or configured ADB server needed.
const {test} = require('node:test')
const assert = require('node:assert/strict')
const {spawnSync, spawn} = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const net = require('node:net')
const {once} = require('node:events')
const {setTimeout: delay} = require('node:timers/promises')

const bin = process.env.BS_BIN || path.resolve(__dirname, '../build')
const device = path.join(bin, 'device')
const image = Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'), Buffer.from(Array.from({length:256}, (_, i) => i))])

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'device test '))
  const join = name => path.join(root, name)
  const env = {
    BS_BIN:bin, BS_SESSION:root, BS_DATA:root, HOME:root, PATH:root, BS_PROJECT:root,
    BS_ADB:join('adb'), BS_EMULATOR:join('emulator'), RECORD:join('events'),
    PHONES:'phone device model:Pixel_6\nother device model:Pixel_6', IMAGE:image.toString('base64')
  }
  const apk = join('Test ü.apk')
  fs.writeFileSync(apk, '')
  fs.writeFileSync(join('artifact.json'), JSON.stringify({ok:true, apk, package:'org.example', activity:'.MainActivity'}))
  const executable = (name, code) => fs.writeFileSync(join(name), '#!'+process.execPath+'\n'+code, {mode:0o700})
  executable('emulator', "if (process.argv[2]==='-list-avds') console.log('Phone_API_35\\n-invalid\\nINFO | skip this'); else process.exit(2)")
  executable('adb', `
    const env = process.env, args = process.argv.slice(2)
    require('node:fs').appendFileSync(env.RECORD, JSON.stringify({args, socket:env.ADB_SERVER_SOCKET, cwd:process.cwd()})+'\\n')
    if (args.join(' ')==='devices -l') {
      if (env.FAIL) { console.error(env.FAIL); process.exit(1) }
      console.error('* daemon started successfully')
      console.log('List of devices attached\\r\\n'+env.PHONES)
      process.exitCode=0
    } else {
      if (args[0]!=='-s') process.exit(2)
      const cmd=args.slice(2).join(' ')
      if (cmd==='exec-out screencap -p') process.stdout.write(Buffer.from(env.IMAGE,'base64'))
      else if (!cmd.startsWith('shell input ')) process.exit(3)
    }
  `)
  function call(op, req={}) {
    const r = spawnSync(device, [op], {env, input:JSON.stringify(req), timeout:12000, encoding:'utf8', maxBuffer:32*1024*1024})
    assert.ifError(r.error)
    assert.equal(r.status,0, r.stderr || r.signal)
    return JSON.parse(r.stdout)
  }
  const events = () => fs.existsSync(env.RECORD) ? fs.readFileSync(env.RECORD,'utf8').trim().split('\n').map(JSON.parse) : []
  const actions = () => events().filter(e=>e.args[0]!=='devices').map(e=>e.args)
  t.after(()=>fs.rmSync(root, {recursive:true,force:true}))
  return {join, env, call, events, actions, apk, executable}
}

test('inventory preserves physical states, errors and separate emulator discovery', t=>{
  const {call, env} = fixture(t)
  env.PHONES='ph\tdevice product:test model:Pixel_λ\nabc unauthorized\n192.0.2.1:5555 offline\n???? no permissions (udev)'
  const inv=call('devices')
  assert.deepEqual(inv.devices,[
    {serial:'ph',state:'device',model:'Pixel_λ'},
    {serial:'abc',state:'unauthorized',model:''},
    {serial:'192.0.2.1:5555',state:'offline',model:''},
    {serial:'????',state:'no permissions',model:''}
  ])
  assert.equal(inv.adbPath, env.BS_ADB)
  assert.deepEqual(inv.errors,[])
  assert.deepEqual(inv.avds,['Phone_API_35'])
  env.PHONES=''
  assert.deepEqual(call('devices').devices,[])
  env.FAIL='daemon failed'
  assert.match(call('devices').adbError,/daemon failed/)
  fs.unlinkSync(env.BS_ADB)
  const missing=call('devices')
  assert.equal(missing.adbPath,null)
  assert.match(missing.adbError,/Install Platform Tools/)
})

test('binary PNG captures and bounded input always use one selected serial', t=>{
  const {call, env, actions} = fixture(t)
  const screen = (action, fields={})=>call('screen',{serial:'phone',action,...fields})
  for (const size of [8,9,10,image.length]) {
    env.IMAGE=image.subarray(0,size).toString('base64')
    assert.equal(screen('capture').image,env.IMAGE)
  }
  env.IMAGE='YWJj'
  assert.match(screen('capture').error,/screenshot/)
  assert.deepEqual(screen('tap',{x:0,y:32767}),{})
  assert.deepEqual(screen('back'),{})
  assert.deepEqual(actions().slice(-2),[
    ['-s','phone','shell','input','tap','0','32767'],
    ['-s','phone','shell','input','keyevent','KEYCODE_BACK']
  ])
  const count=actions().length
  for (const x of [-1,32768,true,'9','9; exit',1.5,null]) assert.ok(screen('tap',{x,y:3}).error)
  for (const serial of ['',false,'ph;one','phone\n','--help','missing','@studio']) assert.ok(screen('home',{serial}).error)
  for (const rows of ['phone offline','phone unauthorized','phone device\nphone device']) {
    env.PHONES=rows
    assert.ok(screen('wakeup').error)
  }
  assert.equal(actions().length,count)
})

test('the private guest requires its own socket and never falls back to a phone',async t=>{
  const {call, join, env, events} = fixture(t)
  const request={serial:'@studio',action:'capture'}
  assert.ok(call('screen',request).error)
  assert.equal(events().length,0)
  fs.mkdirSync(join('guest'))
  const sock = net.createServer()
  sock.listen(join('guest/guest-adb.sock'))
  await once(sock,'listening')
  t.after(()=>sock.close())
  env.PHONES='127.0.0.1:15555 device'
  assert.equal(call('screen',request).image,env.IMAGE)
  assert.equal(events()[1].args[1],'127.0.0.1:15555')
  for (const e of events()) {
    assert.equal(e.socket,'localfilesystem:./guest-adb.sock')
    assert.equal(e.cwd,fs.realpathSync(join('guest')))
  }
})
