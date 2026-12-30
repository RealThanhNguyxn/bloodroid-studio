const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const test = require('node:test')
const { localURL, projectPath, startHost } = require('../electron/host.cjs')

test('project paths support npm start and packaged launches', () => {
  assert.equal(projectPath([]), null)
  assert.equal(projectPath(['--enable-logging', '.'], true), null)
  assert.equal(projectPath(['.', 'My App'], true), path.resolve('My App'))
  assert.equal(projectPath(['--enable-logging']), null)
  assert.equal(projectPath(['My Project']), path.resolve('My Project'))
  assert.equal(projectPath(['--project', '/tmp/A B']), '/tmp/A B')
  assert.throws(() => projectPath(['--project']), /requires/)
})

test('only accept explicit HTTP loopback ports and preserve the server token', () => {
  const url = 'http://127.0.0.1:54321/?token=a%2Bb#fragment'
  assert.equal(localURL(url).href, url)
  for (const invalid of [
    'file:///tmp/index.html', 'https://127.0.0.1:42/', 'http://localhost:42/',
    'http://127.0.0.1:42@remote.test/', 'http://127.0.0.1:0/',
    'http://127.0.0.1:65536/', 'http://127.0.0.1:42.evil.test/'
  ]) assert.throws(() => localURL(invalid), /Invalid local/)
})

function fixture(t, source, timeout) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bloodroid-host-'))
  fs.writeFileSync(path.join(root, 'server.py'), source)
  const host = startHost(root, '/tmp/My Project; $HOME', timeout)
  t.after(async () => {
    await host.stop()
    fs.rmSync(root, { recursive: true })
  })
  return host
}

test('pass literal argv, wait for the ready line and reap the server on shutdown', async t => {
  const host = fixture(t, `
import sys, time
assert sys.argv == ['server.py', '--port', '0', '--project', '/tmp/My Project; $HOME']
print('loading')
print('BLOODROID_URL=http://127.0.0.1:12345/', end='', flush=True)
time.sleep(.02)
print('?token=secret', flush=True)
time.sleep(20)
`)
  assert.equal((await host.ready).search, '?token=secret')
  assert.match((await host.stop()).message, /SIGTERM/)
  await host.stop()
})

test('fail promptly on invalid, dead or stalled servers', async t => {
  const invalid = fixture(t, "print('BLOODROID_URL=https://example.com/', flush=True)")
  await assert.rejects(invalid.ready, /Invalid local/)
  const dead = fixture(t, 'raise SystemExit(3)')
  await assert.rejects(dead.ready, /exited \(3\)/)
  const stalled = fixture(t, 'import time; time.sleep(20)', 100)
  await assert.rejects(stalled.ready, /Timed out/)
  assert.match((await stalled.closed).message, /SIGTERM/)
})
