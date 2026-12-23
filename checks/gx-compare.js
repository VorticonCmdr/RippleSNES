import { oracle } from './dsp3-ports.js'
import { session } from './gsu-session.js'
import { replay } from './flight-snes9x.js'
import { picture, differences } from './flight-metrics.js'
import { wram, battery } from './dsp3-rom.js'
import assert from 'node:assert/strict'
import { crc32 } from 'node:zlib'

export async function compareGX(rom, pads, root, reference, visit = () => {}) {
  const a = session('player-simd.wasm', rom, reference ? 'build/g122/probe' : root, 16)
  const b = session('player.wasm', rom, root, 16)
  const first = {},
    counts = {},
    ops = {},
    traffic = [],
    samples = [0, 0],
    callbacks = {}
  let sound = 0
  function frame(i, pix, audio, t) {
    const pcm = a.t.run(...pads[i - 1])
    assert.deepEqual(pcm, b.t.run(...pads[i - 1]))
    if (pcm.some((v) => v)) sound++
    const work = wram(a, 0, 131072)
    assert.ok(
      a.video().equals(b.video()) &&
        battery(a).equals(battery(b)) &&
        work.equals(wram(b, 0, 131072)),
      'player mismatch ' + i,
    )
    const log = a.c.dsp3_trace
      ? Buffer.from(a.c.memory.buffer, a.c.dsp3_trace(), 262176)
      : Buffer.alloc(32)
    assert.equal(log.readUInt32LE(4), 0)
    const cmd = log.subarray(32, 32 + log.readUInt32LE())
    log.writeUInt32LE(0)
    if (reference) traffic.push(Buffer.from(cmd))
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
    const ref = t.subarray(32, -139264),
      mem = t.subarray(-131072),
      n = t.readUInt32LE(28)
    // Command start is a probe annotation. Compare bus direction and bytes.
    for (const bytes of [ref, cmd])
      for (let j = 0; j < bytes.length; j += 2) if (bytes[j] === 3) bytes[j] = 1
    samples[1] += audio.length / 2
    callbacks[n] = (callbacks[n] ?? 0) + 1
    const diff = {
      battery: !battery(a).equals(t.subarray(-139264, -131072)),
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
  const limit = reference ? Math.min(pads.length, 6200) : 0
  if (reference) await replay(rom, pads.slice(0, limit), frame, 'gx')
  for (let i = limit + 1; i <= pads.length; i++) frame(i)
  const isolated = {}
  if (reference) {
    // The pinned implementation would parse $00/$01 operands as fresh
    // opcodes (including unsafe table indices). Omit those transactions.
    let supported = true
    for (const [i, b] of traffic.entries()) {
      let n = 0
      for (let j = 0; j < b.length; j += 2) {
        if (b[j] === 3) supported = b[j + 1] >= 2
        if (supported) {
          b[n++] = b[j]
          b[n++] = b[j + 1]
        }
      }
      traffic[i] = b.subarray(0, n)
    }
    const reads = oracle(Buffer.concat(traffic))
    let k = 0,
      op = 0
    for (const [f, b] of traffic.entries())
      for (let j = 0; j < b.length; j += 2) {
        if (b[j] === 3) op = b[j + 1]
        if (!(b[j] & 1) && b[j + 1] !== reads[k++]) {
          const diff = (isolated[op] ??= {
            frame: f + 1,
            count: 0,
            tag: b[j],
            actual: b[j + 1],
            expected: reads[k - 1],
          })
          diff.count++
        }
      }
    assert.equal(k, reads.length)
  }
  return { first, counts, ops, isolated, samples, callbacks, sound, limit }
}
