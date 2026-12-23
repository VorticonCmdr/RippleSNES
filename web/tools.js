import { batteryClock, digest, readBattery, saveBattery, saveSlot, readSlot } from './storage.js'
import { replay } from './playback.js'
import { profileControls } from './profiles.js'

const $ = (id) => document.getElementById(id)
const dialog = $('playback')
const buttons = [...document.querySelectorAll('#speeds button')]

export function playerTools(api) {
  let session, ram, timer, blocked, recording, movie, finished, speed
  let working = false

  function message(text, failure = false) {
    $('toolMessage').classList.toggle('failure', failure)
    $('toolMessage').textContent = text
  }
  function ask(text, label) {
    message(text)
    $('toolOptions').inert = true
    $('confirmation').hidden = false
    $('returnGame').hidden = true
    $('confirmAction').textContent = label
    $('cancelAction').focus()
    return new Promise((resolve) => {
      function answer(ok) {
        $('toolOptions').inert = false
        $('confirmation').hidden = true
        $('returnGame').hidden = false
        $('confirmAction').onclick = $('cancelAction').onclick = null
        message('')
        resolve(ok)
      }
      $('confirmAction').onclick = () => answer(true)
      $('cancelAction').onclick = () => answer(false)
    })
  }
  function flush() {
    clearTimeout(timer)
    if (!timer) return
    timer = null
    try {
      saveBattery(session.key, ram, session.calendar)
    } catch {
      blocked = true
      api.error(Error('Battery storage failed. Export an .srm before leaving.'))
    }
  }
  function changed(data) {
    if (!data || !session || movie || recording) return
    ram = data.ram ?? data
    if (data.rtc) session.calendar = { digits: data.rtc, at: Date.now() }
    if (blocked) return
    // Limit synchronous writes even if a game uses SRAM as working memory.
    timer ??= setTimeout(flush, 1000)
    if (!api.running()) flush()
  }
  function speedButtons() {
    for (const button of buttons)
      button.setAttribute('aria-pressed', Number(button.dataset.speed) === speed)
  }
  function update() {
    const isolated = movie || recording
    $('saveState').disabled = isolated || !api.frame()
    $('loadState').disabled = isolated
    $('openMovie').disabled = $('recordMovie').disabled = isolated
    $('rewind').disabled = isolated || api.frame() < 2
    $('step').disabled = $('returnGame').disabled = finished
    $('ahead').disabled = movie
    $('exportRam').hidden = $('importRam').hidden = !ram || isolated
    $('saveInfo').textContent = isolated
      ? (movie ? 'Replaying' : 'Recording') +
        ' from power-on. Battery saves are isolated. Reopen the ROM to exit.'
      : (ram
          ? blocked
            ? 'Automatic saves unavailable. Export your battery manually.'
            : 'Battery saves automatically on this device.'
          : 'No battery on this cartridge.') +
        (session.clock ? ' The clock starts at local time and advances while closed. SRAM files exclude the clock.' : '') +
        ' One local state slot per cartridge. Loading restores its saved RAM.'
    $('position').textContent = '#' + api.frame()
    speedButtons()
  }
  async function open(info) {
    flush()
    // G12 serializes the whole I/O port. Keep the two slot formats
    // separate while continuing to share the raw battery by payload.
    profiles.open(info.profiles)
    session = { ...info, slot: info.compat ? 'g12:' + info.key : info.key }
    recording = info.recording
    movie = finished = blocked = false
    speed = 1
    $('ahead').checked = false
    $('tools').hidden = $('stepping').hidden = false
    ram = null
    if (info.batterySize && !recording) {
      ram = new Uint8Array(info.batterySize)
      try {
        const clock = info.clock ? { sharp: info.mapper === 11 } : null
        const data = readBattery(info.key, info.batterySize, clock)
        if (data) {
          await api.call('battery', data)
          ram = data
        }
        if (clock) await api.call('calendar', batteryClock(clock))
      } catch {
        // Never overwrite unreadable data with a freshly reset cartridge.
        blocked = true
      }
    }
    update()
    return blocked
      ? Error('Cannot read the battery. Automatic saving is disabled for this session.')
      : null
  }
  async function task(fn) {
    if (working || api.busy()) return
    working = true
    try {
      message('')
      await api.stop()
      await fn()
    } catch (err) {
      if (dialog.open) message(err.message, true)
      else api.error(err)
    } finally {
      working = false
      update()
    }
  }
  async function move(action, value) {
    const result = await api.call(action, value)
    if (action === 'restore' || action === 'rewind') api.devices?.sync(result.ports)
    finished = result.ended
    changed(result.battery)
    await api.show(result.position)
    return result
  }
  function jump(action) {
    if (!session || api.running() || (action === 'rewind' && (recording || movie)) || finished)
      return
    const input = api.pads()
    task(async () => {
      const result = await move(action, input)
      if (recording) api.recordFrame(...result.inputs)
    })
  }
  $('rewind').onclick = () => jump('rewind')
  $('step').onclick = () => jump('step')
  function settings(pointing, devices = false) {
    return task(async () => {
      update()
      $('pointBindings').open = pointing
      $('devices').open = devices
      $('profiles').open = false
      dialog.showModal()
      dialog.scrollTop = 0
      if (pointing) $('pointEnabled').focus()
      if (devices) $('port1').focus()
    })
  }
  $('controllerSetup').onclick = () => settings(false, true)
  for (const id of ['port1', 'port2', 'mouseTarget'])
    $(id).onchange = () =>
      task(async () => {
        const mask = api.devices.selected
        await api.call('ports', mask)
        api.devices.save(mask)
        api.showMouse()
      })
  $('tools').onclick = () => settings(false)
  $('configurePoint').onclick = () => settings(true)
  $('closeTools').onclick = () => {
    if (!$('confirmation').hidden) $('cancelAction').click()
    else if (!working) dialog.close()
  }
  dialog.oncancel = (e) => {
    if (working) e.preventDefault()
    if (!$('confirmation').hidden) $('cancelAction').click()
  }
  $('returnGame').onclick = () => {
    if (working) return
    dialog.close()
    api.play().catch(api.error)
  }
  for (const button of buttons)
    button.onclick = () =>
      task(async () => {
        const value = Number(button.dataset.speed)
        await api.call('speed', value)
        speed = value
      })
  $('ahead').onchange = () => task(() => api.call('ahead', $('ahead').checked))
  $('saveState').onclick = () =>
    task(async () => {
      const state = await api.call('save')
      await saveSlot(session.slot, state)
      message('Saved frame ' + state.position + ' on this device.')
    })
  $('loadState').onclick = () =>
    task(async () => {
      await move('restore', await readSlot(session.slot))
      message('Loaded frame ' + api.frame() + '.')
    })
  $('exportRam').onclick = () => {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([ram], { type: 'application/octet-stream' }))
    link.download = session.file.name.replace(/\.(sfc|smc)$/i, '') + '.srm'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }
  function picker(button, input, fn) {
    $(button).onclick = () => $(input).click()
    $(input).onchange = () => {
      const file = $(input).files[0]
      $(input).value = ''
      if (file) task(() => fn(file))
    }
  }
  const profiles = profileControls({
    ask,
    message,
    task,
    picker,
    async change(profile) {
      await api.call('profile', profile)
      api.setProfile(profile, session.key)
    },
  })
  picker('importRam', 'ramFile', async (file) => {
    if (file.size !== ram.length)
      throw Error('Expected ' + ram.length + ' bytes of battery RAM.')
    const bytes = new Uint8Array(await file.arrayBuffer())
    if (
      !(await ask(
        'Replace the current battery save and restart this cartridge?',
        'Replace save',
      ))
    )
      return
    await move('battery', bytes)
    blocked = false
    changed(bytes)
    if (blocked) throw Error('Imported into memory only. Browser storage failed.')
    message('Battery imported. Resume to start the cartridge.')
  })
  picker('openMovie', 'movieFile', async (file) => {
    if (file.size > 8 * 1024 * 1024) throw Error('Replay exceeds 8 MiB.')
    const input = replay(await file.text(), session)
    await move('movie', input)
    movie = true
    profiles.open(null)
    $('ahead').checked = false
    dialog.close()
    await api.play()
  })
  $('recordMovie').onclick = async () => {
    if (working) return
    working = true
    const accepted = await ask(
      'Restart with blank temporary RAM for recording? Your battery save will stay intact.',
      'Start recording',
    )
    working = false
    if (!accepted) return
    dialog.close()
    await api.record(session.file)
  }
  return {
    open,
    flush,
    changed,
    jump,
    update,
    restart() {
      finished = false
    },
    finish() {
      finished = true
      api.pause()
      update()
    },
    get movie() {
      return !!movie
    },
    get isolated() {
      return !!(recording || movie)
    },
    get finished() {
      return finished
    },
    get working() {
      return working
    },
    get label() {
      return movie ? 'Replay' : recording ? 'Recording' : speed !== 1 ? speed + '×' : 'Playing'
    },
  }
}

export async function identify(bytes) {
  const sha256 = await digest(bytes)
  // Saves follow the payload across filenames and copier headers.
  const key = bytes.length % 32768 ? await digest(bytes.subarray(512)) : sha256
  return { key, sha256 }
}
