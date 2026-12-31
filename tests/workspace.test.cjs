// Exercise the actual Blood worker with an isolated project, no Android SDK.
const {test} = require('node:test')
const assert = require('node:assert/strict')
const {createHash} = require('node:crypto')
const {spawn, spawnSync, execFileSync} = require('node:child_process')
const fs = require('node:fs')
const {tmpdir} = require('node:os')
const {join, resolve} = require('node:path')

const binary = resolve(process.env.BS_APP || resolve(__dirname, '..'), 'build/workspace')
const digest = data => createHash('sha256').update(data).digest('hex')
const limit = 512 * 1024

function fixture(t) {
  const base = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'workspace-')))
  t.after(() => fs.rmSync(base, {recursive:true, force:true}))
  const root = join(base, 'Orbit π')
  fs.mkdirSync(root)
  const env = {...process.env, HOME:base, BS_KEY:'session', BS_PROJECT:root,
               BS_OS:process.platform === 'darwin' ? 'mac' : 'linux', BS_ARCH:process.arch}
  const call = (op, body = {}) => {
    const result = spawnSync(binary, [op], {env, input:JSON.stringify(body), encoding:'utf8',
                                           timeout:10000, maxBuffer:4 * 1024 * 1024})
    assert.ifError(result.error)
    assert.equal(result.status, 0, result.stderr)
    return JSON.parse(result.stdout)
  }
  const file = (path, text = '') => {
    const name = join(root, path)
    fs.mkdirSync(join(name, '..'), {recursive:true})
    fs.writeFileSync(name, text)
    return name
  }
  return {root, base, env, call, file}
}

test('open, info and refresh canonicalize and return sorted editable paths', t => {
  const {root, base, call, file} = fixture(t)
  for (const name of ['zz/a.md','Z.TXT','a.kt','app/res/layout/文.xml','app/aa.java',
                      '.hidden/a.kt','.gradle/b.kt','dist/c.xml','build/data.json',
                      'node_modules/a.java','__pycache__/a.kt','foo.png','script.sh']) file(name)
  fs.symlinkSync(root, join(base, 'alias'))
  fs.symlinkSync(root, join(root, 'cycle'))
  fs.symlinkSync('a.kt', join(root, 'link.kt'))
  const expected = {root, name:'Orbit π', key:'session', projects:join(base, 'BloodroidProjects'),
                    files:['Z.TXT','a.kt','app/aa.java','app/res/layout/文.xml','zz/a.md']}
  assert.deepEqual(call('open',{root:join(base, 'alias')}), expected)
  assert.deepEqual(call('info'), expected)
  file('app/build.gradle.kts')
  expected.files.splice(3,0,'app/build.gradle.kts')
  assert.deepEqual(call('refresh'), expected)
  for (const dir of ['/', '.', 'relative', join(base, 'missing'), join(root, 'a.kt')])
    assert.ok(call('open', {root:dir}).error)
})

test('read and save preserve Unicode, CRLF, exact SHA-256 and permissions', t => {
  const {root, call} = fixture(t)
  const path = 'src/音 "one"/Hello.java'
  const text = '/* 🪐 */\r\nclass Hello {}\r\n'
  const created = call('save', {path,text})
  assert.deepEqual(created, {revision:digest(text)})
  assert.deepEqual(call('read', {path}), {text,...created})
  assert.ok(call('save', {path,text:'duplicate'}).error)
  fs.chmodSync(join(root,path), 0o640)
  assert.deepEqual(call('save', {path,text:'',...created}), {revision:digest('')})
  assert.equal(fs.statSync(join(root,path)).mode & 0o777, 0o640)
  assert.deepEqual(call('read', {path}), {text:'',revision:digest('')})
  assert.deepEqual(fs.readdirSync(join(root,'src/音 "one"')), ['Hello.java'])
})

test('stale and malformed revisions cannot replace newer or deleted files', t => {
  const {call, file} = fixture(t)
  const path = 'notes.md'
  const name = file(path,'original')
  const {revision} = call('read', {path})
  fs.writeFileSync(name,'external')
  for (const token of [revision, '', null, false, undefined]) {
    const response = call('save', {path, text:'local', revision:token})
    assert.ok(response.error)
    if (token === revision) assert.match(response.error,/changed on disk/)
  }
  assert.equal(fs.readFileSync(name,'utf8'),'external')
  fs.unlinkSync(name)
  assert.ok(call('save', {path, text:'restore', revision}).error)
  assert.ok(!fs.existsSync(name))
})

test('concurrent windows cannot both replace one revision', async t => {
  const {call, file, env} = fixture(t)
  const path = 'value.txt'
  file(path,'initial')
  const revision = digest('initial')
  const results = await Promise.all(['one','two'].map(text => new Promise((resolve,reject) => {
    const child = spawn(binary, ['save'], {env, timeout:10000})
    let stdout = ''
    child.on('error',reject)
    child.stdout.on('data', data => { stdout += data })
    child.on('close', code => code ? reject(new Error('workspace exited '+code)) : resolve(JSON.parse(stdout)))
    child.stdin.end(JSON.stringify({path,text,revision}))
  })))
  assert.equal(results.filter(r => r.error).length, 1)
  assert.equal(call('read',{path}).revision, results.find(r => r.revision).revision)
})

test('reject traversal, skipped folders, non-regular files, and link targets', t => {
  const {root, base, call} = fixture(t)
  const outside = join(base, 'external.txt')
  fs.writeFileSync(outside,'external')
  fs.symlinkSync(base, join(root, 'escape'))
  fs.symlinkSync(outside, join(root,'linked.txt'))
  fs.symlinkSync(join(base,'missing.txt'), join(root,'dangling.txt'))
  execFileSync('mkfifo',[join(root,'pipe.txt')])
  fs.mkdirSync(join(root,'folder.xml'))
  for (const path of ['../external.txt','a/../../external.txt',outside,'escape/external.txt',
                      'escape/nested/file.java','linked.txt','dangling.txt','pipe.txt','folder.xml',
                      '.git/config.txt','build/output.json','a//b.xml','invalid.exe','a\0file.txt']) {
    assert.ok(call('read',{path}).error, path)
    assert.ok(call('save',{path,text:'new'}).error, path)
    assert.ok(call('save',{path,text:'new',revision:digest('external')}).error, path)
  }
  assert.equal(fs.readFileSync(outside,'utf8'),'external')
  assert.ok(!fs.existsSync(join(base,'nested')))
  assert.ok(!fs.existsSync(join(base,'missing.txt')))
  assert.deepEqual(call('info').files, [])
})

test('binary, malformed UTF-8 and 512 KiB limit are checked on bytes', t => {
  const {call, file} = fixture(t)
  const path = 'limit.txt'
  const text = 'é'.repeat(limit / 2)
  assert.deepEqual(call('save',{path,text}), {revision:digest(text)})
  assert.deepEqual(call('read',{path}), {revision:digest(text),text})
  for (const data of [text+'a','a\0b',null,{}])
    assert.ok(call('save',{path:'invalid.txt', text:data}).error)
  for (const data of [text+'a','x\0y',Buffer.from([0x80]),Buffer.from([0xc0,0x80]),
                      Buffer.from([0xea]),Buffer.from([0xed,0xa0,0x80]),Buffer.from([0xf4,0x90,0x80,0x80])]) {
    file(path,data)
    assert.ok(call('read',{path}).error)
  }
})

test('10,000 files are listed at once and larger projects open by folder', t => {
  const {root, call} = fixture(t)
  for (let i = 0; i < 10000; i++) fs.writeFileSync(join(root,i+'.kt'),'')
  assert.equal(call('info').files.length, 10000)
  assert.equal(call('info').partial, undefined)
  fs.mkdirSync(join(root,'app/src'),{recursive:true})
  fs.writeFileSync(join(root,'app/src/Extra.java'),'')
  const info = call('open',{root})
  assert.equal(info.error, undefined)
  assert.equal(info.partial, true)
  assert.deepEqual(info.files, [])
  const first = call('list',{dir:''})
  assert.deepEqual(first.dirs, ['app'])
  assert.equal(first.files.length, 1999)
  assert.equal(first.next, 2000)
  let count = first.files.length, next = first.next
  while (next !== null) {
    const page = call('list',{dir:'',offset:next})
    assert.deepEqual(page.dirs, [])
    count += page.files.length
    next = page.next
  }
  assert.equal(count, 10000)
  assert.deepEqual(call('list',{dir:'app/src'}), {dir:'app/src',dirs:[],files:['Extra.java'],next:null})
  for (const dir of ['missing','../..','/etc','app/'])
    assert.ok(call('list',{dir}).error, dir)
  assert.deepEqual(call('read',{path:'app/src/Extra.java'}).text, '')
})
