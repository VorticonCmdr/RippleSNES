// G40 optional local route. Keep ROM, snapshots, images and PCM in memory.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { files, session, sameState } from './gsu-session.js'
import { picture, timeline, differences } from './flight-metrics.js'
import { buildAdapter, replay } from './flight-snes9x.js'

const args = process.argv.slice(2)
const reference = args.includes('--reference')
const path = args.find((arg) => arg !== '--reference')
if (!path) throw Error('Pass the local Super Mario Kart USA revision 0 cartridge.')
const bytes = readFileSync(path)
const rom = bytes.length === 0x80200 ? bytes.subarray(512) : bytes
assert.equal(createHash('sha256').update(rom).digest('hex'),
  '2ada8919688087be60a6a48cace8f877add60c45d2e5d09e2442faa55be62a49', 'route revision')
if (reference) buildAdapter(true)

const frames = 2360, steer = 2120, end = steer + 40
const root = 'build/g40/probe'
// One-based frame numbers. Press B to confirm. With clear RAM the cursor
// starts on 2P. The second player moves right once to choose Yoshi.
function route(players, omit = 0) {
  const pads = new Uint16Array(frames * 2)
  function press(frame, button, port = 1, duration = 8) {
    for (let i = frame - 1; i < Math.min(frames, frame - 1 + duration); ++i)
      pads[2 * i + port - 1] |= button
  }
  press(400, 8)
  if (players === 1) press(450, 16)
  for (const f of [490, 580, 670, 760, 950, 1040]) press(f, 1)
  if (players === 2) {
    press(1000, 128, 2)
    press(1080, 1, 2)
    press(1180, 1, 2)
    for (const f of [1280, 1370, 1460]) press(f, 1)
  } else {
    for (const f of [1130, 1220, 1310, 1400]) press(f, 1)
  }
  for (let port = 1; port <= players; ++port) {
    press(players === 1 ? 1870 : 2030, 1, port, frames)
    if (port !== omit) press(steer, port === 1 ? 128 : 64, port, 45)
  }
  return pads
}

function run(p, pads, f) {
  return p.t.run(pads[f * 2 - 2], pads[f * 2 - 1])
}

function screen(p) {
  const v = p.video()
  return picture(new Uint32Array(v.buffer, v.byteOffset + 8 * 256 * 4, 256 * 224))
}

function counters(p) {
  return new Uint32Array(p.c.memory.buffer, p.c.dsp1_trace(), 72)
}

// See kart-trace.h. Exclude ready polls when comparing the data port.
const polls = 64, reads = 65, writes = 66, early = 67, rows = 68, stops = 69
function record() {
  const av = timeline(), bus = [], images = new Map(), totals = new Uint32Array(70)
  const points = [88, 330, 710, 935, 1170, 1320, 1600, 1680, 1750, 1900, 2030, 2080,
    2110, 2130, 2160, 2200, 2280, 2350]
  function add(f, pixels, pcm, trace) {
    av.add(pixels.some((p) => p & 0xffdf), pcm, () => pixels)
    if (points.includes(f) || (f >= steer - 1 && f <= end)) images.set(f, pixels.slice())
    bus[f] = trace.slice()
    for (let i = 0; i < totals.length; ++i) totals[i] += trace[i]
    assert.equal(trace[early], 0, 'early DSP transfer on frame ' + f)
  }
  function report(name, players) {
    const info = av.summary()
    const commands = {}
    totals.slice(0, 64).forEach((n, i) => { if (n) commands[i.toString(16).padStart(2, '0')] = n })
    console.log(name, info, commands, { polls: totals[polls], reads: totals[reads],
      writes: totals[writes], rows: totals[rows], stops: totals[stops] })
    assert.equal(info.starts.length, 5)
    assert.ok(info.firstSound && info.firstSound < 100)
    assert.ok(av.level(2200).every((v) => v !== null && v > -40))
    assert.equal(totals[10], 129)
    assert.equal(totals[rows], 12400)
    assert.equal(totals[stops], 129)
    assert.ok(totals[6] > 12000 && totals[4] > 2000 && totals[40] > 400)
    assert.ok(bus[players === 1 ? 1750 : 1900][6])
  }
  return { av, add, report, bus, images, points }
}

function ripple(players, pads, fast = false) {
  const a = session(files[1], rom, root, 6)
  const b = fast ? null : session(files[0], rom, root, 6)
  if (fast) a.c.dsp1_immediate()
  const t = record(), trace = counters(a)
  let fork
  for (let f = 1; f <= frames; ++f) {
    const pcm = run(a, pads, f)
    if (b) {
      assert.deepEqual(pcm, run(b, pads, f))
      assert.ok(a.video().equals(b.video()), 'video at frame ' + f)
      assert.deepEqual(trace, counters(b))
      counters(b).fill(0)
      const state = a.save()
      sameState(state, b.save())
      const last = Buffer.from(state.bytes.buffer, state.bytes.byteOffset).readUInt32LE(8)
      assert.ok(state.bytes[last - 3] < 8, 'DSP halt at frame ' + f)
      if (f === 600) assert.equal(state.bytes[last - 3], 0, 'open title stream')
      if (f === steer - 2) fork = state
    }
    t.add(f, screen(a), pcm, trace)
    trace.fill(0)
  }
  t.report(fast ? 'Immediate control' : 'Timed Wasm', players)
  if (b) {
    for (let port = 1; port <= players; ++port) {
      const probe = response(t, port)
      a.restore(fork)
      const straight = route(players, port)
      for (let f = steer - 1; f <= end; ++f) {
        run(a, straight, f)
        probe.add(f, screen(a))
      }
      probe.check('Wasm')
    }
  }
  return t
}

// Remove just one direction input. The first changed picture and the peak
// pixel count on each half show which camera actually responded.
function response(t, port) {
  const peak = [0, 0], first = [0, 0]
  function add(f, pixels) {
    const base = t.images.get(f)
    for (let i = 0; i < 2; ++i) {
      const start = i * 256 * 112, stop = start + 256 * 112
      const n = differences(base.subarray(start, stop), pixels.subarray(start, stop))
      if (n && !first[i]) first[i] = f
      peak[i] = Math.max(peak[i], n)
    }
  }
  function check(name) {
    console.log(name, 'P' + port, { first, peak })
    assert.ok(first[port - 1] >= steer && first[port - 1] < steer + 12)
    assert.ok(peak[port - 1] > 1000 && peak[port - 1] > peak[2 - port])
  }
  return { add, check }
}

function compare(t, ref, players, immediate = false) {
  // A fixed offset per visible segment, never a per-image fit.
  const shift = ref.av.summary().starts[4] - t.av.summary().starts[4]
  assert.equal(shift, -1)
  const start = players === 1 ? 1341 : 1491
  let mismatch = 0, matches = 0
  for (let f = start; f <= frames; ++f) {
    const a = t.bus[f], b = ref.bus[f + shift]
    if (a.every((n, i) => i === polls || n === b[i])) ++matches
    else if (!mismatch) mismatch = f
  }
  console.log('Race traffic', { start, shift, matches, mismatch })
  assert.ok(!mismatch || (players === 2 && !immediate && mismatch >= 2078))
  const results = t.points.map((frame) => {
    const starts = t.av.summary().starts
    const segment = starts.findLastIndex((f) => f <= frame)
    const at = frame + ref.av.summary().starts[segment] - starts[segment]
    const diff = differences(t.images.get(frame), ref.images.get(at))
    return { frame, at, diff, rippleDb: t.av.level(frame).join(), snes9xDb: ref.av.level(at).join() }
  })
  console.table(results)
  for (const { frame, diff } of results) {
    if (frame === 935 || (frame >= 1680 && (!mismatch || frame <= 2080)))
      assert.equal(diff, 0, 'race or driver image ' + frame)
  }
}

for (const players of [1, 2]) {
  console.log(players + 'P Grand Prix')
  const pads = route(players)
  const timed = ripple(players, pads)
  if (!reference) continue
  const fast = ripple(players, pads, true)
  assert.equal(timed.av.summary().starts[1], 230)
  assert.equal(fast.av.summary().starts[1], 212)
  const ref = record()
  const keep = new Set(timed.points.flatMap((f) => [f, f - 1, f - 17, f + 1]))
  await replay(rom, pads, (f, pixels, pcm, trace) => {
    ref.add(f, pixels, pcm, trace)
    if (keep.has(f)) ref.images.set(f, pixels.slice())
  }, true)
  ref.report('Snes9x', players)
  compare(timed, ref, players)
  compare(fast, ref, players, true)
  for (let port = 1; port <= players; ++port) {
    const probe = response(ref, port)
    await replay(rom, route(players, port).subarray(0, end * 2), (f, pixels) => {
      if (f >= steer - 1) probe.add(f, pixels)
    }, true)
    probe.check('Snes9x')
  }
}
