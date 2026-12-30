const {test} = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {spawnSync, execFile} = require('node:child_process')
const {fixture, session} = require('./session.cjs')

test('reject malformed, oversized and non-object requests before creating session state', t => {
  const {env} = fixture(t)
  const router = path.join(env.BS_BIN, 'router')
  const bad = ['', '[]', 'null', '{broken}', '{}{}', '{"a":"\\u0000"}',
    '{"a":"\\ud800"}', '{"a":'+'['.repeat(70)+'0'+']'.repeat(70)+'}',
    '{"trust":true,"tr\\u0075st":false}', JSON.stringify(Array.from({length:33}).reduce((v,_,i)=>({...v,[i]:i}),{})),
    Buffer.from([123,34,194,34,58,48,125]), JSON.stringify({text:'x'.repeat(8*1024*1024)})]
  for (const input of bad) {
    const proc = spawnSync(router, ['info'], {input, env, encoding:'utf8', timeout:10000})
    assert.ifError(proc.error)
    assert.equal(proc.status, 0)
    assert.match(JSON.parse(proc.stdout).error, /Invalid|oversized/)
  }
  assert.deepEqual(fs.readdirSync(env.BS_SESSION), [])
})

test('project keys are window-scoped and a failed switch preserves the active root', t => {
  const a = session(t, true), b = session(t, true)
  assert.notEqual(a.info.key, b.info.key)
  a.denied('read', {key:b.info.key, path:'hello.txt'})
  a.denied('open', {root:path.join(a.dir, 'Nonexistent project')})
  a.denied("create", {name:123, root:path.join(a.dir,"Bad"), package:"org.bad"})
  assert.deepEqual(a.call('info'), a.info)
  a.denied('open', {root:'/'})
  for (const op of ['env','work','resolve','build','close','../builder']) a.denied(op, {})
  a.call('save', {path:'hello.txt', text:'first', root:b.project})
  assert.equal(a.read('hello.txt'), 'first')
  assert.equal(fs.existsSync(path.join(b.project, 'hello.txt')), false)
})

test('parallel saves to one revision have exactly one winner', async t => {
  const {call, info, env} = session(t, true)
  const file = 'Timer.kt'
  const {revision} = call('save', {path:file, text:'// Original'})
  const writes = ['// 🚀', '// 🕒'].map(text => new Promise((resolve, reject) => {
    const process = execFile(path.join(env.BS_BIN, 'router'), ['save'], {env, timeout:10000},
      (err, stdout) => err ? reject(err) : resolve(JSON.parse(stdout)))
    process.stdin.end(JSON.stringify({key:info.key, path:file, text, revision}))
  }))
  const results = await Promise.all(writes)
  assert.equal(results.filter(r=>r.error).length, 1)
  const winner = results.find(r=>r.revision)
  assert.equal(call('read',{path:file}).revision, winner.revision)
})
