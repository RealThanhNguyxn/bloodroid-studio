const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const test = require('node:test')
const { projectPath, startHost } = require('../electron/host.cjs')

test('project paths support npm start and packaged launches', () => {
  assert.equal(projectPath([]), null)
  assert.equal(projectPath(['--enable-logging', '.'], true), null)
  assert.equal(projectPath(['.', 'My App'], true), path.resolve('My App'))
  assert.equal(projectPath(['--enable-logging']), null)
  assert.equal(projectPath(['My Project']), path.resolve('My Project'))
  assert.equal(projectPath(['--project', '/tmp/A B']), '/tmp/A B')
  assert.throws(() => projectPath(['--project']), /requires/)
})

test('Finder defaults include Homebrew and keep existing absolute PATH entries', () => {
  const { hostPath } = require('../electron/host.cjs')
  const paths = hostPath('/Users/test/SDK tools::.:/usr/bin', 'darwin').split(':')
  assert.equal(paths[0], '/Users/test/SDK tools')
  assert.ok(paths.includes('/opt/homebrew/bin') && paths.includes('/usr/local/bin'))
  assert.equal(paths.filter(p => p==='/usr/bin').length, 1)
  assert.ok(paths.every(p => path.isAbsolute(p)))
})

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bloodroid host-'))
  fs.mkdirSync(path.join(root, 'build'))
  fs.writeFileSync(path.join(root, 'build/router'), `#!/usr/bin/env node
const fs = require('node:fs')
const args = process.argv.slice(2)
const data = JSON.parse(fs.readFileSync(0, 'utf8'))
const {BS_SESSION,BS_APP,BS_BIN,BS_DATA,BS_OS,BS_ARCH} = process.env
if (args[0] === 'shutdown') fs.writeFileSync('shutdown', BS_SESSION)
if (data.mode === 'invalid') console.log('invalid')
else if (data.mode === 'fail') process.exit(2)
else if (data.mode === 'error') console.log('{"error":"Native failure"}')
else if (data.mode === 'wait') {
  fs.writeFileSync('pid', String(process.pid))
  setTimeout(() => {}, 60000)
} else console.log(JSON.stringify({args,data,BS_SESSION,BS_APP,BS_BIN,BS_DATA,BS_OS,BS_ARCH}))
`, {mode: 0o755})
  const host = startHost(root, '/tmp/My Project; $HOME')
  t.after(async () => {
    await host.stop()
    fs.rmSync(root, { recursive: true })
  })
  return { root, host }
}

test('router receives literal argv, UTF-8 stdin, isolated session and platform settings', async t => {
  const { host, root } = fixture(t)
  const data = { text: 'x\n\t"🧋'.repeat(12000), root: 'not a startup arg' }
  const [first, next] = await Promise.all([host.request('info', data), host.request('info')])
  assert.deepEqual(first.args, ['info', '/tmp/My Project; $HOME'])
  assert.deepEqual(first.data, data)
  assert.deepEqual(next.args, ['info'])
  assert.equal(next.BS_SESSION, first.BS_SESSION)
  assert.equal(fs.statSync(first.BS_SESSION).mode & 0o777, 0o700)
  assert.equal(first.BS_BIN, path.join(root, 'build'))
  assert.equal(first.BS_APP, root)
  assert.equal(first.BS_OS, process.platform === 'darwin' ? 'mac' : 'linux')
  assert.equal(first.BS_ARCH, process.arch)
  assert.equal(path.basename(first.BS_DATA), 'bloodroid-studio')
  assert.ok(path.isAbsolute(first.BS_DATA))
  await host.stop()
  assert.equal(fs.readFileSync(path.join(root, 'shutdown'), 'utf8'), first.BS_SESSION)
  assert.ok(!fs.existsSync(first.BS_SESSION))
  await assert.rejects(host.request('info'), /closing/)
})

test('reject private operations, invalid payloads and native failures', async t => {
  const { host } = fixture(t)
  for (const op of ['shutdown', 'env', '../builder', 'execute --debug', '__proto__']) {
    await assert.rejects(host.request(op), /Invalid Studio request/)
  }
  await assert.rejects(host.request('open', []), /Invalid Studio request/)
  await assert.rejects(host.request('save', { text: 'x'.repeat(9 * 1024 ** 2) }), /limit/)
  await assert.rejects(host.request('read', { mode: 'invalid' }), /Invalid Studio response/)
  await assert.rejects(host.request('tools', { mode: 'error' }), /Native failure/)
  await assert.rejects(host.request('index', { mode: 'fail' }), /failed \(2\)/)
})

test('close reaps active router calls and rejects queued requests', { timeout: 6000 }, async t => {
  const { root, host } = fixture(t)
  const requests = Array.from({length: 14}, () =>
    assert.rejects(host.request('execute', { mode: 'wait' }), /closing/))
  const marker = path.join(root, 'pid')
  while (!fs.existsSync(marker)) await new Promise(resolve => setTimeout(resolve, 10))
  await Promise.all([host.stop(), host.stop(), ...requests])
  const pid = Number(fs.readFileSync(marker))
  assert.throws(() => process.kill(pid, 0), {code:'ESRCH'})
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
