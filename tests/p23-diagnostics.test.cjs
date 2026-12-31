// Direct native contract. No downloads, build scripts or running desktop required.
const {test} = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {execFileSync} = require('node:child_process')
const {fixture, app} = require('./session.cjs')

const worker = path.join(app, 'build/diagnostics')
const file = 'app/src/main/java/Hello.java'
const kotlin = 'app/src/main/kotlin/Hello.kt'
const saved = 'class Hello {}'
function setup(t) {
  const f = fixture(t)
  f.write(file, saved)
  f.write(kotlin, saved)
  const env = {...f.env, BS_PROJECT:f.project, BS_KEY:'window', JAVA_HOME:f.tools}
  const call = (fields = {}, overrides = {}) => JSON.parse(execFileSync(worker, ['diagnostics'], {
    input:JSON.stringify({key:'window', trust:true, path:file, text:saved, revision:1, ...fields}),
    env:{...env, ...overrides}, timeout:30000
  }))
  const stub = (body, program = 'javac') => {
    const tool = f.write('bin/' + program, '#!/bin/sh\nset -eu\n' + body, f.tools)
    fs.chmodSync(tool, 0o700)
  }
  return {...f, env, call, stub}
}

test('deny untrusted, stale, unsafe or oversized requests before launching a tool', t => {
  const {call, stub, env, project} = setup(t)
  stub('touch "$BS_SESSION/launched"')
  fs.symlinkSync(path.join(project, file), path.join(project, 'Link.java'))
  fs.symlinkSync(path.dirname(path.join(project, file)), path.join(project, 'dir'))
  for (const trust of [undefined, false, 'true', 1]) assert.match(call({trust}).error, /trust/i)
  assert.match(call({key:'expired'}).error, /project/i)
  for (const path of ['../Hello.java', '/Hello.java', 'build.gradle.kts', 'Link.java',
    'dir/Hello.java', 'Missing.kt', 'a\n.java', 'a.java\u0000.kt', 1]) assert.ok(call({path}).error)
  for (const text of [undefined, null, {}, 'a\0b', '😀'.repeat(131073)]) assert.ok(call({text}).error)
  for (const revision of [undefined, '1', -1, 1.5, 2147483648]) assert.ok(call({revision}).error)
  assert.ok(!fs.existsSync(path.join(env.BS_SESSION, 'launched')))
})

test('compiler unavailable or failing never looks like a clean check', t => {
  const {call, stub} = setup(t)
  assert.match(call().error, /JDK/)
  stub('exit 0', 'java')
  assert.match(call({path:kotlin}).error, /Kotlin/)
  stub('echo "failure containing secrets" >&2; exit 2')
  const error = call().error
  assert.ok(error)
  assert.doesNotMatch(error, /secrets/)
  stub('echo "Other.java:1: error: missing" >&2; exit 1')
  assert.ok(call().error)
  stub('head -c 600000 /dev/zero >&2')
  assert.match(call().error, /large|limit/i)
})

test('only the editor snapshot and fixed arguments reach the compiler in private scratch', t => {
  const {call, stub, env, write, read} = setup(t)
  write('gradlew', '#!/bin/sh\ntouch "$BS_SESSION/ran-gradle"')
  fs.chmodSync(path.join(env.BS_PROJECT, 'gradlew'), 0o700)
  stub(`
    case "$PWD" in "$BS_SESSION"/*) ;; *) exit 1 ;; esac
    test -z "\${JAVA_TOOL_OPTIONS:-}\${JDK_JAVAC_OPTIONS:-}\${JDK_JAVA_OPTIONS:-}\${_JAVA_OPTIONS:-}\${CLASSPATH:-}"
    test "$(cat source/Hello.java)" = 'class Dirty {}'
    printf '%s\\n' "$@" > "$BS_SESSION/args"
    pwd > "$BS_SESSION/work"
    echo 'source/Hello.java:1: warning: test message' >&2
    echo 'class Dirty {}' >&2
    echo '      ^' >&2
  `)
  const result = call({text:'class Dirty {}', revision:0, args:['-processor', 'Bad'], root:'/'}, {
    JAVA_TOOL_OPTIONS:'bad', JDK_JAVAC_OPTIONS:'bad', JDK_JAVA_OPTIONS:'bad', _JAVA_OPTIONS:'bad', CLASSPATH:'bad'
  })
  assert.equal(result.revision, 0)
  assert.equal(result.diagnostics[0].severity, 'warning')
  const session = name => fs.readFileSync(path.join(env.BS_SESSION, name), 'utf8')
  assert.match(session('args'), /^-proc:none$/m)
  assert.doesNotMatch(session('args'), /Bad|processor\n/)
  assert.ok(!fs.existsSync(session('work').trim()))
  assert.ok(!fs.existsSync(path.join(env.BS_SESSION, 'ran-gradle')))
  assert.equal(read(file), saved)
})

function apply(text, diagnostic) {
  assert.ok(diagnostic.fixes[0].title)
  const [change] = diagnostic.fixes[0].changes
  assert.equal(change.path, diagnostic.path)
  assert.equal(text.slice(change.start, change.end), change.before)
  return text.slice(0, change.start) + change.text + text.slice(change.end)
}

function installed(t) {
  const javac = process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, 'bin/javac') : '/usr/bin/javac'
  if (!fs.existsSync(javac)) return t.skip('No local JDK')
  const home = path.dirname(path.dirname(fs.realpathSync(javac)))
  return {JAVA_HOME:home, BS_ANDROID_JAR:process.env.BS_ANDROID_JAR || ''}
}

test('real javac reports UTF-16 offsets in a dirty buffer and accepts the fix', t => {
  const tools = installed(t)
  if (!tools) return
  const {call, read} = setup(t)
  const line = '\tString face = "😀"'
  const text = 'public class Hello {\n' + line + '\n}'
  const result = call({text, revision:42}, tools)
  assert.equal(result.compiler, 'javac')
  assert.equal(result.path, file)
  assert.equal(result.revision, 42)
  const [d] = result.diagnostics
  assert.equal(d.path, file)
  assert.equal(d.line, 2)
  assert.equal(d.column, line.length + 1)
  assert.equal(d.start, text.indexOf('\n}'))
  assert.equal(d.severity, 'error')
  assert.match(d.message, /;/)
  assert.deepEqual(call({text:apply(text,d), revision:43}, tools).diagnostics, [])
  assert.equal(read(file), saved)
})

test('real Kotlin compiler reports and repairs an unresolved type in a dirty buffer', t => {
  const tools = installed(t)
  if (!tools) return
  const {BS_KOTLIN_CP, BS_KOTLIN_STDLIB} = process.env
  if (!BS_KOTLIN_CP || !BS_KOTLIN_STDLIB) return t.skip('No local Studio Kotlin classpath')
  Object.assign(tools, {BS_KOTLIN_CP, BS_KOTLIN_STDLIB})
  const {call, read} = setup(t)
  const text = 'class Hello {\n\t/* 😀 */ val now = Date()\n}'
  const result = call({text, path:kotlin}, tools)
  assert.equal(result.compiler, 'kotlinc', result.error)
  const [d] = result.diagnostics
  assert.equal(d.path, kotlin)
  assert.equal(d.line, 2)
  assert.equal(d.column, text.split('\n')[1].indexOf('Date') + 1)
  assert.equal(d.start, text.indexOf('Date'))
  assert.equal(d.severity, 'error')
  assert.match(d.message, /unresolved/i)
  assert.deepEqual(call({text:apply(text,d), path:kotlin, revision:2}, tools).diagnostics, [])
  assert.equal(read(kotlin), saved)
})

test('cancel the entire compiler group and safely reclaim interrupted scratch', async t => {
  const {spawn} = require('node:child_process')
  const {setTimeout:pause} = require('node:timers/promises')
  const {call, stub, env, read} = setup(t)
  const marker = path.join(env.BS_SESSION, 'started')
  stub('pwd > "$BS_SESSION/started"\nexec sleep 15')
  const child = spawn(worker, ['diagnostics'], {env, detached:true})
  const done = new Promise((resolve, reject) => {
    child.once('exit', (code, signal) => resolve(signal))
    child.once('error', reject)
  })
  child.stdin.end(JSON.stringify({key:'window', trust:true, path:file, text:saved, revision:1}))
  let scratch
  try {
    for (let i=0; i<200 && !fs.existsSync(marker); i++) await pause(10)
    scratch = fs.readFileSync(marker, 'utf8').trim()
    assert.ok(scratch.startsWith(env.BS_SESSION + path.sep))
    assert.equal(fs.statSync(scratch).mode & 0o777, 0o700)
    assert.match(call().error, /already running/)
  } finally {
    if (child.pid && child.exitCode === null) process.kill(-child.pid, 'SIGKILL')
    assert.equal(await done, 'SIGKILL')
  }
  fs.symlinkSync(env.BS_PROJECT, path.join(scratch, 'linked'))
  stub('test ! -e linked')
  assert.deepEqual(call({revision:2}).diagnostics, [])
  assert.equal(read(file), saved)
  assert.ok(!fs.existsSync(scratch))
})

test('filter unrelated files, impossible locations and split UTF-16 characters', t => {
  const {call, stub} = setup(t)
  stub(`cat >&2 <<'END'
source/Other.kt:1:1: error: another file
source/Hello.kt:1:2: error: split surrogate
source/Hello.kt:1:40: error: past line end
source/Hello.kt:3:1: error: past EOF
source/Hello.kt:2:1: error: unresolved reference 'Date'.
source/Hello.kt:1:4: warning: example
END
exit 1`, 'java')
  const result = call({path:kotlin, text:'😀 x\nDate()'}, {
    BS_KOTLIN_CP:'/stub.jar', BS_KOTLIN_STDLIB:worker
  })
  assert.deepEqual(result.diagnostics.map(d => [d.line, d.column, d.start, d.end]),
    [[2,1,5,9],[1,4,3,4]])
  assert.equal(result.diagnostics[1].severity, 'warning')
  assert.equal(apply('😀 x\nDate()', result.diagnostics[0]), '😀 x\njava.util.Date()')
})

test('refuse scratch in the project and leave existing files intact', t => {
  const {call, env, write, read} = setup(t)
  write('session/diagnostics/keep', 'user file')
  assert.match(call({}, {BS_SESSION:path.join(env.BS_PROJECT,'session')}).error, /scratch/)
  assert.equal(read('session/diagnostics/keep'), 'user file')
})
