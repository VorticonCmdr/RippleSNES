import test from 'node:test'
import assert from 'node:assert/strict'
import { files, session, sameState } from './gsu-session.js'
import { program, data, status, probe, wram } from './dsp2-rom.js'

for (const pal of [false, true]) test('DSP-2 mixed CPU and DMA transfers PAL=' + pal, () => {
  const rom = program(pal, ({ write, read, dma }) => {
    for (const [i,v] of [15, 15, 0xee, 3, 0xaf, 5, 0, 6, 0, 13, 0, 1, 13, 7, 0, 3].entries())
      write(0x100+i, v)
    dma(0x3f8000, 16, 0x100, 0x88)
    read(status, 16)
    read(0xbfbfff, 17)
    write(data, 0x9b)
    read(data, 18)
    write(data, 5)
    write(data, 255)
    write(0xa08000, 15) // $0F is payload inside a transaction
    read(status, 19)
    read(data, 20)
  })
  const players = files.map(f => session(f,rom,probe,12))
  for (const p of players) {
    p.t.run(0,0)
    assert.deepEqual([...wram(p,16,5)], [132,3,128,132,15])
    const b = Buffer.from(p.save().bytes)
    const start = b.readUInt32LE(8)-773
    assert.deepEqual([...b.subarray(start,start+8)], [2,5,11,15,255,0,1,0])
  }
  sameState(...players.map(p=>p.save()))
})
