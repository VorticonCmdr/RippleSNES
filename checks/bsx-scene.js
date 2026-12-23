import { cartridge } from './cartridge.js'
import { bios, size } from './bsx-rom.js'

// The next opcode after the commit is fetched from the pack. It calls
// the upper BIOS mirror to issue flash commands outside the pack array.
export function scene() {
  const pack = Buffer.alloc(size, 255)
  const rom = bios(({ read, write, code, rom }) => {
    read(0x105000, 32)
    read(0xcf1234, 33)
    write(0x700000, 61)
    write(0x075000, 0)
    write(0x0c5000, 128)
    write(0x0d5000, 128)
    read(0x075000, 34)
    write(0x0e5000, 128)
    pack.set([0xa9, 0x5a, 0x8f, 0, 0x50, 0x10, 0x5c, 0, 0x82, 0x80], 0x8000 + code.length)
    const save = bios(({ read, write, code }) => {
      read(0x075000, 35)
      read(0x700000, 36)
      write(0xc00000, 0x40)
      write(0xcf1234, 0x36)
      read(0xc00000, 37)
      write(0xc00000, 0xff)
      read(0xcf1234, 38)
      code.push(0x5c, 0, 0x80, 0)
    })
    rom.set(save.subarray(0, 128), 0x200)
  })
  const pad = cartridge().subarray(0, 64)
  // Keep room for the original continuation stub.
  const offset = 0x100
  const loop = pad.indexOf(Buffer.from([0x4c]))
  pad[loop + 2] = 0x81
  pack.set([0x4c, 0, 0x81], 0x8000)
  pack.set(pad, 0x8000 + offset)
  return { rom, pack }
}
