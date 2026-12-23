import { image as board, small } from './dsp1-rom.js'
import { host } from './spc7110-rom.js'
import { site } from './gsu-session.js'
export { wram } from './spc7110-rom.js'
export const stage = Number(process.env.RIPPLE_DSP3 || 115)
export const probe = stage >= 123 ? site : 'build/g' + stage + '/probe'
export const control = 'build/g' + Math.min(stage, 123) + '/g114'
export function image(pal = false) {
  const rom = board({ ...small, mode: 48, ram: 3 }, pal)
  rom[0x7fda] = 178
  return rom
}
export const program = (pal, assemble) => host(1, pal, assemble, image(pal), 0)
export const data = 0x208000,
  status = 0x20c000,
  ram = 0x700000
export function words({ write }, ...values) {
  for (const v of values) write(data, v, 2)
}
export const battery = ({ c }) => Buffer.from(c.memory.buffer, c.battery_buffer(), c.battery_size())
