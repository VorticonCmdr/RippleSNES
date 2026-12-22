// Version 1 accepts declarative data only. All coordinates use the 512 × 480
// reference grid, independent of CSS size and compact/hires presentation.
export const buttons = [
  'B',
  'Y',
  'Select',
  'Start',
  'Up',
  'Down',
  'Left',
  'Right',
  'A',
  'X',
  'L',
  'R',
]
function check(ok) {
  if (!ok) throw Error('Invalid pointing profile.')
}
function fields(obj, keys) {
  check(
    obj &&
      typeof obj === 'object' &&
      !Array.isArray(obj) &&
      Object.keys(obj).length === keys.length &&
      keys.every((k) => Object.hasOwn(obj, k)),
  )
}
function integer(n, min, max) {
  check(Number.isInteger(n) && n >= min && n <= max)
  return n
}
function address(hex, size) {
  check(typeof hex === 'string' && /^[0-9a-f]{4,5}$/i.test(hex))
  return integer(parseInt(hex, 16), 0, 0x20000 - size)
}
function axis(a) {
  fields(a, ['address', 'type', 'max'])
  check(['uint8', 'uint16', 'fixed8.8'].includes(a.type))
  const bytes = a.type === 'uint8' ? 1 : 2
  const offset = address(a.address, bytes)
  const fraction = a.type === 'fixed8.8' ? 8 : 0
  let limit,
    source = -1
  if (typeof a.max === 'number') limit = integer(a.max, 1, a.type === 'uint16' ? 65535 : 255)
  else {
    fields(a.max, ['address', 'subtract'])
    source = address(a.max.address, 1)
    limit = integer(a.max.subtract, 0, 254)
  }
  return { offset, bytes, fraction, limit, source }
}

// Validate the full file, including records that target other revisions.
export function validateCatalog(catalog) {
  fields(catalog, ['version', 'profiles'])
  check(catalog.version === 1 && Array.isArray(catalog.profiles))
  const records = new Map()
  for (const p of catalog.profiles) {
    compileProfile(p)
    if (records.has(p.sha256)) throw Error('Duplicate profiles for the same ROM.')
    records.set(p.sha256, p)
  }
  return records
}

export function matchProfile(catalog, digest) {
  const record = validateCatalog(catalog).get(digest)
  return record ? compileProfile(record) : null
}

export function compileProfile(p) {
  fields(p, [
    'name',
    'mode',
    'sha256',
    'trigger',
    'guard',
    'x',
    'y',
    'display',
    'button',
    'clickFrames',
  ])
  check(typeof p.sha256 === 'string' && /^[a-f0-9]{64}$/.test(p.sha256))
  for (const label of [p.name, p.mode])
    check(
      typeof label === 'string' &&
        label.trim() &&
        label.length <= 80 &&
        !/[<>\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(label),
    )
  fields(p.trigger, ['pc', 'directPage'])
  check(typeof p.trigger.pc === 'string' && /^[a-f0-9]{2}:[a-f0-9]{4}$/i.test(p.trigger.pc))
  fields(p.guard, ['address', 'equals'])
  check(typeof p.guard.equals === 'string' && /^[a-f0-9]{4}$/i.test(p.guard.equals))
  const guard = address(p.guard.address, 2)
  const trigger = [
    parseInt(p.trigger.pc.replace(':', ''), 16),
    integer(p.trigger.directPage, 0, 65535),
    guard,
    parseInt(p.guard.equals, 16),
  ]
  const x = axis(p.x),
    y = axis(p.y)
  for (const a of [x, y]) {
    const end = a.offset + a.bytes
    check(end <= guard || a.offset >= guard + 2)
    for (const source of [x.source, y.source]) check(source < a.offset || source >= end)
  }
  check(x.offset + x.bytes <= y.offset || y.offset + y.bytes <= x.offset)
  const d = p.display
  fields(d, ['offsetX', 'offsetY', 'scaleX', 'scaleY'])
  for (const n of [d.offsetX, d.offsetY]) integer(n, -512, 512)
  for (const n of [d.scaleX, d.scaleY]) integer(n, 1, 512)
  check(buttons.includes(p.button))
  return {
    trigger,
    x,
    y,
    display: d,
    mode: p.mode,
    button: p.button,
    clickFrames: integer(p.clickFrames, 1, 12),
  }
}

export function mousePoint(event, rect, d) {
  if (event.pointerType !== 'mouse' || !event.isPrimary || !rect.width || !rect.height) return
  const click = event.type === 'pointerdown'
  if (click && event.button !== 0) return
  return screenPoint(event, rect, d, click)
}

export function screenPoint(event, rect, d, click) {
  const u = (event.clientX - rect.left) / rect.width
  const v = (event.clientY - rect.top) / rect.height
  if (!(u >= 0 && u <= 1 && v >= 0 && v <= 1)) return
  return {
    x: Math.max(0, Math.round((512 * u - d.offsetX) / d.scaleX)),
    y: Math.max(0, Math.round((480 * v - d.offsetY) / d.scaleY)),
    click,
  }
}

function args(a, value) {
  return [a.offset, a.bytes, a.fraction, value, a.limit, a.source]
}

// Consume events on the thread advancing real emulated frames. A click
// owns its coordinates even if the mouse moves again before the next poll.
export function pointing(core, profile) {
  let pending
  const pulses = new Map()
  function clear() {
    pending = undefined
    pulses.clear()
  }
  return {
    clear,
    input(point) {
      if (!point) clear()
      else if (!pending?.click || point.click) pending = point
    },
    run(p1, p2) {
      if (!pending && !pulses.size) return core.run_frame(p1, p2)
      const point = pending
      pending = undefined
      if (point?.click) {
        const bit = buttons.indexOf(point.button ?? profile.button)
        if (bit >= 0) pulses.set(1 << bit, profile.clickFrames)
      }
      const [, , guard, equals] = profile.trigger
      const ram = new DataView(core.memory.buffer, core.wram())
      if (ram.getUint16(guard, true) !== equals) {
        clear()
        return core.run_frame(p1, p2)
      }
      // A joypad can be latched before the cursor routine runs. Commit
      // the extra button only if that routine actually accepts this frame.
      let mask = 0
      for (const bit of pulses.keys()) mask |= bit
      const saved = mask ? core.save_state() : 0
      if (mask && !saved) throw Error('Cannot checkpoint a mouse click.')
      const count = core.run_point_frame(
        p1 | mask,
        p2,
        ...profile.trigger,
        !!point,
        ...args(profile.x, point?.x ?? 0),
        ...args(profile.y, point?.y ?? 0),
      )
      if (count < 0 && mask) {
        clear()
        if (!core.load_state(saved)) throw Error('Cannot restore a missed mouse click.')
        return core.run_frame(p1, p2)
      }
      for (const [bit, frames] of pulses) {
        if (frames === 1) pulses.delete(bit)
        else pulses.set(bit, frames - 1)
      }
      return Math.abs(count)
    },
  }
}
