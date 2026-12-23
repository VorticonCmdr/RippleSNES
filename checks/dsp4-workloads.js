import { program, words, status, data } from './dsp4-rom.js'
import { road } from './dsp4-road-fixtures.js'
import { viewport } from './dsp4-scene.js'
import { race } from './dsp4-race.js'
import { cartridge, route } from './gear-input.js'

export function workload(id, pal = false) {
  if (['boot', 'single', 'split'].includes(id)) return race(pal, id === 'split')
  return program(pal, (h) => {
    const { code, dma, read } = h
    const loop = code.length
    if (id === 'ports') {
      read(status, 16)
      words(h, 0, 234, -234)
      dma(data, 4, 32, 0)
    } else if (id === 'road') {
      words(h, ...road(1, 76))
      dma(data, 394, 32, 0)
      words(h, 32768)
    } else if (id === 'sprites') {
      words(h, 3, 5, ...viewport, 100, 16384, 0, 0, -128, -80, 0x1000)
      for (let i = 0; i < 8; i++) {
        words(h, 0x2000, 0, i * 16)
        dma(data, 8, 32 + i * 8, 0)
      }
      words(h, 32768, 6)
      dma(data, 32, 96, 0)
    } else throw Error('unknown DSP-4 workload')
    code.push(0x4c, loop & 255, 128 + (loop >> 8))
  })
}
export const pad = (i) => [(i >> 3) & 1, (i >> 4) & 1]
export function windows(path) {
  if (path)
    return [false, true].map((dual) => [
      'gear-' + (dual ? 'split' : 'single'),
      { cartridge, mapper: 15, route: () => route(dual).slice(0, 8200) },
      7600,
      path,
    ])
  return ['boot', 'ports', 'road', 'sprites', 'single', 'split'].map((id) => [
    'dsp4-' + id,
    {
      cartridge: () => workload(id),
      mapper: 15,
      route: () => Array.from({ length: 1200 }, (_, i) => pad(i)),
      resets: id === 'boot' ? Array.from({ length: 299 }, (_, i) => 5 + 4 * i) : undefined,
    },
    600,
  ])
}
