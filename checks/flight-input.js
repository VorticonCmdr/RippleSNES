// Fixed, one-based input timeline for the optional G31 test only.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

export const frames = 6400
export const steering = 5700
export const site = process.env.RIPPLE_SITE || 'build/g31/site'
export const digest = (data) => createHash('sha256').update(data).digest('hex')

export function cartridge(path) {
  if (!path) throw Error('Pass the local Star Fox USA 1.2 file as the last argument.')
  const file = readFileSync(path)
  const rom = file.length === 0x100200 ? file.subarray(512) : file
  if (digest(rom) !== '82e39dfbb3e4fe5c28044e80878392070c618b298dd5a267e5ea53c8f72cc548')
    throw Error('The flight recording expects Star Fox USA 1.2.')
  return rom
}

export function route() {
  const pad = new Uint16Array(frames)
  const press = (frame, duration, buttons) => pad.fill(buttons, frame - 1, frame - 1 + duration)
  const Y = 2, start = 8, up = 16, down = 32, left = 64, right = 128, A = 256
  // Leave the intro, start, accept Control A, move from Training to Game.
  for (const frame of [650, 1000, 1500, 1850]) press(frame, 24, start)
  press(1700, 18, down)
  press(2500, 32, start) // level one
  press(3350, 32, start) // leave the briefing
  // Same absolute frames for both cores, including after the launch.
  press(steering, 30, right)
  press(5750, 12, Y)
  press(5800, 40, left)
  press(5860, 18, down | left)
  press(5900, 12, Y)
  press(5960, 30, up | right)
  press(6040, 16, Y)
  press(6100, 10, A)
  press(6180, 10, Y)
  press(6240, 32, left)
  press(6300, 36, right | Y)
  return pad
}

export function recording(rom, pad) {
  const inputs = Array.from(pad, (v) => v.toString(16).padStart(3, '0') + ' 000\n').join('')
  return JSON.stringify([{ sha256: digest(rom), mapper: 5, pal: false, inputs }])
}
