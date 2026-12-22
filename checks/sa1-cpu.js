import test from 'node:test'
import assert from 'node:assert/strict'
import { cartridge } from './cartridge.js'
import { files, session, sameState } from './gsu-session.js'
import { entries, program, expected, cpuState } from './sa1-program.js'
import { handoff } from './sa1-rom.js'

const root = 'build/g44/probe'
for (const pal of [false, true]) {
  for (const entry of entries) {
    test((pal ? 'PAL' : 'NTSC') + ' execute from $' + entry.toString(16), () => {
      const stop = pal ? 0xdb : 0xcb
      const rom = program(entry, pal, stop)
      const [a, b] = files.map((file) => session(file, rom, root, 7))
      for (const p of [a, b]) {
        assert.equal(p.c.step_sa1(), 0)
        p.t.run(0, 0)
        const first = p.save()
        assert.equal(handoff(first).entry, entry)
        assert.equal(cpuState(first).reset, 1)
        assert.equal(p.c.step_sa1(), 7)
        assert.deepEqual(cpuState(p.save()), {
          e: 1, waiting: 0, stopped: 0, reset: 0, k: 0, a: 0, x: 0, sp: 0x1fd, pc: entry,
        })
      }
      // Restore both ways across builds with the second CPU in native mode.
      const addresses = new Set()
      let restored = false
      for (let step = 0; step < 100; ++step) {
        const count = a.c.step_sa1()
        assert.ok(count >= 2 && count === b.c.step_sa1())
        const state = a.save()
        sameState(state, b.save())
        const cpu = cpuState(state)
        addresses.add(cpu.pc)
        if (!cpu.e && !restored) {
          const other = b.save()
          a.c.reset()
          b.c.power_on()
          b.restore(state)
          a.restore(other)
          restored = true
        }
        if (cpu.stopped || cpu.waiting) {
          assert.equal(cpu.stopped, +pal)
          assert.equal(cpu.waiting, +!pal)
          assert.equal(cpu.e, 1)
          assert.equal(cpu.x, 0x34)
          assert.equal(a.c.step_sa1(), 1)
          sameState(state, a.save())
          break
        }
      }
      assert.ok(restored && addresses.size > 40)
      assert.equal(a.c.step_sa1(), 1)
      assert.deepEqual(a.t.run(0, 0), b.t.run(0, 0))
      assert.ok(a.video().equals(b.video()))
      sameState(a.save(), b.save())
      assert.deepEqual([...new Uint8Array(a.c.memory.buffer, a.c.wram() + 16, expected.length)], expected)
      a.c.reset()
      assert.equal(a.c.step_sa1(), 0)
      assert.equal(a.load(cartridge()), 1)
      assert.equal(a.c.step_sa1(), 0)
      assert.equal(a.load(rom), 7)
      assert.equal(a.c.step_sa1(), 0)
    })
  }
}
