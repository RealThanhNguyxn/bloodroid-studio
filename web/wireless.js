const modes = {
  pair: ['Pair', 'On Android 11 or later, open Developer options → Wireless debugging → Pair using pairing code. Keep that window open.'],
  connect: ['Connect', 'Use IP address & port on the main Wireless debugging screen. The pairing window shows a different port.'],
  disconnect: ['Disconnect', 'Use the connection address in Devices. This ends one connection. To revoke access, choose Forget on your phone.']
}

const problems = new Map(Object.entries({
  tools: 'Install or update Android Platform Tools in Studio setup, then try again.',
  environment: 'Use a local ADB server. Turn off ADB tracing and custom server overrides, then restart Studio.',
  busy: 'Another wireless request is running. Wait for it to finish and try again.',
  timeout: 'ADB timed out. Check that both devices are on the same Wi-Fi and verify the current port.',
  response: 'Unexpected ADB response. Refresh Devices and check your Platform Tools version.',
  pair: 'Pairing failed. Open a fresh pairing window and enter its new port and six-digit code.',
  connect: 'Could not connect. Check the main Wireless debugging port, verify both devices share Wi-Fi and pair again if needed.',
  disconnect: 'Could not confirm disconnection. Refresh Devices and check the exact connection address.'
}))

// Give immediate guidance. The Blood worker enforces this independently.
function validEndpoint(value) {
  const parts = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3}):([1-9]\d{0,4})$/.exec(value)
  if (!parts || Number(parts[5]) > 65535) return false
  const ip = parts.slice(1,5)
  if (ip.some(octet => Number(octet) > 255 || String(Number(octet)) !== octet)) return false
  const [a,b] = ip.map(Number)
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
}

function element(tag, text = '', className = '') {
  const node = document.createElement(tag)
  node.className = className
  node.textContent = text
  return node
}

export function createWireless({api, refreshDevices}) {
  let dialog
  function close() {
    if (!dialog) return
    dialog.querySelector('input[type=password]').value = ''
    dialog.close()
    dialog.remove()
    dialog = null
  }

  function open(serial = '') {
    close()
    const panel = dialog = element('dialog', '', 'wireless')
    const heading = element('h2', 'Wireless debugging')
    heading.id = 'wireless-title'
    panel.setAttribute('aria-labelledby', heading.id)
    panel.onkeydown = event => event.stopPropagation()
    panel.oncancel = event => { event.preventDefault(); close() }
    const picker = element('div', '', 'wireless-modes')
    const hint = element('p')
    const form = element('form')
    form.autocomplete = 'off'
    const addressLabel = element('label')
    const address = element('input')
    Object.assign(address, {spellcheck:false, autocapitalize:'off', placeholder:'192.168.1.24:37149'})
    const codeLabel = element('label', 'Six-digit pairing code')
    const code = element('input')
    Object.assign(code, {type:'password', inputMode:'numeric', autocomplete:'off', placeholder:'••••••'})
    codeLabel.append(code)
    const trustLabel = element('label', '', 'wireless-trust')
    const trust = element('input')
    trust.type = 'checkbox'
    trustLabel.append(trust, 'I trust this phone, computer and Wi-Fi network.')
    const status = element('div', '', 'wireless-status')
    status.setAttribute('role', 'status')
    const controls = element('div', '', 'wireless-controls')
    const dismiss = element('button', 'Close')
    dismiss.type = 'button'
    dismiss.onclick = close
    const submit = element('button', '', 'primary')
    submit.type = 'submit'
    controls.append(dismiss, submit)
    form.append(addressLabel, codeLabel, trustLabel, status, controls)
    panel.append(heading, picker, hint, form)
    document.body.append(panel)

    let action, busy = false, pairing = '', connection = validEndpoint(serial) ? serial : ''
    function feedback(text, kind = '') {
      status.dataset.kind = kind
      status.textContent = text
    }
    function select(next) {
      if (busy || next === action) return
      action = next
      for (const option of picker.children) option.setAttribute('aria-pressed', option.value === action)
      const pair = action === 'pair'
      hint.textContent = modes[action][1]
      addressLabel.textContent = pair ? 'Pairing IP address and port' : 'Connection IP address and port'
      addressLabel.append(address)
      address.value = action === 'disconnect' ? connection : ''
      codeLabel.hidden = !pair
      code.value = ''
      trust.checked = false
      submit.textContent = modes[action][0] + ' device'
      feedback('')
      address.focus()
    }
    for (const [key, [label]] of Object.entries(modes)) {
      const option = element('button', label)
      option.value = key
      option.onclick = () => select(key)
      picker.append(option)
    }
    form.oninput = event => {
      if (event.target !== trust) trust.checked = false
      feedback('')
    }
    function setBusy(value) {
      busy = value
      for (const control of [...picker.children, address, code, trust, submit]) control.disabled = value
    }
    function invalid(field, message) {
      feedback(message, 'error')
      field.focus()
    }
    form.onsubmit = async event => {
      event.preventDefault()
      if (busy || dialog !== panel) return
      const endpoint = address.value
      if (!validEndpoint(endpoint)) return invalid(address, 'Enter a private IPv4 address and port, for example 192.168.1.24:37149.')
      if (action === 'connect' && endpoint === pairing) return invalid(address, 'Use the connection port from the main Wireless debugging screen.')
      if (action === 'pair' && !/^[0-9]{6}$/.test(code.value)) return invalid(code, 'Enter all six digits from the pairing window.')
      if (!trust.checked) return invalid(trust, 'Confirm that you trust this phone, computer and network.')
      const payload = {action, endpoint, trust:true}
      if (action === 'pair') payload.code = code.value
      code.value = ''
      trust.checked = false
      setBusy(true)
      feedback('Waiting for ADB…')
      let result
      try {
        result = await api('wireless', payload)
      } catch {
        // Transport errors can include untrusted text. Never render or log it.
      }
      if (dialog !== panel) return
      setBusy(false)
      if (result?.ok !== true) {
        feedback(problems.get(result?.reason) || 'Request failed. Check the current project and refresh Devices before retrying.', 'error')
        return
      }
      if (action === 'pair') {
        pairing = endpoint
        select('connect')
        feedback('Paired. Check Devices before connecting manually.', 'success')
      } else if (action === 'connect') {
        connection = endpoint
        feedback('Connected. Select the phone in Devices.', 'success')
      } else {
        connection = address.value = ''
        feedback('Disconnected. The phone is still paired.', 'success')
      }
      try {
        await refreshDevices()
      } catch {
        if (dialog === panel) feedback('ADB succeeded. Refresh Devices to check the current connection.', 'success')
      }
    }
    select(connection ? 'disconnect' : 'pair')
    panel.showModal()
    address.focus()
  }
  return {open, close}
}
