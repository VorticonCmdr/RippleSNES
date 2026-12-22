import test from 'node:test'
import assert from 'node:assert/strict'
import { layouts, hi, portRom, portReport } from './dsp1-rom.js'
import { files, session, sameState } from './gsu-session.js'

const battery = (p) => new Uint8Array(p.c.memory.buffer, p.c.battery_buffer(), p.c.battery_size())
const bytes = (state) => Buffer.from(state.bytes.buffer, state.bytes.byteOffset, state.bytes.length)

function reject(p, state, changes) {
  const before = p.save()
  const bad = { ...state, bytes: state.bytes.slice() }
  changes(bytes(bad), bytes(bad).readUInt32LE(8))
  assert.throws(() => p.restore(bad), /Incompatible/)
  sameState(p.save(), before)
}

for (const pal of [false, true]) {
  const region = pal ? 'PAL' : 'NTSC'
  for (const board of layouts) {
    test(region + ' DSP-1 model ' + board.model + ' RAM ' + board.ram + ' rollback and storage', () => {
      const rom = portRom(board, pal)
      const a = session(files[+pal], rom, undefined, 6)
      const b = session(files[+!pal], Buffer.concat([Buffer.alloc(512), rom]), undefined, 6)
      const size = board.ram ? 1024 << board.ram : 0
      assert.equal(a.c.battery_size(), size)
      assert.equal(a.c.dsp1_trace, undefined)
      assert.equal(a.c.dsp1_immediate, undefined)
      assert.throws(() => a.t.action('battery', new Uint8Array(size + 1)), /Battery size/)
      const ram = Uint8Array.from({ length: size }, (_, i) => (i * 13 + 19) & 255)
      if (size) a.t.action('battery', ram)
      a.t.run(0, 0)
      const first = a.save()
      const end = bytes(first).readUInt32LE(8)
      assert.deepEqual([...first.bytes.slice(end - 4, end)], [10, 5, 3, 1])
      assert.deepEqual(battery(a), ram)
      b.restore(first)
      sameState(b.save(), first)
      b.t.action('ahead', true)
      const interval = pal ? 25 : 30
      let checkpoint
      for (let i = 2; i <= 2 * interval + 1; ++i) {
        const pads = [i & 1, (i >> 1) & 1]
        assert.deepEqual(a.t.run(...pads), b.t.run(...pads))
        if (i === 2) {
          const report = portReport(board, true)
          assert.deepEqual(Buffer.from(a.c.memory.buffer, a.c.wram() + 16, report.length), report)
          if (size) {
            ram[0] = 0x5a
            ram[size - 1] = 0xa5
            assert.deepEqual(a.t.changed(), ram)
          }
        }
        const state = a.save()
        sameState(b.save(), state)
        if (i === interval) checkpoint = state
        if (i === 2 || i === interval) {
          a.t.run(...pads)
          assert.ok(a.video().equals(b.video()))
          a.restore(state)
        }
      }
      b.t.action('rewind')
      b.t.action('rewind')
      sameState(b.save(), checkpoint)
      // A manual restore discards history. Only the two automatic
      // checkpoints made since that restore may be rewound.
      assert.throws(() => b.t.action('rewind'), /No earlier checkpoint/)
      b.restore(first)
      sameState(b.save(), first)
      if (size) {
        assert.deepEqual(battery(a), ram)
        a.c.reset()
        assert.deepEqual(battery(a), ram)
        a.c.power_on()
        assert.deepEqual(battery(a), new Uint8Array(size))
        a.t.action('battery', ram)
        assert.deepEqual(battery(a), ram)
      }
    })
  }

  test(region + ' reject damaged DSP state without replacing live battery or console', () => {
    const a = session(files[+pal], portRom(hi, pal), undefined, 6)
    a.t.run(0, 0)
    const first = a.save()
    a.t.run(1, 0)
    assert.equal(battery(a)[0], 0x5a)
    for (const offset of [12, 13, 17, 21, 25, 29]) reject(a, first, (b) => { b[offset] ^= 1 })
    // Offsets below count backward from the end of the version 6 device.
    for (const [offset, value] of [
      [1, 2], [2, 4], [3, 255], [3, 0], [3, 1], [3, 2], [3, 6], [3, 7],
      [4, 64], [4, 0x1a], [4, 0x1f], [29, 2], [98, 3], [99, 1], [107, 0],
    ]) reject(a, first, (b, end) => { b[end - offset] = value })
    assert.throws(() => a.restore({ ...first, bytes: first.bytes.slice(1) }), /Invalid state/)
    assert.equal(battery(a)[0], 0x5a)
    a.restore(first)
    sameState(a.save(), first)
  })

  test(region + ' pending camera deadline survives restore, invalid deadlines fail atomically', () => {
    const rom = portRom(hi, pal, true)
    const [a, b] = files.map((file) => session(file, rom, undefined, 6))
    for (let i = 0; i < 32; ++i) {
      a.t.run(0, 0)
      const state = a.save()
      const raw = bytes(state)
      if (raw[raw.readUInt32LE(8) - 3] !== 4) continue
      b.t.run(1, 0)
      const now = raw.readBigUInt64LE(74)
      for (const edge of [now, now - 1n, now + 3000n, (1n << 64n) - 1n])
        reject(b, state, (data, end) => data.writeBigUInt64LE(edge, end - 107))
      b.restore(state)
      sameState(b.save(), state)
      for (let j = 0; j < 5; ++j) {
        assert.deepEqual(a.t.run(0, 0), b.t.run(0, 0))
        sameState(a.save(), b.save())
      }
      return
    }
    assert.fail('camera never crossed the frame boundary')
  })
}
