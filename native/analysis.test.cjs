// Direct worker contract tests. No running desktop or Android SDK required.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const { resolve } = require('node:path')

function call(op, request, env = {}) {
  const stdout = execFileSync(resolve(__dirname, '../build/analysis'), [op], {
    env: { ...process.env, BS_PROJECT: '', BS_SESSION: '', ...env },
    input: JSON.stringify(request), timeout: 12000, maxBuffer: 32 * 1024 * 1024
  })
  return JSON.parse(stdout)
}

test('UTF-16 token ranges and symbol positions', () => {
  const text = '/* 🌻 */ fun café() { println("}") }'
  const result = call('analyze', { path: 'Main.kt', text })
  assert.deepEqual(result.tokens[1], { kind: 'keyword', start: 9, end: 12 })
  assert.deepEqual(result.symbols, [{ line: 1, column: 14, kind: 'symbol', name: 'café' }])
  assert.deepEqual(result.diagnostics, [])
  const t = result.tokens.at(-1)
  assert.equal(text.slice(t.start, t.end), '"}"')
})

test('incomplete code, diagnostic order and response limits', () => {
  const analyze = text => call('analyze', { path: 'App.java', text })
  const broken = analyze('class A {\n String x = "unfinished\n')
  assert.deepEqual(broken.diagnostics.map(d => d.line), [2, 1])
  assert.equal(analyze('}'.repeat(500)).diagnostics.length, 100)
  assert.equal(analyze('class A {}\n'.repeat(600)).symbols.length, 500)
  assert.match(analyze('x'.repeat(524289)).error, /512 KiB/)
})

test('Android XML validation keeps partial symbols and reports UTF-16 columns', () => {
  const analyze = text => call('analyze', { path: 'page.xml', text })
  const broken = analyze('<View>\n  😀</Other>')
  assert.equal(broken.symbols[0].name, 'View')
  assert.equal(broken.diagnostics[0].column, 7)
  for (const text of ['<x>', '<x a="1" a="2"/>', '<x>&foo;</x>',
    '<?xml version="1.0" encoding="missing"?><x/>', '<!DOCTYPE test><test/>']) {
    assert.ok(analyze(text).diagnostics.length, text)
  }
  assert.deepEqual(analyze('<View text="é &amp; 🌻"><!-- > --><![CDATA[<]]></View>').diagnostics, [])
})
