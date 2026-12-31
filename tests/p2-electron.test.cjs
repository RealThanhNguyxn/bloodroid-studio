const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { startHost } = require('../electron/host.cjs')

const key = 'a'.repeat(32)
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'editor fixture-'))
  const router = path.join(root, 'build/router')
  fs.mkdirSync(path.dirname(router))
  fs.writeFileSync(router,"",{mode:0o755})
  t.after(() => fs.rmSync(root,{recursive:true,force:true}))
  return {root}
}

test('allow scoped router operations and cancel compiler jobs', async t => {
  const {root} = fixture(t)
  fs.writeFileSync(path.join(root,'build/router'), `#!/usr/bin/env node
const fs = require('node:fs')
const args = JSON.parse(fs.readFileSync(0,'utf8'))
if (args.hold) {
  fs.writeFileSync('running', String(process.pid))
  setTimeout(()=>{}, 60000)
} else console.log(JSON.stringify({op: process.argv[2]}))
`)
  const host = startHost(root)
  try {
    for (const op of ['code','vcs','diagnostics']) {
      assert.deepEqual(await host.request(op), {op})
    }
    await assert.rejects(host.request('terminal'), /Invalid/)
    const running = path.join(root,'running')
    for (const op of ['cancelDiagnostics','diagnostics','execute','open','create']) {
      const job = assert.rejects(host.request('diagnostics', {hold:true}), /cancelled/)
      while (!fs.existsSync(running)) await new Promise(resolve => setTimeout(resolve,10))
      const result = await host.request(op)
      await job
      assert.deepEqual(result, op === 'cancelDiagnostics' ? {ok:true} : {op})
      fs.unlinkSync(running)
    }
    const active = Array.from({length:8}, () => assert.rejects(host.request('read',{hold:true}), /closing/))
    const queued = assert.rejects(host.request('diagnostics'), /cancelled/)
    await host.request('cancelDiagnostics')
    await Promise.all([host.stop(), queued, ...active])
  } finally { await host.stop() }
})

test('terminal requires current confirmation and bounds reads, writes and resize by session', {timeout:5000}, async t => {
  const {root} = fixture(t)
  const {createTerminal} = require('../electron/terminal.cjs')
  const dir = path.join(root, 'build')
  const terminal = createTerminal(root, { ...process.env, BS_BIN:dir })
  t.after(() => terminal.stop())
  fs.writeFileSync(path.join(dir,'terminal'), `#!/usr/bin/env node
const fs = require('node:fs')
const expected = JSON.stringify({key:'a'.repeat(32),trust:true}) + '\\n'
const bytes = Buffer.alloc(expected.length)
if (process.argv.length !== 2 || fs.readSync(0,bytes) !== bytes.length || bytes.toString() !== expected) process.exit(1)
process.stdout.write('ready')
process.stdin.on('data', b => process.stdout.write(b.toString('hex')))
`, {mode:0o755})
  const allow = async () => true
  for (const args of [null,{key,command:'pwd'},{key:'bad'},{key,trust:true}]) {
    await assert.rejects(terminal.start(args,allow), /unavailable/)
  }
  await assert.rejects(terminal.start({key}, async () => false), /cancelled/)
  let approve
  const stale = terminal.start({key}, () => new Promise(resolve => { approve = resolve }))
  await new Promise(resolve => setImmediate(resolve))
  await assert.rejects(terminal.start({key},allow), /unavailable/)
  terminal.stop()
  approve(true)
  await assert.rejects(stale, /cancelled/)
  const id = await terminal.start({key},allow)
  assert.equal(await terminal.read(id), 'ready')
  await assert.rejects(terminal.read(id+1), /disconnected/)
  await assert.rejects(terminal.write(id+1,'a'), /disconnected/)
  for (const text of [false,undefined,'','🧋'.repeat(9)]) {
    assert.throws(() => terminal.write(id,text), /Invalid/)
  }
  for (const size of [[1,2],[100,201],[10,0],[501,100],[10,2.5]]) {
    assert.throws(() => terminal.resize(id,...size), /Invalid/)
  }
  const data = terminal.read(id)
  await assert.rejects(terminal.read(id), /in progress/)
  const first = terminal.write(id,'🧋')
  await assert.rejects(terminal.resize(id,80,24), /in progress/)
  await first
  assert.equal(await data, '04' + Buffer.from('🧋').toString('hex'))
  await terminal.resize(id,500,200)
  assert.equal(await terminal.read(id), '0001f400c8')
  const pending = assert.rejects(terminal.read(id))
  await Promise.all([terminal.stop(id),pending])
  await assert.rejects(terminal.read(id), /disconnected/)
  const next = await terminal.start({key},allow)
  assert.notEqual(next,id)
  await terminal.stop(id)
  assert.equal(await terminal.read(next), 'ready')
  await terminal.stop(next)
})
