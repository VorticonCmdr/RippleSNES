import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

export function cartridge(path) {
  if (!path) throw Error('Pass the local Super Mario Kart USA revision 0 cartridge.')
  const bytes = readFileSync(path)
  const rom = bytes.length === 0x80200 ? bytes.subarray(512) : bytes
  assert.equal(createHash('sha256').update(rom).digest('hex'),
    '2ada8919688087be60a6a48cace8f877add60c45d2e5d09e2442faa55be62a49', 'route revision')
  return rom
}

export const frames = 2360, steer = 2120
// One-based frame numbers. Press B to confirm. With clear RAM the cursor
// starts on 2P. The second player moves right once to choose Yoshi.
export function route(players, omit = 0) {
  const pads = new Uint16Array(frames * 2)
  function press(frame, button, port = 1, duration = 8) {
    for (let i = frame - 1; i < Math.min(frames, frame - 1 + duration); ++i)
      pads[2 * i + port - 1] |= button
  }
  press(400, 8)
  if (players === 1) press(450, 16)
  for (const f of [490, 580, 670, 760, 950, 1040]) press(f, 1)
  if (players === 2) {
    press(1000, 128, 2)
    press(1080, 1, 2)
    press(1180, 1, 2)
    for (const f of [1280, 1370, 1460]) press(f, 1)
  } else {
    for (const f of [1130, 1220, 1310, 1400]) press(f, 1)
  }
  for (let port = 1; port <= players; ++port) {
    press(players === 1 ? 1870 : 2030, 1, port, frames)
    if (port !== omit) press(steer, port === 1 ? 128 : 64, port, 45)
  }
  return pads
}

export function run(p, pads, f) {
  return p.t.run(pads[f * 2 - 2], pads[f * 2 - 1])
}
