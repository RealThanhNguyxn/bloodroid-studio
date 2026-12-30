// Offline regression for sdkmanager splitting "Library/Application Support".
// BS_CMDLINE_TOOLS is an existing unpacked cmdline-tools directory (contains lib/).
const {test} = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {spawnSync} = require('node:child_process')
const {fixture} = require('./session.cjs')

const source = process.env.BS_CMDLINE_TOOLS
test('Blood SDK Manager preserves paths with spaces and bypasses the shell launcher', {
  skip:!source && 'Set BS_CMDLINE_TOOLS for the offline SDK Manager regression',
}, t => {
  const {env, dir, write} = fixture(t)
  const java = spawnSync('java', ['-XshowSettings:properties', '-version'], {encoding:'utf8'})
  assert.equal(java.status, 0, 'Requires an installed JDK')
  const jdk = java.stderr.match(/java\.home = (.+)/)[1].trim()
  env.JAVA_HOME = path.join(dir, 'Java Development Kit', 'Contents', 'Home')
  fs.mkdirSync(path.dirname(env.JAVA_HOME), {recursive:true})
  fs.symlinkSync(jdk, env.JAVA_HOME)
  env.PATH = path.join(env.JAVA_HOME, 'bin') + path.delimiter + env.PATH
  env.ANDROID_HOME = env.ANDROID_SDK_ROOT = path.join(env.BS_DATA, '.sdk-stage', 'Android SDK')
  const cmd = path.join(env.ANDROID_HOME, 'cmdline-tools', 'latest')
  const script = write('bin/sdkmanager', '#!/bin/sh\nexit 91\n', cmd)
  fs.chmodSync(script, 0o700)
  fs.symlinkSync(path.resolve(source, 'lib'), path.join(cmd, 'lib'))
  const metadata = fs.readFileSync(path.join(source, 'source.properties'), 'utf8')
  write('source.properties', metadata, cmd)
  const version = metadata.match(/Pkg.Revision\s*=\s*(\S+)/)[1]
  const result = spawnSync(path.join(env.BS_BIN, 'tools'), ['sdk-version'], {
    env, cwd:dir, input:'{}', encoding:'utf8', timeout:30000,
  })
  assert.ifError(result.error)
  assert.equal(result.status, 0, result.stderr)
  const {ok, log} = JSON.parse(result.stdout)
  assert.equal(ok, true, log || result.stdout)
  assert.ok(log.includes(version), log)
  assert.doesNotMatch(log, /ClassNotFoundException|integer expression expected/)
  assert.ok(!fs.existsSync(path.join(env.ANDROID_HOME, 'licenses')))
  t.diagnostic('SDK Manager ' + version + ' via Blood tools sdk-version')
})
