#!/usr/bin/env node
// Substitute only the device endpoint. No SDK, encoder or decoder needed by the stub.
const fs = require('node:fs')
const {once} = require('node:events')
const {setTimeout:delay} = require('node:timers/promises')
const {inflateRawSync} = require('node:zlib')

// Original 720x1280 test card with moving block and 7-bit ID at mid-height
// between two white bars. x264 baseline 3.1, 30 Hz, AUD, 24-frame closed GOP,
// no B frames or SEI. Stored deflated so the desktop test needs no ffmpeg.
const clip = inflateRawSync(Buffer.from(
  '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' +
  'p9jsqsCqCq1M938=', 'base64'))

function units() {
  const aud = Buffer.from('0000000109', 'hex')
  const frames = []
  for (let offset = 0; offset < clip.length;) {
    const next = clip.indexOf(aud, offset + aud.length)
    frames.push(clip.subarray(offset, next < 0 ? clip.length : next))
    if (next < 0) break
    offset = next
  }
  return frames
}

const root = process.env.MIRROR_FIXTURE
const serials = ['video', 'snapshots', 'pressure']
function record(event) {
  fs.appendFileSync(root + '/events', JSON.stringify({pid:process.pid,...event}) + '\n')
}

async function stream(serial) {
  if (serial === 'snapshots') return process.exit(1)
  const out = process.stdout
  if (serial === 'pressure') {
    // This finite burst must block upstream when the renderer stops reading.
    const chunk = clip
    for (let i = 1; i <= 256; i++) {
      if (!out.write(chunk)) await once(out, 'drain')
      record({written:i*chunk.length})
    }
    return
  }
  const hz = process.env.BS_MIRROR_HZ === '60' ? 60 : 30
  const start = performance.now()
  let id = 0
  for (const frame of units()) {
    record({id:++id, ms:Number(process.hrtime.bigint()) / 1e6})
    out.write(frame)
    await delay(Math.max(0,start + id*1000/hz - performance.now()))
  }
  // Android can be silent indefinitely while the display is static.
  while (!fs.existsSync(root + '/wake')) await delay(2)
  out.write(Buffer.concat(units().slice(0,24)))
  setInterval(() => {}, 1000)
}

async function adb(args) {
  record({args,ms:Number(process.hrtime.bigint()) / 1e6})
  if (args.join(' ') === 'version') return console.log('Android Debug Bridge version 1.0.41')
  if (args.join(' ') === 'devices -l') {
    console.log('List of devices attached')
    for (const serial of serials) console.log(serial + ' device model:Fixture_' + serial)
    return
  }
  const serial = args[1], command = args.slice(2).join(' ')
  if (args[0] !== '-s' || !serials.includes(serial)) process.exit(2)
  if (command === 'shell dumpsys window displays') {
    console.log('mDisplayId=0 init=1440x2560 320dpi cur=1440x2560 app=1440x2560')
  } else if (command.startsWith('exec-out screenrecord ') && command.includes('--output-format=h264')) {
    await stream(serial)
  } else if (command === 'exec-out screencap -p') {
    if (fs.existsSync(root + '/hold')) {
      record({pending:true})
      for (let n=0; n<250 && fs.existsSync(root + '/hold'); n++) await delay(40)
      record({released:true})
    }
    process.stdout.write(fs.readFileSync(root + '/still.png'))
  } else if (command.startsWith('shell input ')) {
    if (serial === 'video') fs.writeFileSync(root + '/wake', '')
  } else process.exit(3)
}

module.exports = {units}
if (require.main === module) adb(process.argv.slice(2)).catch(() => process.exit(1))
