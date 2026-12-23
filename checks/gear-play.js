import { cartridge, route } from './gear-input.js'
import { compareGear } from './gear-compare.js'
import { probe } from './dsp4-rom.js'
import { crc32 } from 'node:zlib'
import assert from 'node:assert/strict'
const rom = cartridge(process.argv[2])
const checkpoints = new Map([
  [4200, [1934083551, 1669767189]],
  [5200, [4135437239, 4135437239]],
  [6800, [2123277598, 1404772620]],
  [7600, [4064017343, 3784012164]],
  [8800, [714470323, 3822590029]],
  [9200, [375034281, 2633234950]],
  [10400, [4043982030, 1354495582]],
  [11600, [1724054663, 1629958206]],
])
for (const dual of [false, true]) {
  const result = await compareGear(rom, route(dual), probe, true, (i, p) => {
    if (checkpoints.has(i)) assert.equal(crc32(p.video()), checkpoints.get(i)[+dual], 'frame ' + i)
  })
  console.log(dual ? 'split' : 'full', result)
}
