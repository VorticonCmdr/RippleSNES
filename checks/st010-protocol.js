import { files, session } from './gsu-session.js'
import { probe, program, wram, battery, request, ram, enable } from './st010-rom.js'
import test from 'node:test'
import assert from 'node:assert/strict'
for (const file of files)
  for (const pal of [true, false])
    test(file + ' ST010 exchange PAL=' + pal, () => {
      const rom = program(pal, (h) => {
        const { write, read, dma } = h
        write(ram, -3, 2)
        write(ram + 2, 7, 2)
        request(h, 6, false)
        read(ram + 33, 16)
        write(enable, 0)
        request(h, 6, false)
        read(0xe87021, 17)
        read(ram + 32, 18)
        dma(ram + 16, 4, 19, 0)
        request(h, 0xff)
        read(ram + 33, 23)
        // Trigger the DSP midway through a reverse DMA and keep writing RAM.
        write(0x7e1000, 0x8006, 2)
        write(0x7e1002, 0xa5)
        write(ram, 0x80008000, 4)
        dma(ram + 32, 24, 0x1000, 128)
        dma(ram + 16, 4, 24, 0)
        read(ram + 34, 28)
        read(ram + 33, 29)
      })
      const p = session(file, rom, probe, 14)
      p.t.run(0, 0)
      assert.deepEqual(
        [...wram(p, 16, 14)],
        [0, 128, 0, 214, 255, 255, 255, 0, 0, 0, 0, 128, 165, 0],
      )
      assert.equal(battery(p)[33], 0)
    })
