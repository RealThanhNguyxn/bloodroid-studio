// Run after the native build. No SDK downloads or real license acceptance.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const { setTimeout: delay } = require('node:timers/promises')

const app = path.resolve(__dirname, '..')
const tools = path.join(app, 'build/tools')

function fixture(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'Studio 工具 '))
  t.after(() => fs.rmSync(home, {recursive:true, force:true}))
  const data = path.join(home, 'Library/Application Support/bloodroid-studio')
  const session = path.join(home, 'Session')
  const bin = path.join(home, 'Studio.app/Contents/Resources/build')
  for (const d of [session, bin]) fs.mkdirSync(d, {recursive:true, mode:0o700})
  fs.symlinkSync(tools, path.join(bin, 'tools'))
  const env = {HOME:home, PATH:path.join(home,'bin'), BS_OS:'mac', BS_ARCH:'arm64',
    BS_DATA:data, BS_SESSION:session, BS_BIN:bin, BS_APP:app, LANG:'C.UTF-8',
    https_proxy:'http://127.0.0.1:1'}
  function write(file, text = '') {
    fs.mkdirSync(path.dirname(file), {recursive:true, mode:0o700})
    fs.writeFileSync(file, text, {mode:0o700})
    return file
  }
  function call(op, args = {}) {
    const r = spawnSync(tools, [op], {env, input:JSON.stringify(args), encoding:'utf8', timeout:12000})
    assert.ifError(r.error)
    assert.equal(r.status, 0, r.stderr || r.stdout)
    return JSON.parse(r.stdout)
  }
  async function finish() {
    for (let i = 0; i < 100; i++) {
      const job = call('progress')
      if (!job.active) return job
      await delay(50)
    }
    throw new Error('Setup job did not complete')
  }
  function java() {
    const jdk = path.join(home, 'Library/Java/JavaVirtualMachines/My JDK 17/Contents/Home')
    write(path.join(jdk, 'release'), 'IMPLEMENTOR="Fixture"\nJAVA_VERSION="17.0.21"\n')
    for (const name of ['java','javac','keytool']) write(path.join(jdk,'bin',name))
    return jdk
  }
  function platform(sdk) {
    const platform = path.join(sdk,'platforms/android-35')
    write(path.join(platform,'core-for-system-modules.jar'))
    return write(path.join(platform,'android.jar'))
  }
  function build(sdk) {
    const directory = path.join(sdk,'build-tools/34.0.0')
    for (const name of ['d8','aapt','aapt2','zipalign','apksigner']) write(path.join(directory,name))
    return directory
  }
  return {call, env, session, bin, data, home, write, java, platform, build, finish}
}

test('fresh macOS setup and one-time consent fail closed before writing tools', t => {
  const {call, data} = fixture(t)
  const s = call('tools')
  assert.equal(s.java, false)
  assert.equal(s.kotlin, false)
  assert.equal(s.gradle, false)
  assert.equal(s.javaNeedsSDK, true)
  assert.match(s.javaPlan, /JDK 17, Android API 35, Build Tools 34/)
  assert.doesNotMatch(s.javaPlan, /Gradle|Platform Tools|Kotlin/)
  assert.ok(call('license', {component:'java'}).error)
  for (const component of ['java','kotlin','gradle','adb']) {
    for (const extra of [{}, {network:'true'}, {network:true}, {network:true,acceptDownload:true,
      acceptSDK:true, review:'not-a-real-review'}]) {
      assert.ok(call('install',{component,...extra}).error)
    }
  }
  assert.ok(call('install',{network:true, component:'guest'}).error)
  assert.ok(call('install',{network:true, component:'../bad'}).error)
  assert.equal(call('progress').active, false)
  assert.equal(fs.existsSync(data), false)
})

test('standalone ADB, JDK and split Android SDK paths are discovered independently', t => {
  const {call, home, env, data, write, java, platform, build} = fixture(t)
  const adb = write(path.join(data,'platform-tools/adb'))
  const sdk = path.join(home,'Library/Android/sdk')
  const emulator = write(path.join(sdk,'emulator/emulator'))
  const first = call('tools')
  assert.equal(first.adb, true)
  assert.equal(first.java, false)
  const jdk = java()
  const jar = platform(sdk)
  assert.equal(call('tools').javaPlan, 'Build Tools 34')
  env.ANDROID_SDK_ROOT = path.join(home,'other SDK')
  const bt = build(env.ANDROID_SDK_ROOT)
  const s = call('tools')
  assert.equal(s.java, true)
  assert.equal(s.kotlin, false)
  assert.equal(s.kotlinNeedsSDK, false)
  assert.equal(s.gradleNeedsSDK, false)
  assert.equal(s.gradlePlan, 'Gradle 8.9')
  const result = call('env')
  assert.equal(result.BS_ANDROID_JAR, jar)
  assert.equal(result.BS_ADB, adb)
  assert.equal(result.BS_EMULATOR, emulator)
  assert.equal(result.JAVA_HOME, jdk)
  assert.ok(result.PATH.split(':').includes(bt))
  assert.equal(result.BS_GRADLE, undefined)
  fs.chmodSync(adb,0o600)
  assert.equal(call('tools').adb, false)
  fs.unlinkSync(path.join(bt,'d8'))
  assert.equal(call('tools').java, false)
})

test('Java reuse needs no downloads and leaves an existing SDK and ADB alone', async t => {
  const {call, home, data, write, java, platform, build, finish} = fixture(t)
  java()
  const sdk = path.join(home,'Library/Android/sdk')
  platform(sdk)
  build(sdk)
  const adb = write(path.join(data,'platform-tools/adb'), 'existing')
  const req = {component:'java',network:true}
  assert.ok(!call('install',req).error)
  const job = await finish()
  assert.equal(job.ok,true,job.log)
  assert.doesNotMatch(job.log,/Downloading/)
  assert.equal(fs.readFileSync(adb,'utf8'),'existing')
  assert.equal(fs.existsSync(path.join(data,'android-sdk')),false)
  assert.equal(fs.existsSync(path.join(sdk,'licenses')),false)
  assert.equal(fs.existsSync(path.join(data,'.setup-stage')),false)
})

test('refuse non-private managed paths and symlinked staging on retry', async t => {
  const {call, data, home, java, platform, build, finish} = fixture(t)
  java()
  const sdk = path.join(home,'Library/Android/sdk')
  platform(sdk)
  build(sdk)
  const req = {component:'java',network:true}
  fs.mkdirSync(data,{recursive:true})
  fs.chmodSync(data,0o777)
  assert.ok(call('install',req).error)
  fs.chmodSync(data,0o700)
  fs.symlinkSync(sdk,path.join(data,'.setup-stage'))
  call('install',req)
  assert.equal((await finish()).ok,false)
  assert.ok(fs.existsSync(path.join(sdk,'platforms/android-35/android.jar')))
  fs.unlinkSync(path.join(data,'.setup-stage'))
  call('install',req)
  assert.equal((await finish()).ok,true)
})

test('progress, cancellation and close stop a detached fixture job', async t => {
  const {call, env, bin, write} = fixture(t)
  env.BS_OS = 'linux'
  env.BS_ARCH = 'x64'
  env.PATH = process.env.PATH
  write(path.join(bin,'provision'), '#!'+process.execPath+'\nsetTimeout(()=>{}, 9000)\n')
  const req = {component:'guest',network:true}
  for (const op of ['cancel','close']) {
    const job = call('install',req)
    assert.equal(job.active,true,JSON.stringify(job))
    await delay(100)
    assert.ok(call('install',req).error)
    assert.equal(call('progress').active,true)
    const result = call(op)
    assert.equal(result.active,false,JSON.stringify(result))
    assert.equal(result.ok,false)
    assert.match(result.log,/Cancelled/)
  }
})
