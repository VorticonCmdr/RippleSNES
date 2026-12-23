import { words, program, data } from './dsp4-rom.js'
import { objectVideo, blank } from './obc1-scene.js'
export function bounds(left = 48, right = 96) {
  const v = Array(45).fill(0)
  v.fill(255, 0, 4)
  v.splice(16, 4, left, right, 0, 255)
  v[20] = 0x1000
  v[22] = 0x1800
  v.splice(36, 5, 16384, 0, 100, 0, 80)
  return [8, ...v]
}

export const viewport = [9, 128, 0, 0, 0, 255, 0, 223]
// A single projected sprite. Feed the low attributes to OAMDATA and
// the high table to the second OAM page. A projected window clips it.
export function projected(h, clip) {
  const { write, dma, read, rom } = h
  objectVideo(h)
  for (let i = 0; i < 128; i++) rom[0x8501 + i * 4] = 240
  write(0x2102, 0, 2)
  dma(0x018500, 512, 0, 0, 4)
  words(h, 3, 5, ...viewport, 100, 16384, 0, 0, -128, -80, 0x1000, 0x2000, 0, 0)
  read(data, 16)
  read(data + 1, 17)
  write(0x2102, 0, 2)
  dma(data, 4, 0, 0, 4)
  dma(data, 2, 18, 0)
  words(h, 0x8000, 6)
  write(0x2102, 256, 2)
  dma(data, 32, 0, 0, 4)
  words(h, ...bounds())
  dma(data, 2, 0x1001, 0)
  words(h, 0x8000)
  dma(data, 2, 20, 0)
  write(0x1000, 100)
  write(0x1003, 0)
  write(0x4310, 1)
  write(0x4311, 0x26)
  write(0x4312, 0x7e1000, 3)
  write(0x2125, 2)
  write(0x212e, clip ? 16 : 0)
  write(0x420c, 2)
}
export function shapes(pal, clip) {
  return program(pal, (h) => {
    projected(h, clip)
    blank(h)
    h.write(0x2100, 15)
  })
}
