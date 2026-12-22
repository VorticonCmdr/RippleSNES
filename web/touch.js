// Treat the whole cross as one sliding control, including its diagonal gaps.
export function direction(event, rect) {
  const x = (event.clientX - rect.left) / rect.width - 0.5
  const y = (event.clientY - rect.top) / rect.height - 0.5
  const radius = Math.hypot(x, y)
  if (radius < 0.09 || radius > 0.76) return 0
  let mask = 0
  if (Math.abs(x) > radius * 0.4) mask |= x < 0 ? 64 : 128
  if (Math.abs(y) > radius * 0.4) mask |= y < 0 ? 16 : 32
  return mask
}

export function touchInput(root, player, live) {
  const held = new Map()
  const minimum = [new Uint8Array(12), new Uint8Array(12)]

  function press(p, mask, frames = 4) {
    // A quick tap can start and finish between two audio-driven frame batches.
    for (let bit = 0; bit < 12; bit++) {
      if (mask & (1 << bit)) minimum[p][bit] = frames
    }
  }

  root.addEventListener('pointerdown', (event) => {
    const control = event.target.closest('.dpad') || event.target.closest('button[data-bit]')
    if (!control || !live() || event.button !== 0) return
    event.preventDefault()
    control.setPointerCapture(event.pointerId)
    const p = player()
    const cross = control.classList.contains('dpad')
    const mask = cross
      ? direction(event, control.getBoundingClientRect())
      : 1 << control.dataset.bit
    held.set(event.pointerId, { p, mask, cross, frames: 0 })
  })
  root.addEventListener('pointermove', (event) => {
    const key = held.get(event.pointerId)
    if (!key?.cross) return
    key.mask = direction(event, event.target.getBoundingClientRect())
  })
  function end(event) {
    const key = held.get(event.pointerId)
    if (!key) return
    if (event.type === 'pointerup' && key.frames < 4) press(key.p, key.mask, 4 - key.frames)
    held.delete(event.pointerId)
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    root.addEventListener(type, end)
  }
  // Support keyboard and assistive activation of the labelled buttons.
  root.addEventListener('click', (event) => {
    const key = event.target.closest('button[data-bit]')
    if (key && live() && event.detail === 0) press(player(), 1 << key.dataset.bit)
  })
  root.addEventListener('contextmenu', (event) => event.preventDefault())

  return {
    reset() {
      held.clear()
      for (const row of minimum) row.fill(0)
    },
    frame(p) {
      let mask = 0
      for (const key of held.values()) {
        if (key.p !== p) continue
        mask |= key.mask
        key.frames++
      }
      const row = minimum[p]
      for (let bit = 0; bit < row.length; bit++) {
        if (row[bit]) {
          mask |= 1 << bit
          row[bit]--
        }
      }
      return mask
    },
  }
}
