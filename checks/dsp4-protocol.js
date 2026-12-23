import test from 'node:test'
import assert from 'node:assert/strict'
import { files, session } from './gsu-session.js'
import { data, status, words, program, probe, wram } from './dsp4-rom.js'
import { bytes, packets } from './dsp4-packets.js'
import { blank } from './obc1-scene.js'
test('DSP-4 signed product and 31-bit overflow', () => {
  const steps = []
  for (const x of [0, 1, -1, 32767, -32768, 1792, 256])
    for (const y of [0, 1, 2, -1, -32768, 32767, 129]) {
      const v = ((x * y) << 1) >> 1
      steps.push([[0, x, y], bytes(v, v >> 16)])
    }
  packets(steps)
})
for (const pal of [true, false])
  test('DSP-4 split requests and unread bytes PAL=' + pal, () => {
    const rom = program(pal, (h) => {
      const { write, read, dma } = h
      words(h, 0x1234)
      write(data, 0)
      read(data, 16)
      blank(h)
      write(0xbfbfff, 0)
      write(data, 21)
      read(status, 17)
      read(data, 18)
      write(data + 1, 0)
      write(status, 1)
      write(data, -7, 2)
      read(data, 19)
      blank(h)
      write(data, 0x55)
      dma(0xb0bffe, 3, 20, 0)
      read(data, 23)
      words(h, 0, 1792, 2)
      dma(data, 5, 24, 0)
    })
    for (const file of files) {
      const p = session(file, rom, probe, 15)
      for (let i = 0; i < 4; i++) p.c.run_frame(0, 0)
      assert.deepEqual(
        [...wram(p, 16, 13)],
        [255, 128, 255, 109, 255, 255, 128, 255, 0, 14, 0, 0, 255],
      )
    }
  })
