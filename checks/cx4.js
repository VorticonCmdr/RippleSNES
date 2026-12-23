import test from 'node:test'
import assert from 'node:assert/strict'
import { boardName } from '../web/loader.js'
import { cartridge } from './cartridge.js'
import { extended } from './boards.js'
import { concurrent, variant } from './gsu-compat-rom.js'
import { portRom, layouts } from './dsp1-rom.js'
import { storageRom } from './sa1-rom.js'
import { files, session, sameState } from './gsu-session.js'
import { control, probe, image, ports, program, report } from './cx4-rom.js'

for (const file of files) {
  test(file + ' CX4 detection, copier header and G52 rejection', () => {
    const old = session(file, cartridge(), control, 1)
    const p = session(file, cartridge(), probe, 1)
    for (const pal of [false, true]) {
      for (const split of [false, true]) {
        const raw = image(pal, split)
        for (const rom of [raw, Buffer.concat([Buffer.alloc(512), raw])]) {
          assert.equal(old.load(rom), 0)
          assert.equal(boardName(old.c.cartridge_board()), 'CX4')
          assert.equal(p.load(rom), 8)
          assert.equal(p.c.cartridge_model(), split ? 2 : 1)
          assert.equal(p.c.is_pal(), +pal)
          assert.equal(p.c.battery_size(), 0)
          assert.ok(p.c.run_frame(1, 0))
          assert.deepEqual([...new Uint8Array(p.c.memory.buffer, p.c.wram(), 2)], [1, 0])
        }
      }
    }
  })

  test(file + ' malformed, misplaced and ambiguous headers preserve active CX4', () => {
    const p = session(file, program(false, true).rom, probe, 8)
    p.t.run(0, 0)
    const before = p.save()
    for (const [offset, value] of [[-3, 1], [-1, 0], [0x15, 0x30], [0x16, 0xf5],
      [0x17, 10], [0x17, 12], [0x18, 1], [0x1a, 0], [0x1d, 0], [0x3d, 0]]) {
      const bad = image()
      bad[0x7fc0 + offset] = value
      assert.equal(p.load(bad), 0)
    }
    const tie = image()
    tie.copy(tie, 0x8000, 0, 0x8000)
    assert.equal(p.load(tie), 0)
    tie.fill(0, 0, 0x8000)
    assert.equal(p.load(tie), 0)
    assert.equal(p.load(image().subarray(0, 0x178000)), 0)
    assert.equal(p.load(Buffer.concat([image(), Buffer.alloc(513)])), 0)
    sameState(before, p.save())
  })

  test(file + ' host DMA, register and ROM mirrors across reset and power', () => {
    for (const pal of [false, true]) {
      for (const split of [false, true]) {
        const { rom, expected } = program(pal, split)
        const { c } = session(file, rom, probe, 8)
        for (const reset of [c.reset, c.power_on]) {
          reset()
          c.run_frame(0, 0)
          assert.deepEqual(report(c, 18), expected.slice(0, 18))
          c.run_frame(0, 0)
          assert.deepEqual(report(c, expected.length), expected)
        }
      }
    }
  })
}

for (const pal of [false, true]) {
  test((pal ? 'PAL' : 'NTSC') + ' CX4 cross-build restore, rewind and prediction', () => {
    const { rom, expected } = program(pal, true)
    const [a, b] = files.map((file) => session(file, rom, probe, 8))
    a.t.run(0, 0)
    const first = a.save()
    assert.equal(ports(first)[9], 0x33)
    b.restore(first)
    sameState(first, b.save())
    b.t.action('ahead', true)
    for (let i = 0; i < 3; ++i) {
      assert.deepEqual(a.t.run(i, 0), b.t.run(i, 0))
      sameState(a.save(), b.save())
    }
    assert.equal(ports(b.save())[9], 0x43)
    assert.deepEqual(report(b.c, expected.length), expected)
    a.t.action('rewind')
    sameState(first, a.save())
    const bad = { ...first, bytes: first.bytes.slice() }
    bad.bytes[26]++ // CX4 format
    assert.throws(() => a.restore(bad), /Incompatible/)
    sameState(first, a.save())
    for (const other of [image(!pal), image(pal, false)]) {
      const p = session(files[0], other, probe, 8)
      p.t.run(0, 0)
      const before = p.save()
      assert.throws(() => p.restore(first), /Incompatible/)
      sameState(before, p.save())
    }
  })
}

test('replacing CX4 with other boards preserves G52 output and state', () => {
  const cases = [
    [1, cartridge()], [2, cartridge(2, true)], [3, cartridge(3)], [4, extended()],
    [5, concurrent()], [5, variant(concurrent(true), { ram: 6 })],
    [5, variant(concurrent(false, 11), { ram: 7 })],
    ...layouts.map((layout) => [6, portRom(layout, false, true)]),
    [7, storageRom(false)], [7, storageRom(true, false)],
  ]
  const { rom: cx4, expected } = program(false, true)
  for (const file of files) {
    for (const [mapper, rom] of cases) {
      const a = session(file, rom, control, mapper)
      const b = session(file, cx4, probe, 8)
      b.c.run_frame(0, 0)
      assert.equal(b.load(rom), mapper)
      for (let i = 0; i < 35; ++i) {
        const n = a.c.run_frame(i, 0)
        assert.equal(n, b.c.run_frame(i, 0))
        const pcm = (c) => Buffer.from(c.memory.buffer, c.audio_buffer(), n * 4)
        assert.ok(pcm(a.c).equals(pcm(b.c)))
        assert.ok(a.video().equals(b.video()))
      }
      sameState(a.save(), b.save())
      assert.equal(b.load(cx4), 8)
      b.c.run_frame(0, 0)
      b.c.run_frame(0, 0)
      assert.deepEqual(report(b.c, expected.length), expected)
    }
  }
})
