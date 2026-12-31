const {test} = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {execFileSync, spawnSync} = require('node:child_process')
const {fixture} = require('./session.cjs')

function repo(t) {
  const f = fixture(t)
  const {project,env,write} = f
  fs.mkdirSync(project)
  const git = (...args) => execFileSync('/usr/bin/git',args,{cwd:project,env,encoding:'utf8'})
  git('init','-q','-b','main')
  git('config','user.name','Tester')
  git('config','user.email','tester@example.invalid')
  const worker = {...env,BS_PROJECT:project,BS_KEY:'fixture'}
  function request(action, fields={}) {
    const input = typeof fields === 'string' ? fields : JSON.stringify({action,key:'fixture',trust:true,...fields})
    const child = spawnSync(path.join(env.BS_BIN,'vcs'),['vcs'],{
      env:worker,input,encoding:'utf8',timeout:20000,maxBuffer:2*1024*1024
    })
    assert.ifError(child.error)
    assert.equal(child.status,0,child.signal || child.stderr)
    return JSON.parse(child.stdout)
  }
  function call(...args) {
    const result = request(...args)
    assert.ok(!result.error,result.error)
    return result
  }
  function deny(...args) {
    const result = request(...args)
    assert.ok(result.error,JSON.stringify(args).slice(0,128))
    return result.error
  }
  function select(name) {
    const {changes,revision} = call('status')
    const id = changes.findIndex(x => x.path === name)
    assert.notEqual(id,-1,name)
    return {id,revision}
  }
  function stage(name) {
    const row = select(name)
    const {view} = call('diff',row)
    call('stage',{...row,view,confirm:true})
  }
  return {...f,worker,git,call,deny,select,stage,write}
}

test('trust, key, exact action, fields and confirmation are required by the worker', t=>{
  const {call,deny,write,select,git} = repo(t)
  for (const trust of [undefined,false,0,1,'true',{}]) deny('status',{trust})
  for (const key of [undefined,'stale',1]) deny('status',{key})
  for (const action of ['push','reset','checkout','clean','fetch','!sh','status --help']) deny(action)
  deny('status','{"action":"status","key":"fixture","trust":true,"trust":false}')
  deny('status',{extra:'a'.repeat(9000)})
  write('app.txt','v1\n')
  const row = select('app.txt')
  const {view} = call('diff',row)
  for (const id of [-1,'0',1,{},null]) deny('diff',{...row,id})
  for (const path of ['../escape','.git/config','/',':(glob)*','app.txt']) deny('diff',{...row,path})
  for (const confirm of [undefined,false,1,'true']) deny('stage',{...row,view,confirm})
  deny('stage',{...row,view,confirm:true,staged:true})
  assert.equal(git('diff','--cached','--name-only'),'')
  call('stage',{...row,confirm:true,view})
  const selected = select('app.txt')
  for (const confirm of [undefined,false,1,'true']) {
    deny('unstage',{...selected,confirm})
    deny('commit',{revision:selected.revision,message:'test',confirm})
  }
  assert.equal(git('diff','--cached','--name-only'),'app.txt\n')
  assert.equal(git('branch','--list'),'')
})

test('literal names, new repository, two diff sides and staged-only local commits', t=>{
  const {git,call,write,read,stage,select,deny} = repo(t)
  assert.deepEqual(call('status').changes,[])
  const file = ':(glob)*'
  write(file,'one\n')
  write('-A','other\n')
  write('sub/日本 <b> "test".txt','more\n')
  for (const name of ['-A','sub/日本 <b> "test".txt',file]) {
    stage(name)
    assert.equal(git('diff','--cached','--name-only','-z'),name+'\0')
    call('unstage',{...select(name),confirm:true})
    assert.ok(read(name))
    assert.equal(git('diff','--cached','--name-only'),'')
  }
  stage(file)
  write(file,'two\n')
  const row = select(file)
  assert.match(call('diff',row).diff,/-one\n\+two/)
  assert.match(call('diff',{...row,staged:true}).diff,/\+one/)
  const commit = {revision:row.revision,confirm:true}
  for (const message of [null,true,42,'',' ','\n','x\0y','x\ny','é'.repeat(257)]) deny('commit',{...commit,message})
  const message = '--amend $(touch surprise) <img>'
  call('commit',{...commit,message})
  assert.equal(git('log','-1','--format=%s').trim(),message)
  assert.equal(git('ls-tree','--name-only','HEAD'),file+'\n')
  assert.equal(git('show','HEAD:'+file),'one\n')
  assert.equal(read(file),'two\n')
  stage(file)
  write(file,'three\n')
  call('unstage',{...select(file),confirm:true})
  assert.equal(read(file),'three\n')
  assert.equal(git('diff','--cached','--name-only'),'')
})

test('stale status, replaced previews and empty commits are refused', t=>{
  const {call,deny,write,git,select,stage} = repo(t)
  write('file','version 1')
  const row = select('file')
  const {view} = call('diff',row)
  write('file','version 2')
  deny('stage',{...row,view,confirm:true})
  deny('commit',{revision:row.revision,message:'empty',confirm:true})
  stage('file')
  deny('diff',row)
  const {revision} = call('status')
  write('file','version 3')
  git('add','--','file')
  deny('commit',{revision,message:'stale',confirm:true})
  assert.equal(git('branch','--list'),'')
})

test('disabled hooks, helpers, remote access and inherited Git overrides', t=>{
  const {dir,project,git,worker,write,stage,call} = repo(t)
  const marker = path.join(dir,'executed')
  const helper = write('unsafe',`#!/bin/sh\ntouch "${marker}"\nexit 1\n`,dir)
  fs.chmodSync(helper,0o755)
  for (const hook of ['pre-commit','post-commit','post-index-change','reference-transaction']) {
    fs.chmodSync(write('.git/hooks/'+hook,fs.readFileSync(helper)),0o755)
  }
  Object.assign(worker,{
    GIT_DIR:path.join(dir,'other'),GIT_WORK_TREE:dir,GIT_INDEX_FILE:path.join(dir,'redirected'),
    GIT_CONFIG_COUNT:'1',GIT_CONFIG_KEY_0:'core.worktree',GIT_CONFIG_VALUE_0:dir,
    GIT_EXTERNAL_DIFF:helper,GIT_TRACE:marker,PATH:project
  })
  git('config','core.fsmonitor',helper)
  git('config','commit.gpgSign','true')
  git('config','gpg.program',helper)
  git('config','diff.external',helper)
  git('config','diff.custom.textconv',helper)
  git('config','remote.origin.url','ext::'+helper)
  write('.gitattributes','*.txt diff=custom\n')
  write('file.txt','first\n')
  stage('file.txt')
  call('commit',{revision:call('status').revision,confirm:true,message:'one'})
  write('file.txt','second\n')
  stage('file.txt')
  assert.equal(fs.existsSync(marker),false)
  assert.equal(fs.existsSync(worker.GIT_INDEX_FILE),false)
  assert.equal(git('log','-1','--format=%s').trim(),'one')
})

test('reject redirected repositories, filters, alternate stores and missing project metadata', t=>{
  const {deny,git,worker,project,dir,write} = repo(t)
  const other = path.join(dir,'outside')
  fs.mkdirSync(other)
  worker.BS_PROJECT = other
  deny('status')
  fs.symlinkSync(path.join(project,'.git'),path.join(other,'.git'))
  deny('status')
  fs.unlinkSync(path.join(other,'.git'))
  write('.git','gitdir: '+path.join(project,'.git')+'\n',other)
  deny('status')
  worker.BS_PROJECT = path.join(project,'inner')
  fs.mkdirSync(worker.BS_PROJECT)
  deny('status')
  worker.BS_PROJECT = project
  for (const [key,value] of [['core.worktree',dir],['filter.runner.clean','touch ran'],
    ['filter.runner.process','touch ran'],['include.path',write('included','',dir)],['includeIf.gitdir:/.path',path.join(dir,'included')],
    ['remote.origin.promisor','true']]) {
    git('config','--file','.git/config',key,value)
    deny('status')
    git('config','--file','.git/config','--unset',key)
  }
  for (const name of ['index','COMMIT_EDITMSG','logs']) {
    const dest = path.join(project,'.git',name)
    fs.symlinkSync(other,dest)
    deny('status')
    fs.unlinkSync(dest)
  }
  write('.git/objects/info/alternates',other+'\n')
  deny('status')
})

test('deleted files, links, control characters, binary files and output limits', t=>{
  const {git,dir,write,select,stage,call,deny} = repo(t)
  const original = write('sub/deleted.txt','contents\n')
  stage('sub/deleted.txt')
  call('commit',{revision:call('status').revision,confirm:true,message:'base'})
  fs.unlinkSync(original)
  assert.match(call('diff',select('sub/deleted.txt')).diff,/-contents/)
  stage('sub/deleted.txt')
  call('unstage',{...select('sub/deleted.txt'),confirm:true})
  assert.equal(fs.existsSync(original),false)
  const flag = write('secret','outside',dir)
  fs.symlinkSync(flag,original)
  write('line\nbreak','x')
  assert.equal(call('status').changes.filter(c=>c.blocked).length,2)
  deny('diff',select('sub/deleted.txt'))
  git('add','--','sub/deleted.txt')
  deny('commit',{revision:call('status').revision,confirm:true,message:'linked'})
  write('binary',Buffer.from([1,0,2]))
  deny('diff',select('binary'))
  write('oversized','a'.repeat(524289))
  assert.match(deny('diff',select('oversized')),/512 KiB/)
  write('large-diff','a'.repeat(270000))
  assert.match(deny('diff',select('large-diff')),/256 KiB/)
  for (let i=0;i<501;i++) write('data/'+i,'x')
  assert.match(deny('status'),/500/)
})

test('global identity, busy index, in-progress operations and stale selection', t=>{
  const {git,env,write,stage,call,select,deny,read} = repo(t)
  git('config','--unset','user.name')
  git('config','--unset','user.email')
  write('.gitconfig','[user]\nname = Global\nemail = global@example.invalid\n',env.HOME)
  write('a','change')
  stage('a')
  const lock = write('.git/index.lock','existing lock')
  deny('unstage',{...select('a'),confirm:true})
  assert.equal(read('.git/index.lock'),'existing lock')
  fs.unlinkSync(lock)
  const pending = write('.git/MERGE_HEAD','')
  assert.equal(call('status').writable,false)
  deny('commit',{revision:call('status').revision,message:'merge',confirm:true})
  fs.unlinkSync(pending)
  call('commit',{revision:call('status').revision,message:'ok',confirm:true})
  assert.equal(git('log','-1','--format=%an').trim(),'Global')
})

test('no write through linked object stores, no recursive stage, binary unstage is index only', t=>{
  const {dir,project,git,write,call,deny,select} = repo(t)
  const file = write('doc','version')
  const row = select('doc')
  const {view} = call('diff',row)
  const shard = path.join(project,'.git/objects/9f')
  fs.symlinkSync(dir,shard)
  deny('stage',{...row,view,confirm:true})
  fs.unlinkSync(shard)
  fs.unlinkSync(file)
  write('doc/nested','other')
  deny('stage',{...row,view,confirm:true})
  assert.equal(git('diff','--cached','--name-only'),'')
  const data = Buffer.from([0,44,55])
  const binary = write('blob',data)
  git('add','--','blob')
  const selected = select('blob')
  assert.match(call('diff',{...selected,staged:true}).unavailable,/Binary/)
  call('unstage',{...selected,confirm:true})
  assert.deepEqual(fs.readFileSync(binary),data)
  assert.equal(git('diff','--cached','--name-only'),'')
})

const {browserSuite} = require('./browser.cjs')
browserSuite('Local Git dialog', browserTest=>{
  async function dialog(page) {
    for (const sheet of ['studio','vcs']) await page.addStyleTag({path:path.join(__dirname,'../web/'+sheet+'.css')})
    const source = fs.readFileSync(path.join(__dirname,'../web/vcs.js'),'utf8')
    await page.addScriptTag({type:'module',content:source+'\nwindow.createVcs = createVcs'})
    await page.evaluate(()=>{
      function node(tag,text='',className='') {
        return Object.assign(document.createElement(tag),{textContent:text,className})
      }
      const button = (text,onclick,cls) => Object.assign(node('button',text,cls),{type:'button',onclick})
      window.info = {key:'fixture',root:'/fixture/<img>'}
      window.vcs = createVcs({api:(op,fields)=>window.request(op,fields),node,button,project:()=>window.info})
      window.vcs.open()
    })
  }

  browserTest('trust gate, safe diff, cancel, stage, unstage, review and commit',async (page,t)=>{
    const {call,write,git} = repo(t)
    const calls = []
    await page.exposeFunction('request',(op,fields)=>{
      assert.equal(op,'vcs')
      calls.push(fields)
      return call(fields.action,fields)
    })
    const file = '<img onerror=bad>.txt'
    write(file,'<script>alert(1)</script>\n\u202efoo\n')
    await dialog(page)
    const click = name=>page.getByRole('button',{name,exact:true}).click()
    const choose = () => page.locator('.vcs-list button').first().click()
    assert.equal(calls.length,0)
    await click('Trust and view status')
    await choose()
    await page.waitForSelector('.vcs-line.added')
    assert.equal(await page.locator('.vcs img, .vcs script').count(),0)
    assert.match(await page.locator('.vcs-patch').textContent(),/⟨U\+202e⟩foo/)
    assert.deepEqual(calls.map(f=>f.action),['status','diff'])
    await click('Stage file')
    await click('Cancel')
    assert.equal(calls.length,2)
    await click('Stage file')
    await click('Confirm stage')
    await page.getByText('Staged · 1',{exact:true}).waitFor()
    await choose()
    await click('Unstage file')
    await click('Confirm unstage')
    await page.waitForSelector('.vcs-list small:text("Untracked")')
    await choose()
    await click('Stage file')
    await click('Confirm stage')
    await page.getByLabel('Commit message').fill('first')
    await click('Review commit')
    assert.equal(await page.locator('.vcs-review li').textContent(),file)
    await page.getByLabel('Commit message').fill('changed')
    assert.equal(await page.locator('.vcs-review').count(),0)
    await click('Review commit')
    assert.equal(calls.filter(f=>f.action==='commit').length,0)
    await click('Confirm local commit')
    await page.getByText('Working tree clean').waitFor()
    assert.equal(git('log','-1','--format=%s').trim(),'changed')
    assert.ok(calls.every(f=>f.trust===true && f.key==='fixture' && !('path' in f)))
    assert.ok(calls.filter(f=>!['diff','status'].includes(f.action)).every(f=>f.confirm===true))
  })

  browserTest('switch drops late responses and requires new consent',async page=>{
    await page.evaluate(()=>{
      window.request = () => new Promise(done=>window.finish=done)
    })
    await dialog(page)
    await page.getByText('Trust and view status').click()
    await page.evaluate(()=>{
      window.vcs.reset()
      window.info = {root:'/next',key:'next'}
      window.vcs.open()
      window.finish({branch:'previous',changes:[],writable:true})
    })
    assert.equal(await page.locator('.vcs').getByText('Trust and view status').count(),1)
    assert.doesNotMatch(await page.locator('.vcs').textContent(),/previous/)
    await page.keyboard.press('Escape')
    await page.locator('.vcs').waitFor({state:'hidden'})
  })
})
