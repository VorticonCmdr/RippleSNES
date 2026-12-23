import { cartridge } from './cartridge.js'
import { program, fixture, wait, status, reply, hostPort } from './st018-rom.js'
export { start } from './st018-rom.js'

// The ARM leaves a reply waiting while the host displays a red backdrop.
// Press B to read it, acknowledge with the same byte and start calculation.
export function scene(pal) {
  const controller = cartridge().subarray(0, 0x100)
  const loop = controller.indexOf(Buffer.from([0x8d, 0, 0x21, 0x4c])) + 3
  const back = controller.subarray(loop, loop + 3)
  const rom = program(pal, (h) => {
    const { code, read, write, dma } = h
    code.length = 0
    code.push(...controller.subarray(0, loop))
    code.push(0xa5, 0, 0xf0, 4, 0xa5, 32, 0xf0, 3, ...back)
    wait(h, 129, 129)
    read(reply, 32)
    code.push(0x8d, 2, 0x38)
    wait(h, 5, 5)
    dma(reply, 1, 33)
    read(hostPort, 34)
    read(status, 35)
    code.push(0xa5, 32, 0x8f, 0, 0, 0x70, 0xa5, 33, 0x8f, 0, 16, 0x70, ...back)
  })
  const pair = fixture([
    0xe3a00101,
    0xe3a0320e, // r0=bridge r3=RAM
    0xe3a0105c,
    0xe5c01000, // post first byte
    0xe5d01020,
    0xe3110008,
    0x0afffffc, // poll input
    0xe5d02010,
    0xe22220ff,
    0xe5c02000,
    0xe5c02010, // invert, reply and signal
    0xe3a05003,
    0xe2844001,
    0xe0070594,
    0xe5837000,
    0xeafffffb, // counter, multiply, store
  ])
  return { rom, pair }
}

export const battery = (p) => Buffer.from(p.c.memory.buffer, p.c.battery_buffer(), 8192)
export function device(snapshot) {
  const bytes = Buffer.from(snapshot.bytes)
  const end = bytes.readUInt32LE(8)
  const tail = end - 264
  return {
    bytes,
    tail,
    ram: bytes.subarray(tail - 16384, tail),
    phase: bytes.readUInt32LE(tail + 32),
    status: bytes.readUInt32LE(tail + 44),
    boot: bytes.readUInt32LE(tail + 60),
    pending: bytes.readUInt32LE(end - 24),
  }
}
