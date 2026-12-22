// G50 local SA-1 integration. Keep the cartridge, images, PCM and saves in memory.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { cartridge, route, frames, walk, jump } from './kirby-input.js'
import { files, session, sameState } from './gsu-session.js'
import { picture, differences, timeline } from './flight-metrics.js'
import { buildAdapter, replay } from './flight-snes9x.js'

const args = process.argv.slice(2)
const rom = cartridge(args.find(x => x !== '--reference')), pads = route()
const root = 'build/g50/probe'
const points = [107, 200, 390, 750, 880, 985, 1300, 1450, 1500, 1550, 1650, 1750, 1850, 1950, frames]
const saved = f => points.includes(f) || [walk, jump].some(start => f >= start - 1 && f <= start + 40)

function screen(p) {
  const v = p.video()
  return picture(new Uint32Array(v.buffer, v.byteOffset + 8 * 256 * 4, 256 * 224))
}

function counters(p) {
  return new Uint32Array(p.c.memory.buffer, p.c.kirby_trace(), 16)
}

function record() {
  const av = timeline(), bus = [], images = new Map(), totals = Array(7).fill(0)
  function add(f, pixels, pcm, trace) {
    av.add(pixels.some(x => x & 0xffdf), pcm, () => pixels.slice())
    if (saved(f)) images.set(f, pixels.slice())
    bus[f] = trace.slice()
    for (let i = 0; i < totals.length; ++i) totals[i] += trace[i]
  }
  function report(name) {
    const info = av.summary()
    console.log(name, info, { totals })
    assert.equal(info.frames, frames)
    assert.equal(info.firstSound, 126)
    assert.equal(info.starts.length, 8)
    assert.ok(Math.abs(info.starts[7] - 1403) <= 1)
    assert.ok(av.level(1950).every(v => v !== null && v > -45))
    assert.ok(totals[0] > 2900 && totals[2] > 24000 && totals[5] > 64000)
    assert.equal(totals[2], totals[3])
    assert.equal(totals[4], 2)
    assert.deepEqual([...bus[107].slice(0, 11)], [1, 1, 1, 1, 0, 4, 0, 0xa681, 257, 0x82d0, 226])
    assert.deepEqual([...bus[107].slice(14)], [0x8c79, 228])
    assert.ok(bus[frames][0] && bus[frames][2] && bus[frames][5])
  }
  return { av, add, report, bus, images }
}

function response(t, start) {
  let first = 0, peak = 0
  function add(f, pixels) {
    if (f < start - 1) return
    const n = differences(t.images.get(f), pixels)
    if (n && !first) first = f
    peak = Math.max(peak, n)
  }
  function check(name) {
    console.log(name, start === walk ? 'walk' : 'jump', { start, first, peak })
    assert.ok(first >= start && first < start + 12 && peak > 100)
  }
  return { add, check }
}

function ripple() {
  const [a, b] = files.map(file => session(file, rom, root, 7))
  const t = record(), forks = new Map(), ta = counters(a), tb = counters(b)
  for (let f = 1; f <= frames; ++f) {
    const pcm = a.t.run(pads[f - 1], 0)
    assert.deepEqual(pcm, b.t.run(pads[f - 1], 0))
    assert.ok(a.video().equals(b.video()), 'video at frame ' + f)
    assert.deepEqual(ta, tb)
    const state = a.save()
    sameState(state, b.save())
    if (f === walk - 2 || f === jump - 2) forks.set(f + 2, state)
    t.add(f, screen(a), pcm, ta)
    ta.fill(0)
    tb.fill(0)
  }
  t.report('RippleSNES')
  for (const [start, state] of forks) {
    const omitted = route(start), probe = response(t, start)
    b.restore(state)
    for (let f = start - 1; f <= start + 40; ++f) {
      b.t.run(omitted[f - 1], 0)
      probe.add(f, screen(b))
    }
    probe.check('RippleSNES')
  }
  return t
}

// Use the moving image from the very same frame. A later fully lit frame
// has different artwork. Predict each 5-bit channel at brightness one.
function fade(t, ref) {
  const p = session(files[0], rom, root, 7)
  p.c.kirby_full_brightness()
  for (let i = 0; i < 107; ++i) p.t.run(pads[i], 0)
  const raw = screen(p)
  for (const [test, channel] of [
    [t, x => Math.floor(((x << 3) | (x >> 2)) / 15) >> 3],
    [ref, x => Math.round(x / 15)],
  ]) {
    const predicted = raw.map(v => channel(v >> 11) << 11 | channel(v >> 6 & 31) << 6 | channel(v & 31))
    assert.equal(differences(predicted, test.images.get(107)), 0, 'brightness model at frame 107')
  }
}

async function compare(t) {
  buildAdapter()
  const ref = record(), stock = createHash('sha256'), traced = createHash('sha256')
  await replay(rom, pads, (_, pixels, pcm) => stock.update(pixels).update(pcm))
  const p = session(files[1], rom, root, 7)
  let first = 0, exact = 0, total = 0, requests = 0, display = 0, firstRequestDiff = 0
  await replay(rom, pads, (f, pixels, pcm, trace) => {
    traced.update(pixels).update(pcm)
    ref.add(f, pixels, pcm, trace)
    p.t.run(pads[f - 1], 0)
    const n = differences(screen(p), pixels)
    total += n
    if (!n) ++exact
    else if (!first) first = f
    if (t.bus[f][0] !== trace[0] || t.bus[f][7] !== trace[7]) {
      ++requests
      if (!firstRequestDiff) firstRequestDiff = f
    }
    if (t.bus[f][8] !== trace[8]) ++display
  }, 'kirby')
  assert.equal(stock.digest('hex'), traced.digest('hex'), 'reference instrumentation changed output')
  ref.report('Snes9x')
  console.log({ first, exact, total, requests, firstRequestDiff, display })
  assert.equal(firstRequestDiff, 78)
  for (const run of [t, ref]) {
    assert.equal(run.bus[78][14], 0x8189)
    assert.deepEqual([...run.bus[78].slice(0, 2)], [1, 1])
  }
  assert.ok(requests < 50 && exact >= 900)
  assert.equal(first, 107)
  assert.equal(differences(t.images.get(107), ref.images.get(107)), 2408)
  fade(t, ref)
  for (const f of points) {
    const n = differences(t.images.get(f), ref.images.get(f))
    console.log(f, n, t.av.level(f), ref.av.level(f), t.bus[f][11], ref.bus[f][11])
    assert.ok(n < 12000)
  }
  for (const start of [walk, jump]) {
    const probe = response(ref, start)
    await replay(rom, route(start).slice(0, start + 40), probe.add)
    probe.check('Snes9x')
  }
}

const t = ripple()
if (args.includes('--reference')) await compare(t)
console.log('PASS Kirby Super Star through Green Greens')
