import { cartridge } from './cartridge.js'
import { host } from './spc7110-rom.js'
import { site } from './gsu-session.js'
export { wram } from './spc7110-rom.js'
export const stage = Number(process.env.RIPPLE_ST010 || 99)
export const probe = stage >= 104 ? site : 'build/g' + stage + '/probe'
export const control = stage >= 104 ? 'build/g104/g98' : 'build/g' + stage + '/g98'
export const ram = 0x680000,
  enable = 0x600000
export function image(pal = false) {
  const rom = cartridge(1, pal, 0, 1 << 20)
  rom.set([0x30, 0xf6, 10, 0], 0x7fd5)
  return rom
}
export const program = (pal, assemble) => host(1, pal, assemble, image(pal), 0)
export function request({ write, code }, op, wait = true) {
  write(ram + 32, op)
  write(ram + 33, 128)
  if (wait) code.push(0xaf, 33, 0, 104, 0x30, 0xfa)
}
export const battery = (p) => Buffer.from(p.c.memory.buffer, p.c.battery_buffer(), 4096)

export function storageRom(pal = false) {
  const rom = program(pal, ({ write, code }) => {
    write(ram, 0x5a)
    write(ram + 4095, 0xa5)
    code.push(0x4c, 0, 0x80)
  })
  rom.copy(rom, 0x100, 0, 0x100)
  rom.set([0, 0x81], 0x7ffc)
  rom.set(cartridge().subarray(0, 0x100), 0)
  return rom
}
