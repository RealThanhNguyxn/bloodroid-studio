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

test('Linux staging includes only runtime assets and both native executables', t => {
  const { stage } = require('../electron/package-linux.cjs')
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bloodroid-package-'))
  t.after(() => fs.rmSync(root, { recursive: true }))
  const runtime = path.join(root, 'runtime')
  const output = path.join(root, 'output')
  const app = path.join(output, 'resources/app')
  const needed = ['electron/main.cjs', 'electron/preload.cjs', 'electron/host.cjs',
    'electron/icon.png', 'server.py', 'engine.py', 'android_build.py', 'devices.py',
    'android_index.py', 'build/core', 'build/android_index', 'web/index.html',
    'web/editor.js', 'web/style.css', 'template/MainActivity.java']
  const ignored = ['electron/package-linux.cjs', 'node_modules/a.js', 'build/core.ll',
    'projects/example.xml', '.tools/blood/bootstrap/seed', 'web/dev.map', 'web/.secret.js']
  for (const file of [...needed, ...ignored, 'runtime/electron', 'runtime/resources/default_app.asar',
    'runtime/locales/en-US.pak', 'runtime/locales/es.pak', 'runtime/LICENSE']) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
    fs.writeFileSync(path.join(root, file), 'data', { mode: 0o755 })
  }
  stage(root, runtime, output)
  for (const file of needed) assert.ok(fs.existsSync(path.join(app, file)), file)
  for (const file of ignored) assert.ok(!fs.existsSync(path.join(app, file)), file)
  for (const file of ['resources/default_app.asar', 'locales/es.pak', 'electron']) {
    assert.ok(!fs.existsSync(path.join(output, file)), file)
  }
  fs.accessSync(path.join(output, 'bloodroid-studio'), fs.constants.X_OK)
  fs.accessSync(path.join(app, 'build/core'), fs.constants.X_OK)
  assert.ok(fs.existsSync(path.join(output, 'LICENSE')))
  assert.ok(fs.existsSync(path.join(output, 'locales/en-US.pak')))
  assert.equal(JSON.parse(fs.readFileSync(path.join(app, 'package.json'))).devDependencies, undefined)
})

test('force shutdown if the host ignores SIGTERM', { timeout: 5000 }, async t => {
  const host = fixture(t, `
import signal, time
signal.signal(signal.SIGTERM, signal.SIG_IGN)
print("BLOODROID_URL=http://127.0.0.1:3456/", flush=True)
time.sleep(20)
`)
  await host.ready
  assert.match((await host.stop()).message, /SIGKILL/)
})

test('Finder defaults include Homebrew and keep existing absolute PATH entries', () => {
  const { hostPath } = require('../electron/host.cjs')
  const paths = hostPath('/Users/test/SDK tools::.:/usr/bin', 'darwin').split(':')
  assert.equal(paths[0], '/Users/test/SDK tools')
  assert.ok(paths.includes('/opt/homebrew/bin') && paths.includes('/usr/local/bin'))
  assert.equal(paths.filter(p => p==='/usr/bin').length, 1)
  assert.ok(paths.every(p => path.isAbsolute(p)))
})
