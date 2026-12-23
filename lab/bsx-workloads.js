import { bios, size, start } from '../checks/bsx-rom.js'
import { scene } from '../checks/bsx-scene.js'
export const workloads = ['bios', 'mapping', 'pack', 'poll', 'rewind']
export function workload(name, file, root) {
  return start(file, program(name), root)
}
export function program(name) {
  if (name === 'pack' || name === 'rewind') return scene()
  const pack = Buffer.alloc(size, 255)
  const rom = bios(({ read, write, code }) => {
    if (name === 'poll') {
      write(0x0c5000, 128)
      write(0x0e5000, 128)
      write(0xc00000, 0x70)
    }
    const loop = code.length
    if (name === 'mapping')
      for (const v of [0, 128]) {
        write(0x045000, v)
        write(0x0e5000, 128)
        read(0xf00000, 10)
      }
    else read(name === 'poll' ? 0xc00000 : 0x808000, 11)
    code.push(0x4c, loop & 255, 128 + (loop >> 8))
  })
  return { rom, pack }
}
