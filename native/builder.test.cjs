// Integration checks for the compiled worker. Run with node --test native/builder.test.cjs.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { spawnSync, execFileSync } = require('node:child_process')
const { test } = require('node:test')
const app = path.resolve(__dirname, '..')
const bin = process.env.BS_BIN || path.join(app, 'build')

function fixture(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'Bloodroid user '))
  t.after(() => fs.rmSync(home, {recursive: true, force: true}))
  const root = path.join(home, 'Library', 'Application Support', 'Clock; echo text')
  const env = {...process.env, HOME: home, BS_SESSION: home, BS_APP: app, BS_BIN: bin,
    BS_DATA: path.join(home, 'Library', 'Application Support', 'bloodroid-studio'),
    BS_PROJECT: root}
  const call = (op, req) => {
    const child = spawnSync(path.join(bin, 'builder'), [op], {
      input: JSON.stringify(req), env, encoding: 'utf8', timeout: 180000
    })
    assert.ifError(child.error)
    assert.equal(child.status, 0, child.stderr)
    return JSON.parse(child.stdout)
  }
  function create(language = 'java') {
    const result = call('create', {name: '@Bob\'s <Hello> & "friends" 日本🐱', root,
      package: 'com.demo.timer', language})
    assert.deepEqual(result, {ok: true})
  }
  return {root, env, call, create, build: () => call('build', {trust: true})}
}

test('scaffold validates before writing and preserves UTF-8', t => {
  const {call, create, root} = fixture(t)
  for (const id of ['a', '../project', 'org..bad', 'org.class', 'org.when']) {
    assert.ok(call('create', {root, name: 'Test', package: id, language: 'kotlin'}).error)
  }
  assert.ok(!fs.existsSync(root))
  create('kotlin')
  const main = path.join(root, 'app/src/main')
  assert.match(fs.readFileSync(path.join(main, 'java/com/demo/timer/MainActivity.kt'), 'utf8'), /^package com.demo.timer/)
  assert.match(fs.readFileSync(path.join(main, 'res/values/strings.xml'), 'utf8'), /&lt;Hello&gt; &amp; .*日本🐱/)
  assert.ok(call('create', {root, name: 'Another', package: 'com.example.other'}).error)
})
