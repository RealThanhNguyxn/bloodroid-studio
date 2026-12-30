const test = require('node:test')
const assert = require('node:assert/strict')
const { stats } = require('./common.cjs')
const { summary } = require('./desktop.cjs')
const baseline = require('./orbit.json')

test('median and nearest-rank p95 do not mutate observations', () => {
  const values = Array.from({length:20}, (_,i)=>20-i)
  const result = stats(values)
  assert.equal(result.median,10.5)
  assert.equal(result.p95,19)
  assert.equal(values[0],20)
  assert.throws(()=>stats([NaN]))
  assert.throws(()=>stats([]))
})

test('compare medians to each saved baseline with the baseline as denominator', () => {
  const rows = summary(baseline.bloodroid010)
  for (const result of Object.values(rows)) assert.equal(result.bloodroid010.changePct,0)
  assert.equal(rows.warmSeconds.median,0.28673675295431167)
  assert.equal(rows.warmSeconds.studio.median,5.592315090005286)
  assert.equal(rows.warmSeconds.studio.changePct.toFixed(3),'-94.873')
  assert.equal(rows.cleanSeconds.studio.changePct.toFixed(2),'0.74')
})
