import { files, session } from './gsu-session.js'
import { probe, wram, program } from './obc1-rom.js'
import { blank } from './obc1-scene.js'
import test from 'node:test'
import assert from 'node:assert/strict'
for (const file of files)
  for (const pal of [false, true])
    for (const mode of [0, 13, 128]) {
      test(file + ' beam PAL=' + pal + ' SETINI=' + mode, () => {
        const rom = program(
          pal,
          (h) => {
            const { code, write, read, dma, rom } = h
            write(0x2133, mode & 15)
            write(0x2100, mode & 128 ? 128 : 15)
            // HDMA channel one writes fixed brightness on each scanline.
            rom.set([0xff, ...Array(127).fill(15), 0xff, ...Array(127).fill(15), 0], 0x10000)
            write(0x4310, 0, 2)
            write(0x4312, 0x028000, 3)
            if (mode === 0) write(0x420c, 2)
            const loop = code.length
            blank(h)
            ;[0x213f, 0x213c, 0x213c, 0x213d, 0x213d, 0x213f].forEach((a, i) => read(a, 16 + i))
            write(0x4016, 1)
            write(0x4016, 0)
            // Long DMA through the first active lines.
            dma(0x018000, 12000, 0x1000, 0)
            code.push(0x4c, loop & 255, 128 + (loop >> 8))
          },
          true,
        )
        const p = session(file, rom, probe, 1)
        const run = (x, y, b) => p.c.run_frame(0, 0x40000000 | (y << 16) | (x << 8) | b)
        for (let i = 0; i < 3; i++) run(0, 0, 0)
        for (const [x, y, b] of [
          [0, 0, 160],
          [0, 1, 160],
          [0, 8, 160],
          [123, 112, 96],
          [255, 231, 160],
          [255, 232, 160],
          [255, 239, 160],
          [100, 120, 162],
          [28, 50, 16],
        ]) {
          run(x, y, b)
          run(x, y, 0)
          const [status, l, h, v, w, end] = wram(p, 16, 6)
          const hit =
            mode !== 128 &&
            y >= (mode ? 1 : 8) &&
            y <= (mode ? 239 : 231) &&
            !!(b & 192) &&
            !(b & 2)
          assert.equal(!!(status & 64), hit, JSON.stringify({ x, y, b, status, l, h, v, w, end }))
          assert.equal(end & 64, 0)
          if (hit) {
            assert.equal(l + 256 * (h & 1), x + 40)
            assert.equal(v + 256 * (w & 1), mode ? y : y - 7)
          }
        }
      })
    }
