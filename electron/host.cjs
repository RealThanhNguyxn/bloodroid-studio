const { spawn } = require('node:child_process')
const path = require('node:path')
const { createInterface } = require('node:readline')

function projectPath(args, defaultApp = false) {
  // In development Electron switches can precede the app entry point.
  if (defaultApp) args = args.slice(args.findIndex(arg => !arg.startsWith('-')) + 1)
  const flag = args.indexOf('--project')
  const value = flag === -1 ? args.find(arg => !arg.startsWith('-')) : args[flag + 1]
  if (flag !== -1 && !value) throw new Error('--project requires a directory')
  return value ? path.resolve(value) : null
}

function localURL(value) {
  // Require the literal IPv4 loopback spelling, with no userinfo or alternate hosts.
  if (!/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}\/[^\s\\]*$/.test(value) || !URL.canParse(value)) {
    throw new Error('Invalid local server address')
  }
  return new URL(value)
}

function hostPath(inherited, platform = process.platform) {
  const defaults = platform === 'darwin'
    ? ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin', '/usr/sbin', '/sbin']
    : ['/usr/lib/android-sdk/build-tools/debian', '/usr/lib/android-sdk/platform-tools', '/usr/sbin', '/usr/bin']
  const paths = (inherited || '').split(path.delimiter).filter(p => path.isAbsolute(p))
  return [...new Set([...paths, ...defaults])].join(path.delimiter)
}

function startHost(root, project, timeout = 20000) {
  const mac = process.platform === 'darwin' && !!process.resourcesPath
  const resources = path.dirname(root)
  const bundled = mac && require('node:fs').existsSync(path.join(resources, 'cacert.pem'))
  const python = bundled ? path.join(resources,'python-'+process.arch,'bin','python3.12') : 'python3'
  const env = {...process.env, PATH: hostPath(process.env.PATH), PYTHONDONTWRITEBYTECODE:'1'}
  if (mac) {
    delete env.PYTHONPATH
    delete env.PYTHONHOME
    env.PYTHONNOUSERSITE = '1'
    if (bundled) env.SSL_CERT_FILE = path.join(resources, 'cacert.pem')
    env.XDG_DATA_HOME = path.join(require('node:os').homedir(), 'Library', 'Application Support')
  }
  const args = ['server.py', '--port', '0']
  if (project) args.push('--project', project)
  const child = spawn(python, args, {
    cwd: root,
    env,
    stdio: ['ignore', 'pipe', 'inherit']
  })
  const lines = createInterface({ input: child.stdout })
  const closed = new Promise(resolve => {
    child.once('error', resolve)
    child.once('exit', (code, signal) => resolve(new Error(`Server exited (${signal ?? code})`)))
  })
  let stopping = false
  function stop() {
    if (!stopping && child.pid && child.exitCode === null && !child.signalCode) {
      stopping = true
      child.kill()
      const force = setTimeout(() => child.kill('SIGKILL'), 1500)
      closed.then(() => clearTimeout(force))
    }
    return closed
  }

  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('Timed out starting the local server'))
      stop()
    }, timeout)
    closed.then(error => {
      clearTimeout(timer)
      reject(error)
    })
    const prefix = 'BLOODROID_URL='
    function onLine(line) {
      if (!line.startsWith(prefix)) return
      clearTimeout(timer)
      lines.off('line', onLine)
      try {
        resolve(localURL(line.slice(prefix.length)))
      } catch (error) {
        reject(error)
        stop()
      }
    }
    lines.on('line', onLine)
  })
  return { ready, closed, stop }
}

module.exports = { hostPath, startHost, projectPath, localURL }
