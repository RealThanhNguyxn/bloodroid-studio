// Package an unpacked Electron app so Python and Blood can use ordinary paths.
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { name, productName, version, main } = require('../package.json')

function stage(root, runtime, output, { installer = false } = {}) {
  const files = [
    main, 'electron/preload.cjs', 'electron/host.cjs', 'electron/icon.png',
    'server.py', 'engine.py', 'android_build.py', 'android_index.py', 'devices.py',
    'build/core', 'build/android_index'
  ]
  // The installer requires the integrated host. A development tarball may
  // also be staged from the base editor without the setup modules.
  for (const file of ['tool_setup.py', 'studio_tools.py', 'kotlin_tools.py',
    'setup/build.gradle', 'setup/settings.gradle']) {
    if (installer || fs.existsSync(path.join(root, file))) files.push(file)
  }
  for (const tool of ['provision', 'image', 'runner']) {
    if (fs.existsSync(path.join(root, 'build', tool)) ||
        (installer && fs.existsSync(path.join(root, 'guest', tool + '.blood')))) {
      files.push('build/' + tool)
    }
  }
  for (const [dir, pattern] of [
    ['web', /\.(html|js|css|svg)$/], ['template', /\.(xml|java|kt)$/]
  ]) {
    for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      if (entry.isFile() && !entry.name.startsWith('.') && pattern.test(entry.name)) {
        files.push(path.join(dir, entry.name))
      }
    }
  }
  if (installer && !files.includes('template/MainActivity.kt')) throw new Error('Missing Kotlin template')
  if (!files.includes('web/index.html')) throw new Error('Missing web/index.html')
  for (const file of files) {
    const source = path.join(root, file)
    if (!fs.lstatSync(source).isFile()) throw new Error(`Expected a regular file: ${file}`)
    if (file.startsWith('build/')) fs.accessSync(source, fs.constants.X_OK)
  }

  fs.rmSync(output, { recursive: true, force: true })
  fs.cpSync(runtime, output, {
    recursive: true,
    filter(source) {
      const file = path.relative(runtime, source)
      return file !== 'resources/default_app.asar' &&
        (!file.startsWith('locales/') || file === 'locales/en-US.pak')
    }
  })
  fs.renameSync(path.join(output, 'electron'), path.join(output, name))
  const app = path.join(output, 'resources/app')
  for (const file of files) {
    const dest = path.join(app, file)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.copyFileSync(path.join(root, file), dest)
  }
  fs.writeFileSync(path.join(app, 'package.json'), JSON.stringify({ name, productName, version, main, desktopName: name + '.desktop' }))
}

if (require.main === module) {
  if (process.platform !== 'linux') throw new Error('Build this package on Linux')
  const root = path.resolve(__dirname, '..')
  const dist = path.join(root, 'dist')
  const folder = `${name}-linux-${process.arch}`
  const archive = path.join(dist, folder + '.tar.xz')
  stage(root, path.dirname(require('electron')), path.join(dist, folder))
  const compressor = process.arch === 'x64' ? 'xz -T2 --x86 --lzma2=preset=5' : 'xz -T2 -5'
  execFileSync('tar', ['-I', compressor, '-cf', archive, '-C', dist, folder])
  console.log(`${archive} (${(fs.statSync(archive).size / 1048576).toFixed(1)} MiB)`)
}

module.exports = { stage }
