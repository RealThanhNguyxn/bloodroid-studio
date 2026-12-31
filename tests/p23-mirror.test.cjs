// Drive the real screen panel with deterministic decoder and IPC scheduling.
// Encoded AUs and real Electron decoding are exercised by the desktop tests.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {browserSuite} = require('./browser.cjs')
const {app} = require('./session.cjs')

const web = file => path.join(app,'web',file)
const panel = fs.readFileSync(web('index.html'),'utf8').match(/<aside id="screen"[\s\S]*?<\/aside>/)[0]

async function launch(page) {
  await page.route('http://studio.test/mirror.js', route => route.fulfill({path:web('mirror.js')}))
  await page.setContent('<!doctype html><main>'+panel+'</main>')
  for (const sheet of ['studio.css','mirror.css']) await page.addStyleTag({path:web(sheet)})
  await page.evaluate(async () => {
    const {openMirror} = await import('/mirror.js')
    const $ = id => document.getElementById(id)
    const image = document.createElement('canvas').toDataURL().split(',')[1]
    window.log = {starts:[],stops:[],calls:[],decodes:[],closed:[],reads:0}
    window.bloodroid = {
      async mirrorStart(args) { return log.starts.push(args) },
      mirrorRead(id) {
        log.reads++
        return new Promise((resolve,reject) => { window.pending = {id,resolve,reject} })
      },
      async mirrorStop(id) { log.stops.push(id) }
    }
    window.EncodedVideoChunk = class { constructor(init) { Object.assign(this,init) } }
    window.VideoDecoder = class {
      constructor({output,error}) {
        Object.assign(this,{output,error,decodeQueueSize:0})
        window.decoder = this
      }
      configure(config) { log.config = config }
      decode({type,timestamp}) {
        log.decodes.push([type,timestamp])
        this.decodeQueueSize++
      }
      reset() { this.decodeQueueSize = 0; log.reset = true }
      close() { this.state = 'closed' }
    }
    window.packet = (key, timestamp, width = 600, height = 1000) => {
      const data = new Uint8Array([0,0,0,1,0x67,0x42,0xc0,31])
      pending.resolve({data,key,timestamp,width,height})
    }
    window.emit = (timestamp, w = 120, h = 200) => {
      const frame = document.createElement('canvas')
      frame.width = frame.displayWidth = w
      frame.height = frame.displayHeight = h
      frame.close = () => log.closed.push(timestamp)
      decoder.output(frame)
    }
    async function api(op,args) {
      log.calls.push({op,...args})
      if (window.block) await new Promise(resolve => { window.release = resolve })
      if (window.offline) throw Error('Device offline')
      return {image}
    }
    window.openPanel = () => {
      window.session = openMirror({$,api,serial:'phone',key:'project',warn:error=>{log.warn=error.message}})
    }
    openPanel()
  })
}

browserSuite('Device mirror', browserTest => {
  browserTest('bound reads, preserve deltas, present latest, release frames and ignore late IPC', async page => {
    await launch(page)
    await page.evaluate(() => packet(true,1))
    await page.evaluate(() => packet(false,2))
    await page.evaluate(() => packet(false,3))
    const log = await page.evaluate(() => window.log)
    assert.deepEqual(log.starts,[{key:'project',serial:'phone'}])
    assert.equal(log.reads,3)
    assert.deepEqual(log.decodes,[['key',1],['delta',2],['delta',3]])
    assert.deepEqual(log.config,{codec:'avc1.42c01f',optimizeForLatency:true})
    await page.evaluate(() => {
      decoder.decodeQueueSize = 0
      decoder.ondequeue()
      decoder.ondequeue()
      emit(1)
      emit(2)
      emit(3)
    })
    await page.waitForSelector('#mirrorVideo')
    assert.equal(await page.textContent('#mirrorMode'),'Live')
    assert.deepEqual(await page.evaluate(() => log.closed),[1,2,3])
    assert.equal(await page.evaluate(() => log.reads),4)
    await page.evaluate(() => {
      emit(4)
      session.close()
      pending.reject(Error('late exit'))
      emit(5)
    })
    assert.deepEqual(await page.evaluate(() => [log.closed,log.stops,log.calls,decoder.state]),
      [[1,2,3,4,5],[1],[],'closed'])
  })

  browserTest('fit and map taps, captured swipes and rotation in native coordinates', async page => {
    await launch(page)
    await page.evaluate(() => packet(true,1))
    await page.evaluate(() => emit(1))
    const video = page.locator('#mirrorVideo')
    await video.waitFor()
    const box = await video.boundingBox()
    assert.ok(Math.abs(box.width/box.height - 0.6) < 0.001)
    const x = box.x+box.width/2, y = box.y+box.height/2
    await page.mouse.click(x,y)
    await page.mouse.down()
    await page.mouse.move(box.x-10,box.y+box.height+4)
    await page.mouse.up()
    const [tap,swipe] = await page.evaluate(() => log.calls)
    assert.equal(tap.action,'tap')
    assert.equal(tap.serial,'phone')
    assert.ok(Math.abs(tap.x-300)<=1 && Math.abs(tap.y-500)<=1)
    assert.equal(swipe.action,'swipe')
    assert.deepEqual([swipe.x2,swipe.y2],[0,999])
    assert.ok(swipe.duration>=1 && swipe.duration<=5000)
    await page.mouse.move(x,y)
    await page.mouse.down()
    await page.evaluate(() => {
      emit(12)
      packet(true,2,1000,600)
    })
    assert.equal(await page.evaluate(() => log.reset),true)
    await page.evaluate(() => emit(2,200,120))
    await page.waitForFunction(() => document.querySelector('#mirrorVideo').width===200)
    await page.mouse.up()
    const wide = await video.boundingBox()
    assert.ok(Math.abs(wide.width/wide.height - 1000/600) < 0.001)
    await page.mouse.click(wide.x+wide.width/2,wide.y+wide.height/2)
    const calls = await page.evaluate(() => log.calls)
    assert.equal(calls.length,3)
    assert.ok(Math.abs(calls[2].x-500)<=1 && Math.abs(calls[2].y-300)<=1)
  })

  browserTest('late display probe rescales input without stretching to the encoder block size', async page => {
    await launch(page)
    await page.evaluate(() => packet(true,1,0,0))
    await page.evaluate(() => emit(1,144,256))
    const video = page.locator('#mirrorVideo')
    await video.waitFor()
    await video.click()
    await page.evaluate(() => packet(false,2,1080,2000))
    await page.evaluate(() => emit(2,144,256))
    await page.waitForFunction(() => log.closed.includes(2))
    await video.click()
    const box = await video.boundingBox()
    assert.ok(Math.abs(box.width/box.height - 0.54) < 0.001)
    const [first,second] = await page.evaluate(() => log.calls)
    assert.ok(Math.abs(first.x-72)<2 && Math.abs(first.y-128)<2)
    assert.ok(Math.abs(second.x-540)<3 && Math.abs(second.y-1000)<3)
  })

  browserTest('recover from decode failure, retry video and report capture error', async page => {
    await launch(page)
    await page.evaluate(() => decoder.error(Error('unsupported codec')))
    await page.waitForSelector('#capture')
    assert.equal(await page.textContent('#mirrorMode'),'Snapshots')
    await page.click('#capture')
    await page.waitForFunction(() => log.calls.some(c=>c.action==='tap'))
    await page.click('[data-input=capture]')
    await page.evaluate(() => { window.offline = true; packet(false,1) })
    await page.waitForFunction(() => document.querySelector('#mirrorMode').textContent==='Unavailable')
    assert.match(await page.textContent('#mirrorNotice'),/Device offline/)
    assert.deepEqual(await page.evaluate(() => log.stops),[1,2])
    assert.equal(await page.isVisible('#capture'),false)
    assert.equal(await page.isVisible('#mirrorVideo'),false)
  })

  browserTest('hide while starting, stop late stream and reconnect without duplicate input', async page => {
    await launch(page)
    await page.evaluate(() => {
      session.close()
      bloodroid.mirrorStart = () => new Promise(resolve => { window.finish = resolve })
      openPanel()
      Object.defineProperty(document,'hidden',{get:()=>window.inactive})
      window.inactive = true
      document.dispatchEvent(new Event('visibilitychange'))
      finish(2)
    })
    await page.evaluate(() => {
      window.inactive = false
      document.dispatchEvent(new Event('visibilitychange'))
      finish(3)
    })
    await page.click('[data-input=home]')
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
    assert.deepEqual(await page.evaluate(() => log.stops),[1,2,3])
    assert.deepEqual(await page.evaluate(() => log.calls),[{op:'screen',serial:'phone',action:'home'}])
    assert.equal(await page.isVisible('#screen'),false)
  })

  browserTest('rapid focused keys stay ordered and closing drops unsent inputs', async page => {
    await launch(page)
    await page.evaluate(()=>{ packet(true,1) })
    await page.evaluate(()=>{ emit(1); window.block = true })
    await page.focus('#mirrorVideo')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Control+s')
    assert.equal(await page.evaluate(()=>log.calls.length),1)
    await page.evaluate(()=>release())
    await page.waitForFunction(()=>log.calls.length===2)
    await page.keyboard.press('Escape')
    await page.evaluate(()=>{ session.close(); release() })
    assert.deepEqual(await page.evaluate(()=>log.calls.map(c=>c.keyCode)),['KEYCODE_DPAD_DOWN','KEYCODE_ENTER'])
  })
})
