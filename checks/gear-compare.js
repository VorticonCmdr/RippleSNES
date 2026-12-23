import { session } from './gsu-session.js'
import { replay } from './flight-snes9x.js'
import { picture, differences } from './flight-metrics.js'
import { wram } from './dsp4-rom.js'
import assert from 'node:assert/strict'
import { crc32 } from 'node:zlib'

export async function compareGear(rom, pads, root, reference, visit = () => {}) {
  const a = session('player-simd.wasm', rom, reference ? 'build/g112/probe' : root, 15)
  const b = session('player.wasm', rom, root, 15)
  const first = {},
    counts = {},
    ops = {},
    refOps = {},
    samples = [0, 0],
    callbacks = {}
  let sound = 0
  function frame(i, pix, audio, t) {
    const pcm = a.t.run(...pads[i - 1])
    assert.deepEqual(pcm, b.t.run(...pads[i - 1]))
    if (pcm.some((v) => v)) sound++
    const work = wram(a, 0, 131072)
    assert.ok(
      a.video().equals(b.video()) && work.equals(wram(b, 0, 131072)),
      'player mismatch ' + i,
    )
    const log = a.c.dsp4_trace
      ? Buffer.from(a.c.memory.buffer, a.c.dsp4_trace(), 262176)
      : Buffer.alloc(32)
    assert.equal(log.readUInt32LE(4), 0)
    const cmd = log.subarray(32, 32 + log.readUInt32LE())
    log.writeUInt32LE(0)
    visit(i, a, cmd)
    samples[0] += pcm.length / 2
    function count(data, hist) {
      for (let j = 0; j < data.length; j += 2)
        if (data[j] === 3) {
          const op = data[j + 1]
          hist[op] = (hist[op] ?? 0) + 1
        }
    }
    count(cmd, ops)
    if (!t) return
    const ref = t.subarray(32, -131072),
      mem = t.subarray(-131072),
      n = t.readUInt32LE(28)
    count(ref, refOps)
    samples[1] += audio.length / 2
    callbacks[n] = (callbacks[n] ?? 0) + 1
    const diff = {
      wram: !mem.equals(work),
      picture:
        n === 1 &&
        differences(
          picture(new Uint32Array(a.c.memory.buffer, a.c.framebuffer() + 8192, 256 * 224)),
          pix,
        ),
      cmd: !cmd.equals(ref),
      samples: pcm.length !== audio.length,
      pcm: crc32(pcm) !== crc32(audio),
    }
    for (const [field, v] of Object.entries(diff))
      if (v) {
        first[field] ??= i
        counts[field] = (counts[field] ?? 0) + 1
      }
  }
  if (reference) await replay(rom, pads, frame, 'gear')
  else for (let i = 1; i <= pads.length; i++) frame(i)
  return { first, counts, ops, refOps, samples, callbacks, sound }
}
