import { session, site } from './gsu-session.js'
import { cartridge, route } from './roc-input.js'
import { replay } from './flight-snes9x.js'
import { picture, differences } from './flight-metrics.js'
import { battery, wram } from './st010-rom.js'
import { crc32 } from 'node:zlib'
import assert from 'node:assert/strict'

const rom = cartridge(process.argv[2]),
  pads = route(rom)
const a = session('player-simd.wasm', rom, 'build/g103/probe', 14)
const b = session('player.wasm', rom, site, 14)
const first = {},
  counts = {},
  ops = {},
  refOps = {},
  samples = [0, 0],
  callbacks = {}
const checkpoints = new Map([
  [1100, 124204615],
  [6500, 2954478850],
  [11600, 368531152],
  [11900, 3988454077],
  [12100, 2723343028],
  [12300, 2704320248],
  [12418, 1625271336],
  [12600, 2157373102],
])
let raw
await replay(
  rom,
  pads,
  (i, pix, audio, t) => {
    const mask = pads[i - 1]
    const pcm = a.t.run(mask, 0)
    assert.deepEqual(pcm, b.t.run(mask, 0))
    assert.ok(
      a.video().equals(b.video()) &&
        battery(a).equals(battery(b)) &&
        wram(a, 0, 131072).equals(wram(b, 0, 131072)),
      'player mismatch ' + i,
    )
    if (checkpoints.has(i)) assert.equal(crc32(a.video()), checkpoints.get(i), 'route ' + i)
    if (i === 1100) raw = Buffer.from(battery(a))
    const ram = t.subarray(-135168, -131072),
      work = t.subarray(-131072),
      ref = t.subarray(32, -135168)
    const log = Buffer.from(a.c.memory.buffer, a.c.st010_trace(), 262176)
    assert.equal(log.readUInt32LE(4), 0)
    const cmd = log.subarray(32, 32 + log.readUInt32LE())
    log.writeUInt32LE(0)
    for (const [data, hist] of [
      [cmd, ops],
      [ref, refOps],
    ])
      for (let j = 0; j < data.length; j += 2) hist[data[j]] = (hist[data[j]] ?? 0) + 1
    const n = t.readUInt32LE(28)
    callbacks[n] = (callbacks[n] ?? 0) + 1
    ram[32] = battery(a)[32]
    const diff = {
      wram: !work.equals(wram(a, 0, 131072)),
      ram: !ram.equals(battery(a)),
      picture:
        n === 1 &&
        differences(
          picture(new Uint32Array(a.c.memory.buffer, a.c.framebuffer() + 8192, 256 * 224)),
          pix,
        ),
      cmd: !cmd.equals(ref),
      audio: pcm.length !== audio.length,
    }
    for (const [field, v] of Object.entries(diff))
      if (v) {
        first[field] ??= i
        counts[field] = (counts[field] ?? 0) + 1
      }
    samples[0] += pcm.length / 2
    samples[1] += audio.length / 2
  },
  'st010',
)
assert.equal(Object.keys(ops).length, 8)
console.log({ counts, first, ops, refOps, samples, callbacks })
// Reload the saved profile and compare with a cold empty slot.
for (const data of [raw, Buffer.alloc(4096)]) {
  const p = session('player-simd.wasm', rom, site, 14)
  p.t.action('battery', data)
  for (let i = 0; i < 510; i++) p.t.run(pads[i], 0)
  assert.equal(crc32(p.video()), data === raw ? 1277389164 : 3881448144)
  if (data === raw) assert.deepEqual(battery(p), raw)
}
