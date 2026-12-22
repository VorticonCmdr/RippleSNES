import { sound } from '../lab/suite.js'
import { boardRom } from './gsu-rom.js'

// The CPU runs from ROM, the GSU works from cache on shared RAM and
// the SPC700 plays echo. All three execute across frame boundaries.
export function concurrent(pal = false, exponent = 10) {
  const rom = boardRom(exponent, pal)
  const code = [0x78]
  const write = (address, value) => code.push(0xa9, value, 0x8d, address & 255, address >> 8)
  const kernel = [
    0xfc, 255, 255, 0xfd, 6, 0, // IWT R12,65535 / IWT R13,6
    0xa0, 3, 0x4e, 0x4c,        // IBT R0,3 / COLOR / PLOT
    0x3d, 0x4c, 0x3c, 1, 0, 1, // RPIX / LOOP / NOP / STOP / NOP
  ]
  kernel.forEach((v, i) => write(0x3100 + i, v))
  write(0x303a, 11) // 8 bpp, RAN
  write(0x301f, 0)
  const upload = sound(true)
  const loop = upload.indexOf(Buffer.from([0x80, 0xfe]))
  if (loop < 0) throw Error('Missing SPC upload terminator')
  code.push(...upload.subarray(0, loop), 0x4c, 0, 0x80) // enter the two-pad program
  rom.set(code, 0x1000)
  rom.set([0, 0x90], 0x7ffc)
  return rom
}

// Add an extended expansion header to a generated program.
export function variant(rom, { ram, battery = false, special = false }) {
  rom[0x7fbd] = ram
  rom[0x7fd6] = battery ? 0x15 : 0x14
  rom[0x7fd8] = special ? 0x10 : 0
  rom[0x7fda] = 0x33
  return rom
}
