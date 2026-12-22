// Fixed input recording for the optional local NTSC test, never used for admission.
import { readFileSync } from 'node:fs'
import { digest } from './flight-input.js'

export const frames = 1500, steering = 950
export function cartridge(path) {
  if (!path) throw Error('Pass the local Doom USA revision 0 cartridge.')
  const file = readFileSync(path)
  const rom = file.length === 0x200200 ? file.subarray(512) : file
  if (digest(rom) !== 'd45e26eb10c323ecd480e5f2326b223e29264c3adde67f48f0d2791128e519e8')
    throw Error('The recording expects Doom USA revision 0.')
  return rom
}

export function route() {
  const pad = new Uint16Array(frames)
  function press(frame, count, value) { pad.fill(value, frame - 1, frame - 1 + count) }
  for (const frame of [300, 450, 600, 750]) press(frame, 12, 8)
  press(steering, 130, 16) // forward
  press(1090, 60, 128) // turn right
  press(1160, 80, 2) // fire
  press(1270, 45, 64)
  press(1330, 50, 16)
  press(1400, 12, 8) // pause
  press(1460, 12, 8)
  return pad
}
