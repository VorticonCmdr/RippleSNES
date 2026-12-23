import test from 'node:test'
import assert from 'node:assert/strict'
import { vectors } from './dsp2-vectors.js'
import { files, session } from './gsu-session.js'
import { probe, data, program, wram } from './dsp2-rom.js'

test('all 256 packed tile input bits', async () => {
  const cases = []
  for (let bit = 0; bit < 256; bit++) {
    const src = Buffer.alloc(32), dst = Buffer.alloc(32)
    src[bit >> 3] = 1 << (bit & 7)
    const x = ((bit >> 2) & 7) ^ 1, y = bit >> 5, plane = bit & 3
    dst[(plane >> 1)*16 + y*2 + (plane & 1)] = 128 >> x
    cases.push([[1,...src], dst])
  }
  await vectors(cases)
})

test('all colors, both nibbles, repeated overlays and reversal', async () => {
  const cases = []
  for (let color=0; color<16; color++) {
    for (const n of [1, 17, 255]) {
      const fg = Array.from({length:n}, (_,i) => i+1)
      const bg = fg.map(v => v ^ 255)
      const merge = (a,b) => b === color ? a : b
      const result = fg.map((v,i) =>
        16 * merge(bg[i] >> 4, v >> 4) + merge(bg[i] & 15, v & 15))
      const op = [5,n,...bg,...fg]
      cases.push([[3,0xf0+color,...op], result], [op, result])
      cases.push([[6,n,...fg], Buffer.from(Buffer.from(fg).toString('hex').split('').reverse().join(''),'hex')])
    }
  }
  await vectors(cases)
})

test('interrupted output, DMA drain and fresh command', () => {
  const rom = program(true, ({ write, read, dma }) => {
    for (const v of [6,3,1,2,3]) write(data,v)
    read(data,16)
    for (const v of [6,2,0xf0,0x01]) write(data,v)
    dma(0xbfbfff,2,17)
    read(data,19)
  })
  for (const file of files) {
    const p = session(file,rom,probe,12)
    p.t.run(0,0)
    assert.deepEqual([...wram(p,16,4)],[48,16,15,128])
  }
})
