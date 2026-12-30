const mac = window.bloodroid?.platform==='darwin'
const components = {
  java: ['J', 'Java & XML', 'Local APK builds'],
  kotlin: ['K', 'Kotlin & XML', 'Compiler and runtime', 'Download about 82 MB from Maven Central and Google Maven. Studio verifies the files and installs them for your account. Build the project again when setup finishes.'],
  gradle: ['G', 'Gradle & Android SDK', 'Gradle 8.9 · API 35', 'Fetch both agreements from Google for review. If you accept, Studio will download about 500 MB plus roughly 200 MB of plugin dependencies from Google, Gradle, GitHub and Maven Central, then run the setup build. Studio will prefer Gradle for compatible projects.'],
  guest: ['9', 'Virtual device', 'Android 9 · x86_64', 'Download the 966 MB Android-x86 9.0-r2 image from SourceForge. Allow 4 GiB of free disk space and 4 GiB of RAM. Start it from Devices after setup. Use this older Android version only for isolated tests. All device changes are discarded on stop.'],
  adb: ['›_', 'Android Platform Tools', 'USB debugging · ADB', 'Review Google’s terms to download Platform Tools 37.0.3 (about 10–17 MB). Studio verifies the archive and tests ADB before installing it for your account. No JDK or Gradle required.']
}

if (mac) {
  delete components.guest
  components.gradle = ['G', 'Android build tools', 'JDK · Android SDK 35 · Gradle 8.9', 'Fetch both agreements from Google for review. If you accept, Studio will download Android command line tools, SDK packages, Gradle, Java and Kotlin plugins and, if needed, Eclipse Temurin JDK 17 from Google, Gradle, Maven Central and GitHub. Allow about 1 GB of downloads and 4 GB of free disk space. Studio will run a setup build.']
  components.kotlin = ['K', 'Kotlin & XML', 'Gradle Android plugin']
}

export function createSetup({$,api,node,button,onChange}) {
  const dialog = $('setup'), review = $('review'), list = $('components')
  let timer, version = 0, job = {}, state = {}
  function error(message = '') {
    $('setupError').hidden = !message
    $('setupError').textContent = message
  }
  function row(key, short) {
    const [mark,name,subtitle,optional] = components[key]
    const item = node('div','','option'), info = node('div','','info')
    info.append(node('strong',name),node('small',subtitle))
    item.append(node('span',mark,'tile '+key),info)
    if (optional && !state[key] && !short) {
      const install = button(job.component===key && job.ok===false?'Retry':'Set up',()=>confirm(key))
      install.dataset.setup = key
      install.disabled = !!job.active
      item.append(install)
    } else {
      const ready = mac && key==='kotlin' ? state.gradle : state[key] && (key!=='guest'||state.runnerAvailable)
      const label = ready?'Ready':job.active && job.component===key?'Installing':optional&&!state[key]?'Optional':'Missing'
      item.append(node('span',label,'state'+(ready?' ready':'')))
    }
    return item
  }
  function draw() {
    const keys = Object.keys(components)
    $('homeList').replaceChildren(...keys.filter(k=>k!=='adb').map(k=>row(k,true)))
    const details = node('details')
    details.append(node('summary','Installation details'),node('pre',mac ? state.details : [state.details,state.guestDetails].join('\n')))
    list.replaceChildren(...keys.map(k=>row(k,false)),details)
    if (mac && !state.gradle) {
      list.append(node('p','Choose Platform Tools for a USB phone, or Android build tools to build and run apps.'))
    } else if (!mac && (!state.java || (state.guest && !state.runnerAvailable))) {
      list.append(node('p','Missing system tools? Repair the Bloodroid Studio package in Ubuntu to restore its dependencies.'))
    }
  }
  function showJob(value) {
    job = value
    $('job').hidden = !job.component || !review.hidden
    $('openSetup').classList.toggle('installing',!!job.active)
    $('abort').hidden = $('jobProgress').hidden = !job.active
    if (!job.component) return
    $('jobTitle').textContent = components[job.component][1]+' · '+(job.active?'Installing…':job.ok?'Setup complete':'Setup incomplete')
    const log = $('jobLog')
    log.textContent = job.log || 'Starting…'
    log.scrollTop = log.scrollHeight
  }
  async function poll() {
    clearTimeout(timer)
    try {
      showJob(await api('progress'))
      if (!job.active) {
        state = await api('tools')
        draw()
        onChange()
        return
      }
      timer = setTimeout(poll,750)
    } catch (e) { error(e.message) }
  }
  function back() {
    version++
    error()
    review.hidden = true
    review.replaceChildren()
    list.hidden = false
    showJob(job)
  }
  function confirm(key) {
    const id = ++version
    const [,name,,description] = components[key]
    list.hidden = $('job').hidden = true
    review.hidden = false
    error()
    const actions = node('div','','actions')
    const reviewTerms = key==='gradle' || key==='adb'
    const next = button(key==='adb'?'Fetch terms':reviewTerms?'Fetch agreements':'Download & install',proceed,'primary')
    actions.append(button('Back',back,'secondary'),next)
    review.replaceChildren(node('h3',name),node('p',description),actions)
    const request = {component:key,network:true}
    async function proceed() {
      next.disabled = true
      error()
      try {
        if (reviewTerms && !request.review) {
          const terms = await api('license',{network:true,component:key})
          if (version!==id) return
          request.review = terms.review
          const text = node('pre',terms.text,'agreements')
          text.tabIndex = 0
          actions.before(text)
          const checks = key==='adb' ? [['acceptDownload','Android Platform Tools']] :
            [['acceptDownload','Android command-line tools download'],['acceptSDK','Android SDK packages']]
          for (const [field,name] of checks) {
            const label = node('label'), input = node('input')
            input.type = 'checkbox'
            input.onchange = () => {
              request[field] = input.checked
              next.disabled = !checks.every(([field])=>request[field])
            }
            label.append(input,'I have read and accept the '+name+' agreement.')
            actions.before(label)
          }
          next.textContent = 'Accept and install'
          return
        }
        showJob(await api('install',request))
        back()
        draw()
        poll()
      } catch (e) {
        if (id!==version) return
        if (request.review) confirm(key)
        else next.disabled = false
        error(e.message)
      }
    }
  }
  async function open(key) {
    if (mac && key==='kotlin') key = 'gradle'
    back()
    const id = version
    if (!dialog.open) dialog.showModal()
    list.replaceChildren(node('p','Checking installed tools…'))
    try {
      const [local,progress] = await Promise.all([api('tools'),api('progress')])
      if (version!==id) return
      state = local
      showJob(progress)
      draw()
      if (job.active) poll()
      else if (key && (key==='adb' || !state[key]) && !(key==='kotlin' && state.gradle)) confirm(key)
    } catch (e) { error(e.message) }
  }
  $('abort').onclick = async () => {
    try { await api('cancel'); poll() } catch (e) { error(e.message) }
  }
  $('closeSetup').onclick = () => dialog.close()
  dialog.onclose = back
  $('startSetup').onclick = $('openSetup').onclick = $('reloadTools').onclick = () => open()
  async function welcome() {
    try { state = await api('tools'); draw() }
    catch (e) { $('homeList').textContent = e.message }
  }
  return {open,welcome}
}
