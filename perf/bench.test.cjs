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
  assert.equal(rows.warmSeconds.studio.median,5.263677921999999)
  assert.equal(rows.warmSeconds.studio.changePct.toFixed(3),'-94.553')
  assert.equal(rows.cleanSeconds.studio.changePct.toFixed(2),'1.26')
})

test('Studio activity interval includes gaps and excludes previous launches', () => {
  const { indexing } = require('./studio.cjs')
  function event(start,end,isCancelled=false) {
    const timestamp = ms => '2026-12-30T00:00:00.'+ms+'Z'
    return {type:'Scanning',projectIndexingActivityHistory:{projectName:'Orbit',
      times:{updatingStart:timestamp(start),updatingEnd:timestamp(end),isCancelled}}}
  }
  const epoch = Date.parse('2026-12-30T00:00:00.100Z')
  const r = indexing([event('001','004'),event('150300','300'),event('310','400500')],epoch)
  assert.equal(r.activities.length,2)
  assert.ok(Math.abs(r.index-0.2502)<1e-9)
  assert.throws(()=>indexing([event('150','160',true)],epoch))
})
