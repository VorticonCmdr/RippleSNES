import { cartridge } from './cartridge.js'
import { host } from './spc7110-rom.js'
import { site } from './gsu-session.js'
export { wram } from './spc7110-rom.js'
export const stage = Number(process.env.RIPPLE_OBC1 || 90)
export const probe = stage >= 97 ? site : 'build/g' + stage + '/probe'
export const control = stage >= 97 ? 'build/g97/g89' : 'build/g' + stage + '/g89'
export function image(pal = false, plain = false) {
  const rom = cartridge(1, pal, 0, 0x200000)
  rom.set([0x30, plain ? 0 : 0x25, 11, plain ? 0 : 3], 0x7fd5)
  return rom
}
export const program = (pal, assemble, plain = false) =>
  host(2, pal, assemble, image(pal, plain), 0)
