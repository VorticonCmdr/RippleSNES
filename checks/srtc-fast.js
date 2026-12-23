import test from 'node:test'
import assert from 'node:assert/strict'
import { session, files, sameState } from './gsu-session.js'
import { program, wram } from './srtc-rom.js'
import { scene } from './srtc-scene.js'
import { cartridge } from './cartridge.js'

function boundary() {
  return program(true, ({ rom, write, read, dma }) => {
    write(0x420d, 1)
    write(0x207fff, 0x71)
    write(0x2801, 13)
    for (let i = 0; i < 8192; i++) rom[0x401000 + i] = (i ^ (i >> 7)) & 255
    for (const [i, offset] of [0x1fff, 0x2000, 0x401fff, 0x402000, 0x3fffff, 0x3f0000].entries())
      rom[offset] = 0xa0 + i
    for (const [i, address] of [0xc01fff, 0x501fff, 0xffffff, 0xa07fff, 0x8027ff].entries())
      dma(address, 2, 0x10000 + 2 * i, 0)
    read(0x2800, 0x1000a)
    // Exercise DMA spans to VRAM. A two-byte WRAM copy alone always
    // uses byte dispatch. Cross a page in both directions and wrap a bank.
    write(0x2100, 128)
    write(0x2115, 128)
    write(0x2116, 0, 2)
    dma(0x501000, 8192, 0, 1, 0x18)
    dma(0x402fff, 8192, 0, 17, 0x18)
    dma(0xffff00, 512, 0, 1, 0x18)
    dma(0x802800, 16, 0, 9, 0x18)
  })
}

for (const file of files)
  for (const mode of ['idle', 'poll', 'play', 'audio', 'boundary'])
    test(file + ' G81/G82 ' + mode, () => {
      const rom = mode === 'boundary' ? boundary() : scene(mode)
      const [a, b] = ['g81', 'site'].map((dir) => session(file, rom, 'build/g82/' + dir, 11))
      let sound = false
      for (let i = 0; i < (mode === 'boundary' ? 3 : 130); i++) {
        const pad = (i >> 4) & 1
        const pcm = a.t.run(pad, 0)
        sound ||= pcm.some(Boolean)
        assert.deepEqual(b.t.run(pad, 0), pcm)
        assert.ok(a.video().equals(b.video()))
        assert.ok(wram(a, 0, 131072).equals(wram(b, 0, 131072)))
        if (i === 60) {
          sameState(a.save(), b.save())
          b.restore(a.save())
        }
      }
      sameState(a.save(), b.save())
      if (mode === 'audio') assert.ok(sound)
      if (mode === 'boundary') {
        const bytes = wram(b, 0x10000, 11)
        assert.deepEqual([...bytes.slice(0, 7)], [160, 161, 162, 163, 164, 165, 0x71])
        assert.deepEqual([...bytes.slice(9)], [15, 0])
        const plain = cartridge(3)
        for (const p of [a, b]) {
          assert.equal(p.load(plain), 3)
          p.c.run_frame(1, 0)
        }
        sameState(a.save(), b.save())
      }
    })
