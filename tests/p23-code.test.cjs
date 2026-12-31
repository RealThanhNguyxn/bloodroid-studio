// Run against the native analysis executable, without a desktop or SDK.
const {test} = require('node:test')
const assert = require('node:assert/strict')
const {execFileSync} = require('node:child_process')
const fs = require('node:fs')
const {tmpdir} = require('node:os')
const {resolve,join,dirname} = require('node:path')

function fixture(t, entries) {
  const dir = fs.mkdtempSync(join(tmpdir(),'blood-code-'))
  t.after(() => fs.rmSync(dir,{recursive:true,force:true}))
  const root = join(dir,'app')
  const session = join(dir,'session')
  fs.mkdirSync(session)
  function write(path,text) {
    const file = join(root,path)
    fs.mkdirSync(dirname(file),{recursive:true})
    fs.writeFileSync(file,text)
  }
  for (const [path,text] of Object.entries(entries)) write(path,text)
  function code(action,path,offset=0,extra={}) {
    return JSON.parse(execFileSync(resolve(__dirname,'../build/analysis'),['code'],{
      input:JSON.stringify({action,path,offset,...extra}),
      env:{...process.env,BS_PROJECT:root,BS_SESSION:session},timeout:12000,maxBuffer:16000000
    }))
  }
  return {code,write,root,session}
}

const lib = 'package lib;\r\npublic class Counter {\r\n public int ticks(int x) { return x; }\r\n}\r\n'
const main = 'package app\nimport lib.Counter\nfun run(c: Counter) { /* 🌱 */ c.ticks(1) }\n'
const example = {'lib/Counter.java':lib,'Main.kt':main}

test('UTF-16 member resolution and reversible rename across Kotlin and Java', t => {
  const {code,root} = fixture(t,{...example,
    'Other.kt':'class Other { fun ticks(x: Int) = x }\nfun test() = Other().ticks(3)'})
  const offset = main.indexOf('ticks')
  const destination = code('definition','Main.kt',offset).locations[0]
  assert.deepEqual(destination,{path:'lib/Counter.java',name:'ticks',kind:'method',
    line:3,column:13,length:5,start:lib.indexOf('ticks')-2,end:lib.indexOf('ticks')+3})
  const refs = code('references','Main.kt',offset).locations
  assert.equal(refs.length,2)
  assert.equal(refs.find(r=>r.path==='Main.kt').start,offset)
  const edits = {'Main.kt':main+'// ticks\nval title = "ticks"\nfun use(c: Counter) = c.ticks(2)'}
  const result = code('rename','Main.kt',offset,{edits,newName:'count'})
  assert.deepEqual(result.sources,{'Main.kt':edits['Main.kt'],'lib/Counter.java':lib.replaceAll('\r','')})
  assert.equal(result.changes.length,3)
  for (const c of result.changes) {
    assert.equal(c.before,'ticks')
    assert.equal(c.text,'count')
    assert.equal(result.sources[c.path].slice(c.start,c.end),c.before)
  }
  assert.equal(fs.readFileSync(join(root,'lib/Counter.java'),'utf8'),lib)
})

test('lexical shadowing, comments and literals do not turn into blanket replacements', t => {
  const java = 'class A { int num; void f(int num) { num++; this.num++; /* num */ } }'
  const {code} = fixture(t,{'A.java':java})
  const start = java.indexOf('num)')
  const result = code('rename','A.java',start,{newName:'total'})
  assert.deepEqual(result.changes.map(c=>c.start),[start,java.indexOf('num++')])
  assert.deepEqual(code('references','A.java',java.indexOf('num;')).locations.map(r=>r.start),
    [java.indexOf('num;'),java.lastIndexOf('num++')])
  assert.deepEqual(code('definition','A.java',java.lastIndexOf('num')).locations,[])
})

test('cache respects dirty overlays, disk changes, additions and deletions', t => {
  const {code,write,root,session} = fixture(t,example)
  const names = edits => code('symbols',undefined,0,{edits}).symbols.map(s=>s.name)
  assert.ok(names().includes('ticks'))
  assert.ok(names({'Main.kt':'class Secret'}).includes('Secret'))
  assert.ok(!fs.readFileSync(join(session,'code-v1'),'utf8').includes('Secret'))
  assert.ok(!names().includes('Secret'))
  write('Main.kt','class Fresh')
  write('Added.kt','class Added')
  fs.unlinkSync(join(root,'lib/Counter.java'))
  assert.deepEqual(names(),['Added','Fresh'])
  write('Main.kt','class Other')
  assert.deepEqual(names(),['Added','Other'])
})

test('member completion, unique import fixes and inert comments use the dirty snapshot', t => {
  const {code} = fixture(t,example)
  const complete = text => code('complete','Main.kt',text.length,{edits:{'Main.kt':text}}).items
  const dirty = main.slice(0,main.indexOf('ticks')+2)
  const [item] = complete(dirty)
  assert.equal(item.name,'ticks')
  assert.equal(item.start,dirty.length-2)
  assert.equal(item.end,dirty.length)
  assert.deepEqual(complete(dirty+' /* Cou'),[])
  const prefix = 'package app\nfun demo(c: Cou'
  const [type] = complete(prefix)
  assert.equal(type.qualified,'lib.Counter')
  assert.equal(type.importEdit.text,'\nimport lib.Counter')
  assert.equal(type.importEdit.start,11)
  const {diagnostics} = code('diagnostics','Main.kt',0,{edits:{'Main.kt':prefix+'nter) {}'}})
  assert.deepEqual(diagnostics[0].fixes[0].changes,[type.importEdit])
  assert.deepEqual(code('diagnostics','Main.kt').diagnostics,[])
})
