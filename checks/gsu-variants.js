import test from 'node:test'
import assert from 'node:assert/strict'
import { files, session, sameState, device } from './gsu-session.js'
import { concurrent, variant } from './gsu-compat-rom.js'
import { boardRom, pixelProgram } from './gsu-rom.js'

const layouts = [
  { name: '1CA0N5S', model: 1, size: 9, ram: 5 },
  { name: '1CA0N6S', model: 1, size: 10, ram: 6 },
  { name: '1CA6B', model: 1, size: 10, ram: 6, battery: true },
  { name: '1CB0N7S 64K', model: 2, size: 11, ram: 6 },
  { name: '1CB0N7S 128K', model: 2, size: 11, ram: 7 },
  { name: '1CB5B', model: 2, size: 11, ram: 5, battery: true },
  { name: '1CB7B 64K', model: 2, size: 10, ram: 6, battery: true, special: true },
  { name: '1CB7B 128K', model: 2, size: 11, ram: 7, battery: true, special: true },
]

for (const layout of layouts) {
  for (const pal of [false, true]) {
    const { name, size, ram, model, battery } = layout
    test(name + (pal ? ' PAL' : ' NTSC') + ' persistence, prediction and rewind', () => {
      const rom = variant(concurrent(pal, size), layout)
      const a = session(files[+pal], rom)
      const b = session(files[+!pal], Buffer.concat([Buffer.alloc(512), rom]))
      const bytes = 1024 << ram
      for (const { c } of [a, b]) {
        assert.equal(c.cartridge_model(), model)
        assert.equal(c.is_pal(), +pal)
        assert.equal(c.battery_size(), battery ? bytes : 0)
      }
      if (battery) {
        const data = new Uint8Array(bytes)
        data[bytes - 1] = 0xa5
        a.t.action('battery', data)
        assert.equal(new Uint8Array(a.c.memory.buffer, a.c.battery_buffer(), bytes).at(-1), 0xa5)
        assert.throws(() => a.t.action('battery', data.slice(1)), /size/)
      }
      a.t.run(1, 0)
      const saved = a.save()
      assert.equal(Buffer.from(saved.bytes).readUInt32LE(25), 4 + model)
      assert.ok(device(saved).pixel)
      b.restore(saved)
      sameState(b.save(), saved)
      b.t.action('ahead', true)
      const interval = pal ? 25 : 30
      let checkpoint
      for (let frame = 2; frame <= interval + 3; ++frame) {
        const input = frame & 1
        assert.deepEqual(a.t.run(input, 0), b.t.run(input, 0))
        if (frame === interval) checkpoint = a.save()
      }
      sameState(a.save(), b.save())
      b.t.action('rewind')
      sameState(b.save(), checkpoint)
      if (battery) {
        const { c } = b
        assert.equal(new Uint8Array(c.memory.buffer, c.battery_buffer(), bytes).at(-1), 0xa5)
        c.power_on()
        assert.ok(!new Uint8Array(c.memory.buffer, c.battery_buffer(), bytes).some(Boolean))
      }
    })
  }
}

test('GSU-1 and GSU-2 produce the same 8 bpp DMA tile as MARIO', () => {
  for (const file of files) {
    const original = session(file, pixelProgram(8))
    for (let f = 0; f < 5; f++) original.t.run(0, 0)
    for (const layout of [layouts[1], layouts[5]]) {
      const a = session(file, variant(pixelProgram(8), layout))
      assert.equal(a.c.cartridge_model(), layout.model)
      for (let f = 0; f < 5; f++) a.t.run(0, 0)
      assert.ok(a.video().equals(original.video()))
      const wram = ({ c }) => Buffer.from(c.memory.buffer, c.wram(), 65)
      assert.ok(wram(a).equals(wram(original)))
    }
  }
})

test('incomplete headers and cross-model states preserve a running cartridge', () => {
  const a = session(files[1], variant(concurrent(), layouts[2]))
  const b = session(files[0], variant(concurrent(), layouts[6]))
  a.t.run(0, 1)
  b.t.run(1, 0)
  const before = a.save()
  assert.equal(before.bytes.length, b.save().bytes.length)
  assert.throws(() => a.restore(b.save()), /Incompatible/)
  for (const [offset, byte] of [
    [0x7fbd, 0], [0x7fbd, 4], [0x7fbd, 8], [0x7fda, 0], [0x7fd8, 0x10],
    [0x7fd6, 0x1a], [0x7fd5, 0x30], [0x7fd7, 10], [0x7fdc, 1],
  ]) {
    const bad = variant(boardRom(11), { ram: 6 })
    bad[offset] = byte
    assert.equal(a.load(bad), 0)
  }
  assert.equal(a.load(variant(boardRom(11), { battery: true, ram: 7 })), 0)
  assert.equal(a.c.cartridge_model(), 1)
  sameState(a.save(), before)
})
