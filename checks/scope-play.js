import { gallery, shots } from './scope-scene.js'
import { files, session, sameState } from './gsu-session.js'
import { probe, wram } from './obc1-rom.js'
import { differences, picture } from './flight-metrics.js'
import { replay } from './flight-snes9x.js'
import test from 'node:test'
import assert from 'node:assert/strict'
for (const pal of [false, true])
  test('Moving Scope target PAL=' + pal, async () => {
    const rom = gallery(pal)
    const [p, q] = files.map((f) => session(f, rom, probe, 13))
    const frames = []
    for (const [pad, gun] of shots()) {
      const pcm = p.t.run(pad, gun)
      assert.deepEqual(pcm, q.t.run(pad, gun))
      assert.ok(p.video().equals(q.video()))
      const c = p.c
      const pixels = picture(new Uint32Array(c.memory.buffer, c.framebuffer() + 8192, 256 * 224))
      const ram = Buffer.from(wram(p, 16, 560))
      frames.push({ pixels, ram, pcm: pcm.slice() })
    }
    sameState(p.save(), q.save())
    const row = (f) => [...frames[f - 1].ram.subarray(0, 8)]
    assert.deepEqual(row(6), [0, 0, 0, 0, 1, 37, 0, 0])
    assert.deepEqual(row(7), [64, 83, 45, 128, 0, 38, 0, 1])
    assert.equal(frames[6].pixels[42 * 256 + 38], 31)
    assert.equal(row(10)[7], 1)
    assert.equal(row(17)[6], 1)
    assert.equal(row(17)[5], row(15)[5])
    assert.equal(row(22)[0], 0)
    assert.equal(row(22)[3], 130)
    assert.equal(row(28)[7], 4)
    assert.ok(frames.every((a) => !a.pcm.some(Boolean)))
    if (!pal && process.env.OBC1_REFERENCE) {
      // Both frontends return at VBlank. Snes9x preloads the gun latch
      // for the next poll. Queue its input at the poll boundary, one call
      // after RippleSNES has scanned that field. P1 is sampled at the poll.
      const inputs = Uint16Array.from(
        shots().flatMap(([pad], i) => {
          const gun = shots()[Math.max(0, i - 1)][1]
          return [pad, gun & 65535, gun >>> 16]
        }),
      )
      await replay(
        rom,
        inputs,
        (f, pixels, pcm, ref) => {
          const a = frames[f - 1]
          assert.equal(differences(a.pixels, pixels), 0, 'picture ' + f)
          assert.ok(!pcm.some(Boolean))
          assert.ok(a.ram.subarray(16).equals(ref.subarray(16)), 'OAM ' + f)
          // Pin the full divergence set. Snes9x retains idle flags and latches
          // the last turbo position on release.
          const expected = Buffer.from(a.ram)
          if (f === 21) expected[3] = 0
          if (f === 23 || f === 24) expected[3] = 2
          if (f >= 30) expected[3] = 32
          if (f === 29) expected[0] = 64
          assert.ok(expected.equals(ref), 'WRAM ' + f)
        },
        'scope',
      )
    }
  })
