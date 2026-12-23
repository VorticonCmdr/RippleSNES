import { mouseControls, mousePreferences } from './mouse.js'
import { pointerSettings } from './gestures.js'
import { mousePoint } from './pointing.js'
import { profileStore } from './profiles.js'
import { playback } from './playback.js'
import { playerTools, identify } from './tools.js'
import { client } from './client.js'
import { policy } from './scheduling.js'
import { boardName, loadCore, loadedModule, supportsSimd } from './loader.js'
import { presenter } from './video.js'
import { recorder } from './recorder.js'
import { touchInput } from './touch.js'
import { landscape } from './scene.js'
import { keyboards, groups, keyName, gamepad } from './inputs.js'

const $ = (id) => document.getElementById(id)
const shapes = {
  tools:
    'M3 6h4m4 0h10M3 12h10m4 0h4M3 18h4m4 0h10M11 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0M11 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  info: 'M22 12a10 10 0 1 0-20 0a10 10 0 1 0 20 0M12 16v-5m0-3v-.2',
  folder: 'M2 19V5q0-1 1-1h6l3 3h7q2 0 2 2M2 19l3-9h18l-3 10H3Z',
  play: 'M6 4l13 8-13 8Z',
  pause: 'M8 5V19M16 5V19',
  restart: 'M3 4v6h6M3 10a9 9 0 1 1 2 8',
  sound: 'M3 9h4l5-4v14l-5-4H3ZM16 8q4 4 0 8m3-11q7 7 0 14',
  muted: 'M3 9h4l5-4v14l-5-4H3ZM16 9l6 6m0-6-6 6',
  expand: 'M3 9V3H9M15 3H21V9M21 15V21H15M9 21H3V15',
  shrink: 'M9 3V9H3M21 9H15V3M15 21V15H21M3 15H9V21',
  shield: 'M12 2l8 3v6q0 7-8 11-8-4-8-11V5ZM8 12l3 3 5-6',
  pad: 'M7 6h10q4 0 5 11 0 5-6-1H8q-6 6-6 1Q3 6 7 6ZM6 11h4m-2-2v4m7-1h.1m2-2h.1',
  close: 'M6 6L18 18M6 18L18 6',
}
function icon(name) {
  return (
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' +
    (name === 'pause' ? 3 : 1.8) +
    '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
    shapes[name] +
    '"/></svg>'
  )
}
for (const i of document.querySelectorAll('i[data-icon]')) i.innerHTML = icon(i.dataset.icon)
function button(id, title, name) {
  $(id).title = title
  $(id).setAttribute('aria-label', title)
  $(id).innerHTML = '<i>' + icon(name) + '</i>'
}
const recordingMode = new URLSearchParams(location.search).has('record')
let capture = recordingMode ? recorder($('saveReplay')) : null
if (capture) $('restart').title = 'New recording from power-on (clears cartridge RAM)'
const touchMode = navigator.maxTouchPoints > 0 || matchMedia('(any-pointer: coarse)').matches
document.documentElement.classList.toggle('touch-mode', touchMode)
landscape($('scene'))
const params = new URLSearchParams(location.search)
const config = policy(
  params.get('schedule') ??
    (document.documentElement.hasAttribute('data-worker') ? 'poll' : 'main'),
)
let screen = $('screen'),
  drawing,
  worker,
  capacity
let tools, timeline, endAt, compat
let canPoint, profile, pointerControls, nativeMouse
const mouse = $('directMouse')
function sendPoint(point) {
  if (worker) worker.send('point', { point, generation })
  else timeline?.point(point)
}
function pointingLive() {
  return running && !busy && profile && mouse.checked && !tools.isolated
}
function aim(event) {
  if (!pointingLive()) return
  const point = mousePoint(event, screen.getBoundingClientRect(), profile.display)
  if (point) sendPoint(point)
}
function configureProfile(match, digest) {
  profile = match
  mouse.checked = false
  pointerControls?.open(profile, digest)
  if (profile && !pointerControls)
    $('mouseHint').textContent = profile.mode + ' · Click for ' + profile.button
}
function showMouse() {
  const available = !!profile && !tools.isolated && !nativeMouse?.ports
  $('mouseOption').hidden = !available
  if (!available) mouse.checked = false
  pointerControls?.show(available)
  nativeMouse?.show(loaded, tools.movie)
  screen.classList.toggle('aim', available && mouse.checked)
}
mouse.onchange = () => {
  if (!mouse.checked) {
    pointerControls?.reset()
    sendPoint(null)
  }
  showMouse()
}
let lastSent = -1
const pressed = new Set(),
  pointers = new Map()
let lastTouch = [0, 0],
  selected = 0,
  pads = [0, 0],
  shown = -1,
  connected = false
function reference(p) {
  selected = p
  shown = -1
  $('touchPlayer').textContent = 'P' + (p + 1)
  $('touchPlayer').setAttribute('aria-label', 'Switch touch controls to player ' + (2 - p))
  $('p1').setAttribute('aria-pressed', String(!p))
  $('p2').setAttribute('aria-pressed', String(!!p))
  $('mapping').innerHTML = groups
    .map(
      ([label, ...bits]) =>
        '<div class="row">' +
        label +
        '<div class="keys">' +
        bits
          .map((bit) => '<kbd data-bit="' + bit + '">' + keyName(keyboards[p][bit]) + '</kbd>')
          .join('') +
        '</div></div>',
    )
    .join('')
}
reference(0)
$('p1').onclick = () => reference(0)
$('p2').onclick = () => reference(1)
const touch = touchInput(
  $('touchPad'),
  () => selected,
  () => running,
  (action) => {
    if (!worker) return false
    worker.send('touch', { action })
    return true
  },
)
$('touchPlayer').onclick = () => {
  touch.reset()
  lastTouch = [0, 0]
  reference(1 - selected)
}
function readPads() {
  const devices = Array.from(navigator.getGamepads?.() || []).filter(
    (p) => p?.mapping === 'standard',
  )
  if (connected !== !!devices[selected]) {
    connected = !!devices[selected]
    $('connection').textContent = connected ? 'Gamepad connected' : 'No gamepad connected'
  }
  pads = keyboards.map((keys, p) =>
    keys.reduce((bits, key, i) => bits | (pressed.has(key) ? 1 << i : 0), gamepad(devices[p])),
  )
  for (const [p, bit] of pointers.values()) pads[p] |= 1 << bit
}
function sample() {
  readPads()
  const combined = pads[0] | (pads[1] << 12)
  if (worker && running && combined !== lastSent) {
    lastSent = combined
    worker.send('input', { pads })
  }
}
function lateInput() {
  if (worker && running && config.late) sample()
}
function highlight() {
  const mask = pads[selected] | lastTouch[selected]
  if (shown === mask) return
  shown = mask
  for (const el of document.querySelectorAll('[data-bit]'))
    el.classList.toggle('active', !!(shown & (1 << el.dataset.bit)))
}
$('pad').onpointerdown = (e) => {
  const bit = e.target.dataset.bit
  if (bit == null) return
  $('pad').setPointerCapture(e.pointerId)
  pointers.set(e.pointerId, [selected, +bit])
  lateInput()
}
$('pad').onlostpointercapture = (e) => {
  pointers.delete(e.pointerId)
  lateInput()
}
window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return
  if (e.target === mouse && e.code === 'Space') return
  if (tools && loaded && !running && ['Comma', 'Period'].includes(e.code)) {
    e.preventDefault()
    tools.jump(e.code === 'Comma' ? 'rewind' : 'step')
  } else if (e.code === 'Space' && loaded) {
    e.preventDefault()
    if (!e.repeat) toggle()
  } else if (keyboards.some((keys) => keys.includes(e.code))) {
    if (
      e.code === 'Enter' &&
      (!loaded || (e.target.closest('button') && e.target.matches(':focus-visible')))
    )
      return
    if (e.target.type === 'range' && e.code.startsWith('Arrow')) return
    e.preventDefault()
    pressed.add(e.code)
    lateInput()
  }
})
window.addEventListener('keyup', (e) => {
  if (pressed.delete(e.code)) lateInput()
})
function release() {
  nativeMouse?.reset()
  timeline?.mouse(null)
  pointerControls?.reset()
  lastSent = -1
  worker?.send('release')
  timeline?.point(null)
  pressed.clear()
  pointers.clear()
  touch.reset()
  lastTouch = [0, 0]
}
window.addEventListener('blur', release)
document.addEventListener('freeze', pause)
window.addEventListener('pagehide', pause)
document.addEventListener('visibilitychange', () => {
  if (document.hidden && running) pause()
})

let core, ctx, node, gain, audioReady
let loaded = false,
  running = false,
  busy = false,
  dirty = false
let frame = 0,
  mark = 0,
  startFrame = 0
// Output at 48 kHz. Keep up to about 100 ms of sound queued even if the
// display is slower than the console. Discard old messages after reset.
let sent = 0,
  consumed = 0,
  generation = 0
const targetSamples = 4800,
  lowSamples = 3200

function error(err) {
  $('error').textContent = err?.message || ''
  $('error').hidden = !err
}

function workerFrame(data) {
  if (data.generation !== generation) return
  if (data.fallback) {
    screen.dataset.audio = 'messages'
    screen.dataset.feedback = 'port'
    return
  }
  if (data.sample) return lateInput()
  if (data.finished) return tools.finish()
  if (data.battery) tools.changed(data.battery)
  if (data.produced) {
    frame = data.produced
    if (!running) tools?.update()
    if (!startFrame) {
      startFrame = frame
      mark = performance.now()
    }
    lastTouch = data.touches
    for (const [p1, p2] of data.masks) capture.frame(p1, p2)
    for (const key of ['peak', 'underruns', 'queued', 'target', 'produced'])
      screen.dataset[key] = data[key]
  } else {
    let ms = data.drawMs
    if (data.rgba) {
      const start = performance.now()
      drawing.blit(new ImageData(data.rgba, data.width, data.height))
      ms = performance.now() - start
      worker.send('ack', { generation })
    }
    displayed(data.frame, ms)
  }
}

async function prepare() {
  const simd = document.documentElement.hasAttribute('data-simd')
  let supportsMouse = false
  if (config.worker) {
    let candidate,
      transferred = false
    try {
      candidate = client(workerFrame, (err) => {
        if (worker) {
          pause()
          error(err)
        }
      })
      const ready = await candidate.call('init', {
        simd: simd && supportsSimd(),
        config: { ...config, record: !!capture },
      })
      capacity = ready.capacity
      supportsMouse = ready.nativeMouse
      canPoint = ready.pointing
      compat = ready.compat
      if (ready.tools) enableTools()
      screen.dataset.module = ready.module
      if (ready.offscreen) {
        const canvas = screen.transferControlToOffscreen()
        transferred = true
        await candidate.call('canvas', { canvas }, [canvas])
      }
      worker = candidate
    } catch (err) {
      candidate?.stop(err)
      console.warn('Worker unavailable. Using the main thread.', err)
      if (transferred) {
        const replacement = screen.cloneNode()
        screen.replaceWith(replacement)
        screen = replacement
        transferred = false
      }
    }
    config.offscreen = transferred
  }
  if (!worker) {
    core = await loadCore(simd)
    capacity = core.rom_capacity()
    supportsMouse = !!core.connect_mice
    canPoint = !!core.run_point_frame
    compat = !!core.cartridge_board
    if (core.save_state) enableTools()
    screen.dataset.module = loadedModule
  }
  if (document.documentElement.hasAttribute('data-sdd1')) {
    $('expansions').innerHTML =
      'Super FX, DSP-1, SA-1, CX4 and S-DD1 support is experimental. Tests cover early gameplay in ' +
      'Star Fox USA 1.2, Doom USA 1.0, Super Mario Kart USA 1.0, Kirby Super Star USA 1.0, ' +
      'Mega Man X2 USA 1.0 and Street Fighter Alpha 2 USA 1.0. Timing may differ. ' +
      'Mega Man X3 and Star Ocean are untested. <a href="ares.license.txt">ares license</a>.'
    if (document.documentElement.hasAttribute('data-scope'))
      $('expansions').append(' Experimental OBC-1 and Super Scope support has generated tests only. Select Super Scope on port 2.')
    if (document.documentElement.hasAttribute('data-dsp3'))
      $('expansions').append(' Experimental DSP-3 support was tested with SD Gundam GX (Japan). Movement, combat and timing are approximate. Battery files are 8 KiB.')
    if (document.documentElement.hasAttribute('data-dsp4'))
      $('expansions').append(' Experimental DSP-4 support was tested with Top Gear 3000 (USA). Timing is approximate. Use save states for this board.')
    if (document.documentElement.hasAttribute('data-st010'))
      $('expansions').append(' Experimental ST010 support was tested with F1 ROC II (USA). Command timing is approximate. Battery files contain 4 KiB of shared RAM.')
    if (document.documentElement.hasAttribute('data-dsp2'))
      $('expansions').append(' Experimental DSP-2 support covers the opening of Dungeon Master USA. Command timing is approximate.')
    if (document.documentElement.hasAttribute('data-srtc'))
      $('expansions').append(' Experimental S-RTC and SPC7110 support has been tested through early gameplay in Daikaijuu Monogatari II and Super Power League 4. SPC7110 with RTC has generated tests only.')
    else if (document.documentElement.hasAttribute('data-spc7110'))
      $('expansions').append(' Experimental SPC7110 and SPC7110 with RTC have only been tested with generated cartridges.')
  } else if (document.documentElement.hasAttribute('data-cx4')) {
    $('expansions').innerHTML =
      'Super FX, DSP-1, SA-1 and CX4 support is experimental. Tests cover early gameplay in ' +
      'Star Fox USA 1.2, Doom USA 1.0, Super Mario Kart USA 1.0, Kirby Super Star USA 1.0 and ' +
      'Mega Man X2 USA 1.0. Timing may differ. Mega Man X3 is untested. ' +
      '<a href="ares.license.txt">ares license</a>.'
  } else if (document.documentElement.hasAttribute('data-sa1')) {
    $('expansions').innerHTML =
      'Super FX, DSP-1 and SA-1 support is experimental. Tests cover the first Star Fox USA 1.2 flight, ' +
      'the opening of Doom USA 1.0, the start of Super Mario Kart USA 1.0 races and the first stage ' +
      'of Kirby Super Star USA 1.0 through early gameplay. Timing may differ. ' +
      '<a href="ares.license.txt">ares license</a>.'
  } else if (document.documentElement.hasAttribute('data-dsp1')) {
    $('expansions').innerHTML =
      'Super FX and DSP-1 support is experimental. Tests cover the first Star Fox USA 1.2 flight, ' +
      'the opening of Doom USA 1.0 and the start of Super Mario Kart USA 1.0 races. ' +
      'Split-screen timing may differ. Other expansion chips are unsupported. ' +
      '<a href="ares.license.txt">ares license</a>.'
  } else if (document.documentElement.hasAttribute('data-gsu-variants')) {
    $('expansions').innerHTML =
      'Super FX support is experimental. Tests cover the first Star Fox USA 1.2 flight and the ' +
      'opening of Doom USA 1.0. Other expansion chips are unsupported. ' +
      '<a href="ares.license.txt">ares license</a>.'
  } else if (document.documentElement.hasAttribute('data-mario')) {
    $('expansions').innerHTML =
      'Original Super FX (MARIO) support is experimental. Star Fox USA 1.2 was tested through the first flight. ' +
      'Later Super FX boards and other expansion chips are unsupported. ' +
      '<a href="ares.license.txt">ares license</a>.'
  }
  if (compat) $('maps').textContent = 'LoROM, HiROM, ExHiROM and 8 MiB big-first ExLoROM'
  if (!worker || !config.offscreen) drawing = presenter(screen)
  screen.dataset.thread = worker ? 'worker' : 'main'
  screen.dataset.video = drawing ? 'canvas' : 'offscreen'
  screen.dataset.audio = worker && config.shared ? 'ring' : 'messages'
  screen.dataset.feedback = worker && config.shared && config.poll ? 'poll' : 'port'
  if (canPoint && document.documentElement.hasAttribute('data-gestures')) {
    pointerControls = pointerSettings(screen, pointingLive, sendPoint, touchMode)
  } else if (canPoint) {
    screen.addEventListener('pointermove', aim)
    screen.addEventListener('pointerdown', aim)
  }
  if (supportsMouse) {
    nativeMouse = mouseControls(
      screen,
      () => running && !tools.movie,
      (event) => {
        if (worker) worker.send('mouse', { event, generation })
        else timeline?.mouse(event)
      },
      error,
    )
  }
  $('choose').disabled = false
}
function enableTools() {
  $('saveHint').textContent =
    'Battery saves and one state per cartridge stay in this browser. Use the sliders icon for exports and replays.'
  tools = playerTools({
    call: (action, value) =>
      worker ? worker.call('tool', { action, value }) : timeline.action(action, value),
    stop: async () => {
      if (running) pause()
      if (worker) await worker.call('pause')
    },
    show: (position) => start(position, false),
    get devices() {
      return nativeMouse
    },
    showMouse,
    setProfile(match, digest) {
      configureProfile(match, digest)
      showMouse()
    },
    running: () => running,
    frame: () => frame,
    busy: () => busy,
    pads: () => {
      readPads()
      return pads.slice()
    },
    record: (file) => load(file, true, nativeMouse?.ports),
    recordFrame: (p1, p2) => capture.frame(p1, p2),
    error,
    play,
    pause,
  })
}

function volume() {
  const v = Number($('volume').value)
  $('volume').style.setProperty('--vol', v + '%')
  button('mute', v ? 'Mute' : 'Unmute', v ? 'sound' : 'muted')
  if (gain) gain.gain.setTargetAtTime(v / 100, ctx.currentTime, 0.01)
}
let lastVolume = 65
$('volume').oninput = volume
$('volume').onchange = () => $('volume').blur()
$('mute').onclick = () => {
  const v = +$('volume').value
  if (v) lastVolume = v
  $('volume').value = v ? 0 : lastVolume
  volume()
}
async function audio() {
  if (!window.isSecureContext || !window.AudioWorkletNode)
    throw Error('Audio requires localhost or HTTPS and an AudioWorklet browser.')
  if (!ctx) {
    ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' })
    ctx.onstatechange = () => {
      if (running && ctx.state !== 'running') pause()
    }
    gain = ctx.createGain()
    gain.connect(ctx.destination)
    volume()
    audioReady = ctx.audioWorklet.addModule('audio.js').then(() => {
      node = new AudioWorkletNode(ctx, 'console-output', {
        numberOfInputs: 0,
        outputChannelCount: [2],
      })
      node.connect(gain)
      if (worker) {
        const { port1, port2 } = new MessageChannel()
        node.port.postMessage({ connect: port1 }, [port1])
        worker.send('connect', { port: port2 }, [port2])
      } else
        node.port.onmessage = ({ data }) => {
          if (data.generation !== generation) return
          consumed = data.consumed
          screen.dataset.queued = sent - consumed
          screen.dataset.peak = data.peak
          screen.dataset.underruns = data.underruns
          if (running && endAt && consumed >= endAt) return tools.finish()
          // Refill even when the display is slower than the console.
          if (running && sent - consumed < lowSamples) pump()
        }
      node.onprocessorerror = () => {
        pause()
        error(Error('Audio processor stopped. Reload the player.'))
      }
    })
  }
  await audioReady
}

function status() {
  showMouse()
  $('touchPad').inert = !running
  $('status').classList.toggle('on', running)
  $('status').textContent = running
    ? (tools?.label ?? 'Playing')
    : tools?.finished
      ? 'Finished'
      : loaded
        ? 'Paused'
        : 'Ready'
  $('overlay').hidden = !loaded || running
  $('welcome').hidden = loaded
  $('change').hidden = !loaded
  $('pause').disabled = $('restart').disabled = !loaded || busy
  button('pause', running ? 'Pause (Space)' : 'Play (Space)', running ? 'pause' : 'play')
  $('resume').textContent = tools?.finished ? 'Replay again' : frame ? 'Resume' : 'Play'
  if (tools && loaded && !running) tools.update()
  screen.dataset.state = running ? 'running' : loaded ? 'paused' : 'empty'
}
function pause() {
  running = false
  tools?.flush()
  release()
  if (worker) worker.send('pause')
  else node?.port.postMessage({ paused: true })
  status()
}
async function play() {
  if (!loaded || document.hidden) return
  if (!node) await audio()
  if (ctx.state !== 'running') {
    // A drag-and-drop may require a separate user gesture to unlock audio.
    await Promise.race([ctx.resume(), new Promise((resolve) => setTimeout(resolve, 300))])
    if (ctx.state !== 'running') return
  }
  if (document.hidden || $('about').open || $('playback').open) return
  running = true
  if (worker) {
    sample()
    worker.send('play')
  } else node.port.postMessage({ paused: false })
  screen.tabIndex = -1
  screen.focus({ preventScroll: true })
  status()
  if (!worker) pump()
  // Exclude the initial audio reservoir from the steady-state frame rate.
  mark = performance.now()
  startFrame = frame
}
function toggle() {
  if (!loaded || busy || tools?.working) return
  if (tools?.finished) return $('restart').click()
  if (running) pause()
  else play().catch(error)
}
$('pause').onclick = $('resume').onclick = toggle

async function start(position = 0, autoplay = true) {
  // A paused step keeps held keyboard input for the next step.
  if (running || autoplay) pause()
  frame = position
  endAt = sent = consumed = startFrame = 0
  generation++
  dirty = false
  $('metrics').textContent = ''
  screen.dataset.frame = 0
  screen.dataset.peak = screen.dataset.underruns = 0
  screen.dataset.draws = screen.dataset.coalesced = screen.dataset.drawMs = 0
  screen.dataset.queued = screen.dataset.produced = 0
  screen.dataset.target = targetSamples
  drawing?.clear()
  error(null)
  await audio()
  if (worker) await worker.call('reset', { generation })
  else node.port.postMessage({ reset: generation })
  if (position) {
    screen.dataset.produced = position
    if (!worker) {
      drawing.paint(core)
      displayed(position, 0)
    }
  }
  if (autoplay) await play()
  else status()
}
$('restart').onclick = async () => {
  if (busy || tools?.working) return
  busy = true
  pause()
  try {
    // Flush frame notifications before clearing a worker recording.
    if (worker && capture) await worker.call('pause')
    tools?.restart()
    if (capture) {
      const bytes = capture.restart(core)
      if (worker) await worker.call('load', { bytes, record: true, ports: nativeMouse?.ports })
      else if (tools) timeline = playback(core, true, null, nativeMouse?.ports)
    } else if (worker) await worker.call('restart')
    else if (timeline) timeline.action('restart')
    else core.reset()
    await start()
  } catch (err) {
    error(err)
  } finally {
    busy = false
    status()
  }
}

function pushAudio(samples) {
  sent += samples.length / 2
  node.port.postMessage({ samples }, [samples.buffer])
}
function pump() {
  if (endAt) return
  try {
    readPads()
    while (sent - consumed < targetSamples) {
      lastTouch = [touch.frame(0), touch.frame(1)]
      const p1 = pads[0] | lastTouch[0],
        p2 = pads[1] | lastTouch[1]
      if (timeline) pushAudio(timeline.run(p1, p2).slice())
      else {
        const n = core.run_frame(p1, p2)
        if (!n) throw Error('No sound returned by the console.')
        pushAudio(new Int16Array(core.memory.buffer, core.audio_buffer(), 2 * n).slice())
      }
      if (capture) capture.frame(...(timeline?.lastInputs ?? [p1, p2]))
      frame++
      dirty = true
      if (timeline?.ended()) {
        endAt = sent
        // The main-thread worklet normally primes after four messages.
        for (let i = 0; i < 4; i++) pushAudio(new Int16Array(2048))
        break
      }
    }
    if (timeline) tools.changed(timeline.changed())
  } catch (err) {
    pause()
    error(err)
  }
}
function displayed(number, ms) {
  const previous = Number(screen.dataset.frame)
  if (previous) {
    screen.dataset.draws = +screen.dataset.draws + 1
    screen.dataset.coalesced = +screen.dataset.coalesced + number - previous - 1
    screen.dataset.drawMs = +screen.dataset.drawMs + ms
  }
  screen.dataset.frame = number
}
function paint(now) {
  if (running && !worker) pump()
  else sample()
  highlight()
  if (dirty) {
    const start = performance.now()
    drawing.paint(core)
    displayed(frame, performance.now() - start)
    screen.dataset.produced = frame
    dirty = false
  }
  if (running && now - mark >= 1000) {
    $('metrics').textContent =
      (((frame - startFrame) * 1000) / (now - mark)).toFixed(1) + ' fps'
    mark = now
    startFrame = frame
  }
  requestAnimationFrame(paint)
}

async function load(file, record = recordingMode, recordPorts) {
  if (!file || busy || !capacity || tools?.working || $('playback').open) return
  busy = true
  try {
    if (file.size < 32768 || file.size > capacity || ![0, 512].includes(file.size % 32768))
      throw Error(
        'Choose a raw .sfc or .smc file from 32 KiB to 8 MiB, optionally with a 512-byte header.',
      )
    const bytes = new Uint8Array(await file.arrayBuffer())
    const id = tools ? await identify(bytes) : null
    const digest = id?.sha256 ?? (await capture?.identify(bytes))
    const prefs = nativeMouse ? mousePreferences(id.key) : null
    if (prefs && recordPorts !== undefined) prefs.ports = recordPorts
    const profiles = canPoint && !record ? profileStore(id.key, $('pointing')?.textContent) : null
    const match = profiles?.profile ?? null
    let mapper, pal, batterySize, board, model
    if (worker) {
      const info = await worker.call(
        'load',
        { bytes, record, profile: match, ports: prefs?.ports },
        record ? [] : [bytes.buffer],
      )
      model = info.model
      board = info.board
      mapper = info.mapper
      pal = info.pal
      batterySize = info.batterySize
    } else {
      new Uint8Array(core.memory.buffer, core.rom_buffer(), bytes.length).set(bytes)
      mapper = core.load_rom(bytes.length)
      model = core.cartridge_model?.()
      board = core.cartridge_board?.()
      pal = !!core.is_pal()
      batterySize = core.battery_size?.()
    }
    if (!mapper) {
      const chip = boardName(board)
      if (chip === 'S-RTC' && document.documentElement.hasAttribute('data-srtc'))
        throw Error('Unsupported S-RTC layout. Expected 5 MiB ExHiROM and 8 KiB of battery RAM.')
      if (chip?.startsWith('SPC7110') && document.documentElement.hasAttribute('data-spc7110'))
        throw Error('Unsupported SPC7110 layout. Expected 2 or 3 MiB without a clock, or 5 MiB with RTC, and 8 KiB of battery RAM.')
      if (chip === 'S-DD1' && document.documentElement.hasAttribute('data-sdd1'))
        throw Error('Unsupported S-DD1 layout. Expected 4 MiB without RAM or 6 MiB with 8 KiB of battery RAM.')
      if (chip === 'CX4' && document.documentElement.hasAttribute('data-cx4'))
        throw Error('Unsupported CX4 layout. Expected 1.5 or 2 MiB LoROM with a CX4 header and no battery RAM.')
      if (chip === 'SA-1' && document.documentElement.hasAttribute('data-sa1'))
        throw Error('Unsupported SA-1 layout. Check the ROM size, mapping mode and BW-RAM header.')
      if (chip === 'OBC1' && document.documentElement.hasAttribute('data-scope'))
        throw Error('Unsupported OBC-1 layout. Expected 2 MiB LoROM and 8 KiB of battery RAM.')
      if (chip === 'DSP-3' && document.documentElement.hasAttribute('data-dsp3'))
        throw Error('Unsupported DSP-3 layout. Expected 1 MiB FastROM LoROM with 8 KiB battery SRAM.')
      if (chip === 'DSP-4' && document.documentElement.hasAttribute('data-dsp4'))
        throw Error('Unsupported DSP-4 layout. Expected 1 MiB FastROM LoROM without SRAM.')
      if (chip === 'ST010' && document.documentElement.hasAttribute('data-st010'))
        throw Error('Unsupported ST010 layout. Expected 1 MiB FastROM LoROM with no external SRAM.')
      if (chip === 'DSP-2' && document.documentElement.hasAttribute('data-dsp2'))
        throw Error('Unsupported DSP-2 layout. Expected 1 MiB LoROM and 32 KiB of battery RAM.')
      if (chip === 'DSP-1' && document.documentElement.hasAttribute('data-dsp1'))
        throw Error('Unsupported DSP-1 layout. Check the ROM size, mapping mode and battery RAM header.')
      if (chip === 'Super FX' && document.documentElement.hasAttribute('data-gsu-variants'))
        throw Error('Unsupported Super FX layout. Check the ROM size and expansion RAM header.')
      if (chip === 'Super FX' && document.documentElement.hasAttribute('data-mario'))
        throw Error('Unsupported or invalid Super FX cartridge. Only original MARIO boards with 512 KiB or 1 MiB ROM are supported.')
      if (chip)
        throw Error('This header indicates ' + chip + '. This expansion chip is unsupported.')
      throw Error(
        'Invalid header or unsupported cartridge. Supported maps include ' +
          $('maps').textContent +
          '.',
      )
    }
    nativeMouse?.open(id?.key, prefs)
    configureProfile(match, id?.key)
    let warning
    if (tools) {
      if (!worker) timeline = playback(core, record, profile, prefs?.ports)
      if (record && !capture) capture = recorder($('saveReplay'))
      if (!record && capture) {
        capture = null
        $('saveReplay').hidden = true
        $('saveReplay').onclick = null
      }
      warning = await tools.open({
        ...id,
        profiles,
        compat,
        mapper,
        pal,
        batterySize,
        clock: mapper === 11 || (mapper === 10 && model === 4),
        file,
        recording: record,
        nativeMouse: !!nativeMouse,
        nativeScope: document.documentElement.hasAttribute('data-scope'),
      })
    }
    capture?.begin(file.name, digest, mapper, pal, bytes)
    loaded = true
    $('session').textContent = file.name
    const superFX = document.documentElement.hasAttribute('data-mario')
      ? 'Super FX · ' + (model ? 'GSU-' + model : 'MARIO')
      : document.documentElement.hasAttribute('data-gsu-cpu')
        ? 'Super FX · experimental'
        : 'Super FX · board only'
    const dsp1 = 'DSP-1 · ' + ['', 'Small LoROM', 'Large LoROM', 'HiROM'][model]
    const map = ['', 'LoROM', 'HiROM', 'ExHiROM', 'ExLoROM', superFX, dsp1, 'SA-1', 'CX4', 'S-DD1', model === 4 ? 'SPC7110 with RTC' : 'SPC7110', 'S-RTC', 'DSP-2', 'OBC-1', 'ST010', 'DSP-4', 'DSP-3'][mapper]
    $('region').textContent = map + (pal ? ' · PAL' : ' · NTSC')
    await start()
    if (warning) error(warning)
  } catch (err) {
    error(err)
  } finally {
    busy = false
    status()
  }
}
$('rom').onchange = (e) => {
  load(e.target.files[0])
  e.target.value = ''
}
$('choose').onclick = $('change').onclick = () => $('rom').click()
window.ondragover = (e) => {
  e.preventDefault()
  $('drop').hidden = false
}
window.ondragleave = (e) => {
  if (!e.relatedTarget) $('drop').hidden = true
}
window.ondrop = (e) => {
  e.preventDefault()
  $('drop').hidden = true
  load(e.dataTransfer.files[0])
}
function fullscreenStatus() {
  const full = document.fullscreenElement || $('player').classList.contains('expanded')
  button('fullscreen', full ? 'Exit fullscreen' : 'Fullscreen', full ? 'shrink' : 'expand')
  release()
}
$('fullscreen').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else if (document.fullscreenEnabled) await $('player').requestFullscreen()
    else {
      // Some mobile browsers only offer native fullscreen for video.
      $('player').classList.toggle('expanded')
      fullscreenStatus()
    }
  } catch (err) {
    error(err)
  }
}
document.onfullscreenchange = fullscreenStatus
window.addEventListener('orientationchange', release)

$('info').onclick = () => {
  pause()
  $('about').showModal()
}
document.querySelector('.close').onclick = () => $('about').close()
status()
volume()
requestAnimationFrame(paint)
prepare().catch(error)
