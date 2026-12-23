import { scopeControls } from './scope.js'

// One unsigned word per port and emulated frame, shared by Wasm and movies.
// Bit 31 marks a mouse. Two signed 14-bit deltas leave bits 0/1 for L/R.
export function mouseWord(x, y, buttons) {
  return (0x80000000 | ((y & 0x3fff) << 16) | ((x & 0x3fff) << 2) | (buttons & 3)) >>> 0
}

export function mouseInput() {
  const ports = [{}, {}]
  let gun, shot
  function clear() {
    gun = 0x40000002
    shot = 0
    for (const p of ports) p.x = p.y = p.held = p.pressed = 0
  }
  clear()
  const limit = (n) => Math.max(-8192, Math.min(8191, Math.trunc(n)))
  return {
    clear,
    input(event) {
      if (!event) return clear()
      if (event.port === 2) {
        const word = 0x40000000 | (event.y << 16) | (event.x << 8) | event.buttons
        if (word & ~gun & 0xd0) shot = word | (shot & 0xd0)
        gun = word
        return
      }
      const p = ports[event.port]
      p.x += event.x
      p.y += event.y
      // Preserve a press and release between two audio-driven frame batches.
      p.pressed |= event.buttons & ~p.held
      p.held = event.buttons
    },
    frame(port, pad) {
      if (port === 2) {
        const word = shot || gun
        shot = 0
        return word
      }
      const p = ports[port]
      const x = limit(p.x),
        y = limit(p.y)
      p.x -= x
      p.y -= y
      // The selected pad's A/B also serve as left/right on touchscreens.
      const word = mouseWord(x, y, p.held | p.pressed | ((pad >> 8) & 1) | ((pad & 1) << 1))
      p.pressed = 0
      return word
    },
  }
}

// A browser has a single system cursor. When both ports have mice,
// choose which one receives motion. Each still has separate A/B buttons.
export function mousePreferences(digest) {
  try {
    const value = JSON.parse(localStorage.getItem('ripple:mouse:v1:' + digest))
    if (
      Number.isInteger(value?.ports) &&
      value.ports >= 0 &&
      value.ports <= (document.documentElement.hasAttribute('data-scope') ? 5 : 3)
    )
      return { ports: value.ports, target: value.target === 1 ? 1 : 0 }
  } catch {
    // Local storage is optional.
  }
  return { ports: 0, target: 0 }
}

export function mouseControls(screen, live, send, error) {
  const $ = (id) => document.getElementById(id)
  const selectors = [$('port1'), $('port2')]
  const defaultHint = $('portHint').textContent
  let suggested
  let ports = 0,
    target = 0,
    key,
    finger,
    last,
    held = 0
  const scoped = () => ports === 4 || (ports === 5 && target === 1)
  const active = () => ports && !scoped() && live()
  if (document.documentElement.hasAttribute('data-scope'))
    selectors[1].add(new Option('Super Scope', 'scope'))
  const scope = scopeControls(screen, () => scoped() && live(), send)
  const locked = () => document.pointerLockElement === screen
  function reset() {
    scope.reset()
    const id = finger?.id
    finger = last = null
    held = 0
    if (id != null && screen.hasPointerCapture(id)) screen.releasePointerCapture(id)
    if (locked()) document.exitPointerLock()
  }
  function report(x, y, buttons) {
    held = buttons
    send({ port: target, x, y, buttons })
  }
  function motion(e) {
    if (!active()) return
    const down = e.type === 'pointerdown',
      up = e.type === 'pointerup'
    const touch = e.pointerType === 'touch'
    if (touch) {
      if (down && !finger) {
        screen.setPointerCapture(e.pointerId)
        finger = { id: e.pointerId, x: e.clientX, y: e.clientY, time: e.timeStamp, tap: true }
        last = null
      }
      if (finger?.id !== e.pointerId) return
      e.preventDefault()
      if (Math.hypot(e.clientX - finger.x, e.clientY - finger.y) > 8) finger.tap = false
    } else if (e.pointerType !== 'mouse' || finger) return
    else if (down && !locked()) screen.setPointerCapture(e.pointerId)
    const r = screen.getBoundingClientRect()
    // Normalize across CSS zoom, compact fields and fullscreen. Keep
    // subpixel remainders on the emulation thread until the next sample.
    const dx = locked() ? e.movementX : last ? e.clientX - last.x : 0
    const dy = locked() ? e.movementY : last ? e.clientY - last.y : 0
    last = { x: e.clientX, y: e.clientY }
    const tap = touch && up && finger.tap && e.timeStamp - finger.time <= 400
    if (r.width && r.height)
      report((dx * 256) / r.width, (dy * 240) / r.height, touch ? +tap : e.buttons & 3)
    if (touch && up) {
      finger = last = null
      if (tap) report(0, 0, 0)
    }
  }
  for (const name of ['pointermove', 'pointerdown', 'pointerup'])
    screen.addEventListener(name, motion)
  function release() {
    last = finger = null
    if (held) report(0, 0, 0)
  }
  for (const name of ['pointercancel', 'lostpointercapture'])
    screen.addEventListener(name, (e) => {
      if (
        active() &&
        (e.pointerId === finger?.id || (!finger && e.pointerType === 'mouse' && held))
      )
        release()
    })
  screen.addEventListener('pointerleave', () => {
    if (!finger && !locked()) last = null
  })
  screen.addEventListener('contextmenu', (e) => {
    if (active()) e.preventDefault()
  })
  $('lockMouse').onclick = async () => {
    if (!active()) return
    try {
      await screen.requestPointerLock()
    } catch (err) {
      error(err)
    }
  }
  document.addEventListener('pointerlockchange', () => {
    release()
    if (locked() && !active()) document.exitPointerLock()
  })
  function sync(mask, preferred = target) {
    reset()
    ports = mask
    target = mask === 3 || mask === 5 ? preferred : mask === 2 || mask === 4 ? 1 : 0
    for (let i = 0; i < 2; i++) selectors[i].value = mask & (1 << i) ? 'mouse' : 'pad'
    if (mask & 4) selectors[1].value = 'scope'
    $('scopeHelp').hidden = !(mask & 4)
    $('mouseHelp').hidden = mask === 4
    $('mouseTarget').value = String(target)
    $('targetRow').hidden = mask !== 3 && mask !== 5
    $('deviceStatus').textContent = [
      'Two pads',
      'Mouse 1',
      'Mouse 2',
      'Two mice',
      'Scope 2',
      'Mouse 1 + Scope 2',
    ][mask]
    $('controllerSetup').textContent = scoped()
      ? 'Super Scope on port 2'
      : ports
        ? 'Mouse on port ' + (target + 1)
        : suggested
          ? 'Controller ports · Try mouse on P' + suggested
          : 'Controller ports'
    screen.classList.toggle('nativeMouse', !!ports && !scoped())
  }
  return {
    reset,
    get ports() {
      return ports
    },
    open(digest, prefs) {
      key = 'ripple:mouse:v1:' + digest
      // An exact release match offers guidance only. Preserve both the
      // two-pad default and any explicit choice made in this browser.
      suggested = undefined
      try {
        const port = JSON.parse($('mousePorts')?.textContent ?? '{}')[digest]
        if (port === 1 || port === 2) suggested = port
      } catch {
        // Port selection works without the optional recommendations.
      }
      $('portHint').textContent = suggested
        ? `Try SNES mouse on port ${suggested}. Ports are saved per ROM. Restart if needed.`
        : defaultHint
      $('deviceWarning').hidden = true
      sync(prefs.ports, prefs.target)
    },
    sync,
    get selected() {
      return (
        +(selectors[0].value === 'mouse') |
        (selectors[1].value === 'scope' ? 4 : (selectors[1].value === 'mouse') << 1)
      )
    },
    save(mask) {
      sync(mask, +$('mouseTarget').value)
      try {
        localStorage.setItem(key, JSON.stringify({ ports, target }))
        $('deviceWarning').hidden = true
      } catch {
        $('deviceWarning').hidden = false
      }
    },
    show(loaded, movie) {
      const available = loaded && !movie
      $('devices').hidden = $('controllerSetup').hidden = !available
      scope.show(available && scoped())
      $('lockMouse').hidden = scoped() || !available || !ports || !screen.requestPointerLock
      $('lockMouse').disabled = !live()
      if (available) {
        $('toolsHeading').textContent = $('tools').title = 'Player settings'
        $('tools').setAttribute('aria-label', 'Player settings')
      }
    },
  }
}
