import test from 'node:test'
import assert from 'node:assert/strict'
import { files } from './gsu-session.js'
import { bios, start, wram } from './bsx-rom.js'

for (const file of files)
  test(file + ' reset to first MCC read', () => {
    const rom = bios(({ read, write }) => {
      read(0x025fff, 0)
      read(0x045000, 1)
      read(0x105000, 2)
      read(0x700000, 3)
      write(0x105000, 77)
      write(0x700000, 55)
      read(0x208000, 4)
      read(0x808000, 5)
    })
    const p = start(file, { rom })
    const step = () => {
      p.c.run_frame(0, 0)
      return [...wram(p, 0, 6)]
    }
    assert.deepEqual(step(), [128, 0, 0, 0, 0x78, 0x78])
    p.c.reset()
    assert.deepEqual(step(), [128, 0, 77, 55, 0x78, 0x78])
    p.c.power_on()
    assert.deepEqual(step(), [128, 0, 77, 0, 0x78, 0x78])
  })
