const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const test = require('node:test')
const { prepare } = require('../electron/package-deb.cjs')

test('Ubuntu package installs the desktop app, compiler tools and guest executables', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-deb-'))
  t.after(() => fs.rmSync(root, { recursive: true }))
  const target = path.join(root, 'package')
  const app = path.join(target, 'opt/bloodroid-studio')
  const payload = path.join(app, 'resources/app')
  const files = [
    'server.py', 'devices.py', 'engine.py', 'android_index.py', 'android_build.py',
    'tool_setup.py', 'kotlin_tools.py', 'studio_tools.py', 'setup/build.gradle', 'setup/settings.gradle',
    'build/core', 'build/android_index', 'build/runner', 'build/provision', 'build/image',
    'web/index.html', 'template/MainActivity.kt', 'electron/main.cjs',
    'electron/preload.cjs', 'electron/host.cjs', 'electron/icon.png'
  ]
  for (const file of [...files, 'runtime/electron', 'runtime/chrome-sandbox',
    'setup/cache.zip', 'build/runner_tests', 'guest/image.blood']) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
    fs.writeFileSync(path.join(root, file), 'test', { mode: 0o775 })
  }
  prepare(root, path.join(root, 'runtime'), target)
  const control = fs.readFileSync(path.join(target, 'DEBIAN/control'), 'utf8')
  assert.match(control, /^Architecture: amd64$/m)
  const deps = control.split('Depends: ')[1].split('\n')[0].split(', ')
  for (const dep of ['python3 (>= 3.10)', 'android-sdk-platform-23', 'dalvik-exchange',
    'openjdk-17-jdk-headless', 'android-sdk-build-tools', 'adb', 'qemu-system-x86',
    'e2fsprogs', 'curl', 'unzip', 'ca-certificates']) assert.ok(deps.includes(dep), dep)

  const entry = fs.readFileSync(path.join(target, 'usr/share/applications/bloodroid-studio.desktop'), 'utf8')
  const executable = fs.readlinkSync(path.join(target, 'usr/bin/bloodroid-studio'))
  assert.ok(entry.includes('Exec=' + executable + '\n'))
  assert.match(entry, /^Icon=bloodroid-studio$/m)
  assert.doesNotMatch(entry, /--no-sandbox|--disable-setuid-sandbox/)
  fs.accessSync(path.join(target, executable), fs.constants.X_OK)
  fs.accessSync(path.join(target, 'usr/share/icons/hicolor/256x256/apps/bloodroid-studio.png'))
  assert.equal(fs.statSync(path.join(app, 'chrome-sandbox')).mode & 0o7777, 0o4755)
  for (const file of files) assert.equal(fs.statSync(path.join(payload, file)).mode & 0o022, 0, file)
  fs.unlinkSync(path.join(root, 'setup/settings.gradle'))
  assert.throws(() => prepare(root, path.join(root, 'runtime'), target), /settings.gradle/)
  for (const file of ['setup/cache.zip', 'build/runner_tests', 'guest/image.blood']) {
    assert.ok(!fs.existsSync(path.join(payload, file)), file)
  }
})
