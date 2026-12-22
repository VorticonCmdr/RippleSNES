import { cartridge } from './cartridge.js'

const root = process.env.RIPPLE_SA1_PROBE || (process.env.RIPPLE_SA1_CPU === '1' ? 'build/g44' : 'build/g43')
export const probe = process.env.RIPPLE_SA1_PLAYER ? process.env.RIPPLE_SITE || 'build/site' : root + '/probe'
export const control = root + '/g42'

export function image(pal = false, size = 10, ram = 3, type = 0x35) {
  const rom = cartridge(1, pal, 0, 1024 << size)
  rom.set([0x23, type, size, ram], 0x7fd5)
  return rom
}

// Inspect the end of the LakeSnes section, before player extensions.
// The probe stores the vector selected on the first release separately
// from the writable vector registers.
export function handoff({ bytes }) {
  const state = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length)
  const end = state.readUInt32LE(8)
  return {
    vectors: [...state.subarray(end - 11, end - 5)],
    sie: state[end - 5],
    ccnt: state[end - 4],
    entry: state.readUInt16LE(end - 3),
    released: state[end - 1],
  }
}

// The cartridge CPU writes the battery endpoints and asserts the host
// interrupt. The host keeps IRQ masked while running the controller demo.
export function storageRom(pal, backed = true) {
  const rom = image(pal, 10, 3, backed ? 0x35 : 0x34)
  rom.set([0, 0x81], 0x7ffc)
  rom.set([
    0x78, 0xa9,0x80,0x8d,1,0x22, 0xa9,0x90,0x8d,4,0x22, 0x9c,0,0x22,
    0xad,0,0x23,0x29,1,0xf0,0xf9, 0x4c,0,0x80,
  ], 0x100)
  rom.set([
    0xa9,0x80,0x8d,0x27,0x22, 0xa9,0x5a,0x8d,0,0x60, 0xa9,0xa5,0x8d,255,0x7f,
    0xa9,0x81,0x8d,9,0x22, 0xcb,0x80,0xfd,
  ], 0x1000)
  return rom
}
