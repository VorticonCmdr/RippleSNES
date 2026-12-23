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

// Boot once into a partial serial transaction, then use the pad test.
export function storageRom(pal = false, writing = false) {
  const rom = program(pal, ({ write, read, code }) => {
    write(0x206000, 0x5a)
    write(0xa07fff, 0xa5)
    if (writing) for (const v of [14, 0, 7]) write(0x2801, v)
    else {
      write(0x2801, 13)
      read(0x2800, 0x10000)
    }
    code.push(0x4c, 0, 0x80)
  })
  rom.copy(rom, 0x408100, 0x408000, 0x408100)
  rom.set([0, 0x81], 0x40fffc)
  rom.set(cartridge().subarray(0, 0x100), 0x408000)
  return rom
}
