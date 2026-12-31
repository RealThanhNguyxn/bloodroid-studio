// Exercise the compiled worker with an isolated, stateful ADB double. The
// router's real signing and rebuild checks live in native-deploy.test.cjs.
const {test} = require('node:test')
const assert = require('node:assert/strict')
const {createHash} = require('node:crypto')
const {execFileSync} = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const bin = process.env.BS_BIN || path.resolve(__dirname, '../build')

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deploy test '))
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}))
  const local = name => path.join(dir,name)
  const apk = local('project & app.apk')
  const env = {BS_BIN:bin, BS_SESSION:dir, BS_DATA:dir, BS_PROJECT:dir, HOME:dir, PATH:dir,
    BS_ADB:local('adb'), TRACE:local('calls'), STORE:local('installed'),
    BOOT:'01234567-1234-1234-1234-0123456789ab', USER_ID:'0', API:'29',
    LOCATION:'/data/app/~~abc123==/org.example-a+b==/base.apk'}
  fs.writeFileSync(env.BS_ADB,'#!'+process.execPath+'\n'+String.raw`
    const fs=require('node:fs'), e=process.env
    const a=process.argv.slice(2)
    fs.appendFileSync(e.TRACE, JSON.stringify(a)+'\n')
    const cmd=a.slice(2).join(' ')
    if(a[0]==='devices') console.log('List of devices attached\nA device\nB device')
    else if(a[0]!=='-s') process.exit(7)
    else if(a[2]==='install') {
      if(e.ADB_INSTALL_DEFAULT_INCREMENTAL!=='false') process.exit(8)
      if(e.FAIL) console.log('Failure [INSTALL_FAILED_TEST]')
      else {
        const file = a.at(-1)
        fs.writeFileSync(e.STORE, e.WRONG || require('node:crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex'))
        if(e.RACE) fs.appendFileSync(file,'replaced')
        console.log('Success')
      }
    } else if(a[2]==='shell' && a.length===4) {
      // Act as the device shell for the one fixed verification script.
      const m=a[3].match(/^u=\$\(am get-current-user\) && p=\$\(pm path --user "\$u" ([A-Za-z0-9_.]+)\) && cat \/proc\/sys\/kernel\/random\/boot_id && echo "\$u" && echo "\$p" && sha256sum "\$\{p#package:\}" && echo verified(; pidof \1)?$/)
      if(!m) process.exit(9)
      const out=[e.BOOT,e.USER_ID,'package:'+e.LOCATION]
      const hashed=!e.NO_HASH && fs.existsSync(e.STORE) && !e.LOCATION.includes('\n')
      if(hashed) out.push(fs.readFileSync(e.STORE,'utf8')+'  '+e.LOCATION,'verified')
      if(m[2] && !e.STOPPED) out.push(e.PIDS || '113')
      console.log(out.join('\n'))
      if(m[2] ? e.STOPPED : !hashed) process.exit(1)
    } else if(cmd.startsWith('shell am start ')) console.log(e.BAD_START?'Status: timeout':'Status: ok')
    else process.exit(3)
  `,{mode:0o700})
  function build(data='original',extra={}) {
    fs.writeFileSync(apk,data)
    fs.writeFileSync(path.join(env.BS_SESSION,'artifact.json'), JSON.stringify({ok:true,apk,package:'org.example',
      activity:'.Main',sha256:digest(data),...extra}))
  }
  build()
  function execute(action='apply', serial='A') {
    fs.writeFileSync(env.TRACE,'')
    const result=JSON.parse(execFileSync(path.join(bin,'device'), ['execute'], {env,
      input:JSON.stringify({action,serial,apk:'/wrong.apk',sha256:'bad',package:'other.app'}),timeout:20000}))
    const calls=fs.readFileSync(env.TRACE,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse)
    for(const a of calls) if(a[0]==='-s') assert.equal(a[1],serial)
    return {...result,calls,installs:calls.filter(a=>a[2]==='install').map(a=>a.slice(2,-1)),
      starts:calls.filter(a=>a[4]==='start'),probes:calls.filter(a=>a[2]==='shell' && a.length===4)}
  }
  const record = (serial='A',pkg='org.example') => path.join(dir,'deploy',serial+'~'+pkg+'.json')
  // Quit and reopen Studio: a new private session, the same user data.
  function restart() {
    const next=fs.mkdtempSync(path.join(dir,'session '))
    fs.copyFileSync(path.join(env.BS_SESSION,'artifact.json'),path.join(next,'artifact.json'))
    env.BS_SESSION=next
  }
  return {build,execute,env,apk,local,record,restart,dir}
}

function full(result) {
  assert.equal(result.ok,true,result.log)
  assert.deepEqual(result.installs,[['install','-r']])
  assert.equal(result.starts.length,1)
  // The device is asked about the installation only after the single install.
  assert.equal(result.probes.length,result.calls.findIndex(a=>a[2]==='install')===1 ? 1 : 2)
}

test('verified unchanged apply leaves a running app alone, run brings it forward, stopped apps launch', t=>{
  const {execute,env}=fixture(t)
  full(execute('run'))
  const same=execute()
  assert.equal(same.ok,true,same.log)
  assert.deepEqual(same.installs,[])
  assert.deepEqual(same.starts,[])
  assert.match(same.log,/running app untouched/)
  // Device list, then one round trip for identity, digest and PID.
  assert.deepEqual(same.calls.map(a=>a[0]==='-s'?a[2]:a[0]),['devices','shell'])
  const run=execute('run')
  assert.deepEqual(run.installs,[])
  assert.ok(run.starts[0].includes('--activity-single-top'))
  assert.deepEqual(run.calls.map(a=>a[0]==='-s'?a[2]:a[0]),['devices','shell','shell'])
  env.PIDS='113 114'
  const two=execute()
  assert.deepEqual(two.installs,[])
  assert.ok(two.starts[0].includes('--activity-single-top'))
  delete env.PIDS
  env.STOPPED='1'
  const start=execute()
  assert.equal(start.starts.length,1)
  assert.deepEqual(start.installs,[])
})

test('a verified record survives a Studio restart and is checked on the device again',t=>{
  const {execute,restart,record,env,build}=fixture(t)
  full(execute('run'))
  const saved=fs.readFileSync(record(),'utf8')
  assert.equal(JSON.parse(saved).sha256,digest('original'))
  assert.equal(fs.existsSync(path.join(env.BS_SESSION,'deploy.json')),false)
  restart()
  const same=execute()
  assert.equal(same.ok,true,same.log)
  assert.deepEqual(same.installs,[])
  assert.deepEqual(same.starts,[])
  restart()
  const run=execute('run')
  assert.deepEqual(run.installs,[])
  assert.ok(run.starts[0].includes('--activity-single-top'))
  assert.equal(fs.readFileSync(record(),'utf8'),saved)
  // The record alone proves nothing. Another tool replaced the app meanwhile.
  restart()
  fs.writeFileSync(env.STORE,digest('sideloaded'))
  const replaced=execute()
  assert.match(replaced.log,/Recorded installation is not on the device/)
  full(replaced)
  // A record written for other bytes, or damaged, never skips an install.
  for(const forged of ['{', '[]', saved.replace(digest('original'),digest('other')),
    saved.replace('"sha256"','"sha256":"'+digest('other')+'","x"')]) {
    restart()
    fs.writeFileSync(record(),forged)
    const again=execute()
    full(again)
    assert.equal(again.probes.length,1)
  }
  // Uninstalled on the device after the restart.
  restart()
  fs.unlinkSync(env.STORE)
  full(execute())
  build('next')
  restart()
  full(execute())
})

test('serial, project, package, boot, Android user and installed bytes invalidate reuse', t=>{
  const {execute,build,env}=fixture(t)
  full(execute())
  const next=()=>full(execute('run','B'))
  next()
  env.BS_PROJECT += '/other'
  next()
  build('changed',{package:'another.example'})
  next()
  env.BOOT='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
  next()
  env.USER_ID='10'
  next()
  fs.writeFileSync(env.STORE,digest('external change'))
  next()
  fs.unlinkSync(env.STORE)
  next()
})

test('a changed app gets one regular install, no fast deploy and no probe before it',t=>{
  const {execute,build,env,record}=fixture(t)
  full(execute())
  for(const api of ['23','29','35']) {
    env.API=api
    build('edit for '+api)
    const changed=execute()
    full(changed)
    assert.match(changed.log,/relaunch/)
    assert.deepEqual(changed.calls.map(a=>a[0]==='-s'?a[2]:a[0]),['devices','install','shell','shell'])
    assert.equal(changed.calls.some(a=>a.includes('help') || a.some(x=>/fastdeploy|incremental/.test(x))),false)
    assert.equal(JSON.parse(fs.readFileSync(record(),'utf8')).sha256,digest('edit for '+api))
  }
  // A refused install is reported once. Nothing retries it in another mode.
  build('refused')
  env.FAIL='1'
  const refused=execute()
  assert.equal(refused.ok,false)
  assert.match(refused.log,/INSTALL_FAILED_TEST/)
  assert.equal(refused.installs.length,1)
  assert.deepEqual(refused.starts,[])
})

test('records stay bounded and never leave their directory',t=>{
  const {execute,build,record,dir}=fixture(t)
  full(execute())
  const folder=path.dirname(record())
  assert.equal(fs.statSync(folder).mode & 0o777,0o700)
  assert.equal(fs.statSync(record()).mode & 0o777,0o600)
  for(let i=0;i<70;i++) fs.writeFileSync(path.join(folder,'192.168.1.9:'+(40000+i)+'~org.example.json'),'{}')
  fs.writeFileSync(path.join(folder,'notes.txt'),'keep')
  // An unchanged deployment writes its own record and leaves the rest alone.
  assert.deepEqual(execute().installs,[])
  assert.equal(fs.readdirSync(folder).length,72)
  build('grown')
  full(execute())
  assert.deepEqual(fs.readdirSync(folder).sort(),['A~org.example.json','notes.txt'])
  assert.deepEqual(fs.readdirSync(dir).filter(name=>name.includes('~')),[])
})

test('split, invalid and uncheckable remote paths never become trusted commands or cache hits',t=>{
  const {env,execute,record}=fixture(t)
  for(const location of ['/data/app/x;id/base.apk', '/data/app/../base.apk',
    '/data/app/a/base.apk\npackage:/data/app/b/split.apk']) {
    env.LOCATION=location
    const result=execute()
    full(result)
    // Nothing the device reports is ever sent back to it.
    assert.equal(result.calls.some(a=>a.some(x=>x.includes('/data/app'))),false)
    assert.equal(fs.existsSync(record()),false)
  }
  env.LOCATION='/data/app/x/base.apk'
  env.NO_HASH='1'
  full(execute())
  full(execute())
  assert.equal(fs.existsSync(record()),false)
})

test('failed install or launch and mismatched signed bytes never leave a usable receipt',t=>{
  const {build,execute,apk,record,env}=fixture(t)
  full(execute())
  fs.appendFileSync(apk,'tamper')
  assert.equal(execute().ok,false)
  build('abc',{sha256:undefined})
  assert.equal(execute().ok,false)
  build('real')
  for(const flag of ['FAIL','RACE','WRONG','BAD_START']) {
    env[flag]=digest('wrong')
    const r=execute()
    assert.equal(r.ok,false,r.log)
    if(flag!=='BAD_START') assert.deepEqual(r.starts,[])
    assert.equal(fs.existsSync(record()),false)
    delete env[flag]
    build('real')
  }
  full(execute())
})

test('only verified builds issue receipts and cache hits retain the original digest', {
  skip: process.env.BS_APK!=='1'
},t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'signed deployment '))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const root=path.join(dir,'Orbit')
  const env={...process.env,BS_PROJECT:root,BS_DATA:dir,HOME:dir,BS_SESSION:dir,BS_BIN:bin,
    BS_APP:path.resolve(__dirname,'..')}
  const builder=(op,req)=>JSON.parse(execFileSync(path.join(bin,'builder'),[op],{
    env,input:JSON.stringify(req),timeout:120000}))
  assert.equal(builder('create',{root,language:'java',package:'org.example.orbit',name:'Orbit'}).ok,true)
  const build=()=>builder('build',{trust:true})
  const first=build()
  assert.ok(first.ok,first.log)
  const sha=digest(fs.readFileSync(first.apk))
  assert.equal(first.sha256,sha)
  const hit=build()
  assert.match(hit.log,/APK cache hit/)
  assert.equal(hit.sha256,sha)
  // Exercise the Gradle handoff with a script that supplies a known output.
  fs.writeFileSync(path.join(root,'gradlew'),'exit 0\n')
  assert.equal(build().sha256,sha)
  fs.appendFileSync(first.apk,'tampered')
  const invalid=build()
  assert.equal(invalid.ok,false)
  assert.equal(invalid.sha256,undefined)
  assert.equal(invalid.apk,'')
})
