// Run only on trusted Orbit benchmark fixtures. Never change the original project.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { join, resolve } = require('node:path')
const { tmpdir } = require('node:os')
const { run, workerEnv, stats } = require('./common.cjs')
const { createHash } = require('node:crypto')

function sourceHash(project) {
  const dir = join(project, 'app/src')
  const hash = createHash('sha256')
  for (const name of fs.readdirSync(dir,{recursive:true}).sort()) {
    const file = join(dir,name)
    if (fs.statSync(file).isFile()) hash.update(name).update('\0').update(fs.readFileSync(file))
  }
  return hash.digest('hex')
}

function copyOrbit(source, dir, gradle) {
  const project = join(dir,'Orbit')
  const files = ['app/src','settings.gradle','app/build.gradle']
  if (gradle) files.push('build.gradle','gradle.properties','gradlew','gradlew.bat','gradle','local.properties')
  for (const name of files) fs.cpSync(join(source,name),join(project,name),{recursive:true})
  if (gradle) fs.copyFileSync(join(source,'../debug.keystore'),join(dir,'debug.keystore'))
  return project
}

function verify(apk, text) {
  run('apksigner',['verify',apk])
  run('zipalign',['-c','4',apk])
  const dump = run('aapt',['dump','--values','resources',apk]).output
  assert.ok(dump.includes(text), 'APK has stale resources')
  assert.match(run('aapt',['dump','badging',apk]).output.toString(), /package: name='com.example.orbit'/)
  return {bytes:fs.statSync(apk).size, text}
}

function builds(project, direct) {
  const strings = join(project,'app/src/main/res/values/strings.xml')
  const original = fs.readFileSync(strings,'utf8')
  const edited = original.replace('Focus timer','Focus clock')
  assert.ok(edited !== original && !original.includes('Focus clock'))
  const apk = join(project,'app/build/outputs/apk/debug/app-debug.apk')
  if (!direct) assert.ok(fs.readFileSync(join(project,"app/build.gradle")).equals(fs.readFileSync(join(__dirname,"orbit.gradle"))))
  const records = {}
  try {
    for (const stage of direct ? ['clean','edit','hit'] : ['clean','edit']) {
      if (stage === 'edit') fs.writeFileSync(strings,edited)
      let result
      if (direct) {
        if (stage === 'clean') fs.rmSync(join(project,'app/build'),{recursive:true,force:true})
        const {exe,env} = direct
        result = run(exe,['build'],{cwd:env.BS_APP,env,input:'{"trust":true}'})
        const response = JSON.parse(result.output)
        assert.ok(response.ok && response.apk === apk, JSON.stringify(response))
        const log = response.log
        if (stage === 'clean') assert.doesNotMatch(log, /(?:APK|DEX) cache hit/)
        if (stage === 'edit') assert.match(log,/DEX cache hit/)
        if (stage === 'hit') assert.match(log,/APK cache hit/)
        records[stage] = {log}
      } else {
        const args = ['--offline','--console=plain']
        if (stage === 'clean') args.push('clean')
        result = run('./gradlew',[...args,':app:assembleDebug'],{cwd:project})
        assert.ok(result.output.includes('BUILD SUCCESSFUL'))
        records[stage] = {log:result.output.toString()}
      }
      Object.assign(records[stage],{seconds:result.seconds},verify(apk,stage === 'clean' ? 'Focus timer' : 'Focus clock'))
    }
  } finally {
    fs.writeFileSync(strings,original)
  }
  return records
}

if (require.main === module) {
  const [, , worker, source] = process.argv
  const count = Number(process.env.RUNS || 3)
  assert.ok(source && count > 0 && Number.isInteger(count),'node perf/builds.cjs build/builder /path/to/standard/Orbit')
  const exe = resolve(worker)
  const dir = fs.mkdtempSync(join(tmpdir(),'direct-'))
  try {
    const project = copyOrbit(source,dir,false)
    assert.equal(sourceHash(project),require("./orbit.json").sourceHash,"Different Orbit source")
    const env = workerEnv(exe,project,dir)
    const trials = Array.from({length:count},() => builds(project,{exe,env}))
    const seconds = Object.fromEntries(['clean','edit','hit'].map(stage =>
      [stage,stats(trials.map(t => t[stage].seconds))]))
    console.log(JSON.stringify({sourceHash:sourceHash(project), seconds, trials},null,2))
  } finally {
    fs.rmSync(dir,{recursive:true,force:true})
  }
}

module.exports = {copyOrbit,sourceHash,builds}
