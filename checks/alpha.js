// G65 local S-DD1 integration. Keep the cartridge, images, PCM and saves in memory.
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { cartridge, route, frames, walk, attack } from './alpha-input.js'
import { files, session, sameState } from './gsu-session.js'
import { compare as align, picture, differences, timeline } from './flight-metrics.js'
import { buildAdapter, replay } from './flight-snes9x.js'

const args = process.argv.slice(2)
const rom = cartridge(args.find(x => !x.startsWith('--'))), pads = route()
const root = args.includes('--fast') ? 'build/g67/probe' : 'build/g65/probe'
const points = [10, 1000, 1500, 1900, 2000, 2500, 2900, 3100, 3300, 3500, walk, walk+30, attack+6, 4050, frames]
const saved = f => points.includes(f) || [walk, attack].some(start => f >= start - 1 && f <= start + 40)

function screen(p) {
  const v = p.video()
  return picture(new Uint32Array(v.buffer, v.byteOffset + 8 * 256 * 4, 256 * 224))
}

function packet(p) {
  const b = Buffer.from(p.c.memory.buffer,p.c.alpha_trace(),131104)
  return b.subarray(0,32+b.readUInt32LE(0))
}

function record() {
  const av = timeline(), streams = [], images = new Map(), display = []
  function add(f, pixels, pcm, trace) {
    av.add(pixels.some(x => x & 0xffdf), pcm, () => pixels.slice())
    if (saved(f)) images.set(f, pixels.slice())
    assert.equal(trace.readUInt32LE(28),0)
    display[f] = [12,16,20,24].map(i=>trace.readUInt32LE(i))
    let i = 32
    for (let k=0;k<trace.readUInt32LE(4);k++) {
      const header = trace.subarray(i,i+8)
      const n = header.readUInt16LE(4) || 65536
      i += 8
      streams.push({f, key:header.toString('hex'), address:header.readUIntLE(1,3),
        data:Buffer.from(trace.subarray(i,i+n))})
      i += n
    }
    assert.equal(i,trace.length)
  }
  function report(name) {
    const info = av.summary()
    console.log(name, info, streams.length, streams.reduce((s,r)=>s+r.data.length,0))
    assert.equal(info.frames, frames)
    assert.equal(streams[0].address,0xda1c01)
    assert.equal(streams[0].data.length,2048)
    assert.ok(streams.length > 300)
    assert.ok(av.level(4050).every(v=>v!==null))
  }
  return { av, add, report, streams, images, display }
}

function oracle(t) {
  const chunks = []
  for (const {address,data} of t.streams) {
    const source = address & 0x3fffff
    const input = Buffer.alloc(4+data.length*8+16)
    input.writeUInt32LE(data.length)
    rom.copy(input,4,source)
    chunks.push(input)
  }
  const bytes = execFileSync('build/g62/reference',['--batch'],{
    input: Buffer.concat(chunks), maxBuffer: 8<<20,
  })
  let offset = 0
  for (const {f,address,data} of t.streams) {
    assert.ok(data.equals(bytes.subarray(offset,offset+data.length)), 'ares at '+f+' '+address.toString(16))
    offset += data.length
  }
  assert.equal(bytes.length,offset)
  console.log('ares matched', offset)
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
    console.log(name, start === walk ? 'walk' : 'attack', { start, first, peak })
    assert.ok(first >= start && first < start + 12 && peak > 100)
  }
  return { add, check }
}

function ripple() {
  const [a, b] = files.map(file => session(file, rom, root, 9))
  const t = record(), forks = new Map()
  for (let f = 1; f <= frames; ++f) {
    const pcm = a.t.run(...pads[f - 1])
    assert.deepEqual(pcm, b.t.run(...pads[f - 1]))
    assert.ok(a.video().equals(b.video()), 'video at frame ' + f)
    assert.ok(packet(a).equals(packet(b)))
    const state = a.save()
    sameState(state, b.save())
    if (f === walk - 2 || f === attack - 2) forks.set(f + 2, state)
    t.add(f, screen(a), pcm, packet(a))
  }
  t.report('RippleSNES')
  for (const [start, state] of forks) {
    const omitted = route(start), probe = response(t, start)
    b.restore(state)
    for (let f = start - 1; f <= start + 40; ++f) {
      b.t.run(...omitted[f - 1])
      probe.add(f, screen(b))
    }
    probe.check('RippleSNES')
  }
  return t
}

// Use the moving image from the very same frame. A later fully lit frame
// has different artwork. Predict each 5-bit channel at brightness one.
function fade(t, ref) {
  const p = session(files[0], rom, root, 9)
  p.c.alpha_full_brightness()
  for (let i = 0; i < 10; ++i) p.t.run(...pads[i])
  const raw = screen(p)
  for (const [test, channel] of [
    [t, x => Math.floor(((x << 3) | (x >> 2)) / 15) >> 3],
    [ref, x => Math.round(x / 15)],
  ]) {
    const predicted = raw.map(v => channel(v >> 11) << 11 | channel(v >> 6 & 31) << 6 | channel(v & 31))
    assert.equal(differences(predicted, test.images.get(10)), 0, 'brightness model at frame 10')
  }
}

async function compare(t) {
  oracle(t)
  // A separate run aligns the stage draw by advancing only the menu confirmation.
  const aligned = args.includes('--aligned')
  const reference = omit => {
    const input = route(omit)
    if (aligned) {
      input[1648] = [8,8]
      input[1656] = [0,0]
    }
    return input
  }
  buildAdapter()
  const ref = record(), stock = createHash('sha256'), traced = createHash('sha256')
  await replay(rom, reference(), (_, pixels, pcm) => stock.update(pixels).update(pcm), 'dual')
  const p = session(files[1], rom, root, 9)
  const matching = align(new Map(points.map(f => [f, t.images.get(f)])), ref.av)
  let first = 0, exact = 0, total = 0
  await replay(rom, reference(), (f, pixels, pcm, trace) => {
    traced.update(pixels).update(pcm)
    ref.add(f, pixels, pcm, trace)
    matching.add(f, pixels)
    p.t.run(...pads[f - 1])
    const n = differences(screen(p), pixels)
    total += n
    if (!n) ++exact
    else if (!first) first = f
  }, 'alpha')
  assert.equal(stock.digest('hex'), traced.digest('hex'), 'reference instrumentation changed output')
  ref.report('Snes9x')
  console.log({first,exact,total}, t.display[first],ref.display[first])
  const common = new Map(ref.streams.map(s=>[s.key,s.data]))
  let matchingBytes=0, prefix=0
  for (const [i,s] of t.streams.entries()) {
    if (common.has(s.key)) {
      assert.ok(s.data.equals(common.get(s.key)))
      matchingBytes += s.data.length
    }
    if (prefix===i && ref.streams[i]?.key===s.key) ++prefix
  }
  console.log({matchingBytes,prefix},[t,ref].map(r=>[r.streams[prefix]?.f,r.streams[prefix]?.address.toString(16)]))
  assert.equal(prefix,aligned ? 443 : 258)
  assert.equal(matchingBytes,aligned ? 1029874 : 998866)
  assert.equal(first,10)
  fade(t, ref)
  for (const {frame,same,best,offset,rippleDb,referenceDb} of matching.results(t.av))
    console.log(frame,same,best,offset,rippleDb,referenceDb)
  for (const start of [walk, attack]) {
    const probe = response(ref, start)
    await replay(rom, reference(start).slice(0, start + 40), probe.add, 'dual')
    probe.check('Snes9x')
  }
}

const t = ripple()
if (args.includes('--reference')) await compare(t)
console.log('PASS Street Fighter Alpha 2 through the first Versus fight')
