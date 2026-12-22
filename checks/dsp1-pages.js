// Compare G41 and G42 after each frame, including the DMA span path.
import assert from 'node:assert/strict'
import { files, session, sameState } from './gsu-session.js'
import { layouts, portRom, image } from './dsp1-rom.js'
import { cartridge, race } from '../lab/race.js'

// A 64-byte ROM transfer crosses an 8 KiB page boundary. Read CGRAM
// back to WRAM to check every byte, including the first after the split.
function dmaRom(layout, pal) {
  const rom = image(layout, pal)
  const base = layout.model === 3 ? 0x8000 : 0
  const code = [0x78]
  const write = (a, v) => code.push(0xa9, v, 0x8d, a & 255, a >> 8)
  const data = Buffer.from(Array.from({ length: 64 }, (_, i) => (27 * i + 13) & 127))
  data.copy(rom, base + 0x1fe0)
  write(0x420d, 1)
  write(0x2121, 0)
  const fields = [0, 0x22, 0xe0, 0x9f, 0x80, data.length, 0]
  fields.forEach((v, i) => write(0x4300 + i, v))
  write(0x420b, 1)
  write(0x2121, 0)
  for (let i = 0; i < data.length; ++i) code.push(0xad, 0x3b, 0x21, 0x85, i)
  code.push(0xdb)
  rom.set(code, base)
  return { rom, data }
}

function compare(file, name, rom, pads, expected) {
  const [a, b] = ['g41', 'site'].map((dir) => session(file, rom, 'build/g42/' + dir, 6))
  const ram = (p) => Buffer.from(p.c.memory.buffer, p.c.wram(), 131072)
  for (const [i, pair] of pads.entries()) {
    const x = a.t.run(...pair), y = b.t.run(...pair)
    assert.deepEqual(x, y, 'PCM ' + (i + 1))
    assert.ok(a.video().equals(b.video()), 'picture ' + (i + 1))
    assert.ok(ram(a).equals(ram(b)), 'WRAM ' + (i + 1))
    if (i % 100 === 99 || i < 2 || i + 1 === pads.length) sameState(a.save(), b.save())
  }
  if (expected) assert.ok(ram(b).subarray(0, expected.length).equals(expected))
  console.log('PASS', name, file, pads.length, 'frames')
}

for (const file of files) {
  for (const layout of layouts) {
    for (const pal of [false, true]) {
      const dma = dmaRom(layout, pal)
      compare(file, 'CGRAM DMA', dma.rom, [[0, 0]], dma.data)
      const rom = portRom(layout, pal, true)
      compare(file, 'model ' + layout.model + (pal ? ' PAL' : ' NTSC'), rom,
        Array.from({ length: 10 }, (_, i) => [i, 0]))
    }
  }
  if (process.argv[2]) {
    const rom = cartridge(process.argv[2])
    for (const players of [1, 2]) compare(file, players + 'P', rom, race(players))
  }
}
