import { image as board, small } from './dsp1-rom.js'
import { host } from './spc7110-rom.js'
import { site } from './gsu-session.js'
export { wram } from './spc7110-rom.js'
export const stage = Number(process.env.RIPPLE_DSP4 || 106)
export const probe = stage >= 113 ? site : 'build/g' + stage + '/probe'
export const control = 'build/g' + Math.min(stage, 113) + '/g105'
export const image = (pal = false) => board({ ...small, mode: 48 }, pal)
export const program = (pal, assemble) => host(1, pal, assemble, image(pal), 0)
export const data = 0x308000,
  status = 0x30c000
export function words({ write }, ...values) {
  for (const v of values) write(data, v, 2)
}
