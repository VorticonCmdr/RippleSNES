import { cartridge } from './cartridge.js'
import { site } from './gsu-session.js'
import { host } from './spc7110-rom.js'
export { wram } from './spc7110-rom.js'

export const stage = Number(process.env.RIPPLE_SRTC || 77)
export const probe = stage >= 81 ? site : 'build/g' + stage + '/probe'
export const control = stage >= 81 ? 'build/g81/g76' : 'build/g' + stage + '/g76'
export function image(pal = false) {
  const rom = cartridge(3, pal, 0, 0x500000)
  rom.set([0x35, 0x55, 13, 3, pal ? 2 : 0, 0x33], 0x40ffd5)
  return rom
}
export function program(pal, assemble) {
  return host(4, pal, assemble, image(pal), 0x408000)
}
