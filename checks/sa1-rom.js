import { cartridge } from './cartridge.js'

const root = process.env.RIPPLE_SA1_PROBE || (process.env.RIPPLE_SA1_CPU === '1' ? 'build/g44' : 'build/g43')
export const probe = root + '/probe'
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
