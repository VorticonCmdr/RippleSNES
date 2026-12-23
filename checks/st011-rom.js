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
