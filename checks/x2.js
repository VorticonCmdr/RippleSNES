// G58 local CX4 integration. Keep the cartridge, images, PCM and saves in memory.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { cartridge, route, frames, walk, jump } from './x2-input.js'
import { files, session, sameState } from './gsu-session.js'
import { compare as align, picture, differences, timeline } from './flight-metrics.js'
import { buildAdapter, replay } from './flight-snes9x.js'

const args = process.argv.slice(2)
const rom = cartridge(args.find(x => x !== '--reference')), pads = route()
const root = 'build/g58/probe'
const points = [87, 250, 500, 880, 1050, 1250, 1500, 1900, 2170, 2300, 2400, 2600, 2800, 3100, frames]
const saved = f => points.includes(f) || [walk, jump].some(start => f >= start - 1 && f <= start + 40)

function screen(p) {
  const v = p.video()
  return picture(new Uint32Array(v.buffer, v.byteOffset + 8 * 256 * 4, 256 * 224))
}

function counters(p) {
  return new Uint32Array(p.c.memory.buffer, p.c.x2_trace(), 16)
}

function record() {
  const av = timeline(), bus = [], images = new Map(), totals = Array(5).fill(0)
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
    assert.ok([411, 416].includes(info.firstSound))
    assert.equal(info.starts.length, 5)
    assert.ok(Math.abs(info.starts[4] - 1390) <= 1)
    assert.ok(av.level(2600).every(v => v !== null && v > -45))
    assert.ok(totals[0] > 2400 && totals[1] === 199 && totals[4] > 2200)
    assert.deepEqual([...bus[62].slice(5, 8)], [0xe5c, 0xe5c, 0x7e26c5])
    assert.deepEqual([...bus[63].slice(5, 8)], [0xe89, 0xe89, 0x7e26c5])
    assert.deepEqual([...bus[87].slice(8, 11)], [258, 0x7e2330, 236])
    assert.ok(bus.slice(walk).filter(x => x[4]).length > 950)
    assert.ok(bus.every(x => !x[15]))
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
  const [a, b] = files.map(file => session(file, rom, root, 8))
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
// has different artwork. Predict each 5-bit channel at brightness two.
function fade(t, ref) {
  const p = session(files[0], rom, root, 8)
  p.c.x2_full_brightness()
  for (let i = 0; i < 87; ++i) p.t.run(pads[i], 0)
  const raw = screen(p)
  for (const [test, channel] of [
    [t, x => Math.floor(((x << 3) | (x >> 2)) * 2 / 15) >> 3],
    [ref, x => Math.round(x * 2 / 15)],
  ]) {
    const predicted = raw.map(v => channel(v >> 11) << 11 | channel(v >> 6 & 31) << 6 | channel(v & 31))
    assert.equal(differences(predicted, test.images.get(87)), 0, 'brightness model at frame 87')
  }
}

async function compare(t) {
  buildAdapter()
  const ref = record(), stock = createHash('sha256'), traced = createHash('sha256')
  await replay(rom, pads, (_, pixels, pcm) => stock.update(pixels).update(pcm))
  const p = session(files[1], rom, root, 8)
  const matching = align(new Map(points.map(f => [f, t.images.get(f)])), ref.av)
  let first = 0, exact = 0, total = 0
  const fields = [0, 1, 3, 6, 8, 13, 14], counts = {}, onset = {}
  await replay(rom, pads, (f, pixels, pcm, trace) => {
    traced.update(pixels).update(pcm)
    ref.add(f, pixels, pcm, trace)
    matching.add(f, pixels)
    p.t.run(pads[f - 1], 0)
    const n = differences(screen(p), pixels)
    total += n
    if (!n) ++exact
    else if (!first) first = f
    for (const k of fields) if (t.bus[f][k] !== trace[k]) {
      counts[k] = (counts[k] || 0) + 1
      onset[k] ||= f
    }
  }, 'x2')
  assert.equal(stock.digest('hex'), traced.digest('hex'), 'reference instrumentation changed output')
  ref.report('Snes9x')
  console.log({ first, exact, total, counts, onset })
  assert.equal(onset[13], 27)
  assert.deepEqual([t.bus[27][12], ref.bus[27][12]], [0x13f947, 0x13f944])
  for (const f of [28, 62, 63, 87]) assert.equal(t.bus[f][13], ref.bus[f][13])
  assert.equal(onset[3], 62)
  assert.equal(onset[0], 810)
  assert.equal(onset[6], 993)
  assert.ok(counts[0] < 25 && counts[6] <= 6 && exact >= 1050)
  assert.equal(first, 87)
  assert.equal(differences(t.images.get(87), ref.images.get(87)), 1924)
  fade(t, ref)
  for (const { frame, same, best, offset, rippleDb, referenceDb } of matching.results(t.av)) {
    console.log(frame, same, best, offset, rippleDb, referenceDb)
    if (frame >= walk) {
      assert.ok(best < 600 && Math.abs(offset) <= 1)
      assert.ok(rippleDb.every((db, i) => db !== null && Math.abs(db - referenceDb[i]) < 1))
    }
  }
  for (const start of [walk, jump]) {
    const probe = response(ref, start)
    await replay(rom, route(start).slice(0, start + 40), probe.add)
    probe.check('Snes9x')
  }
}

const t = ripple()
if (args.includes('--reference')) await compare(t)
console.log('PASS Mega Man X2 through the factory entrance')
