const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createMirror } = require('../electron/mirror.cjs')
const { startHost } = require('../electron/host.cjs')

const key = 'a'.repeat(32)
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mirror fixture-'))
  const router = path.join(root, 'build/router')
  fs.mkdirSync(path.dirname(router))
  fs.writeFileSync(router, `#!/usr/bin/env node
const fs = require('node:fs')
const obj = JSON.parse(fs.readFileSync(0, 'utf8'))
if (process.argv[2] !== 'mirror') return console.log('{}')
if (process.argv.length !== 3 || Object.keys(obj).join() !== 'key,serial' ||
    obj.key !== 'a'.repeat(32)) process.exit(5)
const packet = Buffer.from([0,0,0,3,1,1,44,2,0,0,128,255])
const out = process.stdout
switch (obj.serial) {
  case 'zero': return out.write(Buffer.alloc(9))
  case 'big': return out.write(Buffer.alloc(9,255))
  case 'bad': packet[4] = 9; return out.write(packet)
  case 'partial': return out.write(packet.subarray(0,11))
  case 'stuck': out.write(packet.subarray(0,2)); break
  case 'split':
    out.write(packet.subarray(0,3))
    return setTimeout(() => {
      const delta = Buffer.from(packet)
      delta[4] = 0
      out.write(Buffer.concat([packet.subarray(3),delta]))
    }, 20)
  default:
    fs.writeFileSync(obj.serial + '.pid', String(process.pid))
    out.write(packet)
}
setTimeout(() => {}, 60000)
`, {mode:0o755})
  const stream = createMirror(router, root, process.env, 1500)
  t.after(async () => {
    await stream.stop()
    fs.rmSync(root, { recursive: true, force: true })
  })
  return { root, stream }
}

test('one binary packet per pull across fragmented and coalesced writes', async t => {
  const {stream} = fixture(t)
  const id = await stream.start({key, serial:'split', command:'ignored'})
  const first = stream.read(id)
  await assert.rejects(stream.read(id), /in progress/)
  const packet = await first
  assert.deepEqual(packet.data, new Uint8Array([0,128,255]))
  assert.equal(packet.data.buffer.byteLength, 3)
  assert.ok(packet.key && packet.width === 300 && packet.height === 512)
  const next = await stream.read(id)
  assert.ok(!next.key && next.timestamp >= packet.timestamp)
  await assert.rejects(stream.read(id), /disconnected/)
})

test('reject invalid handshakes, packet sizes, flags, incomplete and stalled packets', {timeout:15000}, async t => {
  const {stream} = fixture(t)
  for (const serial of ['','-d','x;','x\n','a'.repeat(513), [], {}]) {
    await assert.rejects(stream.start({key,serial}), /Invalid/)
  }
  await assert.rejects(stream.start({key:'no',serial:'x'}), /Invalid/)
  for (const serial of ['zero','big','bad','partial','stuck']) {
    const id = await stream.start({key, serial})
    await assert.rejects(stream.read(id))
    await assert.rejects(stream.read(id), /closed/)
  }
})

test('static display may idle while pulling, stale stops cannot close replacement', {timeout:15000}, async t => {
  const {root,stream} = fixture(t)
  const first = await stream.start({key,serial:'idle'})
  await stream.read(first)
  const pending = assert.rejects(stream.read(first))
  await new Promise(resolve => setTimeout(resolve, 1650))
  const pid = Number(fs.readFileSync(path.join(root,'idle.pid')))
  process.kill(pid, 0)
  const id = await stream.start({key,serial:'@studio'})
  await pending
  assert.throws(() => process.kill(pid, 0), {code:'ESRCH'})
  await stream.stop(first)
  await stream.read(id)
  await new Promise(resolve => setTimeout(resolve, 1650))
  await assert.rejects(stream.read(id), /closed/)
})

test('router request cannot reach dedicated stream, switching and shutdown cancel reads', async t => {
  const {root} = fixture(t)
  const host = startHost(root)
  try {
    await assert.rejects(host.request('mirror', {key,serial:'x'}), /Invalid/)
    const id = await host.mirrorStart({key,serial:'one'})
    await host.mirrorRead(id)
    const pending = assert.rejects(host.mirrorRead(id))
    const switching = host.request('open', {})
    assert.throws(() => host.mirrorStart({key,serial:'two'}), /unavailable/)
    await Promise.all([switching, pending])
    const second = await host.mirrorStart({key,serial:'two'})
    await host.mirrorRead(second)
    await Promise.all([assert.rejects(host.mirrorRead(second)), host.stop()])
  } finally { await host.stop() }
})
