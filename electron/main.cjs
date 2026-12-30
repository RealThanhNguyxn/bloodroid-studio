const { app, BrowserWindow, dialog, ipcMain, Menu } = require('electron')
const { existsSync } = require('node:fs')
const path = require('node:path')
const { projectPath, startHost } = require('./host.cjs')

// A virtual Linux display can have a card but no GPU render node. Avoid
// loading a software GL driver just to composite the editor on these hosts.
if (process.platform === 'linux' && !app.commandLine.hasSwitch('enable-gpu') &&
    !existsSync('/dev/dri/renderD128') && !existsSync('/dev/nvidia0')) {
  app.disableHardwareAcceleration()
}

let host
let quitting = false
let exitCode = 0

function fail(error) {
  if (quitting || exitCode) return
  exitCode = 1
  dialog.showErrorBox('Bloodroid Studio', error.message)
  if (host) app.quit()
  else app.exit(exitCode)
}

app.on('window-all-closed', () => app.quit())
app.on('will-quit', event => {
  if (!host) return
  event.preventDefault()
  if (quitting) return
  quitting = true
  host.stop().then(() => app.exit(exitCode))
})
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => app.quit())

async function chooseDirectory(parent) {
  const options = { title: 'Open Android project', properties: ['openDirectory'] }
  const result = await (parent ? dialog.showOpenDialog(parent, options) : dialog.showOpenDialog(options))
  return result.canceled ? null : result.filePaths[0] ?? null
}

function restrictWindow(win, address) {
  const web = win.webContents
  const session = web.session
  const deny = event => event.preventDefault()
  web.setWindowOpenHandler(() => ({ action: 'deny' }))
  web.on('will-frame-navigate', deny)
  web.on('will-redirect', deny)
  session.on('will-download', deny)
  session.setPermissionRequestHandler((_web, _permission, respond) => respond(false))
  session.setPermissionCheckHandler(() => false)
  session.setDevicePermissionHandler(() => false)
  session.webRequest.onBeforeRequest(({ url, resourceType }, respond) => {
    const allowed = url.startsWith(address.origin + '/') && resourceType !== 'subFrame'
    respond({ cancel: !allowed })
  })
  session.webRequest.onHeadersReceived(({ resourceType, responseHeaders }, respond) => {
    if (resourceType !== 'mainFrame') return respond({})
    const policy = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; " +
      "frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; worker-src 'none'"
    respond({ responseHeaders: {
      ...responseHeaders,
      'Content-Security-Policy': [policy, ...(responseHeaders['Content-Security-Policy'] || [])],
      'Referrer-Policy': ['no-referrer']
    } })
  })

  let selecting = false
  ipcMain.handle('bloodroid:choose-directory', async event => {
    const frame = event.senderFrame
    if (selecting || win.isDestroyed() || event.sender !== web || !frame ||
        frame !== web.mainFrame || new URL(frame.url).origin !== address.origin) return null
    selecting = true
    try {
      return await chooseDirectory(win)
    } finally {
      selecting = false
    }
  })
}

function confirmUnsavedClose(win) {
  let prompting = false
  win.on('close', event => {
    if (prompting) return event.preventDefault()
    // The editor owns dirty state. Only prompt if it actually vetoes a close.
    win.webContents.once('will-prevent-unload', async () => {
      if (prompting) return
      prompting = true
      try {
        const { response } = await dialog.showMessageBox(win, {
          type: 'warning',
          title: 'Bloodroid Studio',
          message: 'Discard unsaved changes?',
          detail: 'Closing will discard edits in all unsaved files.',
          buttons: ['Keep Editing', 'Discard Changes'],
          defaultId: 0, cancelId: 0
        })
        if (response === 1 && !win.isDestroyed()) win.destroy()
      } finally {
        prompting = false
      }
    })
  })
}

async function launch() {
  // With a path on the command line the Python import and file scan can
  // overlap Chromium initialization. Only the dialog needs app readiness.
  const ready = app.whenReady()
  const args = process.argv.slice(1)
  const project = projectPath(args, process.defaultApp) ?? await ready.then(() => chooseDirectory())
  if (!project) return app.quit()

  host = startHost(app.getAppPath(), project)
  const [address] = await Promise.all([host.ready, ready])
  if (quitting) return
  host.closed.then(fail)
  Menu.setApplicationMenu(null)
  const win = new BrowserWindow({
    title: 'Bloodroid Studio',
    icon: path.join(__dirname, 'icon.png'),
    width: 1360, height: 880, minWidth: 800, minHeight: 540,
    show: false,
    backgroundColor: '#191b20',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      partition: 'bloodroid',
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      devTools: !app.isPackaged,
      spellcheck: false
    }
  })
  restrictWindow(win, address)
  confirmUnsavedClose(win)
  win.once('ready-to-show', () => win.show())
  win.webContents.on('render-process-gone', () => fail(new Error('The editor stopped unexpectedly.')))
  try {
    await win.loadURL(address.href)
  } catch {
    // Electron's original error may include the private startup token.
    fail(new Error('Could not load the local editor.'))
  }
}

launch().catch(fail)
