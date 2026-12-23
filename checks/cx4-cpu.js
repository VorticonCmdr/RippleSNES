import test from 'node:test'
import assert from 'node:assert/strict'
import { files, session, sameState } from './gsu-session.js'
import { probe, image } from './cx4-rom.js'

function cpu({ bytes }) {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length)
  const end = b.readUInt32LE(8), ram = end - 3171, r = ram - 71
  return {
    a: b.readUInt32LE(r), hi: b.readUInt32LE(r + 4), lo: b.readUInt32LE(r + 8),
    pb: b.readUInt16LE(r + 64), pc: b[r + 68], flags: b[r + 69], running: b[r + 70],
    output: b.readUIntLE(ram, 3), r1: b.readUIntLE(end - 45, 3),
  }
}

for (const pal of [false, true]) {
  test((pal ? 'PAL' : 'NTSC') + ' isolated CX4 loop, far call, RAM output, STOP and reset', () => {
    const rom = image(pal, !pal)
    rom.set([0x78, 0xa9,2,0x8d,0x4d,0x7f, 0xa9,0x10,0x8d,0x4f,0x7f, 0x80,0xfe])
    const [a, b] = files.map(file => session(file, rom, probe, 8))
    assert.equal(a.c.step_cx4(0x6412), 0)
    a.t.run(0, 0)
    // A = -3. Multiply by 7 in page 3 and write the low bytes to shared RAM.
    for (const word of [0x64fd, 0x5900, 0x6703, 0x2a40, 0x9c07]) {
      assert.equal(a.c.step_cx4(word), word === 0x2a40 ? 3 : 1)
    }
    const mid = a.save()
    assert.deepEqual(cpu(mid), {
      a: 0xfffffd, hi: 0xffffff, lo: 0xffffeb, pb: 3, pc: 0x41,
      flags: 8, running: 1, output: 0, r1: 0,
    })
    b.restore(mid)
    sameState(mid, b.save())
    for (const p of [a, b]) {
      const code = new Map([
        [0x341, 0x6002], [0x342, 0xe00c], [0x343, 0x3c00],
        [0x214, 0xec00], [0x215, 0xed01], [0x216, 0xee02], [0x217, 0x6403],
        [0x218, 0x9401], [0x219, 0x2601], [0x21a, 0x0818], [0x21b, 0x600c],
        [0x21c, 0xe071], [0x21d, 0xfc00],
      ])
      for (let steps = 0; ; ++steps) {
        const { pb, pc, running } = cpu(p.save())
        if (!running) break
        assert.ok(steps < 24)
        const op = code.get(pb * 256 + pc)
        assert.ok(op)
        assert.ok(p.c.step_cx4(op))
      }
      assert.equal(p.c.step_cx4(0xf800), 0)
      assert.deepEqual(cpu(p.save()), {
        a: 0xffffeb, hi: 0xffffff, lo: 0xffffeb, pb: 2, pc: 0x1e,
        flags: 6, running: 0, output: 0xffffeb, r1: 0xffffeb,
      })
    }
    sameState(a.save(), b.save())
    a.c.reset()
    assert.equal(a.c.step_cx4(0x6401), 0)
    assert.equal(cpu(a.save()).output, 0)
  })
}
