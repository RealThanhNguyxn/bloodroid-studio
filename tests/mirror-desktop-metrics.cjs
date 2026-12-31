// Inputs are first-visible frame IDs and timestamps in ms on one clock.
// Capture guard intervals on both sides of [start,end) to avoid edge bias.
function measure({source, mirror, start, end}) {
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) throw Error('Invalid time window')
  function firstSeen(samples) {
    const frames = new Map()
    let lastTime = -Infinity, lastId = -1
    for (const [id, time] of samples) {
      if (!Number.isSafeInteger(id) || id < 0 || id < lastId) throw Error('Invalid or stale frame ID')
      if (!Number.isFinite(time) || time < lastTime) throw Error('Invalid timestamp')
      if (!frames.has(id)) frames.set(id, time)
      lastTime = time
      lastId = id
    }
    return frames
  }
  const src = firstSeen(source), dst = firstSeen(mirror)
  const inside = time => time >= start && time < end
  const count = frames => [...frames.values()].filter(inside).length
  const fps = frames => count(frames) * 1000 / (end - start)
  if (!count(src)) throw Error('Empty source window')
  const lag = []
  for (const [id, time] of dst) {
    if (!src.has(id) || time < src.get(id)) throw Error('Unmatched or early mirror frame')
    if (inside(src.get(id))) lag.push(time - src.get(id))
  }
  lag.sort((a,b) => a-b)
  const percentile = p => lag[Math.ceil(p * lag.length) - 1] ?? null
  return {sourceFps:fps(src), mirrorFps:fps(dst), matched:lag.length, missed:count(src)-lag.length,
    p50Ms:percentile(.5), p95Ms:percentile(.95), maxMs:lag.at(-1) ?? null}
}
module.exports = {measure}

if (require.main === module) {
  const trace = JSON.parse(require('node:fs').readFileSync(process.argv[2], 'utf8'))
  console.log(JSON.stringify(measure(trace), null, 2))
}
