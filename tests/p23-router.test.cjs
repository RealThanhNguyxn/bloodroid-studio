const {test} = require('node:test')
const assert = require('node:assert/strict')
const {session} = require('./session.cjs')

test('scoped workers reject stale keys and require explicit consent', t => {
  const {denied} = session(t,true)
  for (const op of ['code','vcs','diagnostics']) {
    assert.match(denied(op,{key:'stale',trust:true}), /Project changed/)
  }
  for (const trust of [false,null,1,'true',undefined]) {
    for (const op of ['vcs','diagnostics']) {
      assert.match(denied(op,{trust}), /confirmation required/)
    }
  }
  assert.match(denied('diagnostics',{trust:true,text:'a'.repeat(524289)}), /512 KiB/)
})
