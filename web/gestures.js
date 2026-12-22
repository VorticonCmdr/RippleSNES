import { buttons, screenPoint } from './pointing.js'

const mouseKeys = ['left', 'middle', 'right']

export function bindings(button, saved) {
  const result = { tap: button, left: button, right: '', middle: '' }
  for (const key of Object.keys(result)) {
    const value = saved?.[key]
    if (value === '' || buttons.includes(value)) result[key] = value
  }
  return result
}

// The first finger on the display owns the gesture. It may be the second
// finger on the device when another finger is already holding the pad.
export function gestures(screen, active, send) {
  let finger
  function reset() {
    const id = finger?.id
    finger = null
    if (id != null && screen.hasPointerCapture(id)) screen.releasePointerCapture(id)
  }
  function handle(e) {
    if (e.type === 'pointercancel' || e.type === 'lostpointercapture') {
      if (finger?.id === e.pointerId) {
        reset()
        send(null)
      }
      return
    }
    const config = active()
    if (!config) return
    const { display, mapping } = config
    const down = e.type === 'pointerdown'
    const up = e.type === 'pointerup'
    const rect = screen.getBoundingClientRect()
    let button
    if (e.pointerType === 'mouse') {
      if (finger || !e.isPrimary || up) return
      if (down) {
        button = mapping[mouseKeys[e.button]]
        if (!button && e.button !== 0) return
        if (e.button === 1) e.preventDefault()
      }
    } else if (e.pointerType === 'touch') {
      if (down) {
        if (finger) {
          finger.canTap = false
          return
        }
        if (e.button !== 0) return
        screen.setPointerCapture(e.pointerId)
        finger = {
          id: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          time: e.timeStamp,
          canTap: true,
        }
      }
      if (finger?.id !== e.pointerId) return
      e.preventDefault()
      if (Math.hypot(e.clientX - finger.x, e.clientY - finger.y) > 8) finger.canTap = false
      if (up) {
        if (finger.canTap && e.timeStamp - finger.time <= 400) button = mapping.tap
        finger = null
      }
    } else return
    const point = screenPoint(e, rect, display, !!button)
    if (point) send(button ? { ...point, button } : point)
    else if (finger) finger.canTap = false
  }
  for (const type of [
    'pointerdown',
    'pointermove',
    'pointerup',
    'pointercancel',
    'lostpointercapture',
  ]) {
    screen.addEventListener(type, handle)
  }
  screen.addEventListener('contextmenu', (e) => {
    const config = active()
    if (config && (finger || e.pointerType === 'touch' || config.mapping.right))
      e.preventDefault()
  })
  screen.addEventListener('auxclick', (e) => {
    if (e.button === 1 && active()?.mapping.middle) e.preventDefault()
  })
  return reset
}

// Preferences are host settings. Neither enablement nor a gesture in
// progress survives a cartridge load.
export function pointerSettings(screen, live, send, touchMode) {
  const $ = (id) => document.getElementById(id)
  const selects = [...$('pointBindings').querySelectorAll('select')]
  let config, key, profile
  const reset = gestures(screen, () => live() && config, send)
  const toggle = $('directMouse')
  const inside = $('pointEnabled')
  function refresh() {
    inside.checked = toggle.checked
    if (!config) return
    const { tap, left } = config.mapping
    const touchHint = tap ? 'Tap for ' + tap : 'Tap to aim'
    const mouseHint = left ? 'Click for ' + left : 'Aim only'
    const action = touchMode ? touchHint : mouseHint
    $('mouseHint').textContent = profile.mode + ' · ' + action
    $('pointStatus').textContent = toggle.checked ? 'On' : 'Off'
    $('pointHelp').textContent =
      'Drag or hold a finger to aim. ' + touchHint + '. Actions use P1.'
    for (const select of selects) select.value = config.mapping[select.name]
  }
  function save() {
    try {
      localStorage.setItem(key, JSON.stringify(config.mapping))
      $('pointWarning').hidden = true
    } catch {
      $('pointWarning').hidden = false
    }
    refresh()
  }
  for (const select of selects) {
    select.add(new Option(['left', 'tap'].includes(select.name) ? 'Aim only' : 'Off', ''))
    for (const b of buttons) select.add(new Option(b, b))
    select.onchange = () => {
      config.mapping[select.name] = select.value
      save()
    }
  }
  $('resetPoint').onclick = () => {
    config.mapping = bindings(profile.button)
    save()
  }
  inside.onchange = () => {
    toggle.checked = inside.checked
    toggle.dispatchEvent(new Event('change'))
  }
  $('pointLabel').textContent = 'Direct pointing'
  return {
    reset,
    open(match, digest) {
      reset()
      profile = match
      config = null
      $('pointBindings').open = false
      $('pointWarning').hidden = true
      if (!profile) return
      key = 'ripple:point:v1:' + digest
      let stored
      try {
        stored = JSON.parse(localStorage.getItem(key))
      } catch {
        // Missing or malformed preferences cannot prevent cartridge loading.
      }
      config = { display: profile.display, mapping: bindings(profile.button, stored) }
      refresh()
    },
    show(available) {
      $('pointBindings').hidden = $('configurePoint').hidden = !available
      const title = available ? 'Player settings' : 'Saves and playback'
      $('toolsHeading').textContent = $('tools').title = title
      $('tools').setAttribute('aria-label', title)
      refresh()
    },
  }
}
