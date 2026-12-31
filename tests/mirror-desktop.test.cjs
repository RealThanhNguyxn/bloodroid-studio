const {test} = require('node:test')
const assert = require('node:assert/strict')
const {measure} = require('./mirror-desktop-metrics.cjs')

test('visible transitions per second exclude repeated IDs and include time spent frozen', () => {
  const trace = {
    start:100, end:600,
    source:[[0,50],[1,100],[1,110],[2,200],[3,300],[4,400],[5,500],[6,600]],
    mirror:[[0,120],[1,160],[1,180],[3,330],[3,560],[4,600],[5,620]]
  }
  // Count ID 0 for FPS only and IDs 4,5 for latency only. ID 2 is missing.
  assert.deepEqual(measure(trace), {sourceFps:10,mirrorFps:6,matched:4,missed:1,p50Ms:60,p95Ms:200,maxMs:200})
  assert.deepEqual(measure({...trace,mirror:[]}),
    {sourceFps:10,mirrorFps:0,matched:0,missed:5,p50Ms:null,p95Ms:null,maxMs:null})
})

test('reject stale frames, mismatched clocks, unknown IDs and invalid measurement windows', () => {
  const trace = {start:0,end:100,source:[[1,10],[2,20]],mirror:[[1,30]]}
  for (const mirror of [[[2,30],[1,40]],[[1,30],[2,25]],[[1,5]],[[3,50]],[[1,NaN]]]) {
    assert.throws(() => measure({...trace,mirror}))
  }
  for (const start of [100,NaN,90]) assert.throws(() => measure({...trace,start}))
})

test('fixture includes Annex B access units with parameter sets, IDRs and inter frames', () => {
  const frames = require('./mirror-desktop-adb.cjs').units()
  assert.equal(frames.length, 96)
  for (const [i, frame] of frames.entries()) {
    const types = Array.from(frame.toString('latin1').matchAll(/\x00\x00\x01([\s\S])/g), m => m[1].charCodeAt(0) & 31)
    assert.deepEqual(types, i%24 === 0 ? [9,7,8,5] : [9,1])
  }
})
