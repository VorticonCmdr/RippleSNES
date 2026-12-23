import { image as board, small } from './dsp1-rom.js'
import { host } from './spc7110-rom.js'
import { site } from './gsu-session.js'
export { wram } from './spc7110-rom.js'

export const stage = Number(process.env.RIPPLE_DSP2 || 83)
export const probe = stage >= 88 ? site : 'build/g' + stage + '/probe'
export const control = stage >= 88 ? 'build/g88/g82' : 'build/g' + stage + '/g82'
export const image = (pal = false) => board({ ...small, ram: 5 }, pal)
export const program = (pal, assemble) => host(1, pal, assemble, image(pal), 0)
export const data = 0x208000, status = 0x20c000
