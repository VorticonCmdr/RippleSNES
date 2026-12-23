// The canvas fills the video rectangle. Its parent owns all letterboxing.
// Keep the presentation padding in the aim word so the PPU can reject it
// using the game's own overscan setting at scan time.
export function scopeAim(event, rect) {
  const x = Math.floor(((event.clientX - rect.left) * 256) / rect.width)
  const y = Math.floor(((event.clientY - rect.top) * 240) / rect.height)
  return x >= 0 && x < 256 && y >= 0 && y < 240 ? { x, y } : null
}

export function scopeControls(screen, live, send) {
  const $ = (id) => document.getElementById(id)
  const keys = $('scopeKeys')
  const sight = $('sight')
  const held = new Map()
  let aim,
    pointer,
    trigger = 0,
    turbo = 0
  function report() {
    let buttons = trigger | turbo
    for (const value of held.values()) buttons |= value
    if (!aim) buttons |= 2
    sight.hidden = !aim || !$('crosshair').checked
    if (aim) {
      sight.style.left = ((aim.x + 0.5) * 100) / 256 + '%'
      sight.style.top = ((aim.y + 0.5) * 100) / 240 + '%'
    }
    send({ port: 2, x: aim?.x ?? 0, y: aim?.y ?? 0, buttons })
  }
  function reset() {
    const id = pointer
    pointer = aim = null
    if (id != null && screen.hasPointerCapture(id)) screen.releasePointerCapture(id)
    held.clear()
    trigger = turbo = 0
    sight.hidden = true
    for (const key of keys.children) key.setAttribute('aria-pressed', 'false')
  }
  function motion(e) {
    if (!live() || (pointer != null && pointer !== e.pointerId)) return
    if (e.type === 'pointerdown') {
      pointer = e.pointerId
      screen.setPointerCapture(pointer)
    }
    if (e.type === 'pointerup') pointer = null
    aim = scopeAim(e, screen.getBoundingClientRect())
    trigger = (e.buttons & 1 ? 128 : 0) | (e.buttons & 2 ? 64 : 0)
    if (e.pointerType === 'touch' && [...held.values()].includes(64)) trigger = 0
    report()
    e.preventDefault()
  }
  for (const name of ['pointermove', 'pointerdown', 'pointerup'])
    screen.addEventListener(name, motion)
  screen.addEventListener('contextmenu', (e) => {
    if (live()) e.preventDefault()
  })
  screen.addEventListener('pointerleave', (e) => {
    if (live() && pointer == null && e.pointerType !== 'touch') {
      aim = null
      report()
    }
  })
  for (const name of ['pointercancel', 'lostpointercapture'])
    screen.addEventListener(name, (e) => {
      if (live() && pointer === e.pointerId) {
        reset()
        send(null)
      }
    })
  for (const key of keys.children) {
    const value = Number(key.dataset.action)
    key.onpointerdown = (e) => {
      if (!live()) return
      key.setPointerCapture(e.pointerId)
      if (value === 32) turbo ^= 32
      else held.set(e.pointerId, value)
      key.setAttribute('aria-pressed', String(value !== 32 || !!turbo))
      report()
      e.preventDefault()
    }
    key.onlostpointercapture =
      key.onpointerup =
      key.onpointercancel =
        (e) => {
          if (!held.delete(e.pointerId)) return
          key.setAttribute('aria-pressed', String([...held.values()].includes(value)))
          if (live()) report()
        }
    key.onclick = (e) => {
      if (e.detail || !live()) return
      if (value === 32) {
        turbo ^= 32
        key.setAttribute('aria-pressed', String(!!turbo))
      } else held.set(-1, value)
      report()
      if (held.delete(-1)) report()
    }
  }
  return {
    reset,
    show(enabled) {
      keys.hidden = !enabled
      screen.classList.toggle('scope', enabled)
      if (!enabled) reset()
    },
  }
}
