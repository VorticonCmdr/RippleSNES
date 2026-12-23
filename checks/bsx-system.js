import test from 'node:test'
import assert from 'node:assert/strict'
import { files, sameState } from './gsu-session.js'
import { scene } from './bsx-scene.js'
import { start, wram, bios, size } from './bsx-rom.js'

test('BS-X pack launch and input in scalar and SIMD', () => {
  const media = scene()
  const [a, b] = files.map((file) => start(file, media))
  let bright
  for (let i = 0; i < 12; i++) {
    const pad = +(i >= 3 && i < 7)
    assert.deepEqual(a.t.run(pad, 0), b.t.run(pad, 0))
    assert.ok(a.video().equals(b.video()))
    sameState(a.save(), b.save())
    for (const p of [a, b]) {
      assert.deepEqual([...wram(p, 32, 7)], [0, 255, 128, 0, 61, 128, 54])
      assert.equal(new Uint8Array(p.c.memory.buffer, p.c.battery_buffer(), 1)[0], 90)
      assert.equal(wram(p, 0, 1)[0], pad)
    }
    if (i === 1) bright = Buffer.from(a.video())
    if (i === 5) assert.ok(!a.video().equals(bright))
    if (i === 10) assert.ok(a.video().equals(bright))
  }
  assert.equal(media.pack[0xf1234], 255)
})
test('absent and erased packs, write gating and receiver modes', () => {
  const rom = bios(({ read, write }) => {
    read(0xc00000, 0)
    write(0xc00000, 0x90)
    read(0xc00000, 1)
    write(0x0c5000, 128)
    write(0x0e5000, 128)
    write(0xc00000, 0x90)
    read(0xc00000, 2)
    write(0x218b, 1)
    write(0x218c, 1)
    read(0x218a, 3)
  })
  for (const file of files)
    for (const receiver of [0, 1, 2])
      for (const inserted of [false, true]) {
        const p = start(file, { rom, receiver, pack: inserted ? Buffer.alloc(size, 255) : null })
        p.c.run_frame(0, 0)
        assert.deepEqual(
          [...wram(p, 0, 4)],
          [...(inserted ? [255, 255, 176] : [192, 192, 192]), [0, 0, 1][receiver]],
        )
      }
})
