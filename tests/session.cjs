// Exercise the same executable and stdio contract as Electron. No shared projects,
// setup state, device selection or keys across tests.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const {spawnSync} = require('node:child_process')

const app = path.resolve(process.env.BS_APP || path.join(__dirname, '..'))

function fixture(t, shutdown) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'studio QA ')))
  t.after(() => {
    try { shutdown?.() } finally { fs.rmSync(dir, {recursive:true, force:true}) }
  })
  const home = path.join(dir, 'Test User')
  const data = path.join(home, 'Library', 'Application Support')
  const tools = path.join(home, 'Test Tools')
  const project = path.join(dir, 'Orbit')
  const env = {
    HOME:home, XDG_DATA_HOME:data, XDG_CONFIG_HOME:path.join(home, '.config'),
    TMPDIR:dir, LANG:'en_US.UTF-8', BS_OS:process.platform === 'darwin' ? 'mac' : 'linux',
    BS_ARCH:process.arch, BS_DATA:path.join(data, 'bloodroid-studio'),
    BS_SESSION:path.join(dir, 'Session'), BS_APP:app, BS_BIN:path.join(app, 'build'),
    PATH:[tools, path.dirname(process.execPath), '/usr/lib/android-sdk/build-tools/debian',
      '/usr/lib/android-sdk/platform-tools', '/usr/bin', '/bin', '/usr/sbin'].join(path.delimiter),
  }
  for (const folder of [tools, env.BS_SESSION, env.BS_DATA]) {
    fs.mkdirSync(folder, {recursive:true, mode:0o700})
  }
  const write = (name, body, base = project) => {
    const file = path.join(base, name)
    fs.mkdirSync(path.dirname(file), {recursive:true})
    fs.writeFileSync(file, body)
    return file
  }
  const read = name => fs.readFileSync(path.join(project, name), 'utf8')
  return {env, dir, tools, project, write, read}
}

function session(t, initial = false) {
  let started = false
  const f = fixture(t, () => { if (started) call('shutdown') })
  const {env, project} = f
  const router = path.join(env.BS_BIN, 'router')
  assert.ok(fs.existsSync(router), 'Build the native workers first or set BS_APP to an integrated checkout')
  if (initial) fs.mkdirSync(project)
  let key
  function request(op, fields = {}, launch = []) {
    const result = spawnSync(router, [op, ...launch], {
      cwd:app, env, input:JSON.stringify({key, ...fields}), encoding:'utf8',
      timeout:op === 'execute' ? 180000 : 30000, maxBuffer:32*1024*1024,
    })
    assert.ifError(result.error)
    assert.equal(result.status, 0, op + ' ' + (result.signal || result.stderr))
    const response = JSON.parse(result.stdout)
    assert.ok(response && typeof response === 'object' && !Array.isArray(response), op)
    return response
  }
  function call(op, fields, launch) {
    const response = request(op, fields, launch)
    assert.equal(response.error, undefined, op + ' failed: ' + response.error)
    if (['info', 'create', 'open'].includes(op)) {
      assert.ok(typeof response.key === 'string' && response.key.length)
      key = response.key
    }
    return response
  }
  function denied(op, fields) {
    const response = request(op, fields)
    assert.ok(typeof response.error === 'string' && response.error, op + ' must reject ' + JSON.stringify(fields).slice(0, 200))
    return response.error
  }
  const info = call('info', {}, initial ? [project] : [])
  started = true
  const create = (fields = {}) => call('create', {root:project, language:'java',
    name:'Orbit', package:'com.example.orbit', ...fields})
  return {...f, info, call, request, denied, create}
}

module.exports = {session, fixture, app}
