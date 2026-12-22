import { playback } from './playback.js'
import { loadCore, loadedModule } from './loader.js'
import { presenter } from './video.js'
import { audioRing } from './ring.js'
import { reservoir } from './scheduling.js'
import { touchState } from './touch.js'

let core, drawing, config, audio, ring, buffer
let stats, timer, connected, ready, timeline, endAt
let running = false,
  generation = 0,
  frame,
  sent,
  consumed,
  underruns,
  peak
let pollRequested,
  pendingVideo,
  inFlight,
  pads = [0, 0],
  tapped = [0, 0]
const touch = touchState()

function pause() {
  running = false
  timeline?.point(null)
  timeline?.mouse(null)
  clearTimeout(timer)
  audio?.postMessage({ paused: true })
  pads = [0, 0]
  tapped = [0, 0]
  touch.reset()
}

function reset(id) {
  pause()
  generation = id
  frame = timeline?.position ?? 0
  sent = consumed = underruns = peak = endAt = 0
  pollRequested = pendingVideo = inFlight = false
  drawing?.clear()
  ready = false
  buffer = reservoir(config.adaptive)
  if (connected) configureAudio()
  if (frame) present()
}

// A port can still be in transit when the first cartridge loads. Send
// shared memory only after the worklet has installed its receiver.
function configureAudio() {
  ring = config.shared ? audioRing() : null
  stats = ring && config.poll ? new Int32Array(new SharedArrayBuffer(8)) : null
  try {
    audio.postMessage({ reset: generation, buffer: ring?.buffer, prime: buffer.target, stats })
  } catch (err) {
    if (!ring) throw err
    useMessages()
  }
}

function useMessages() {
  config.shared = false
  postMessage({ generation, fallback: true })
  configureAudio()
}

function beginAudio() {
  if (!running || !ready) return
  if (stats) checkRing()
  else pump()
  audio.postMessage({ paused: false })
}

function fromAudio(event) {
  const { data } = event
  try {
    if (data.connected) {
      connected = true
      if (generation) configureAudio()
    } else if (data.unsupported && ring && !ready) {
      useMessages()
    } else if (data.ready === generation) {
      ready = true
      beginAudio()
    } else if (ready) feedback(event)
  } catch (err) {
    fail(err)
  }
}

function fail(err) {
  pause()
  postMessage({ error: err.message, generation })
}

function feedback({ data }) {
  if (data.generation !== generation) return
  consumed = data.consumed
  peak = data.peak
  underruns = data.underruns
  buffer.observe(consumed, underruns)
  if (running && endAt) {
    if (consumed >= endAt) {
      pause()
      postMessage({ generation, finished: true })
    }
    return
  }
  if (running) {
    // Ask the page for a fresh gamepad poll shortly before the next refill.
    // Never block audio while waiting for input.
    if (config.late && !pollRequested && sent - consumed < buffer.target + 384) {
      pollRequested = true
      postMessage({ generation, sample: true })
    }
    try {
      pump()
    } catch (err) {
      fail(err)
    }
  }
}

// Shared counters let the worker refill even if an engine delays port
// messages during page work. The timer only wakes us. The audio consumer
// determines how many frames to run.
function checkRing() {
  clearTimeout(timer)
  const queued = ring.available()
  feedback({
    data: {
      generation,
      consumed: sent - queued,
      underruns: Atomics.load(stats, 0),
      peak: Atomics.load(stats, 1) / 32768,
    },
  })
  if (running) {
    // Wake a few milliseconds before the next refill to poll gamepads.
    const ms = (ring.available() - buffer.target) / 48
    timer = setTimeout(checkRing, Math.max(2, ms > 7 ? ms - 5 : ms))
  }
}

function present() {
  if (drawing) {
    const start = performance.now()
    drawing.paint(core)
    postMessage({ generation, frame, drawMs: performance.now() - start })
  } else if (!inFlight) {
    // At most one RGBA transfer outstanding. A slow page receives the
    // latest complete frame when it acknowledges the previous one.
    const width = core.frame_width?.() ?? 512
    const height = core.frame_height?.() ?? 480
    const rgba = new Uint8ClampedArray(
      core.memory.buffer,
      core.framebuffer(),
      width * height * 4,
    ).slice()
    postMessage({ generation, frame, width, height, rgba }, [rgba.buffer])
    pendingVideo = false
    inFlight = true
  } else pendingVideo = true
}

function enqueue(view) {
  if (ring) {
    if (!ring.write(view)) throw Error('Audio ring overflow.')
  } else {
    const samples = view.slice()
    audio.postMessage({ samples }, [samples.buffer])
  }
  sent += view.length / 2
}

function pump() {
  if (endAt || sent - consumed >= buffer.target) return
  pollRequested = false
  const masks = []
  let touches
  // Use one feedback snapshot, even if the consumer advances during a
  // slow frame. This bounds catch-up work and yields to incoming input.
  while (sent - consumed < buffer.target) {
    touches = [touch.frame(0), touch.frame(1)]
    const p1 = pads[0] | tapped[0] | touches[0]
    const p2 = pads[1] | tapped[1] | touches[1]
    tapped[0] = tapped[1] = 0
    if (timeline) enqueue(timeline.run(p1, p2))
    else {
      const n = core.run_frame(p1, p2)
      if (!n) throw Error('No sound returned by the console.')
      enqueue(new Int16Array(core.memory.buffer, core.audio_buffer(), n * 2))
    }
    if (config.record) masks.push(timeline ? timeline.lastInputs.slice() : [p1, p2])
    frame++
    if (timeline?.ended()) {
      // Prime even a one-frame movie. Drain its last real sample before pausing.
      endAt = sent
      enqueue(new Int16Array(2 * (buffer.target + 2048 - (sent - consumed))))
      break
    }
  }
  postMessage({
    generation,
    produced: frame,
    battery: timeline?.changed(),
    masks,
    touches,
    underruns,
    peak,
    target: buffer.target,
    queued: sent - consumed,
  })
  present()
}

async function command(data) {
  switch (data.type) {
    case 'init':
      config = data.config
      core = await loadCore(data.simd)
      return {
        capacity: core.rom_capacity(),
        tools: !!core.save_state,
        pointing: !!core.run_point_frame,
        nativeMouse: !!core.connect_mice,
        compat: !!core.cartridge_board,
        module: loadedModule,
        offscreen:
          config.offscreen &&
          typeof OffscreenCanvas === 'function' &&
          !!new OffscreenCanvas(1, 1).getContext('2d'),
      }
    case 'canvas':
      drawing = presenter(data.canvas)
      break
    case 'connect':
      audio = data.port
      audio.onmessage = fromAudio
      break
    case 'load': {
      new Uint8Array(core.memory.buffer, core.rom_buffer(), data.bytes.length).set(data.bytes)
      const mapper = core.load_rom(data.bytes.length)
      if (mapper) {
        pause()
        config.record = data.record ?? config.record
        if (core.save_state) timeline = playback(core, config.record, data.profile, data.ports)
      }
      return {
        mapper,
        pal: !!core.is_pal(),
        batterySize: core.battery_size?.(),
        board: core.cartridge_board?.(),
        model: core.cartridge_model?.(),
      }
    }
    case 'tool':
      return timeline.action(data.action, data.value)
    case 'restart':
      pause()
      if (timeline) timeline.action('restart')
      else core.reset()
      break
    case 'reset':
      reset(data.generation)
      break
    case 'pause':
      pause()
      break
    case 'play':
      running = true
      beginAudio()
      break
    case 'input':
      for (let p = 0; p < 2; p++) tapped[p] |= data.pads[p] & ~pads[p]
      pads = data.pads
      break
    case 'touch':
      touch.update(data.action)
      break
    case 'mouse':
      if (running && data.generation === generation) timeline?.mouse(data.event)
      break
    case 'point':
      if (running && data.generation === generation) timeline?.point(data.point)
      break
    case 'release':
      timeline?.point(null)
      timeline?.mouse(null)
      pads = [0, 0]
      tapped = [0, 0]
      touch.reset()
      break
    case 'ack':
      if (data.generation === generation) {
        inFlight = false
        if (pendingVideo) present()
      }
      break
  }
}

onmessage = async ({ data }) => {
  try {
    const result = await command(data)
    if (data.id) postMessage({ id: data.id, result })
  } catch (err) {
    if (data.id) postMessage({ id: data.id, error: err.message })
    else fail(err)
  }
}
