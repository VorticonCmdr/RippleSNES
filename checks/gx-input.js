import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
export function cartridge(path) {
  const b = readFileSync(path)
  const rom = b.length === 0x100200 ? b.subarray(512) : b
  assert.equal(
    createHash('sha256').update(rom).digest('hex'),
    '0cfea1ceee12d8276fedaf08f64e9413dccbd71ab83ae404b10276b893d46f6d',
    'Expected SD Gundam GX Japan rev 0',
  )
  return rom
}
export function route(n = 5300) {
  const pads = Array.from({ length: n }, () => [0, 0])
  for (const [a, b, v] of [
    [1000, 1005, 8],
    [1150, 1155, 256],
    [1255, 1266, 16],
    [1285, 1288, 256],
    [1350, 1353, 1],
    [1460, 1462, 8],
    [1550, 1552, 8],
    [1660, 1665, 8],
    [2405, 2407, 256],
    [2455, 2457, 256],
    [2510, 2525, 128],
    [2560, 2562, 256],
    [2680, 2682, 1],
    [2730, 2732, 8],
    [3010, 3012, 1],
    [3060, 3062, 1],
    [3120, 3122, 8],
    [3305, 3356, 16],
    [3360, 3380, 64],
    [3395, 3398, 256],
    [3475, 3478, 256],
    [3610, 3613, 512],
    [3730, 3764, 32],
    [3780, 3783, 256],
    [3850, 3852, 8],
  ])
    for (let i = a; i <= Math.min(b, n); i++) pads[i - 1][0] = v
  return pads
}
