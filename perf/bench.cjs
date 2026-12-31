// Time one-shot Blood analysis including process launch, stdin, stdout and exit.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { stats, workerEnv, run } = require('./common.cjs')

const repeat = (n, f) => Array.from({length:n}, (_,i) => f(i)).join('')
const java = 'class MainActivity extends Activity {\n    int count; TextView title;\n' +
  repeat(128, i => '    public void show'+i+'(View v) { title.setText("Step '+i+'"); count += '+i+'; }\n') + '}\n'
const xml = '<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android">\n' +
  repeat(96, i => '    <TextView android:id="@+id/item'+i+'" android:text="@string/item'+i+
    '" android:layout_width="match_parent" android:layout_height="wrap_content"/>\n') + '</LinearLayout>\n'
const corpus = ('    // ' + 'activity '.repeat(512) + 'MainActivity\n').repeat(56)
const cases = [
  ['empty', 'analyze', {path:'Empty.java', text:''}, r => r.tokens.length === 0],
  ['java', 'analyze', {path:'Main.java', text:java}, r => r.tokens.length > 128 && !r.diagnostics.length],
  ['xml', 'analyze', {path:'view.xml', text:xml}, r => r.tokens.length > 96 && !r.diagnostics.length],
  ['comment', 'analyze', {path:'Long.java', text:'//'+'x'.repeat(262144)}, r => r.tokens[0].end === 262146],
  ['unicode', 'analyze', {path:'Main.java', text:'/* 🌻 */ class Café {}'}, r => r.tokens[1].start === 9],
  ['error', 'analyze', {path:'bad.xml', text:'<View>\n  😀</Other>'}, r => r.diagnostics.length > 0],
  ['search', 'search', {query:'mainactivity', edits:{}}, r => r.hits.length === 56 && !r.skipped],
  ['edits', 'search', {query:'😀', edits:{'Main.java':'é😀'}}, r => r.hits.length === 1 && r.hits[0].column === 2],
  ['index', 'index', {}, r => r.symbols.length >= 128 && Array.isArray(r.diagnostics)],
  ['cachedIndex', 'index', {}, r => r.symbols.length >= 128 && Array.isArray(r.diagnostics)]
]

function fixture(root) {
  const layout = path.join(root,'app/src/main/res/layout')
  fs.mkdirSync(layout,{recursive:true})
  fs.writeFileSync(path.join(root,'Main.java'), corpus)
  for (let i = 0; i < 128; ++i) {
    fs.writeFileSync(path.join(layout,'screen'+i+'.xml'),
      '<TextView xmlns:android="http://schemas.android.com/apk/res/android" android:id="@+id/view'+i+'"/>')
  }
}

function bench(scratch, files, rounds) {
  const root = path.join(scratch, 'Project')
  fixture(root)
  const tools = files.map((file,i) => {
    const exe = path.resolve(file)
    return {exe, env:workerEnv(exe,root,path.join(scratch,String(i))), bytes:fs.statSync(exe).size, workloads:{}}
  })
  for (const [label, op, request, valid] of cases) {
    const input = Buffer.from(JSON.stringify(request))
    const samples = tools.map(() => [])
    let reference
    for (let round = -3; round < rounds; ++round) {
      for (let j = 0; j < tools.length; ++j) {
        const i = (j + round + 3) % tools.length
        const {exe, env} = tools[i]
        if (label === 'index') {
          // A first index: neither the session nor the persistent store exists.
          fs.rmSync(env.BS_SESSION,{recursive:true,force:true})
          fs.mkdirSync(env.BS_SESSION,{mode:0o700})
          fs.rmSync(path.join(env.BS_DATA,'index'),{recursive:true,force:true})
        }
        const {output, seconds} = run(exe, [op], {env, input, cwd:env.BS_APP})
        if (!reference) {
          const result = JSON.parse(output)
          assert.ok(!result.error && valid(result), label + ': ' + output.toString('utf8',0,256))
          reference = output
        }
        assert.ok(output.equals(reference), label + ' output changed in ' + exe)
        if (round >= 0) samples[i].push(seconds * 1000)
      }
    }
    tools.forEach((tool,i) => {
      tool.workloads[label] = {inputBytes:input.length, outputBytes:reference.length, ms:stats(samples[i])}
    })
  }
  return tools.map(({exe, bytes, workloads}) => ({exe, bytes, workloads}))
}

const rounds = Number(process.env.RUNS || 31)
assert.ok(Number.isInteger(rounds) && rounds > 0 && process.argv.length > 2, 'RUNS=31 node perf/bench.cjs build/analysis [candidate ...]')
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'analysis-'))
try {
  console.log(JSON.stringify(bench(scratch, process.argv.slice(2), rounds), null, 2))
} finally {
  fs.rmSync(scratch,{recursive:true, force:true})
}
