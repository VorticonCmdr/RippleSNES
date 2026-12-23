import assert from 'node:assert/strict'
import { session, sameState, files, site } from './gsu-session.js'
import { cartridge, route, frames } from './daikaijuu-input.js'
import { picture, differences, timeline, compare } from './flight-metrics.js'
import { replay } from './flight-snes9x.js'
import { wram, stage } from './srtc-rom.js'
const rom = cartridge(process.argv[2])
const pads = route()
const probes = [
  300, 1100, 1400, 1550, 1800, 2100, 2420, 3300, 5000, 7100, 9000, 11000, 11890, 12010, 12350,
  12700, 13100,
]
const base = 'build/g80/probe'
const players = files.map((f) => session(f, rom, stage >= 81 ? site : base, 11))
if (stage >= 81) players.push(session(files[1], rom, base, 11))
const main = players.at(-1),
  c = main.c
const fork = session(files[0], rom, stage >= 81 ? site : base, 11)
const responses = []
let branch
const images = new Map(),
  memory = [],
  ripple = timeline(),
  reference = timeline()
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
  const offset = c.sharp_trace()
  const header = Buffer.from(c.memory.buffer, offset, 32)
  sample(0, f, Buffer.from(c.memory.buffer, offset, 32 + header.readUInt32LE()))
  header.fill(0)
  const view = main.video()
  for (const p of players.slice(0, -1)) {
    assert.deepEqual(p.t.run(pads[f - 1], 0), pcm)
    assert.ok(p.video().equals(view), 'pixels ' + f)
    if (!(f % 100)) sameState(main.save(), p.save())
  }
  if ([11899, 12249].includes(f)) {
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
  'sharp',
)
console.log('reference', reference.summary(), { firstRam, exact })
const results = match.results(ripple)
console.table(results.map(({ scene, ...rest }) => rest))
assert.deepEqual(responses, [11902, 12253])
assert.ok(results.filter((p) => p.frame <= 3300 || p.frame >= 12350).every((p) => !p.same))
assert.equal(ripple.summary().firstSound, 726)
assert.equal(reference.summary().firstSound, 727)
assert.equal(firstRam, 63)
assert.ok(exact >= 10000)
function transactions(log) {
  const writes = [],
    reads = []
  for (const [f, v] of log) {
    assert.equal(v.length, 2)
    if (v[0]) writes.push(v[1])
    else reads.push([f, v[1]])
  }
  // The program reads the clock over several frames per timestamp.
  const stamps = []
  for (let i = 0; i + 14 < reads.length; i++) {
    const t = reads.slice(i, i + 15).map((x) => x[1])
    // A new read command can interrupt the packet in progress.
    if (t[0] !== 15 || t[14] !== 15 || t.slice(1, 14).includes(15)) continue
    stamps.push({
      frame: reads[i][0],
      time: t[1] + 10 * t[2] + 60 * t[3] + 600 * t[4],
      date: t.slice(5, 14),
    })
  }
  console.log({
    accesses: log.length,
    complete: stamps.length,
    writes: writes.length,
    first: stamps[0],
    last: stamps.at(-1),
    minute: stamps.find((t) => t.time >= 60)?.frame,
  })
  return { writes, stamps }
}
const [a, b] = logs.map(transactions)
assert.deepEqual(a.writes, b.writes)
assert.equal(a.writes.length, 33)
assert.equal(a.stamps[0].time, 0)
assert.equal(b.stamps[0].time, 25)
assert.deepEqual(a.stamps[0].date, [0, 0, 2, 0, 8, 6, 9, 9, 5])
assert.deepEqual(a.stamps[0].date, b.stamps[0].date)
assert.equal(a.stamps.find((x) => x.time >= 60)?.frame, 5108)
assert.equal(b.stamps.find((x) => x.time >= 60)?.frame, 3629)
