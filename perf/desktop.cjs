// Packaged Linux Bloodroid on an isolated Xvfb display. See README for setup.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { join, resolve } = require('node:path')
const { spawn } = require('node:child_process')
const { setTimeout: sleep } = require('node:timers/promises')
const { once } = require('node:events')
const { stats, run } = require('./common.cjs')
const { screen, connect, metric, now } = require('./display.cjs')
const { builds, copyOrbit, sourceHash } = require('./builds.cjs')
const baseline = require('./orbit.json')

const selectJava = `(() => {
  if (document.getElementById('status')?.textContent !== 'Ready') return false
  const tab = [...document.querySelectorAll('#tabs button')].find(b => b.innerText.includes('MainActivity.java'))
  if (!tab) return false
  tab.click()
  return true
})()`
const editor = "document.querySelector('.bs-input')"
const java = "document.title.startsWith('Orbit') && "+editor+"?.value.startsWith('package com.example.orbit;')"
const cursor = editor+'.selectionStart'
const index = "performance.getEntriesByName('bloodroid-index')[0]?.duration"

async function launch(exe, project, profile, display, rows, prefix, active) {
  fs.mkdirSync(profile,{recursive:true})
  const env = { ...process.env, HOME:profile, XDG_CACHE_HOME:join(profile,'.cache'),
    XDG_CONFIG_HOME:join(profile,'.config'), XDG_DATA_HOME:join(profile,'.local/share') }
  const log = fs.openSync(prefix+'.log','w')
  const args = ['--remote-debugging-port=0',project]
  if (process.env.NO_SANDBOX==='1') args.unshift('--no-sandbox')
  await sleep(500)
  const start = now()
  const proc = spawn(exe,args,{env,stdio:['ignore',log,'pipe']})
  const exit = once(proc,'exit')
  let stderr = '', cdp
  proc.stderr.on('data',data => { fs.writeSync(log,data); stderr += data })
  try {
    let first
    let selected = false
    const record = {}
    for (;;) {
      assert.ok(now()-start < 22 && proc.exitCode===null,'Startup failed, see '+prefix+'.log')
      const port = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/.exec(stderr)?.[1]
      if (!cdp && port) cdp = await connect(port)
      if (cdp && !selected) selected = await cdp.evaluate(selectJava)
      if (selected) {
        if (!rows) {
          if (await cdp.evaluate(java)) {
            await sleep(1000)
            break
          }
        } else if (display.visible(rows)) {
          first ??= now()-start
          if (now()-start-first >= 0.04) {
            record.startup = first
            record.confirmed = now()-start
            break
          }
        } else first = undefined
      }
      await sleep(15)
    }
    assert.ok(await cdp.evaluate(java),'Expected Java editor on Orbit')
    display.save(prefix+'-start')
    if (!rows) return display.calibrate()
    await sleep(active ? 20000 : 5000)
    record.index = (await cdp.evaluate(index))/1000
    assert.ok(record.index>0,'Missing successful index measure')
    if (active) {
      run('xdotool',['mousemove','755','322','click','1','key','ctrl+Home','mousemove','10','10'])
      await sleep(2000)
      assert.equal(await cdp.evaluate(cursor),0)
      record.idle = await metric(proc.pid,false)
      assert.equal(await cdp.evaluate(cursor),0)
      record.active = await metric(proc.pid,true)
      record.cursor = await cdp.evaluate(cursor)
      assert.ok(await cdp.evaluate(java) && record.cursor === 1257,'Expected Java line 41 after 120 arrows')
      display.save(prefix+'-moved')
      run('xdotool',['key','ctrl+Home'])
      await sleep(3000)
      record.gradle = builds(project)
    }
    return record
  } catch (err) {
    display.save(prefix+'-failed')
    throw err
  } finally {
    cdp?.close()
    proc.kill('SIGTERM')
    const kill = setTimeout(()=>proc.kill('SIGKILL'),12000)
    const [code] = await exit
    clearTimeout(kill)
    fs.closeSync(log)
    assert.equal(code,0,'Unexpected exit, see '+prefix+'.log')
  }
}

function summary(samples) {
  const rows = {}
  for (const [name,values] of Object.entries(samples)) {
    const row = rows[name] = stats(values)
    for (const key of ['studio','bloodroid010']) {
      const median = stats(baseline[key][name]).median
      row[key] = {median,changePct:100*(row.median/median-1)}
    }
  }
  return rows
}

async function main() {
  const [root, source, fb, destination] = process.argv.slice(2)
  assert.ok(destination,'node perf/desktop.cjs unpacked-deb-root Orbit Xvfb_screen0 new-results-dir')
  const exe = resolve(root,'opt/bloodroid-studio/bloodroid-studio')
  fs.accessSync(exe,fs.constants.X_OK)
  assert.equal(sourceHash(source),baseline.sourceHash,'Orbit source differs from baselines')
  const count = Number(process.env.RUNS || 3)
  assert.ok(count>0 && Number.isInteger(count))
  const output = resolve(destination)
  fs.mkdirSync(output,{mode:0o700})
  const scratch = fs.mkdtempSync(join(output,'work-'))
  const display = screen(fb)
  const profile = join(scratch,'profile')
  const trials = {cold:[],warm:[]}
  const installedBytes = Number(run('du',['-sb',root]).output.toString().split('\t')[0])
  try {
    const project = copyOrbit(source,scratch,true)
    // Populate the daemon, project state and filesystem caches before all trials.
    builds(project)
    const rows = await launch(exe,project,profile,display,null,join(output,'pilot'),false)
    for (const phase of ['cold','warm']) {
      for (let i=1; i<=count; ++i) {
        if (phase==='cold') fs.rmSync(profile,{recursive:true,force:true})
        const prefix = join(output,phase+i)
        const r = await launch(exe,project,profile,display,rows,prefix,phase==='warm')
        r.profileBytes = Number(run('du',['-sb',profile]).output.toString().split('\t')[0])
        r.cacheBytes = Number(run('du',['-sb',join(profile,'.cache')]).output.toString().split('\t')[0])
        fs.writeFileSync(prefix+'.json',JSON.stringify(r,null,2))
        trials[phase].push(r)
        assert.equal(sourceHash(project),baseline.sourceHash)
      }
    }
    const {cold,warm} = trials
    const result = summary({
      installedBytes:[installedBytes],
      ...(process.env.DEB ? {archiveBytes:[fs.statSync(process.env.DEB).size]} : {}),
      profileBytes:warm.map(t=>t.profileBytes), cacheBytes:warm.map(t=>t.cacheBytes),
      coldSeconds:cold.map(t=>t.startup), warmSeconds:warm.map(t=>t.startup),
      coldIndexSeconds:cold.map(t=>t.index), warmIndexSeconds:warm.map(t=>t.index),
      idleMiB:warm.map(t=>t.idle.pssMiB.median), idleCorePct:warm.map(t=>t.idle.corePct),
      activeCorePct:warm.map(t=>t.active.corePct),
      cleanSeconds:warm.map(t=>t.gradle.clean.seconds), editSeconds:warm.map(t=>t.gradle.edit.seconds)
    })
    fs.writeFileSync(join(output,'summary.json'),JSON.stringify(result,null,2))
    console.log(JSON.stringify(result,null,2))
  } finally {
    display.close()
    fs.rmSync(scratch,{recursive:true,force:true})
  }
}

if (require.main === module) main().catch(err=>{console.error(err);process.exitCode=1})
module.exports = { launch, summary }
