import { cartridge } from './cartridge.js'

export const small = { mode: 0x20, model: 1, size: 10, ram: 0, data: 0x308000, status: 0x30c000 }
export const large = { mode: 0x30, model: 2, size: 11, ram: 3, data: 0x600000, status: 0x604000 }
export const hi = { mode: 0x31, model: 3, size: 9, ram: 1, data: 0x006000, status: 0x007000 }
export const layouts = [small, large, hi, { ...hi, mode: 0x21, ram: 0, size: 12 }]

export function image({ mode, model, size, ram }, pal = false) {
  const high = model === 3
  const rom = cartridge(high ? 2 : 1, pal, 0, 1024 << size)
  const h = high ? 0xffc0 : 0x7fc0
  rom.fill(0x20, h, h + 21)
  rom.set([mode, ram ? 5 : 3, size, ram], h + 0x15)
  return rom
}

// Run a camera command and two raster rows through both ends of each
// port window. Pause after D low until VBlank so frame one has live state.
export function portRom(layout, pal, repeatCamera = false) {
  const rom = image(layout, pal)
  const { model, data, status, ram } = layout
  const base = model === 3 ? 0x8000 : 0
  rom.set([0, 0x81], base + 0x7ffc)
  const code = [0x78]
  const addr = (a) => [a & 255, (a >> 8) & 255, a >> 16]
  const last = (model === 3 ? 0x9f6fff : model === 1 ? 0xbfbfff : 0xef3fff)
  const high = last + status - data
  let slot = 16
  const read = (a) => code.push(0xaf, ...addr(a), 0x85, slot++)
  const write = (a, v) => code.push(0xa9, v, 0x8f, ...addr(a))
  const ready = () => code.push(0xaf, ...addr(high), 0x10, 0xfa)
  const put = (v) => {
    ready()
    write(data, v & 255)
    write(last, (v >> 8) & 255)
  }
  read(status)
  write(last, 2)
  for (const v of [100, -200, 512, 256, 256, 4000, 10000]) put(v)
  read(high) // busy on a timed DSP, always ready in Snes9x
  for (let word = 0; word < 4; ++word) {
    ready()
    read(data)
    if (!word) read(status)
    read(last)
  }
  ready()
  if (repeatCamera) {
    code.push(0x4c, 0, 0x81)
    rom.set(code, base + 0x100)
    return rom
  }
  write(data, 10)
  put(-20)
  for (let word = 0; word < 7; ++word) {
    ready()
    read(last)
    if (word === 3) code.push(0xad, 0x12, 0x42, 0x10, 0xfb)
    read(data)
  }
  put(0x8000)
  ready()
  read(high)
  if (ram) {
    const sram = model === 3 ? 0x206000 : 0x700000
    write(sram, 0x5a)
    read(sram | 0x800000)
    write(sram + (1024 << ram) - 1, 0xa5)
    read((sram | 0x800000) + (1024 << ram) - 1)
  }
  write(slot, 0xcc)
  code.push(0x4c, 1, 0x80) // continue with the two-pad color loop
  rom.set(code, base + 0x100)
  return rom
}

export function portReport(layout, timed) {
  const words = (...values) => values.flatMap((v) => [v & 255, (v >> 8) & 255])
  return Buffer.from([
    timed ? 0x84 : 0x80, timed ? 0 : 0x80, 0, timed ? 0x90 : 0x80, 0,
    ...words(-180, 371, -875, 1202, -845, 485, 2094, 1193, -839, 481),
    timed ? 0x84 : 0x80, ...(layout.ram ? [0x5a, 0xa5] : []), 0xcc,
  ])
}
