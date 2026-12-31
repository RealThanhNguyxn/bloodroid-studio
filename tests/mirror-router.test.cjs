const {test} = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {spawn, spawnSync} = require('node:child_process')
const {once} = require('node:events')
const {session} = require('./session.cjs')

test('mirror rejects invalid requests without contaminating binary stdout', t => {
  const {env, info:{key}} = session(t, true)
  for (const invalid of [
    {key:'stale', serial:'fixture'}, {serial:'@studio'}, {serial:'-a'},
    {serial:'A\0B'}, {serial:42}, {serial:'a b'}, {serial:'x', padding:'x'.repeat(1024)}
  ]) {
    const result = spawnSync(path.join(env.BS_BIN, 'router'), ['mirror'], {
      input:JSON.stringify({key, ...invalid}), env, timeout:5000
    })
    assert.ifError(result.error)
    assert.equal(result.status, 1)
    assert.equal(result.stdout.length, 0)
    assert.ok(result.stderr.length)
  }
})

test('router hands off only the selected serial and releases its project lock', async t => {
  const {env, dir, project, info:{key}, call} = session(t, true)
  const bin = path.join(dir, 'Test workers')
  fs.mkdirSync(bin)
  fs.symlinkSync(path.join(env.BS_BIN, 'tools'), path.join(bin, 'tools'))
  fs.writeFileSync(path.join(bin, 'device'), `#!/bin/sh
test "$#" = 2 && test "$1" = mirror && test "$2" = emulator-5554 || exit 2
printf '\\000\\377'
exec sleep 8
`, {mode:0o700})
  const child = spawn(path.join(env.BS_BIN, 'router'), ['mirror'], {
    env:{...env, BS_BIN:bin}, timeout:10000
  })
  t.after(() => child.kill())
  child.stdin.end(JSON.stringify({key,serial:'emulator-5554',args:['ignored']}))
  const first = await Promise.race([once(child.stdout,'data'),once(child,'exit')])
  assert.deepEqual(first[0], Buffer.from([0,255]))
  const start = Date.now()
  assert.notEqual(call('open', {root:project}).key, key)
  assert.ok(Date.now() - start < 5000, 'opening a project waited on the stream')
})
