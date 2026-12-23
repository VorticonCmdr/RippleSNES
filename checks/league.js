import assert from 'node:assert/strict'
import { session, sameState, files, site } from './gsu-session.js'
import { cartridge, resets, route, frames } from './league-input.js'
import { picture, differences, timeline, compare } from './flight-metrics.js'
import { replay } from './flight-snes9x.js'

const rom = cartridge(process.argv[2])
const pads = route()
const probes = [200, 400, 700, 900, 1100, 1500, 1860, 2200, 2460, 2700, 2940, 3300]
const root = process.env.RIPPLE_G76_ROOT || 'build/g76'
const players = [
  session(files[1], rom, 'build/league/probe', 10),
  ...files.map((f) => session(f, rom, site, 10)),
  session(files[1], rom, root + '/g75', 10),
]
const [probe, , release, old] = players
const images = new Map(),
  ripple = timeline(),
  reference = timeline()
const fork = session(files[0], rom, site, 10)
let branch
const responses = []
const native = trace(),
  fixed = trace(),
  aligned = trace()
function rgb(p) {
  assert.equal(p.c.frame_width(), 256)
  return picture(new Uint32Array(p.c.memory.buffer, p.c.framebuffer() + 8192, 256 * 224))
}
function run(p, f, input = pads) {
  if (resets.includes(f)) p.t.action('restart')
  return p.t.run(input[f - 1], 0)
}
// Keep the full ordered stream and delimit each request at $4806.
// The diagnostic also reads the port before its first command.
function trace() {
  const regs = Buffer.alloc(12),
    writes = [],
    bytes = []
  const log = [{ key: 'initial', data: [] }]
  function packet(buf, f) {
    assert.equal(buf.readUInt32LE(4), 0)
    assert.equal(buf.readUInt32LE(0) + 32, buf.length)
    if (resets.includes(f)) regs.fill(0)
    for (let i = 32; i < buf.length; i += 2) {
      const index = buf[i],
        value = buf[i + 1]
      if (!index) {
        bytes.push(value)
        log.at(-1).data.push(value)
      } else {
        regs[index] = value
        writes.push(index, value)
        if (index === 6) {
          const key =
            regs.subarray(1, 7).toString('hex') +
            '/' +
            regs[11] +
            '/' +
            (regs[11] & 1 ? regs[7] : 1)
          log.push({ f, key, data: [] })
        }
      }
    }
  }
  return { packet, log, writes, bytes }
}
for (let f = 1; f <= frames; f++) {
  const pcm = run(probe, f)
  const c = probe.c
  const offset = c.league_trace()
  const header = Buffer.from(c.memory.buffer, offset, 32)
  native.packet(Buffer.from(c.memory.buffer, offset, 32 + header.readUInt32LE(0)), f)
  header.fill(0)
  const view = probe.video()
  for (const p of players.slice(1)) {
    assert.deepEqual(run(p, f), pcm)
    assert.ok(p.video().equals(view), 'pixels ' + f)
    if (!(f % 100)) sameState(probe.save(), p.save())
  }
  if (f === 449) {
    fork.t.action('battery', new Uint8Array(c.memory.buffer, c.battery_buffer(), 8192).slice())
  }
  if (f >= 450 && f <= 900) {
    fork.t.run(pads[f - 1], 0)
    if (f === 900) assert.equal(differences(rgb(fork), rgb(release)), 0, 'SRAM reopen')
  }
  if ([1179, 2449, 2569, 2689, 2809].includes(f)) {
    fork.restore(old.save())
    old.restore(release.save())
    branch = route(f + 1)
  } else if (branch) {
    run(fork, f, branch)
    if (!fork.video().equals(view)) {
      responses.push(f)
      branch = null
    }
  }
  if (probes.includes(f)) images.set(f, rgb(release))
  ripple.add(
    view.some((v, i) => i % 4 !== 3 && v !== 0),
    pcm,
    () => rgb(release),
  )
}
assert.deepEqual(responses, [1182, 2453, 2573, 2693, 2813])
console.log('cross-build', ripple.summary(), responses)
const match = compare(images, reference)
const menu = new Map()
const input = pads.slice()
for (const f of resets) input[f - 1] |= 0x8000
await replay(
  rom,
  input,
  (f, pixels, pcm, trace) => {
    fixed.packet(trace, f)
    if (f >= 1179 && f <= 1188) menu.set(f, pixels.slice())
    reference.add(
      pixels.some((v) => v),
      pcm,
      () => pixels.slice(),
    )
    match.add(f, pixels)
  },
  'league',
)
console.log('reference', reference.summary())
const result = match.results(ripple)
console.table(result.map(({ scene, ...metrics }) => metrics))
assert.ok(result.slice(0, 6).every((p) => !p.same))
assert.equal(reference.summary().firstSound, 521)
assert.equal(ripple.summary().firstSound, 521)
assert.equal(native.log.length - 1, 975)
assert.equal(native.bytes.length, 800247)
function stats(other) {
  const first = (a, b) => {
    const i = a.findIndex((v, i) => v !== b[i])
    return i < 0 ? a.length : i
  }
  const commands =
    first(
      native.log.map((x) => x.key),
      other.log.map((x) => x.key),
    ) - 1
  const bytes = first(native.bytes, other.bytes),
    writes = first(native.writes, other.writes)
  console.log({
    commands,
    bytes,
    writes,
    total: [other.log.length - 1, other.bytes.length, other.writes.length],
  })
  return [commands, bytes, writes]
}
assert.deepEqual(stats(fixed), [228, 338905, 3531])
// Verify all common request prefixes, even when animation order diverges.
const known = new Map()
for (const { key, data } of fixed.log) {
  const prior = known.get(key)
  if (prior) assert.ok(prior.slice(0, data.length).every((v, i) => v === data[i]))
  if (!prior || prior.length < data.length) known.set(key, data)
}
for (const { key, data, f } of native.log) {
  const expected = known.get(key)
  assert.ok(expected && data.every((v, i) => v === expected[i]), 'request at ' + f)
}
// Secondary comparison only. Keep the primary run on identical frame numbers.
const field = ripple.summary().starts[12]
const delay = reference.summary().starts[12] - field
assert.equal(delay, 64)
const shifted = new Uint16Array(frames + delay)
shifted.set(input.subarray(0, field - 1))
shifted.set(input.subarray(field - 1), field - 1 + delay)
const video = []
await replay(
  rom,
  shifted,
  (f, pixels, pcm, trace) => {
    aligned.packet(trace, f)
    if (f >= field + delay && images.has(f - delay))
      video.push(differences(images.get(f - delay), pixels))
  },
  'league',
)
console.log('field-aligned video', video)
assert.deepEqual(stats(aligned), [259, 362809, 4027])
assert.ok(video.length === 4 && video.every((v) => v < 2500))

// Does the independent emulator also see the menu choice?
const noDown = input.slice(0, 1188)
noDown.fill(0, 1179, 1187)
let response
await replay(
  rom,
  noDown,
  (f, pixels) => {
    if (!response && menu.has(f) && differences(menu.get(f), pixels)) response = f
  },
  'league',
)
console.log('reference menu response', response)
assert.ok(response >= 1180 && response <= 1188)
