import { transfers } from './dungeon-transfers.js'
import assert from 'node:assert/strict'
import { session, sameState, files, site } from './gsu-session.js'
import { cartridge, route, frames } from './dungeon-input.js'
import { picture, differences, timeline, compare } from './flight-metrics.js'
import { replay } from './flight-snes9x.js'
import { wram, stage } from './dsp2-rom.js'
const rom = cartridge(process.argv[2])
const pads = route()
const probes = [
  300,
  1100,
  1400,
  1550,
  1800,
  2100,
  2420,
  3300,
  5000,
  7100,
  8500,
  9000,
  9300,
  1600,
  1700,
  2050,
  2650,
  2800,
  3900,
  4600,
  5300,
  6050,
  6700,
  7500,
  frames,
]
const base = 'build/g87/probe'
const players = files.map((f) => session(f, rom, stage >= 88 ? site : base, 12))
if (stage >= 88) players.push(session(files[1], rom, base, 12))
const main = players.at(-1),
  c = main.c
const fork = session(files[0], rom, stage >= 88 ? site : base, 12)
const responses = []
let branch
const images = new Map(),
  memory = [],
  ripple = timeline(),
  reference = timeline()
const opening = []
let firstPixel = 0
const logs = [[], []]
function sample(id, f, buf) {
  assert.equal(buf.readUInt32LE(4), 0)
  const n = buf.readUInt32LE()
  if (n) logs[id].push([f, Buffer.from(buf.subarray(32, 32 + n))])
}
function rgb() {
  assert.equal(c.frame_width(), 256)
  return picture(new Uint32Array(c.memory.buffer, c.framebuffer() + 8192, 256 * 224))
}
for (let f = 1; f <= frames; f++) {
  const pcm = main.t.run(pads[f - 1], 0)
  const offset = c.dungeon_trace()
  const header = Buffer.from(c.memory.buffer, offset, 32)
  sample(0, f, Buffer.from(c.memory.buffer, offset, 32 + header.readUInt32LE()))
  header.fill(0)
  const view = main.video()
  for (const p of players.slice(0, -1)) {
    assert.deepEqual(p.t.run(pads[f - 1], 0), pcm)
    assert.ok(p.video().equals(view), 'pixels ' + f)
    if (!(f % 100)) sameState(main.save(), p.save())
  }
  if ([1959, 2649, 8839, 9119].includes(f)) {
    fork.restore(main.save())
    branch = route(f + 1)
  } else if (branch) {
    fork.t.run(branch[f - 1], 0)
    if (!fork.video().equals(view)) {
      responses.push(f)
      branch = null
    }
  }
  memory.push(Buffer.concat([wram(main, 0, 24), wram(main, 0x10000, 1040)]))
  if (f <= 30) opening.push(rgb())
  if (probes.includes(f)) images.set(f, rgb())
  ripple.add(
    view.some((v, i) => i % 4 !== 3 && v !== 0),
    pcm,
    rgb,
  )
}
console.log('cross-build', ripple.summary(), responses)
const match = compare(images, reference)
let exact = 0,
  firstRam = 0
await replay(
  rom,
  pads,
  (f, pixels, pcm, trace) => {
    if (!firstPixel && f <= opening.length && differences(opening[f - 1], pixels)) firstPixel = f
    sample(1, f, trace)
    const data = Buffer.concat([trace.subarray(8, 32), trace.subarray(-1040)])
    if (data.equals(memory[f - 1])) exact++
    else if (!firstRam) firstRam = f
    reference.add(
      pixels.some((v) => v),
      pcm,
      () => pixels.slice(),
    )
    match.add(f, pixels)
  },
  'dungeon',
)
console.log('reference', reference.summary(), { firstRam, exact, firstPixel })
const results = match.results(ripple)
console.table(results.map(({ scene, ...rest }) => rest))

assert.deepEqual(responses, [1983, 2659, 8851, 9124])
assert.equal(firstPixel, 26)
assert.equal(firstRam, 28)
assert.equal(exact, 3400)
assert.equal(ripple.summary().firstSound, 127)
assert.equal(reference.summary().firstSound, 129)
assert.deepEqual(
  results.filter((p) => p.same).map((p) => [p.frame, p.same, p.best]),
  [
    [1400, 26994, 26994],
    [1600, 10320, 0],
    [2420, 388, 0],
  ],
)

// Snes9x routes the upper status window separately. Compare the
// direction and value of each data access independent of frame and
// parser state, while retaining the two command histograms.
function transactions(log, id) {
  let polls = 0
  const ops = {},
    tags = {}
  for (const entry of log) {
    const bytes = entry[1]
    let n = 0
    for (let i = 0; i < bytes.length; i += 2) {
      if (bytes[i] === 2) {
        assert.equal(bytes[i + 1], 132)
        polls++
        continue
      }
      bytes[n++] = bytes[i]
      bytes[n++] = bytes[i + 1]
    }
    entry[1] = bytes.subarray(0, n)
  }
  const stream = Buffer.concat(log.map(([, bytes]) => bytes))
  for (let i = 0; i < stream.length; i += 2) {
    const tag = stream[i]
    tags[tag] = (tags[tag] || 0) + 1
    if (tag === 3) {
      const op = stream[i + 1]
      ops[op] = (ops[op] || 0) + 1
    }
  }
  console.log({ ops, tags, polls })
  assert.equal(polls, id === 0 ? 455561 : 0)
  assert.deepEqual(Object.keys(tags), ['0', '1', '3'])
  assert.deepEqual(
    ops,
    id === 0
      ? { 1: 133746, 3: 2919, 5: 226939, 6: 303, 9: 3549, 13: 1287, 15: 21108 }
      : { 1: 133746, 3: 2922, 5: 227050, 6: 312, 9: 3553, 13: 1295, 15: 21123 },
  )
  for (let i = 0; i < stream.length; i += 2) if (stream[i] === 3) stream[i] = 1
  const decoded = transfers(stream)
  assert.deepEqual(decoded.ops, ops)
  assert.equal(decoded.reads, tags[0])
  assert.equal(decoded.interrupted, id === 0 ? 1287 : 1296)
  assert.deepEqual(decoded.mismatches, {})
  console.log(decoded)
  return stream
}
const [a, b] = logs.map(transactions)
let common = 0
while (common < a.length && common < b.length && a[common] === b[common]) common++
function frameOf(log, n) {
  for (const [f, v] of log) {
    if (n < v.length) return f
    n -= v.length
  }
}
assert.equal(common, 2372769)
assert.deepEqual(
  logs.map((l) => frameOf(l, common)),
  [1961, 1963],
)
assert.deepEqual([a[common - 1], a[common], b[common]], [1, 0, 204])
console.log('First data difference at write pair', (common + 1) / 2, 'on frames 1961 and 1963')
