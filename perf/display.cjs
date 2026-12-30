// Linux/Xvfb instrumentation. Sample the actual screen independently of Chromium.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { gzipSync } = require('node:zlib')
const { once } = require('node:events')
const { setTimeout: sleep } = require('node:timers/promises')
const { run, stats } = require('./common.cjs')
const ticks = Number(run('getconf',['CLK_TCK']).output)
const now = () => performance.now() / 1000

function screen(file) {
  const fd = fs.openSync(file,'r')
  const header = Buffer.alloc(100)
  fs.readSync(fd,header,0,100,0)
  const field = n => header.readUInt32BE(n*4)
  assert.deepEqual([field(1),field(4),field(5),field(7),field(11)], [7,1440,960,0,32])
  const offset = field(0) + field(19)*12
  const stride = field(12)
  const pixels = Buffer.alloc(stride*260)
  function mask() {
    assert.equal(fs.readSync(fd,pixels,0,pixels.length,offset+52*stride),pixels.length)
    const result = Buffer.allocUnsafe(1070*260)
    for (let y=0,k=0; y<260; ++y) {
      let i = y*stride + 240*4
      for (let x=0; x<1070; ++x,i+=4) {
        const luma = pixels[i]*7471 + pixels[i+1]*38470 + pixels[i+2]*19595
        result[k++] = (luma + 32768 >> 16) > 93 ? 1 : 0
      }
    }
    return result
  }
  function calibrate(x=483, centerY=188) {
    const image = mask()
    // First Java package line on the fixed 1360x880 window.
    const rows = []
    for (let y=centerY-6; y<=centerY+4; ++y) {
      const start = (y-52)*1070 + (x-240)
      const row = image.subarray(start,start+118)
      if (row.reduce((n,v)=>n+v,0)>8) rows.push(row)
    }
    assert.ok(rows.length>=5,'Could not calibrate Java package line')
    return rows
  }
  return {
    calibrate,
    visible(rows) {
      const image = mask()
      return rows.filter(row => image.includes(row)).length >= 5
    },
    save(name) { fs.writeFileSync(name+'.xwd.gz',gzipSync(fs.readFileSync(file),{level:1})) },
    close() { fs.closeSync(fd) }
  }
}

async function connect(port) {
  const res = await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(1000)})
  const page = (await res.json()).find(p => p.type === 'page')
  if (!page) return
  const socket = new WebSocket(page.webSocketDebuggerUrl)
  const timeout = () => ({signal:AbortSignal.timeout(3000)})
  await once(socket,'open',timeout())
  let id = 0
  return {
    async evaluate(expression) {
      const reply = once(socket,'message',timeout())
      socket.send(JSON.stringify({id:++id,method:'Runtime.evaluate',params:{expression,returnByValue:true}}))
      const response = JSON.parse((await reply)[0].data)
      assert.equal(response.id,id)
      assert.ok(!response.error && !response.result.exceptionDetails,JSON.stringify(response))
      return response.result.result.value
    },
    close() { socket.close() }
  }
}

function tree(pid, memory=false) {
  const children = new Map(), cpu = new Map()
  for (const name of fs.readdirSync('/proc')) {
    if (!/^\d+$/.test(name)) continue
    try {
      const line = fs.readFileSync('/proc/'+name+'/stat','utf8')
      const fields = line.slice(line.lastIndexOf(')')+2).split(' ')
      const parent = +fields[1]
      if (!children.has(parent)) children.set(parent,[])
      children.get(parent).push(+name)
      // utime, stime and reaped children CPU times.
      cpu.set(+name, fields.slice(11,15).reduce((a,b)=>a+Number(b),0))
    } catch (err) {
      if (!['ENOENT','ESRCH'].includes(err.code)) throw err
    }
  }
  assert.ok(cpu.has(pid),'IDE exited')
  const pids = [pid]
  let sum = 0
  for (const id of pids) {
    pids.push(...children.get(id) || [])
    if (memory) {
      try {
        const rollup = fs.readFileSync('/proc/'+id+'/smaps_rollup','utf8')
        sum += Number(/^Pss:\s+(\d+)/m.exec(rollup)[1])
      } catch (err) {
        if (!['ENOENT','ESRCH'].includes(err.code)) throw err
      }
    } else sum += cpu.get(id)
  }
  return sum / (memory ? 1024 : ticks)
}

async function metric(pid, active) {
  const samples = []
  const before = tree(pid)
  const start = now()
  for (let i=0; i<120; ++i) {
    await sleep(Math.max(0,(start+i/10-now())*1000))
    if (active) run('xdotool',['key','--delay','0',i%80<40?'Down':'Up'])
    if (i%10===5) samples.push(tree(pid,true))
  }
  await sleep(Math.max(0,(start+12-now())*1000))
  const cpuSeconds = tree(pid)-before
  const seconds = now()-start
  assert.ok(cpuSeconds>=0 && Math.abs(seconds-12)<0.2)
  return {seconds,cpuSeconds,corePct:100*cpuSeconds/seconds,pssMiB:stats(samples)}
}

module.exports = { screen, connect, tree, metric, now }
