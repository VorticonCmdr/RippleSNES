import { session, files, sameState } from './gsu-session.js'
import { referencePorts, replay } from './flight-snes9x.js'
import { picture, differences } from './flight-metrics.js'
import { objects } from './obc1-scene.js'
import { wram, probe } from './obc1-rom.js'
import assert from 'node:assert/strict'
import test from 'node:test'
for (const pal of [false, true])
  test('OBC-1 OAM DMA PAL=' + pal, async () => {
    const rom = objects(pal),
      pair = files.map((f) => session(f, rom, probe, 13))
    const [p, q] = pair
    const pictures = []
    for (let i = 0; i < 6; i++) {
      assert.deepEqual(p.t.run(0, 0), q.t.run(0, 0))
      assert.ok(p.video().equals(q.video()))
      const c = p.c
      pictures.push(picture(new Uint32Array(c.memory.buffer, c.framebuffer() + 8192, 256 * 224)))
    }
    sameState(p.save(), q.save())
    const report = wram(p, 16, 1097)
    const ram = Buffer.from(p.c.memory.buffer, p.c.battery_buffer(), 8192)
    for (const [i, base] of [0x1c00, 0x1800].entries()) {
      const bytes = ram.subarray(base, base + 544)
      assert.deepEqual(
        [...bytes.subarray(0, 12)],
        [32 + i * 64, 40, 0, 48, 36 + i * 64, 40, 2, 48, 252, 72, 2, 48],
      )
      assert.equal(bytes[512], 24)
      assert.ok(bytes.equals(report.subarray(i * 544, (i + 1) * 544)), 'OAM ' + i)
    }
    assert.deepEqual([...report.subarray(1088)], [0, 252, 72, 2, 48, 24, 1, 2, 0])
    const last = pictures.at(-1)
    assert.equal(last[42 * 256 + 101], 0xf800)
    assert.equal(last[54 * 256 + 115], 31)
    assert.equal(last[74 * 256 + 3], 31)
    assert.equal(last[74 * 256 + 4], 0)
    assert.ok(pictures.some((v) => v[42 * 256 + 37] === 0xf800))
    if (process.env.OBC1_REFERENCE) {
      const ref = referencePorts(rom, pal, true)
      assert.ok(ref.subarray(0, 1088).equals(report.subarray(0, 1088)))
      if (!pal)
        await replay(rom, new Uint16Array(6), (f, pixels) => {
          if (f >= 5) assert.equal(differences(last, pixels), 0)
        })
    }
  })
