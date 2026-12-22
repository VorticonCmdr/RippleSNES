import test from 'node:test'
import assert from 'node:assert/strict'
import { files, session, sameState } from './gsu-session.js'
import { storageRom } from './sa1-rom.js'
import { offsets } from './sa1-program.js'
import { dmaRom } from './sa1-dma-rom.js'
import { charProgram } from './sa1-char-rom.js'

function reject(p, state, edits) {
  const before = p.save()
  for (const [at, value] of edits) {
    const bytes = state.bytes.slice()
    assert.notEqual(bytes[at], value, 'edit at byte ' + at)
    bytes[at] = value
    assert.throws(() => p.restore({ ...state, bytes }), /Incompatible/, 'accepted byte ' + at)
    sameState(before, p.save())
  }
  assert.throws(() => p.restore({ ...state, bytes: state.bytes.slice(1) }), /Invalid state size/)
  sameState(before, p.save())
}

for (const pal of [false, true]) {
  const region = pal ? 'PAL' : 'NTSC'
  test(region + ' pending host IRQ, live battery and atomic rejection', () => {
    const rom = storageRom(pal)
    const a = session(files[+pal], rom, undefined, 7)
    const b = session(files[+!pal], rom, undefined, 7)
    for (const p of [a, b]) {
      assert.equal(p.c.kirby_trace, undefined)
      assert.equal(p.c.kirby_full_brightness, undefined)
      assert.equal(p.c.step_sa1, undefined)
    }
    a.t.run(0, 0)
    const saved = a.save(), bytes = Buffer.from(saved.bytes)
    const { cpu, timing, irq, math, dma, chars } = offsets(bytes)
    const end = bytes.readUInt32LE(8)
    assert.equal(bytes.readUInt32LE(25), 7)
    assert.equal(bytes[cpu - 1], 1)
    assert.equal(bytes[irq + 28], 128)
    assert.equal(bytes[cpu + 9], 1)
    assert.equal(bytes.readBigUInt64LE(timing), 0n)
    b.t.action('battery', new Uint8Array(8192).fill(0xc3))
    b.t.run(1, 0)
    reject(b, saved, [
      [4, 0], [8, bytes[8] ^ 1], [12, 6], [13, 1], [17, 1], [21, 0], [25, 6], [29, +!pal],
      [cpu - 9, 0], [cpu - 1, 0], [cpu, 2], [cpu + 10, 1], [cpu + 31, 1],
      [timing, 1], [timing + 29, 16], [timing + 30, 2], [timing + 31, 1],
      [irq, 1], [irq + 8, 2], [irq + 24, 1], [irq + 28, 0], [irq + 30, 4],
      [math, 1], [math + 8, 2], [math + 21, 1], [math + 46, 4], [math + 49, 16],
      [dma, 1], [dma + 26, 1], [dma + 30, 1], [chars + 28, 1],
      [end - 19, 8], [end - 5, 0], [end - 1, 0],
    ])
    b.restore(saved)
    sameState(saved, b.save())
    for (let f = 2; f <= 5; ++f) {
      assert.deepEqual(a.t.run(f & 1, 0), b.t.run(f & 1, 0))
      assert.ok(a.video().equals(b.video()))
      sameState(a.save(), b.save())
    }
  })

  test(region + ' reject corrupt in-flight DMA and buffered character conversions', () => {
    for (const automatic of [true, false]) {
      const rom = automatic ? charProgram(pal, true, 4).rom : dmaRom(pal, 4, true).rom
      const p = session(files[+pal], rom, undefined, 7)
      p.t.run(0, 0)
      const state = p.save(), bytes = Buffer.from(state.bytes)
      const { dma, chars } = offsets(bytes)
      p.t.run(0, 0)
      reject(p, state, automatic ? [
        [chars + 21, 8], [chars + 23, 3], [chars + 24, 0], [chars + 24, 7],
        [chars + 25, 8], [chars + 26, 12], [chars + 27, 1], [chars + 28, 0],
      ] : [
        [dma, bytes[dma] ^ 1], [dma + 19, 1], [dma + 28, 0x82], [dma + 30, 2],
      ])
      p.restore(state)
      sameState(p.save(), state)
    }
  })
}
