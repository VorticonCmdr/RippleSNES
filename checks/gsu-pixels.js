import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { normalizedPixels } from '../lab/pixels.js'
import { pixelProgram } from './gsu-rom.js'

// Expected plane pairs in tile order. Row three replaces the green
// pixel at x=2 with palette index 3, preserving its neighbors.
const low = 'aa5555aaaa5575aaaa5555aaaa5555aa'
const zero = '00'.repeat(16)
const planes = {
  2: low,
  4: low + '005500aa0055008a005500aa005500aa',
  8: low + zero + zero + '55aaaa5555aa8a5555aaaa5555aaaa55',
}

for (const file of ['player.wasm', 'player-simd.wasm']) {
  const site = process.env.RIPPLE_SITE || 'build/g30/site'
  const wasm = new WebAssembly.Module(readFileSync(site + '/' + file))
  for (const depth of [2, 4, 8]) {
    test(file + ' ' + depth + ' bpp PLOT, partial RPIX, DMA and BG1', () => {
      const c = new WebAssembly.Instance(wasm).exports
      const bytes = pixelProgram(depth)
      new Uint8Array(c.memory.buffer, c.rom_buffer(), bytes.length).set(bytes)
      assert.equal(c.load_rom(bytes.length), 5)
      for (let frame = 0; frame < 5; frame++) assert.ok(c.run_frame(0, 0))
      const result = Buffer.from(c.memory.buffer, c.wram(), depth * 8 + 1)
      assert.equal(result[0], 3)
      assert.equal(result.subarray(1).toString('hex'), planes[depth])
      const screen = normalizedPixels(c, new Uint32Array(512 * 480))
      for (let y = 0; y < 480; ++y) {
        // Eight border lines, then the PPU starts at BG scanline 1.
        const row = (y >> 1) - 7
        for (let x = 0; x < 512; ++x) {
          const col = x >> 1
          let expected = 0xff000000
          if (row >= 1 && row <= 224) {
            expected = (row ^ col) & 1 ? 0xff00ff00 : 0xff0000ff
            if (row % 8 === 3 && col % 8 === 2) expected = 0xffff0000
          }
          if (screen[y * 512 + x] !== expected)
            assert.equal(screen[y * 512 + x], expected, 'screen at ' + x + ', ' + y)
        }
      }
    })
  }
}
