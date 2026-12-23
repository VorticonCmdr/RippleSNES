import { mouseInput } from './mouse.js'
import { pointing } from './pointing.js'

// One timeline per console. This code runs on the thread that owns Wasm.
export function playback(core, recording = false, profile = null, ports = 0) {
  const mouse = core.connect_mice ? mouseInput() : null
  const lastInputs = [0, 0]
  function connect(mask) {
    if (!mouse || !Number.isInteger(mask) || mask < 0 || mask > (core.scope_supported ? 5 : 3))
      throw Error('Invalid mouse ports.')
    pointer?.clear()
    mouse.clear()
    // A movie records the final selection at each frame boundary. Do
    // not reset a device from a temporary change while paused.
    if (!recording) core.connect_mice(mask)
    ports = mask
  }
  let pointer = profile && !recording ? pointing(core, profile) : null
  if (ports) connect(ports)
  const size = core.battery_size()
  const battery = () => new Uint8Array(core.memory.buffer, core.battery_buffer(), size)
  const interval = core.is_pal() ? 25 : 30
  const history = []
  let previous = battery().slice()
  // rtc_buffer refreshes a staging copy. Cache only its length.
  const clock = core.rtc_size?.() ?? (core.rtc_buffer?.() ? 16 : 0)
  const calendar = () => new Uint8Array(core.memory.buffer, core.rtc_buffer(), clock)
  let lastClock
  let movie,
    position = 0,
    speed = 1,
    ahead = false,
    skip = 0
  const isolated = () => recording || !!movie
  const ended = () => !!movie && position === movie.length / 2

  function snapshot() {
    const n = core.save_state()
    if (!n) throw Error('Could not save this frame.')
    return { position, bytes: new Uint8Array(core.memory.buffer, core.rom_buffer(), n).slice() }
  }
  function restore(state) {
    if (
      !(state?.bytes instanceof Uint8Array) ||
      !(mouse
        ? core.valid_state_size(state.bytes.length)
        : state.bytes.length === core.state_size()) ||
      !Number.isSafeInteger(state.position) ||
      state.position < 1
    )
      throw Error('Invalid state size or frame.')
    new Uint8Array(core.memory.buffer, core.rom_buffer(), state.bytes.length).set(state.bytes)
    if (!core.load_state(state.bytes.length)) throw Error('Incompatible console state.')
    pointer?.clear()
    mouse?.clear()
    ports = core.mouse_ports?.() ?? 0
    position = state.position
    skip = 0
  }
  function restart() {
    pointer?.clear()
    mouse?.clear()
    if (movie) core.power_on()
    else core.reset()
    history.length = position = skip = 0
  }
  function changed() {
    if (!size || isolated()) return
    const data = battery()
    const rtc = clock && calendar()
    const tick = rtc && (!lastClock || rtc.some((v, i) => v !== lastClock[i]))
    for (let i = 0; i < size; i++) {
      if (tick || data[i] !== previous[i]) {
        previous = data.slice()
        if (!rtc) return previous
        lastClock = rtc.slice()
        return { ram: previous, rtc: lastClock }
      }
    }
  }
  function run(p1, p2, step = false) {
    if (ended()) throw Error('Replay finished.')
    if (movie) {
      p1 = movie[2 * position]
      p2 = movie[2 * position + 1]
    } else {
      if (ports & 1) p1 = mouse.frame(0, p1)
      if (ports & 4) p2 = mouse.frame(2, p2)
      if (ports & 2) p2 = mouse.frame(1, p2)
    }
    lastInputs[0] = p1
    lastInputs[1] = p2
    const count =
      pointer && !ports && !movie && !step ? pointer.run(p1, p2) : core.run_frame(p1, p2)
    if (!count) throw Error('No sound returned by the console.')
    position++
    if (!isolated() && (position === 1 || position % interval === 0)) {
      if (history.length >= 16) history.shift()
      history.push(snapshot())
    }
    if (ahead && !step && !movie && !core.ahead_frame(p1, p2))
      throw Error('Could not restore the run-ahead frame.')
    const real = new Int16Array(core.memory.buffer, core.audio_buffer(), count * 2)
    if (speed === 1 || step) return real
    // Resample stereo pairs only after the hardware and DSP have advanced.
    // Carry odd half-samples into the next turbo frame.
    const n = Math.ceil((count - skip) / speed)
    const out = new Int16Array(n * 2)
    for (let i = 0; i < n; i++) {
      const index = Math.floor(skip + i * speed) * 2
      out[2 * i] = real[index]
      out[2 * i + 1] = real[index + 1]
    }
    skip += n * speed - count
    return out
  }
  function action(type, value) {
    if (isolated() && ['battery', 'calendar', 'save', 'restore', 'rewind', 'movie'].includes(type))
      throw Error('Open the ROM again to leave replay mode.')
    switch (type) {
      case 'profile':
        if (isolated() || !core.run_point_frame) throw Error('Cannot change pointing profiles.')
        // Replace the input handler at a paused frame boundary. Pending
        // clicks belong to the previous profile, never to its replacement.
        pointer = value ? pointing(core, value) : null
        return
      case 'ports':
        if (movie) throw Error('Replay controls the ports.')
        connect(value)
        break
      case 'calendar':
        if (
          !clock ||
          position ||
          !(value?.digits instanceof Uint8Array) ||
          value.digits.length !== clock ||
          value.digits.some((v) => v > 15) ||
          !Number.isInteger(value.elapsed) ||
          value.elapsed < 0 ||
          value.elapsed > 0xffffffff
        )
          throw Error('Invalid battery clock.')
        calendar().set(value.digits)
        if (!core.rtc_load(value.elapsed)) throw Error('Could not set battery clock.')
        lastClock = undefined
        return
      case 'battery':
        if (!(value instanceof Uint8Array) || size !== value.length || !size)
          throw Error('Battery size does not match this cartridge.')
        battery().set(value)
        previous = value.slice()
        restart()
        break
      case 'save':
        return snapshot()
      case 'restore':
        restore(value)
        history.length = 0
        break
      case 'rewind': {
        const last = history.findLastIndex((item) => item.position < position)
        if (last < 0) throw Error('No earlier checkpoint yet.')
        restore(history[last])
        history.length = last
        break
      }
      case 'movie':
        if (
          !(value instanceof Uint16Array || (mouse && value instanceof Uint32Array)) ||
          !value.length ||
          value.length % 2
        )
          throw Error('Invalid replay.')
        movie = value
        ahead = false
        restart()
        break
      case 'restart':
        restart()
        break
      case 'step':
        run(...value, true)
        break
      case 'speed':
        if (![0.5, 1, 2].includes(value)) throw Error('Invalid playback speed.')
        speed = value
        skip = 0
        break
      case 'ahead':
        ahead = !!value && !movie
        break
      default:
        throw Error('Unknown playback command.')
    }
    return { position, battery: changed(), ended: ended(), ports, inputs: lastInputs }
  }
  return {
    lastInputs,
    mouse(event) {
      if (!movie && (!event || ports & (1 << event.port))) mouse?.input(event)
    },
    point(value) {
      if (!ports && !isolated()) pointer?.input(value)
    },
    action,
    run,
    changed,
    ended,
    get position() {
      return position
    },
  }
}

export function replay(text, identity) {
  const records = JSON.parse(text)
  if (!Array.isArray(records) || records.length !== 1) throw Error('Choose a single recording.')
  const record = records[0]
  if (
    !record ||
    record.sha256 !== identity.sha256 ||
    record.mapper !== identity.mapper ||
    record.pal !== identity.pal
  )
    throw Error('This replay needs a different ROM.')
  if (typeof record.inputs !== 'string' || !record.inputs) throw Error('Empty replay.')
  const lines = record.inputs.replace(/\r?\n$/, '').split(/\r?\n/)
  const masks = identity.nativeMouse
    ? new Uint32Array(lines.length * 2)
    : new Uint16Array(lines.length * 2)
  const pattern = identity.nativeMouse
    ? /^(?:[a-f0-9]{3}|[89ab][a-f0-9]{7}) (?:[a-f0-9]{3}|[89ab][a-f0-9]{7})$/i
    : /^[a-f0-9]{3} [a-f0-9]{3}$/i
  for (const [i, line] of lines.entries()) {
    // Scope words are valid only on P2. YY is a presented line and
    // the two reserved bits and noise bit must be clear.
    const scope =
      identity.nativeScope &&
      identity.nativeMouse &&
      /^(?:[a-f0-9]{3}|[89ab][a-f0-9]{7}) 40[0-9a-e][a-f0-9]{4}[02]$/i.test(line)
    if (!scope && !pattern.test(line)) throw Error('Invalid input on frame ' + (i + 1))
    const [first, second] = line.split(' ')
    masks[2 * i] = parseInt(first, 16)
    masks[2 * i + 1] = parseInt(second, 16)
  }
  return masks
}
