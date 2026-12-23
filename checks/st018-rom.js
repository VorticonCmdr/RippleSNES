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
