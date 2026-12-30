const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')

function stats(samples) {
  assert.ok(samples.length && samples.every(Number.isFinite))
  const sorted = samples.toSorted((a,b) => a-b)
  const mid = Math.floor(samples.length / 2)
  const median = samples.length % 2 ? sorted[mid] : (sorted[mid-1] + sorted[mid]) / 2
  return { median, p95: sorted[Math.ceil(samples.length * 0.95) - 1], samples }
}

function workerEnv(exe, project, scratch) {
  const bin = path.dirname(exe)
  const env = { ...process.env, BS_APP: path.dirname(bin), BS_BIN: bin,
    BS_PROJECT: project, BS_KEY: 'benchmark', BS_OS: process.platform === 'darwin' ? 'mac' : 'linux',
    BS_SESSION: path.join(scratch,'session'), BS_DATA: path.join(scratch,'bloodroid-studio') }
  for (const dir of [env.BS_SESSION, env.BS_DATA]) fs.mkdirSync(dir,{recursive:true, mode:0o700})
  return env
}

function run(exe, args, options) {
  const start = performance.now()
  const output = execFileSync(exe, args, { maxBuffer: 32 * 1024 ** 2, timeout: 120000, ...options })
  return { output, seconds: (performance.now() - start) / 1000 }
}

module.exports = { stats, workerEnv, run }
