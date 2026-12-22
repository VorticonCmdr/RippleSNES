import test from 'node:test'
import assert from 'node:assert/strict'
import { boardName } from '../web/loader.js'
import { cartridge } from './cartridge.js'
import { concurrent, variant } from './gsu-compat-rom.js'
import { portRom, layouts } from './dsp1-rom.js'
import { files, session, sameState } from './gsu-session.js'
import { probe, control, handoff, image } from './sa1-rom.js'

// Host-only 65C816 program. Leave live bank registers and half a reset
// vector at the first VBlank so that restoration exercises the decoder.
function program(pal = false, backed = true) {
  const rom = image(pal, 12, 4, backed ? 0x35 : 0x34)
  for (let i = 0; i < 4; ++i) rom[0x1234 + i * 0x100000] = 0x50 + i
  const code = [0x78]
  const addr = (a) => [a & 255, (a >> 8) & 255, a >> 16]
  const write = (a, v) => code.push(0xa9, v, 0x8f, ...addr(a))
  const read = (a, i) => code.push(0xaf, ...addr(a), 0x85, i)
  function dma(a, i, reverse = false) {
    write(0x2181, i)
    write(0x2182, 0)
    write(0x2183, 0)
    const fields = [reverse ? 0x80 : 0, 0x80, ...addr(a), 1, 0]
    fields.forEach((v, j) => write(0x4300 + j, v))
    write(0x420b, 1)
  }
  read(0x809234, 0) // slot E initially selects ROM page 2
  write(0x802222, 1)
  read(0x809234, 1)
  dma(0xe01234, 2)
  write(0x2222, 0x83)
  read(0x809234, 3)
  write(0x803000, 99) // protected
  read(0x3000, 4)
  write(0x2229, 1)
  write(0x20, 0x66)
  dma(0xbf3000, 0x20, true)
  dma(0x303000, 5)
  write(0x2224, 1)
  write(0x806000, 0xaa) // protected
  read(0x402000, 6)
  write(0x2226, 0x80)
  write(0x21, 0x77)
  dma(0x806000, 0x21, true)
  dma(0x402000, 7)
  write(0xbf2200, 0x23)
  write(0x2201, 0xff)
  write(0x2203, 0x34)
  write(0x802205, 0x89)
  write(0x802208, 0x56)
  write(0x2209, 0xff) // second CPU owns this register
  read(0x2300, 8)
  code.push(0xad, 0x12, 0x42, 0x10, 0xfb) // wait for VBlank
  read(0x809234, 9)
  read(0x3000, 10)
  read(0x6000, 11)
  write(0x802204, 0x90)
  write(0x3f2200, 3)
  write(0x2203, 0x78) // editing the vector must not change the captured PC
  code.push(0xdb)
  rom.set(code)
  rom[0x1034] = 0xdb // STP after release in timed probes
  return rom
}

const ram = (c, size) => [...new Uint8Array(c.memory.buffer, c.wram(), size)]
const expected = [0x52, 0x52, 0x51, 0x53, 0, 0x66, 0, 0x77, 0]

for (const file of files) {
  test(file + ' SA-1 selection is confined to the probe', () => {
    const old = session(file, cartridge(), control, 1)
    const p = session(file, cartridge(), probe, 1)
    for (const pal of [true, false]) {
      for (const type of [0x34, 0x35]) {
        for (let exp = 3; exp <= 8; ++exp) {
          const raw = image(pal, 10 + exp % 3, exp, type)
          const rom = exp % 2 ? Buffer.concat([Buffer.alloc(512), raw]) : raw
          assert.equal(old.load(rom), 0)
          assert.equal(boardName(old.c.cartridge_board()), 'SA-1')
          assert.equal(p.load(rom), 7)
          assert.equal(p.c.cartridge_model(), 1)
          assert.equal(p.c.is_pal(), +pal)
          assert.equal(p.c.battery_size(), type === 0x35 ? 1024 << exp : 0)
          assert.ok(p.c.run_frame(1, 0))
          assert.deepEqual(ram(p.c, 2), [1, 0])
        }
      }
    }
  })

  test(file + ' rejected and ambiguous headers preserve a live device', () => {
    const p = session(file, program(), probe, 7)
    p.t.run(0, 0)
    const before = p.save()
    for (const [offset, v] of [[0x15, 0x33], [0x16, 0x36], [0x17, 9], [0x17, 11],
      [0x17, 255], [0x18, 0], [0x18, 2], [0x18, 9], [0x18, 255], [0x1d, 0], [0x3d, 0]]) {
      const rom = image()
      rom[0x7fc0 + offset] = v
      assert.equal(p.load(rom), 0)
    }
    const tie = image()
    tie.copy(tie, 0x8000, 0, 0x8000)
    assert.equal(p.load(tie), 0)
    tie.fill(0, 0, 0x8000)
    assert.equal(p.load(tie), 0)
    assert.equal(p.load(image().subarray(0, 0xf8000)), 0)
    assert.equal(p.load(Buffer.concat([image(), Buffer.alloc(513)])), 0)
    sameState(before, p.save())
  })

  test(file + ' CPU and DMA share ROM, I-RAM and BW-RAM, with separate battery policy', () => {
    for (const backed of [true, false]) {
      const p = session(file, program(false, backed), probe, 7)
      const { c, t } = p
      t.run(0, 0)
      assert.deepEqual(ram(c, 9), expected)
      assert.equal(c.battery_size(), backed ? 16384 : 0)
      c.reset()
      c.run_frame(0, 0)
      assert.deepEqual(ram(c, 9), expected.with(6, 0x77))
      c.power_on()
      c.run_frame(0, 0)
      assert.deepEqual(ram(c, 9), expected)
      if (backed) {
        const bytes = new Uint8Array(16384).fill(0x31)
        t.action('battery', bytes)
        t.run(0, 0)
        assert.deepEqual(ram(c, 9), expected.with(6, 0x31))
        const dirty = t.changed()
        assert.equal(dirty[8192], 0x77)
        assert.equal(dirty.at(-1), 0x31)
        assert.throws(() => t.action('battery', bytes.slice(1)), /size/)
      }
    }
  })
}

for (const pal of [false, true]) {
  test((pal ? 'PAL' : 'NTSC') + ' restore, prediction and rewind across reset release', () => {
    const rom = program(pal)
    const [a, b] = files.map((file) => session(file, rom, probe, 7))
    a.t.run(0, 0)
    const first = a.save()
    assert.deepEqual(handoff(first), {
      vectors: [0x34, 0, 0x89, 0, 0, 0x56], sie: 0xa0, ccnt: 0x23, entry: 0, released: 0,
    })
    b.restore(first)
    sameState(first, b.save())
    b.t.action('ahead', true)
    for (let i = 0; i < 3; ++i) {
      assert.deepEqual(a.t.run(i, 0), b.t.run(i, 0))
      sameState(a.save(), b.save())
    }
    assert.deepEqual(ram(b.c, 12), [...expected, 0x53, 0x66, 0x77])
    assert.deepEqual(handoff(b.save()), {
      vectors: [0x78, 0x90, 0x89, 0, 0, 0x56], sie: 0xa0, ccnt: 3, entry: 0x9034, released: 1,
    })
    a.t.action('rewind')
    sameState(first, a.save())
    const bad = { ...first, bytes: first.bytes.slice() }
    bad.bytes[25]++ // device format
    assert.throws(() => a.restore(bad), /Incompatible/)
    sameState(first, a.save())
    for (const other of [program(!pal), program(pal, false)]) {
      const p = session(files[0], other, probe, 7)
      p.t.run(0, 0)
      const before = p.save()
      assert.throws(() => p.restore(first), /Incompatible/)
      sameState(before, p.save())
    }
  })
}

test('replacing SA-1 with existing boards matches G42', () => {
  const cases = [
    [1, cartridge()], [2, cartridge(2, true)],
    [5, concurrent()], [5, variant(concurrent(true), { ram: 6 })],
    [5, variant(concurrent(false, 11), { ram: 7 })],
    ...layouts.map((layout) => [6, portRom(layout, false, true)]),
  ]
  for (const file of files) {
    for (const [mapper, rom] of cases) {
      const a = session(file, rom, control, mapper)
      const b = session(file, program(), probe, 7)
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
      assert.equal(b.load(program()), 7)
      b.c.run_frame(0, 0)
      assert.deepEqual(ram(b.c, 9), expected)
    }
  }
})
