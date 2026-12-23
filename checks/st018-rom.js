import { createHash } from 'node:crypto'
import { cartridge } from './cartridge.js'
import { host } from './spc7110-rom.js'
export { wram } from './spc7110-rom.js'
export const stage = Number(process.env.RIPPLE_ST018 || 135)
export const probe = 'build/g' + stage + '/probe'
export function image(pal = false) {
  const rom = cartridge(1, pal, 0, 524288)
  rom[0x7fbf] = 2
  rom.set([0x30, 0xf5, 9, 3], 0x7fd5)
  return rom
}
export const program = (pal, assemble) => host(1, pal, assemble, image(pal), 0)

// Test-only probe transport. Retail callers must pass st018Firmware's output.
export function install(c, rom, [code, data]) {
  const identity = createHash('sha256').update(code).update(data).digest()
  const input = Buffer.from(c.memory.buffer, c.rom_buffer(), c.rom_capacity())
  input.set(rom)
  input.set(code, rom.length)
  input.set(data, rom.length + code.length)
  input.set(identity, rom.length + code.length + data.length)
  return c.load_st018(rom.length, code.length, data.length)
}

export function fixture(words = []) {
  const code = Buffer.alloc(131072),
    data = Buffer.alloc(32768)
  words.forEach((op, i) => code.writeUInt32LE(op >>> 0, i * 4))
  return [code, data]
}
