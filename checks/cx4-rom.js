import { cartridge } from './cartridge.js'

const root = process.env.RIPPLE_CX4_PROBE || 'build/g53'
export const control = root + '/g52'
export const probe = process.env.RIPPLE_CX4_PLAYER ? process.env.RIPPLE_SITE || 'build/site' : root + '/probe'

export function image(pal = false, split = true) {
  const rom = cartridge(1, pal, 0, split ? 0x180000 : 0x200000)
  rom[0x7fbf] = 0x10
  rom.set([0x20, 0xf3, 11, 0, pal ? 2 : 1, 0x33], 0x7fd5)
  return rom
}

// The generated host leaves its report at $7E:0010. Avoid any launch or
// cache request so a command emulator can run the same program unmodified.
export function program(pal, split) {
  const rom = image(pal, split)
  for (let i = 0; i < rom.length / 32768; ++i) rom[32768 * i + 0x1234] = i + 1
  const code = [0x78], expected = []
  const addr = (a) => [a & 255, (a >> 8) & 255, a >> 16]
  const write = (a, v) => code.push(0xa9, v, 0x8f, ...addr(a))
  function read(a, value) {
    code.push(0xaf, ...addr(a), 0x85, 16 + expected.length)
    expected.push(value)
  }
  function dma(a, i, reverse = false) {
    write(0x2181, i)
    write(0x2182, 0)
    write(0x2183, 0)
    const fields = [reverse ? 0x80 : 0, 0x80, ...addr(a), 1, 0]
    fields.forEach((v, j) => write(0x4300 + j, v))
    write(0x420b, 1)
  }

  read(0x209234, split ? 1 : 33)
  write(0x807f52, split ? 0 : 1)
  read(0x7f52, split ? 0 : 1)
  read(0x009234, 1)
  read(0x9f9234, 32)
  read(0xa09234, 33)
  read(0x2f9234, 48)
  read(0x309234, split ? 33 : 49)
  dma(0xbf9234, 16 + expected.length)
  expected.push(split ? 48 : 64)
  for (const [a, value] of [[0x6000, 0x31], [0x6bff, 0x32], [0x7f49, 0x33], [0x7f4e, 0x34],
    [0x7f60, 0x35], [0x7f7f, 0x36], [0x7f80, 0x37], [0x7faf, 0x38]]) {
    write(a, value)
    read(a | 0xbf0000, value)
  }
  read(0x7f5e, 0)
  write(0x40, 0x5a)
  dma(0x806100, 0x40, true)
  dma(0x3f6100, 16 + expected.length)
  expected.push(0x5a)
  code.push(0xad, 0x12, 0x42, 0x10, 0xfb) // wait for VBlank
  read(0x6100, 0x5a)
  read(0xbf9234, split ? 48 : 64)
  read(0x807f49, 0x33)
  read(0x7faf, 0x38)
  // Initialize the aliases independently so even a flat 8 KiB model
  // has deterministic bytes.
  write(0x7000, 0x41)
  read(0x6000, 0x41)
  write(0x7fc0, 0x42)
  read(0x7f80, 0x42)
  write(0x6f49, 0x43)
  read(0x7f49, 0x43)
  code.push(0x80, 0xfe)
  rom.set(code)
  return { rom, expected }
}

export function report(c, length) {
  return [...new Uint8Array(c.memory.buffer, c.wram() + 16, length)]
}

// Inspect $7F40..52 in the G53 record, just before vectors and R0..R15.
export function ports({ bytes }) {
  const state = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length)
  const end = state.readUInt32LE(8)
  return [...state.subarray(end - 99, end - 80)]
}

// During cache loads the host must execute out of WRAM. Copy one page
// from $00:9000 to $00:1000, leaving the direct page free for results.
export function host(pal, body, pages, split = true) {
  const rom = image(pal, split)
  rom.set([0x78, 0xa2,0, 0xbd,0,0x90, 0x9d,0,0x10, 0xe8, 0xd0,0xf7, 0x4c,0,0x10])
  const code = []
  const write = (address, value) => code.push(0xa9,value,0x8d,address & 255,address >> 8)
  const read = (address, i) => code.push(0xad,address & 255,address >> 8,0x85,i)
  const wait = () => code.push(0xad,0x5e,0x7f,0x29,0x40,0xd0,0xf9)
  write(0x7f51, 1)
  write(0x7f50, 0x44)
  write(0x7f4a, 0x80)
  write(0x7f4b, 2)
  body({ code, write, read, wait })
  code.push(0x80,0xfe)
  if (code.length > 256) throw Error('WRAM program exceeds one page')
  rom.set(code, 0x1000)
  pages.forEach((words, page) => {
    if (words.length > 256) throw Error('CX4 program exceeds one page')
    words.forEach((word, i) => rom.writeUInt16LE(word, 0x10000 + page * 512 + 2*i))
  })
  return rom
}

export function transfer(pal, length, suspend = false) {
  const rom = host(pal, ({code, write, read, wait}) => {
    const fields = [0,0x90,2,length & 255,length >> 8,0,0x60,0]
    fields.forEach((v,i) => write(0x7f40+i,v))
    if (suspend) {
      write(0x7f55,0)
      read(0x7f5e,1)
      code.push(0xad,0x12,0x42,0x10,0xfb) // resume after first VBlank
      write(0x7f5d,0)
    }
    wait()
    for (let i=0; i<32; ++i) read(0x6000 + Math.floor(i*(length-1)/31),16+i)
    read(0x7f5e,2)
  }, [])
  for (let i=0; i<length; ++i) rom[0x11000+i] = (i*37 + 19) & 255
  return rom
}

// Launch from WRAM, return to the pad test only after the bus is free.
// Leave the completion IRQ asserted with the host interrupt mask set.
export function storageRom(pal, split) {
  const rom = host(pal, ({code, write, wait}) => {
    write(0x7f51, 0)
    write(0x7f4f, 0)
    wait()
    code.push(0x4c, 0, 0x80)
  }, [[0x8401, 0xe060, 0xfc00]], split)
  rom.copy(rom, 0x100, 0, 16)
  rom.set([0, 0x81], 0x7ffc)
  rom.set(cartridge().subarray(0, 0x100))
  return rom
}
