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
    else if(a[0]==='help') console.log(e.OLD ? 'install' : 'install --fastdeploy')
    else if(a[0]!=='-s') process.exit(7)
    else if(a[2]==='install') {
      if(e.FAIL || (e.NOFAST && a.includes('--fastdeploy'))) console.log('Failure [INSTALL_FAILED_TEST]')
      else {
        const file = a.at(-1)
        fs.writeFileSync(e.STORE, e.WRONG || require('node:crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex'))
        if(e.RACE) fs.appendFileSync(file,'replaced')
        console.log('Success')
      }
    } else if(cmd.startsWith('shell cat ')) console.log([e.BOOT,e.USER_ID,e.API].join('\n'))
    else if(cmd.startsWith('shell pm path --user ')) console.log('package:'+e.LOCATION)
    else if(cmd.startsWith('shell sha256sum ')) {
      if(e.NO_HASH || !fs.existsSync(e.STORE)) process.exit(1)
      console.log(fs.readFileSync(e.STORE,'utf8')+'  '+e.LOCATION)
    } else if(cmd.startsWith('shell pidof ')) console.log(e.STOPPED?'':'113')
    else if(cmd.startsWith('shell am start ')) console.log(e.BAD_START?'Status: timeout':'Status: ok')
    else process.exit(3)
  `,{mode:0o700})
  function build(data='original',extra={}) {
    fs.writeFileSync(apk,data)
    fs.writeFileSync(local('artifact.json'), JSON.stringify({ok:true,apk,package:'org.example',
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
      starts:calls.filter(a=>a[4]==='start')}
  }
  return {build,execute,env,apk,local}
}

function full(result) {
  assert.equal(result.ok,true,result.log)
  assert.deepEqual(result.installs,[['install','-r']])
  assert.equal(result.starts.length,1)
}

test('verified unchanged apply leaves a running app alone, run brings it forward, stopped apps launch', t=>{
  const {execute,env}=fixture(t)
  full(execute('run'))
  const same=execute()
  assert.equal(same.ok,true,same.log)
  assert.deepEqual(same.installs,[])
  assert.deepEqual(same.starts,[])
  assert.match(same.log,/running app untouched/)
  const run=execute('run')
  assert.deepEqual(run.installs,[])
  assert.ok(run.starts[0].includes('--activity-single-top'))
  env.STOPPED='1'
  const start=execute()
  assert.equal(start.starts.length,1)
  assert.deepEqual(start.installs,[])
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

test('changed app asks ADB for fast deploy only on a proven baseline and retries explicitly', t=>{
  const {execute,build,env}=fixture(t)
  full(execute())
  build('body edit')
  const fast=execute()
  assert.equal(fast.ok,true,fast.log)
  assert.deepEqual(fast.installs,[['install','-r','--fastdeploy']])
  assert.match(fast.log,/relaunch/)
  build('resource edit')
  env.NOFAST='yes'
  const retry=execute()
  assert.equal(retry.ok,true,retry.log)
  assert.deepEqual(retry.installs,[['install','-r','--fastdeploy'],['install','-r']])
  assert.match(retry.log,/Retrying with a full install/)
  env.API='23'
  build('next')
  full(execute())
  env.API='35'
  env.OLD='1'
  build('next2')
  full(execute())
})

test('split, invalid and uncheckable remote paths never become trusted commands or cache hits',t=>{
  const {env,execute,local}=fixture(t)
  for(const location of ['/data/app/x;id/base.apk', '/data/app/../base.apk',
    '/data/app/a/base.apk\npackage:/data/app/b/split.apk']) {
    env.LOCATION=location
    const result=execute()
    full(result)
    assert.equal(result.calls.some(a=>a.includes('sha256sum')),false)
    assert.equal(fs.existsSync(local('deploy.json')),false)
  }
  env.LOCATION='/data/app/x/base.apk'
  env.NO_HASH='1'
  full(execute())
  full(execute())
})

test('failed install or launch and mismatched signed bytes never leave a usable receipt',t=>{
  const {build,execute,apk,local,env}=fixture(t)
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
    assert.equal(fs.existsSync(local('deploy.json')),false)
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
