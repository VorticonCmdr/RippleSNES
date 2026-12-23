import { session, files } from './gsu-session.js'
import { program, wram, probe } from './obc1-rom.js'
import { referencePorts } from './flight-snes9x.js'
import assert from 'node:assert/strict'
import test from 'node:test'

for (const pal of [true, false])
  test('Both OBC-1 tables and every packed field PAL=' + pal, () => {
    const expected = []
    const rom = program(pal, ({ read, write }) => {
      const sample = (a, v) => {
        read(a, 16 + expected.length)
        expected.push(v)
      }
      for (const [table, base] of [
        [0, 0x7c00],
        [1, 0x7800],
      ]) {
        write(0x7ff5, 254 + table)
        sample(0xbf7ff5, 254 + table)
        write(0x7ff7, 0x81)
        sample(0x807ff7, 0x81)
        let packed
        for (let i = 0; i < 128; i++) {
          const hi = base + 512 + (i >> 2)
          if (i % 4 === 0) {
            packed = 0xa5
            write(hi, packed)
          }
          write(0x3f7ff6, i | 128)
          sample(0x7ff6, i | 128)
          for (let j = 0; j < 4; j++) {
            const v = (i * 17 + j + table) & 255
            write(0x807ff0 + j, v)
            sample(base + i * 4 + j, v)
          }
          const field = (i + table) & 3,
            multiplier = 4 ** (i % 4)
          packed += (field - (Math.floor(packed / multiplier) % 4)) * multiplier
          write(0xbf7ff4, 252 + field)
          sample(hi, packed)
          sample(0x7ff4, packed)
        }
        write(base + 511, table + 5)
        sample(0x7ff3, table + 5)
      }
    })
    for (const file of files) {
      const p = session(file, rom, probe, 13)
      for (let i = 0; i < 4; i++) p.c.run_frame(0, 0)
      assert.deepEqual(wram(p, 16, expected.length), Buffer.from(expected))
      const ram = new Uint8Array(p.c.memory.buffer, p.c.battery_buffer(), 8192)
      assert.ok(ram.subarray(0x1ff0, 0x1ff5).every((v) => !v))
      p.c.reset()
      assert.equal(ram[0x1ff6], 255)
      assert.equal(ram[0x1ff5], 255)
      assert.deepEqual([ram[0x19ff], ram[0x1dff]], [6, 5])
    }
    if (process.env.OBC1_REFERENCE)
      assert.deepEqual(
        referencePorts(rom, pal, true).subarray(0, expected.length),
        Buffer.from(expected),
      )
  })
