// Continue the G40 route after the steering check. Both drivers keep
// accelerating. Alternate directions every two seconds for camera motion.
import { cartridge, route, frames as previous } from '../checks/kart-input.js'

export const start = 2100
export const frames = 2900
export { cartridge }

export function race(players) {
  const pads = route(players)
  return Array.from({ length: frames }, (_, i) => {
    if (i < previous) return [pads[2 * i], pads[2 * i + 1]]
    const left = Math.floor((i - previous) / 120) % 2 === 0
    return [1 | (left ? 64 : 128), players === 2 ? 1 | (left ? 128 : 64) : 0]
  })
}
