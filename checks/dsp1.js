import test from 'node:test'
import assert from 'node:assert/strict'
import { cartridge } from './cartridge.js'
import { concurrent, variant } from './gsu-compat-rom.js'
import { files, session, sameState } from './gsu-session.js'
import { boardName } from '../web/loader.js'

const integration = process.env.RIPPLE_DSP1_INTEGRATION === '1'
const projection = integration || process.env.RIPPLE_DSP1_PROJECTION === '1'
const transforms = projection || process.env.RIPPLE_DSP1_TRANSFORMS === '1'
const math = transforms || process.env.RIPPLE_DSP1_MATH === '1'
const protocol = math || process.env.RIPPLE_DSP1_PROTOCOL === '1'
const version = integration ? 40 : projection ? 39 : transforms ? 38 : math ? 37 : protocol ? 36 : 35
const root = 'build/g' + version
const probe = root + '/probe',
  control = root + '/g34'
const small = { mode: 0x20, model: 1, size: 10, ram: 0, data: 0x308000, status: 0x30c000 }
const large = { mode: 0x30, model: 2, size: 11, ram: 3, data: 0x600000, status: 0x604000 }
const hi = { mode: 0x31, model: 3, size: 9, ram: 1, data: 0x006000, status: 0x007000 }
const layouts = [small, large, hi, { ...hi, mode: 0x21, ram: 0, size: 12 }]

function image({ mode, model, size, ram }, pal = false) {
  const high = model === 3
  const rom = cartridge(high ? 2 : 1, pal, 0, 1024 << size)
  const h = high ? 0xffc0 : 0x7fc0
  rom.fill(0x20, h, h + 21)
  rom.set([mode, ram ? 5 : 3, size, ram], h + 0x15)
  return rom
}

// Execute from bank zero. DMA transfers use the WRAM port as their B bus.
function program(layout, pal, split = false) {
  const rom = image(layout, pal)
  const code = [0x78]
  const addr = (a) => [a & 255, (a >> 8) & 255, a >> 16]
  const write = (a, v) => code.push(0xa9, v, 0x8f, ...addr(a))
  const read = (a, slot) => code.push(0xaf, ...addr(a), 0x85, slot)
  function dma(address, slot, reverse = false, count = 1) {
    write(0x2181, slot)
    write(0x2182, 0)
    write(0x2183, 0)
    const fields = [reverse ? 0x80 : 0, 0x80, ...addr(address), count, 0]
    fields.forEach((v, i) => write(0x4300 + i, v))
    write(0x420b, 1)
  }
  const { data, status } = layout
  write(status, 0x81)
  write(data, 0x80)
  read(status, 0)
  read(data, 1)
  dma(status | 0x800000, 2)
  if (protocol) {
    // Feed the two halves of $4080 by reverse DMA. Transfer $c000 by
    // CPU writes, then read the result in one two-byte DMA operation.
    write(0x20, 0x80)
    write(0x21, 0x40)
    // A second DMA byte eight clocks after the command is too early.
    write(0x24, 0)
    write(0x25, 0x77)
    dma(data, 0x24, true, 2)
    read(status, 3)
    dma(data | 0x800000, 0x20, true, 2)
    write(data, 0)
    read(status, 4)
    if (split) {
      // Wait for entry to VBlank. The console yields with an input half-word.
      code.push(0xad, 0x12, 0x42, 0x10, 0xfb)
    }
    write(data + 1, 0xc0)
    dma(data, 5, false, 2)
    read(status, 9)
    // An alias, a repeated command and a low byte equal to the idle value.
    write(data, 0x27)
    write(data, 0x80)
    write(data, 0)
    read(data, 10)
    read(status, 11)
    read(data, 12)
    write(data, 0x20)
    write(data, 0)
    write(data, 0x80)
    write(data, 0)
    write(data, 0x80)
    read(data, 13)
    read(data, 14)
  } else {
    write(0x20, 0x02)
    dma(data | 0x800000, 0x20, true)
    read(status, 3)
    write(data, 0x28)
    read(data, 4)
    dma(status, 5)
    dma(data, 6)
  }
  if (layout.ram) {
    const ram = layout.model === 2 ? 0x700000 : 0x206000
    read(ram, 7)
    write(0x21, 0x5a)
    dma(ram, 0x21, true)
    dma(ram | 0x800000, 8)
  }
  code.push(0xdb)
  rom.set(code, layout.model === 3 ? 0x8000 : 0)
  return rom
}

for (const file of files) {
  test(file + ' DSP-1 selection is confined to the probe', () => {
    const old = session(file, cartridge(), control, 1)
    const p = session(file, cartridge(), probe, 1)
    for (const layout of layouts)
      for (const pal of [true, false]) {
        const raw = image(layout, pal)
        for (const rom of [raw, Buffer.concat([Buffer.alloc(512), raw])]) {
          assert.equal(old.load(rom), 0)
          assert.equal(boardName(old.c.cartridge_board()), 'DSP-1')
          assert.equal(p.load(rom), 6)
          assert.equal(p.c.cartridge_model(), layout.model)
          assert.equal(p.c.is_pal(), +pal)
          assert.equal(p.c.battery_size(), layout.ram ? 1024 << layout.ram : 0)
          assert.ok(p.c.run_frame(1, 0))
          assert.deepEqual([...new Uint8Array(p.c.memory.buffer, p.c.wram(), 2)], [1, 0])
        }
      }
  })

  test(file + ' unsupported DSP families and broken headers leave pending work intact', () => {
    const p = session(file, program(hi, false, protocol), probe, 6)
    p.t.run(0, 0)
    const before = p.save()
    for (const [layout, offset, value, expected] of [
      [small, 0x16, 5, 'DSP-2'],
      [large, 0x1a, 0xb2, 'DSP-3'],
      [small, 0x15, 0x30, 'DSP-4'],
      [large, 0x15, 0x20, 'DSP-2'],
      [large, 0x18, 1],
      [hi, 0x18, 0],
      [hi, 0x18, 3],
      [hi, 0x15, 0x20],
      [hi, 0x16, 4],
      [small, 0x15, 0x21],
      [small, 0x18, 1],
      [hi, 0x17, 10],
      [hi, 0x17, 255],
      [hi, 0x1d, 0],
      [hi, 0x3d, 0],
    ]) {
      const rom = image(layout)
      rom[(layout.model === 3 ? 0xffc0 : 0x7fc0) + offset] = value
      assert.equal(p.load(rom), 0)
      if (expected) assert.equal(boardName(p.c.cartridge_board()), expected)
    }
    const tie = image(small)
    tie.copy(tie, 0x8000, 0, 0x8000)
    tie[0xffd5] = 0x21
    assert.equal(p.load(tie), 0)
    assert.equal(p.load(image(hi).subarray(0, 0x78000)), 0)
    assert.equal(p.load(Buffer.concat([image(hi), Buffer.alloc(8192)])), 0)
    sameState(before, p.save())
  })

  test(file + ' CPU and DMA share the latch, mirrored RAM and reset behavior', () => {
    for (const layout of layouts) {
      const p = session(file, program(layout), probe, 6)
      const ram = () => [...new Uint8Array(p.c.memory.buffer, p.c.wram(), 9)]
      const expected = [
        0x84,
        0x80,
        0x84,
        ...(protocol ? [0x80, 0x90, 0xc0, 0xdf] : [4, 2, 4, 2]),
        0,
        layout.ram ? 0x5a : 0,
      ]
      p.t.run(0, 0)
      assert.deepEqual(ram(), expected)
      if (protocol)
        assert.deepEqual(
          [...new Uint8Array(p.c.memory.buffer, p.c.wram() + 9, 6)],
          [0x84, 1, 0x90, 1, 1, 0x80],
        )
      p.c.reset()
      p.c.run_frame(0, 0)
      assert.deepEqual(ram(), expected.with(7, expected[8]))
      p.c.power_on()
      p.c.run_frame(0, 0)
      assert.deepEqual(ram(), expected)
      if (layout.ram) {
        const battery = new Uint8Array(1024 << layout.ram)
        battery[0] = 0x23
        battery[battery.length - 1] = 0x75
        p.t.action('battery', battery)
        p.t.run(0, 0)
        assert.deepEqual(ram(), expected.with(7, 0x23))
        const dirty = p.t.changed()
        assert.equal(dirty[0], 0x5a)
        assert.equal(dirty.at(-1), 0x75)
        assert.throws(() => p.t.action('battery', battery.slice(1)), /size/)
      }
    }
  })
}

for (const pal of [false, true])
  test((pal ? 'PAL' : 'NTSC') + ' latch restore, prediction and rewind', () => {
    const rom = program(hi, pal, protocol)
    const [a, b] = files.map((file) => session(file, rom, probe, 6))
    a.t.run(0, 0)
    const first = a.save()
    if (protocol) {
      const end = Buffer.from(first.bytes).readUInt32LE(8)
      assert.equal(first.bytes[end - 1], 1, 'high byte pending')
    }
    b.restore(first)
    sameState(first, b.save())
    b.t.action('ahead', true)
    for (let i = 0; i < 3; i++) {
      assert.deepEqual(a.t.run(i, 0), b.t.run(i, 0))
      sameState(a.save(), b.save())
    }
    if (protocol)
      assert.deepEqual([...new Uint8Array(a.c.memory.buffer, a.c.wram() + 5, 2)], [0xc0, 0xdf])
    a.t.action('rewind')
    sameState(first, a.save())
    const incompatible = session(files[0], program(hi, !pal), probe, 6)
    incompatible.t.run(0, 0)
    const original = incompatible.save()
    assert.throws(() => incompatible.restore(first), /Incompatible/)
    sameState(original, incompatible.save())
    const bad = { ...first, bytes: first.bytes.slice() }
    bad.bytes[25]++ // device format version
    assert.throws(() => a.restore(bad), /Incompatible/)
    sameState(first, a.save())
  })

test('switching from DSP-1 to every Super FX family and ordinary ROMs matches G34', () => {
  const cases = [
    [5, concurrent()],
    [5, variant(concurrent(true), { ram: 6 })],
    [5, variant(concurrent(false, 11), { ram: 7 })],
    [1, cartridge()],
    [2, cartridge(2, true)],
  ]
  for (const file of files)
    for (const [mapper, rom] of cases) {
      const a = session(file, rom, control, mapper)
      const b = session(file, program(hi), probe, 6)
      b.c.run_frame(0, 0)
      assert.equal(b.load(rom), mapper)
      for (let i = 0; i < 35; i++) {
        const samples = a.c.run_frame(i, 0)
        assert.equal(samples, b.c.run_frame(i, 0))
        const sound = (c) => Buffer.from(c.memory.buffer, c.audio_buffer(), samples * 4)
        assert.ok(sound(a.c).equals(sound(b.c)))
        assert.ok(a.video().equals(b.video()))
      }
      sameState(a.save(), b.save())
      assert.equal(b.load(program(hi)), 6)
      b.c.run_frame(0, 0)
      assert.equal(new Uint8Array(b.c.memory.buffer, b.c.wram(), 8)[7], 0)
    }
})

// A generated CPU program polls RQM for each word. Cross VBlank while
// reading the reciprocal or a raster coefficient, then resume the sequence.
if (math) {
  const commands = [
    [0x10, [12345, -2], [21744, 4]],
    [0x30, [0, 0], [32767, 47]],
    [0x04, [-32768, 16384], [0, -16384]],
    [0x24, [113, -32768], [-354, -32767]],
    [0x0c, [4660, 10000, -20000], [377, -22358]],
    [0x2c, [8192, 32767, 32767], [-19198, 0]],
    [0x18, [0, 0, 0, 1], [-1]],
    [0x38, [0, 0, 0, 1], [0]],
    [0x28, [4096, 16384, 0], [16887]],
    [0x28, [300, 400, 0], [499]],
  ]
  if (transforms) {
    // All three banks must survive the reciprocal save, rewind and other
    // fixed-point commands. The $35 write replaces A through an alias.
    const v = [12000, -7000, 3100]
    commands.unshift(
      [0x01, [32767, 0, 0, 0], []],
      [0x11, [32767, 16384, 0, 0], []],
      [0x21, [-26000, 3900, -7100, 10100], []],
    )
    commands.push(
      [0x0d, v, [5998, -3500, 1549]],
      [0x1d, v, [3499, 5998, 1549]],
      [0x2d, v, [-3461, 4090, -1788]],
      [0x03, v, [5998, -3500, 1549]],
      [0x13, v, [-3500, -5999, 1549]],
      [0x23, v, [-4991, 2559, 675]],
      [0x0b, v, [5998]],
      [0x1b, v, [3499]],
      [0x2b, v, [-3460]],
      [0x35, [0, 0, 0, 0], []],
      [0x3d, v, [0, 0, 0]],
      [0x19, v, [3499, 5998, 1549]],
      [0x29, v, [-3461, 4090, -1788]],
      [0x1c, [1000, 2000, 3000, ...v], [10482, -6314, 7283]],
      [0x3c, [123, 4567, -8901, 32767, 32767, -32768], [-15442, 4625, -26587]],
      [0x14, [1000, 2000, 3000, ...v], [14743, -1310, 4251]],
      [0x34, [0, 16384, 0, ...v], [32767, 9384, -29667]],
    )
  }
  if (projection) {
    commands.push(
      [0x02, [100, -200, 512, 256, 256, 4000, 10000], [0, -180, 371, -875]],
      [0x36, [123, -99, 20], [32, 246, 139]],
      [0x0a, [-20], [1202, -845, 485, 2094, 1193, -839, 481]],
      [0x0a, [32767], [5, -4, 2, 9, -7, 4, -3]],
      [0x1e, [24, 37], [363, -687]],
      [0x29, [12000, -7000, 3100], [-3461, 4090, -1788]],
    )
  }
  const bytes = (word) => [word & 255, (word >> 8) & 255]
  const results = commands.flatMap(([, , outputs]) => outputs.flatMap(bytes))
  function arithmetic(layout, pal) {
    const rom = image(layout, pal)
    const code = [0x78]
    const addr = (a) => [...bytes(a), a >> 16]
    const ready = () => code.push(0xaf, ...addr(layout.status), 0x10, 0xfa)
    const write = (value) => code.push(0xa9, value, 0x8f, ...addr(layout.data))
    let slot = 0
    for (const [command, inputs, outputs] of commands) {
      ready()
      write(command)
      for (const input of inputs) {
        ready()
        bytes(input).forEach(write)
      }
      for (let i = 0; i < outputs.length; ++i) {
        ready()
        for (let j = 0; j < 2; ++j) {
          code.push(0xaf, ...addr(layout.data), 0x85, slot++)
          const split = projection ? command === 10 && inputs[0] === -20 && i === 3 && !j : slot === 1
          if (split) code.push(0xad, 0x12, 0x42, 0x10, 0xfb)
        }
      }
      if (integration && command === 10 && inputs[0] === 32767) {
        // Discard D without terminating, then synchronize on a whole row.
        ready()
        write(0x80)
        write(0x80)
        for (let word = 0; word < 4; ++word) {
          ready()
          write(0x80)
          write(0x80)
        }
      } else if (command === 10) {
        ready()
        write(0)
        write(0x80)
      }
    }
    ready()
    code.push(0x85, slot, 0xdb)
    rom.set(code, layout.model === 3 ? 0x8000 : 0)
    return rom
  }

  for (const pal of [false, true])
    test((pal ? 'PAL' : 'NTSC') + ' fixed-point commands and partial result restore', () => {
      for (const layout of layouts) {
        const rom = arithmetic(layout, pal)
        const [a, b] = files.map((file) => session(file, rom, probe, 6))
        a.t.run(0, 0)
        const half = a.save()
        const end = Buffer.from(half.bytes).readUInt32LE(8)
        assert.deepEqual([...half.bytes.slice(end - 4, end)], projection ? [10, 5, 3, 1] : [0x10, 5, 0, 1])
        assert.equal(half.bytes[25], version - 34)
        const old = { ...half, bytes: half.bytes.slice() }
        old.bytes[25]--
        assert.throws(() => b.restore(old), /Incompatible/)
        b.restore(half)
        for (const { c, t } of [a, b]) {
          t.run(0, 0)
          const data = new Uint8Array(c.memory.buffer, c.wram(), results.length + 1)
          assert.deepEqual([...data], [...results, 0x84])
        }
        sameState(a.save(), b.save())
        a.t.action('rewind')
        sameState(half, a.save())
      }
    })
}
