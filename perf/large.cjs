// Large-project requests against the native workers. See README.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { join, resolve, dirname } = require('node:path')
const { spawnSync } = require('node:child_process')

const [build, scratch] = process.argv.slice(2)
assert.ok(build && scratch, 'usage: node perf/large.cjs <build dir> <scratch dir>')
const total = Number(process.env.FILES || 100000)
const root = fs.realpathSync(fs.mkdirSync(scratch, { recursive: true }) || scratch) + '/project-' + total
const data = join(scratch, 'data-' + total), session = join(scratch, 'session')
const timer = fs.existsSync('/usr/bin/time') ? '/usr/bin/time' : null

function write(path, text) {
  fs.mkdirSync(dirname(path), { recursive: true })
  fs.writeFileSync(path, text)
}

// Modules of 500 files: Kotlin and Java sources, layouts, values and output
// folders that must be skipped.
function generate() {
  if (fs.existsSync(join(root, 'settings.gradle'))) return
  const modules = Math.max(1, Math.floor(total / 500)), per = Math.floor(total / modules)
  for (let m = 0; m < modules; m++) {
    const base = join(root, 'm' + m, 'src/main')
    write(join(root, 'm' + m, 'build/generated/Gen.java'), 'class Gen {}\n')
    write(join(root, 'm' + m, 'node_modules/x/index.json'), '{}\n')
    for (let i = 0; i < per; i++) {
      const pkg = `com.synth.m${m}.p${Math.floor(i / 40)}`, dir = join(base, 'java', ...pkg.split('.'))
      const group = Math.floor(i / 10)
      if (i % 10 < 6) {
        const methods = Array.from({ length: 30 }, (_, k) =>
          `    fun compute${k}(a: Int, b: Int): Int { val sum = a + b * ${k}; return if (sum > id) sum else id }`)
        write(join(dir, `Screen${m}x${i}.kt`), `package ${pkg}\n\nclass Screen${m}x${i}(private val id: Int) {\n` +
          `    val title = R.string.title_${m}_${group}\n    val layout = R.layout.screen_${m}_${group}\n${methods.join('\n')}\n}\n`)
      } else if (i % 10 < 8) {
        const methods = Array.from({ length: 20 }, (_, k) => `    public int get${k}() { int local = value + ${k}; return local; }`)
        write(join(dir, `Model${m}x${i}.java`), `package ${pkg};\n\npublic class Model${m}x${i} {\n    private int value;\n${methods.join('\n')}\n}\n`)
      } else if (i % 10 === 8) {
        write(join(base, `res/layout/screen_${m}_${group}.xml`),
          `<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android" android:id="@+id/root_${m}_${i}">\n` +
          `  <TextView android:text="@string/title_${m}_${group}"/>\n</LinearLayout>\n`)
      } else {
        write(join(base, `res/values/strings_${i}.xml`), `<resources>\n  <string name="title_${m}_${group}">Title</string>\n</resources>\n`)
      }
    }
  }
  write(join(root, 'settings.gradle'), '')
}

let peak = 0
function call(worker, op, request = {}) {
  const exe = resolve(build, worker), report = join(scratch, 'rss')
  const env = { ...process.env, BS_PROJECT: root, BS_SESSION: session, BS_DATA: data, BS_KEY: 'perf' }
  const run = timer ? spawnSync(timer, ['-f', '%M', '-o', report, exe, op], { env, input: JSON.stringify(request), maxBuffer: 64 << 20 })
    : spawnSync(exe, [op], { env, input: JSON.stringify(request), maxBuffer: 64 << 20 })
  assert.equal(run.status, 0, String(run.stderr))
  if (timer) peak = Math.max(peak, Number(fs.readFileSync(report, 'utf8').trim().split('\n').pop()))
  const result = JSON.parse(run.stdout)
  assert.equal(result.error, undefined, result.error)
  return result
}

function pass(label) {
  peak = 0
  const start = process.hrtime.bigint()
  let steps = 0, result
  do { result = call('analysis', 'index', { progress: true }); steps++ } while (result.pending)
  const ms = Number(process.hrtime.bigint() - start) / 1e6
  console.log(`${label}: ${ms.toFixed(0)} ms, ${steps} steps, worker peak ${(peak / 1024).toFixed(1)} MiB, ` +
    `${(result.total?.symbols ?? result.symbols.length)} symbols`)
  return result
}

generate()
for (const dir of [data, session]) { fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true }) }
peak = 0
let start = process.hrtime.bigint()
const info = call('workspace', 'info')
console.log(`listing: ${(Number(process.hrtime.bigint() - start) / 1e6).toFixed(0)} ms, ` +
  (info.partial ? 'by folder' : info.files.length + ' files') + `, worker peak ${(peak / 1024).toFixed(1)} MiB`)
const cold = pass('cold index')
const warm = pass('unchanged')
assert.deepEqual(warm, cold)
const edited = join(root, 'm0/src/main/res/values/strings_9.xml')
const before = fs.readFileSync(edited, 'utf8')
fs.writeFileSync(edited, before.replace('title_0_0', 'title_changed'))
pass('one edit')
fs.writeFileSync(edited, before)
peak = 0
start = process.hrtime.bigint()
let found = 0, cursor
do {
  const step = call('analysis', 'search', { query: 'Screen0x10', ...(cursor ? { cursor, found } : {}) })
  found += step.hits.length
  cursor = step.next
} while (cursor && found < 200)
console.log(`search: ${(Number(process.hrtime.bigint() - start) / 1e6).toFixed(0)} ms, ${found} hits, worker peak ${(peak / 1024).toFixed(1)} MiB`)
