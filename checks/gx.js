import { cartridge, route } from './gx-input.js'
import { compareGX } from './gx-compare.js'
import { crc32 } from 'node:zlib'
import { battery } from './dsp3-rom.js'
import { buildAdapter } from './flight-snes9x.js'
const ref = !!process.env.GX_REFERENCE
if (ref) buildAdapter('gx')
const report = await compareGX(
  cartridge(process.argv[2]),
  route(+process.env.FRAMES || 29000),
  process.env.RIPPLE_SITE || 'build/g122/probe',
  ref,
  (i, p) => {
    if (
      [
        3, 1200, 2400, 2520, 2600, 3700, 5100, 7200, 17000, 24800, 26000, 26800, 28000, 29000,
      ].includes(i)
    )
      console.log(i, crc32(p.video()), crc32(battery(p)))
  },
)
console.log(report)
