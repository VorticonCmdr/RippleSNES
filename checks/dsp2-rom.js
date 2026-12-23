import { cartridge } from './cartridge.js'
import { image as board, small } from './dsp1-rom.js'
import { host } from './spc7110-rom.js'
import { site } from './gsu-session.js'
export { wram } from './spc7110-rom.js'

export const stage = Number(process.env.RIPPLE_DSP2 || 83)
export const probe = stage >= 88 ? site : 'build/g' + stage + '/probe'
export const control = stage >= 88 ? 'build/g88/g82' : 'build/g' + stage + '/g82'
export const image = (pal = false) => board({ ...small, ram: 5 }, pal)
export const program = (pal, assemble) => host(1, pal, assemble, image(pal), 0)
export const data = 0x208000,
  status = 0x20c000

export function storageRom(pal = false) {
  const rom = program(pal, ({ write, code }) => {
    write(0x700000, 0x5a)
    write(0xf07fff, 0xa5)
    for (const v of [3, 7, 5, 3, 1]) write(data, v)
    code.push(0x4c, 0, 0x80)
  })
  rom.copy(rom, 0x100, 0, 0x100)
  rom.set([0, 0x81], 0x7ffc)
  rom.set(cartridge().subarray(0, 0x100), 0)
  return rom
}
