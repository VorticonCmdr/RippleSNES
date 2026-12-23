import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
export function cartridge(path) {
  const b = readFileSync(path)
  const rom = b.length === 0x100200 ? b.subarray(512) : b
  assert.equal(
    createHash('sha256').update(rom).digest('hex'),
    '6be49983976564f1fd9eff2f14f5bb41d3a0ff48573e39318088ecce286aca62',
    'Expected Top Gear 3000 USA rev 0',
  )
  return rom
}

// Controller changes in one-based frames, obtained by steering from
// visible road markings. Negative starts indicate left, positive right.
const turns = [
  -7063, 7141, -7146, 7156, -7287, 7289, 7595, 7707, 7929, 8037, 8076, 8082, 8088, 8091, 8101, 8104,
  8110, 8116, 8122, 8128, 8134, 8140, 8146, 8151, 8156, 8164, 8206, 8209, 8215, 8220, -8231, 8256,
  8308, 8333, 8381, 8384, 8386, 8493, 8708, 8711, 8713, 8818, 9165, 9189, 9206, 9306, 9490, 9606,
  -9663, 9666, 9669, 9676, 9685, 9688, 9694, 9701, 9710, 9713, 9737, 9740, 9749, 9755, 9760, 9763,
  -9852, 9882, 9940, 9966, 10021, 10024, 10026, 10134, 10317, 10320, 10322, 10354, 10360, 10363,
  10366, 10439, -10583, 10585, -10595, 10600, -10603, 10615, -10622, 10633, 10859, 10979, 11177,
  11237, 11240, 11249, 11261, 11300, 11369, 11372, 11378, 11385, 11391, 11398, 11404, 11413, 11419,
  11422, 11431, 11437, 11443, 11446, -11540, 11569,
]
export function route(dual = false) {
  const pads = Array.from({ length: 11600 }, () => [0, 0])
  function hold(start, end, a, b = a) {
    for (let i = start - 1; i < end; i++) pads[i] = [a, dual ? b : 0]
  }
  for (const i of [3750, 4160, 4400, 4600, 4930, 5200, 6300]) hold(i, i + 5, 1, i <= 4160 ? 0 : 1)
  for (const i of [
    4000,
    ...(dual ? [4050, 4100] : []),
    4700,
    4750,
    4800,
    5700,
    5780,
    5860,
    5940,
    6020,
    6100,
    6180,
  ])
    hold(i, i + 5, 32, i <= 4100 ? 0 : 32)
  hold(5650, 5655, 8)
  hold(6600, dual ? 6801 : 6800, 1)
  hold(6802, pads.length, 512)
  if (dual) {
    hold(7500, 7600, 640, 512)
    hold(7610, 7710, 512, 640)
    hold(8050, 8180, 640)
    hold(8720, 8840, 640, 512)
    hold(9330, 9470, 640)
  } else
    for (let i = 0; i < turns.length; i += 2)
      hold(Math.abs(turns[i]), turns[i + 1] - 1, turns[i] < 0 ? 576 : 640)
  return pads
}
