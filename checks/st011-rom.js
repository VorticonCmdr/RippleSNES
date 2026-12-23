import { createHash } from 'node:crypto'
import { cartridge } from './cartridge.js'
import { host } from './spc7110-rom.js'
export { wram } from './spc7110-rom.js'
export const stage = Number(process.env.RIPPLE_ST011 || 125)
export const probe = 'build/g' + stage + '/probe'
export const control = 'build/g' + stage + '/g124'
export function image(pal = false) {
  const rom = cartridge(1, pal, 0, 1 << 19)
  rom.set([0x30, 0xf6, 9, 0], 0x7fd5)
  return rom
}
export const program = (pal, assemble) => host(1, pal, assemble, image(pal), 0)

// Test-only probe transport. Retail callers must pass st011Firmware's output.
export function install(c, rom, [code, data]) {
  const identity = createHash('sha256').update(code).update(data).digest()
  const input = Buffer.from(c.memory.buffer, c.rom_buffer(), c.rom_capacity())
  input.set(rom)
  input.set(code, rom.length)
  input.set(data, rom.length + code.length)
  input.set(identity, rom.length + code.length + data.length)
  return c.load_st011(rom.length, code.length, data.length)
}

export function fixture(words = []) {
  const code = Buffer.alloc(49152),
    data = Buffer.alloc(4096)
  words.forEach((op, i) => code.writeUIntLE(op, i * 3, 3))
  return [code, data]
}

export const ld = (dst, value) => 0xc00000 | ((value & 65535) << 6) | dst
export const jp = (condition, address) =>
  0x800000 | (condition << 13) | ((address & 2047) << 2) | ((address >> 11) & 3)
