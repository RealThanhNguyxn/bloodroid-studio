// Exercise the native worker with isolated SDK layouts and recorded argv.
// No system SDK, ADB server, emulator image or host device is used.
const {test} = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const {spawnSync} = require('node:child_process')

const bin = process.env.BS_BIN || path.resolve(__dirname,'../build')
function setup(t, platform) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'AVD test '))
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
  const env = {BS_SESSION:root, BS_DATA:root, BS_OS:platform, PATH:root, HOME:root,
    LOCALAPPDATA:path.join(root,'App Data','Local'), BS_ADB:path.join(root,'tools','adb'),
    DEVICES:'phone device\nemulator-5554 device model:AVD\n127.0.0.1:15555 device',
    CURRENT:'Phone_35', BOOT:'1', LIST:'Phone_35\r\n-invalid\nINFO | skip\nTablet-2.0',
    RECORD:path.join(root,'commands')}
  const emulator = platform === 'mac' ? path.join(root,'Library/Android/sdk/emulator/emulator')
    : path.join(env.LOCALAPPDATA,'Android/Sdk/emulator/emulator.exe')
  const install = (name,body)=>{
    fs.mkdirSync(path.dirname(name),{recursive:true})
    fs.writeFileSync(name,'#!'+process.execPath+'\n'+
      'const e=process.env,a=process.argv.slice(2),cmd=a.join(" ")\n'+
      'require("node:fs").appendFileSync(e.RECORD, JSON.stringify(a)+"\\n")\n'+body,{mode:0o700})
  }
  install(env.BS_ADB,`
    if(cmd==='devices -l') console.log('List of devices attached\\n'+e.DEVICES)
    else if(cmd==='-s emulator-5554 emu avd name') console.log(e.CURRENT+'\\r\\nOK')
    else if(cmd==='-s emulator-5554 emu kill') console.log(e.KILL || 'OK: killing emulator, bye bye\\nOK')
    else if(cmd==='-s emulator-5554 shell getprop sys.boot_completed') console.log(e.BOOT)
    else process.exit(7)
  `)
  install(emulator,`
    if(cmd==='-list-avds') {
      if(e.FAIL) { console.error(e.FAIL); process.exit(1) }
      console.log(e.LIST)
    } else if(cmd==='-avd Tablet-2.0') setTimeout(()=>{},1000)
    else process.exit(8)
  `)
  function call(action,extra={}) {
    const req={action,serial:'emulator-5554',avd:'Phone_35',...extra}
    const result=spawnSync(path.join(bin,'device'),[action?'execute':'devices'],
      {env,input:JSON.stringify(req),encoding:'utf8',timeout:10000})
    assert.ifError(result.error)
    assert.equal(result.status,0,result.stderr)
    return JSON.parse(result.stdout)
  }
  const events = ()=>fs.readFileSync(env.RECORD,'utf8').trim().split('\n').map(JSON.parse)
  return {env,emulator,call,events}
}

for (const platform of ['mac','windows']) {
  test(platform+' discovers a separate SDK and launches only listed AVDs',t=>{
    const {call,events,emulator,env} = setup(t,platform)
    const inv = call()
    assert.equal(inv.emulatorPath,emulator)
    assert.deepEqual(inv.avds,['Phone_35','Tablet-2.0'])
    assert.equal(inv.devices[1].avd,'Phone_35')
    assert.deepEqual(events().filter(a=>a.includes('emu')),[['-s','emulator-5554','emu','avd','name']])
    assert.match(call('emulator',{avd:'A\0B'}).error,/Invalid device request/)
    for(const avd of ['-wipe-data','Bad;cmd','Fake','..','A/B']) {
      assert.equal(call('emulator',{avd}).ok,false)
    }
    assert.equal(call('emulator',{avd:'Tablet-2.0'}).ok,true)
    assert.deepEqual(events().filter(a=>a.includes('-avd')),[['-avd','Tablet-2.0']])
    env.LIST=''
    assert.match(call().avdHint,/Device Manager/)
    env.FAIL='broken emulator'
    assert.match(call().errors.join(' '),/broken emulator/)
    fs.unlinkSync(emulator)
    assert.match(call().avdHint,/SDK Manager/)
  })
}

test('Connect checks boot completion and Stop targets only the rechecked console',t=>{
  const {env,call,events}=setup(t,'mac')
  env.BOOT='0'
  assert.match(call('emulator-connect').log,/booting/)
  env.BOOT='1'
  assert.equal(call('emulator-connect').ok,true)
  const stop = extra=>call('emulator-stop',{confirm:true,...extra})
  for(const confirm of [false,'true',1]) assert.equal(stop({confirm}).ok,false)
  for(const serial of ['phone','@studio','emulator-5555','emulator-0000','emulator-7000','127.0.0.1:15555']) {
    assert.equal(stop({serial}).ok,false)
  }
  const devices=env.DEVICES
  for(const state of ['offline','unauthorized','device\nemulator-5554 device']) {
    env.DEVICES='emulator-5554 '+state
    assert.equal(stop().ok,false)
  }
  env.DEVICES=devices
  for(const value of ['Other','Phone_35\nOther','KO: auth required']) {
    env.CURRENT=value
    assert.equal(stop().ok,false)
  }
  assert.equal(events().some(a=>a.includes('kill')),false)
  env.CURRENT='Phone_35'
  assert.equal(stop().ok,true)
  assert.deepEqual(events().at(-1),['-s','emulator-5554','emu','kill'])
  env.KILL='KO: unavailable'
  assert.equal(stop().ok,false)
  fs.unlinkSync(env.BS_ADB)
  assert.match(call('emulator-connect').log,/Platform Tools/)
})

const {browserSuite}=require('./browser.cjs')
const {app}=require('./session.cjs')
browserSuite('Personal emulator controls',browserTest=>{
  for (const platform of ['darwin','linux']) {
    browserTest(platform+' selects an online AVD and confirms a stop by serial',async page=>{
      await page.route('http://avd.test/**',route=>{
        const file=new URL(route.request().url()).pathname.slice(1)
        if (!/^[\w.-]+\.(html|css|js|svg)$/.test(file)) return route.fallback()
        return route.fulfill({path:path.join(app,'web',file)})
      })
      await page.addInitScript(platform=>{
        window.calls=[]
        const info={root:'/Orbit',name:'Orbit',files:[],projects:'/Projects',key:'test'}
        window.bloodroid={platform,async request(op,args){
          if (op==='info' || op==='refresh') return info
          if (op==='index') return {symbols:[],diagnostics:[]}
          if (op==='devices') return {avds:['Phone_35','Tablet'], errors:[],virtual:{state:'stopped'},
            devices:[{serial:'usb',state:'device'}, {serial:'emulator-5554',state:'device',avd:'Phone_35'}]}
          if (op==='execute') { calls.push(args); return {ok:true,log:'Done'} }
          throw Error('Unexpected call '+op)
        }}
      },platform)
      await page.goto('http://avd.test/index.html')
      await page.click('#showDevices')
      const action = name=>page.locator('#output').getByRole('button',{name,exact:true})
      await action('Start Tablet').waitFor()
      assert.equal(await action('Start virtual device').count(),platform==='linux'?1:0)
      assert.equal(await action('Start Phone_35').count(),0)
      await action('Connect').click()
      await page.waitForFunction(()=>document.querySelector('#device').value==='emulator-5554')
      await action('Stop emulator').click()
      assert.match(await page.innerText('#dialog'),/Phone_35 · emulator-5554/)
      await page.click('#cancel')
      assert.equal(await page.evaluate(()=>calls.length),1)
      await action('Stop emulator').click()
      await page.click('#submit')
      await page.waitForFunction(()=>calls.length===2)
      const [connect,stop]=await page.evaluate(()=>calls)
      assert.equal(connect.action,'emulator-connect')
      assert.equal(stop.action,'emulator-stop')
      assert.equal(stop.confirm,true)
      for (const req of [connect,stop]) {
        assert.equal(req.serial,'emulator-5554')
        assert.equal(req.avd,'Phone_35')
      }
    })
  }
})
