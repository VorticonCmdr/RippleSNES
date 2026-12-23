import test from 'node:test'
import assert from 'node:assert/strict'
import { ports } from './dsp3-ports.js'
import { session, files } from './gsu-session.js'
import { program, probe, data, words } from './dsp3-rom.js'
import { blank } from './obc1-scene.js'
import { picture } from './flight-metrics.js'
test('transpose 64 basis vectors plus stripes', () => {
  ports(({ send, word, sr, byte, h }) => {
    send(24)
    word(66)
    for (let n = 0; n < 66; n++) {
      const a = Array(8).fill(0),
        b = Array(8).fill(0)
      if (n < 64) {
        a[n >> 3] = 1 << (n % 8)
        b[n % 8] = 128 >> (n >> 3)
      } else {
        a.fill(85)
        for (let i = 0; i < 8; i += 2) b[i] = 255
      }
      send(...a)
      for (const [i, v] of b.entries()) {
        byte(v)
        if (n === 65 && i === 0) blank(h)
        sr(i === 7 && n === 65 ? 132 : i % 2 ? 128 : 144)
      }
    }
    send(15)
    word(0)
    sr(128)
  })
})
test('count rollover and reset while reading', () => {
  for (const n of [0, 65535]) {
    const rom = program(false, (h) => {
      h.write(data, 24)
      words(h, n, 65535, 65535, 65535, 65535)
      h.read(data, 8)
    })
    for (const file of files) {
      const { c } = session(file, rom, probe, 16)
      c.run_frame(0, 0)
      c.reset()
      c.run_frame(0, 0)
      assert.equal(new Uint8Array(c.memory.buffer)[c.wram() + 8], 255)
    }
    ports(({ send, word, get, sr }) => {
      send(24)
      word(n)
      for (let i = 0; i < 2; i++) {
        word(0, 0, 0, 0)
        get(0, 0, 0, 0)
        sr(128)
      }
    })
  }
})
test('mode 0 BG1 tile from DSP-3 via VRAM DMA', () => {
  const rom = program(false, (h) => {
    const { write, dma } = h
    write(0x2100, 128)
    write(0x2105, 0)
    write(0x2107, 4)
    write(0x210b, 0)
    write(0x212c, 1)
    write(0x2121, 0)
    for (const v of [0, 0, 31, 0]) write(0x2122, v)
    write(0x2115, 128)
    write(0x2116, 0, 2)
    write(data, 24)
    words(h, 2)
    for (let i = 0; i < 2; i++) {
      words(h, 257, 257, 257, 257)
      dma(data, 8, 0, 1, 24)
    }
    write(0x2100, 15)
  })
  for (const file of files) {
    const { c } = session(file, rom, probe, 16)
    for (let i = 0; i < 3; i++) c.run_frame(0, 0)
    const rgb = picture(new Uint32Array(c.memory.buffer, c.framebuffer() + 8192, 256 * 224))
    for (let i = 0; i < 8; i++) assert.equal(rgb[i * 256 + 32], (i + 1) % 4 === 0 ? 0xf800 : 0)
  }
})
