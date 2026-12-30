// Run in Electron. Substitute only the dialog responses and the linked Python app.
const { app, BrowserWindow, dialog } = require('electron')
const assert = require('node:assert/strict')
const { once } = require('node:events')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bloodroid-desktop-'))
app.setPath('userData', root)
app.getAppPath = () => root
fs.writeFileSync(path.join(root, 'server.py'), `
import http.server, os, sys, threading
from pathlib import Path
assert sys.argv == ['server.py', '--port', '0'], sys.argv
assert '/usr/lib/android-sdk/build-tools/debian' in os.environ['PATH'].split(':')
Path('pid').write_text(str(os.getpid()))
class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.send_header('Content-Type', 'text/html')
        self.send_header('X-Other-Port', str(other.server_port))
        self.end_headers()
        self.wfile.write(b'<title>Desktop test</title><body>Ready</body>')
other = http.server.HTTPServer(('127.0.0.1', 0), Handler)
threading.Thread(target=other.serve_forever, daemon=True).start()
server = http.server.HTTPServer(('127.0.0.1', 0), Handler)
print(f'BLOODROID_URL=http://127.0.0.1:{server.server_port}/?token=abc', flush=True)
server.serve_forever()
`)
const selections = ['/tmp/Second project', null]
dialog.showOpenDialog = async (...args) => {
  assert.deepEqual(args.at(-1).properties, ['openDirectory'])
  const file = selections.shift()
  return { canceled: !file, filePaths: file ? [file] : [] }
}
let prompts = 0
dialog.showMessageBox = async (win, options) => {
  assert.ok(win.isVisible())
  assert.deepEqual(options.buttons, ['Keep Editing', 'Discard Changes'])
  assert.equal(options.defaultId, 0)
  assert.equal(options.cancelId, 0)
  return { response: prompts++ }
}
dialog.showErrorBox = (title, message) => console.error(title, message)
process.on('unhandledRejection', error => {
  console.error(error)
  for (const window of BrowserWindow.getAllWindows()) window.destroy()
  app.quit()
})

let passed = false
setTimeout(() => { console.error('Desktop test timed out'); app.quit() }, 15000)
app.once('browser-window-created', async (_event, win) => {
  const web = win.webContents
  await Promise.all([once(win, 'show'), once(web, 'did-finish-load')])
  const prefs = web.getLastWebPreferences()
  assert.equal(prefs.nodeIntegration, false)
  assert.equal(prefs.contextIsolation, true)
  assert.equal(prefs.sandbox, true)
  const result = await web.executeJavaScript(`(async () => {
    const selected = await window.bloodroid.chooseDirectory()
    const canceled = await window.bloodroid.chooseDirectory()
    const other = new URL(location.href)
    other.port = (await fetch('/api')).headers.get('X-Other-Port')
    const blocked = await fetch(other, {mode: 'no-cors'}).then(() => false, () => true)
    const popup = window.open('/popup') === null
    location.href = '/navigate'
    return [location.search, typeof require, typeof process, Object.keys(window.bloodroid),
            selected, canceled, blocked, popup]
  })()`)
  assert.deepEqual(result, ['?token=abc', 'undefined', 'undefined', ['chooseDirectory'],
    '/tmp/Second project', null, true, true])
  await new Promise(resolve => setTimeout(resolve, 100))
  assert.equal(new URL(web.getURL()).pathname, '/')
  assert.equal(BrowserWindow.getAllWindows().length, 1)
  await web.executeJavaScript(`window.addEventListener('beforeunload', event => {
    event.preventDefault()
    event.returnValue = true
  })`, true)
  const prevented = once(web, 'will-prevent-unload')
  win.close()
  await prevented
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(prompts, 1)
  assert.ok(win.isVisible())
  assert.equal(await web.executeJavaScript('document.body.innerText'), 'Ready')
  passed = true
  win.close()
})
app.on('quit', () => {
  try {
    assert.ok(passed)
    assert.equal(prompts, 2)
    const pid = Number(fs.readFileSync(path.join(root, 'pid')))
    assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' })
    console.log('Desktop smoke test passed')
  } catch (error) {
    console.error(error)
    process.exit(1)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

require('../electron/main.cjs')
