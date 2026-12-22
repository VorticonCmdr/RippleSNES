import { cartridge } from './cartridge.js'

export const probe = 'build/g43/probe'
export const control = 'build/g43/g42'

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
