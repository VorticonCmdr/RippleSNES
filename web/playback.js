import { pointing } from './pointing.js'

// One timeline per console. This code runs on the thread that owns Wasm.
export function playback(core, recording = false, profile = null) {
  const pointer = profile && !recording ? pointing(core, profile) : null
  const size = core.battery_size()
  const battery = () => new Uint8Array(core.memory.buffer, core.battery_buffer(), size)
  const interval = core.is_pal() ? 25 : 30
  const history = []
  let previous = battery().slice()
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
      state.bytes.length !== core.state_size() ||
      !Number.isSafeInteger(state.position) ||
      state.position < 1
    )
      throw Error('Invalid state size or frame.')
    new Uint8Array(core.memory.buffer, core.rom_buffer(), state.bytes.length).set(state.bytes)
    if (!core.load_state(state.bytes.length)) throw Error('Incompatible console state.')
    pointer?.clear()
    position = state.position
    skip = 0
  }
  function restart() {
    pointer?.clear()
    if (movie) core.power_on()
    else core.reset()
    history.length = position = skip = 0
  }
  function changed() {
    if (!size || isolated()) return
    const data = battery()
    for (let i = 0; i < size; i++) {
      if (data[i] !== previous[i]) {
        previous = data.slice()
        return previous
      }
    }
  }
  function run(p1, p2, step = false) {
    if (ended()) throw Error('Replay finished.')
    if (movie) {
      p1 = movie[2 * position]
      p2 = movie[2 * position + 1]
    }
    const count = pointer && !movie && !step ? pointer.run(p1, p2) : core.run_frame(p1, p2)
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
    if (isolated() && ['battery', 'save', 'restore', 'rewind', 'movie'].includes(type))
      throw Error('Open the ROM again to leave replay mode.')
    switch (type) {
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
        if (!(value instanceof Uint16Array) || !value.length || value.length % 2)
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
    return { position, battery: changed(), ended: ended() }
  }
  return {
    point(value) {
      if (!isolated()) pointer?.input(value)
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
  const masks = new Uint16Array(lines.length * 2)
  for (const [i, line] of lines.entries()) {
    if (!/^[a-f0-9]{3} [a-f0-9]{3}$/i.test(line)) throw Error('Invalid input on frame ' + (i + 1))
    masks[2 * i] = parseInt(line.slice(0, 3), 16)
    masks[2 * i + 1] = parseInt(line.slice(4), 16)
  }
  return masks
}
