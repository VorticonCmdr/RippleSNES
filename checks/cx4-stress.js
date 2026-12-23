import { host } from './cx4-rom.js'

// Execute from WRAM while the chip owns ROM. Count completions at $00:0000.
export const workloads = ['cache', 'dma', 'execute']
export function stress(kind, pal = false) {
  return host(pal, ({code, write, wait}) => {
    const loop = code.length
    if (kind === 'cache') write(0x7f48, 0)
    else if (kind === 'dma')
      [0, 0x90, 2, 0, 12, 0, 0x60, 0].forEach((v, i) => write(0x7f40 + i, v))
    else if (kind === 'execute') write(0x7f4f, 0)
    else throw Error('Unknown CX4 workload')
    wait()
    code.push(0xe6, 0, 0xd0, 2, 0xe6, 1, 0x4c, loop, 0x10)
  }, [Array.from({ length: 255 }, (_, i) => [0x8401, 0xe060, 0xa060][i % 3]).concat(0xfc00)])
}
