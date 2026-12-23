import { scene } from './dsp3-scene.js'
import { cartridge, route } from './gx-input.js'
export function windows(path) {
  if (path) return [['gx-turn', { cartridge, mapper: 16, route: () => route(5600) }, 5000, path]]
  return ['boot', 'poll', 'decode', 'bitmap', 'grid', 'scene'].map((id) => [
    'dsp3-' + id,
    {
      cartridge: () => scene(id),
      mapper: 16,
      route: () => Array.from({ length: 1200 }, (_, i) => [(i >> 3) & 1, 0]),
      resets: id === 'boot' ? Array.from({ length: 299 }, (_, i) => 5 + 4 * i) : undefined,
    },
    600,
  ])
}
