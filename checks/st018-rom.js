import { session } from './gsu-session.js'
import { createHash } from 'node:crypto'
import { cartridge } from './cartridge.js'
import { host } from './spc7110-rom.js'
export { wram } from './spc7110-rom.js'
export const stage = Number(process.env.RIPPLE_ST018 || 135)
export const probe = 'build/g' + stage + '/probe'
export function image(pal = false) {
  const rom = cartridge(1, pal, 0, 524288)
  rom[0x7fbf] = 2
  rom.set([0x30, 0xf5, 9, 3], 0x7fd5)
  return rom
}
export const program = (pal, assemble) => host(1, pal, assemble, image(pal), 0)

// Test-only probe transport. Retail callers must pass st018Firmware's output.
export function install(c, rom, [code, data]) {
  const identity = createHash('sha256').update(code).update(data).digest()
  const input = Buffer.from(c.memory.buffer, c.rom_buffer(), c.rom_capacity())
  input.set(rom)
  input.set(code, rom.length)
  input.set(data, rom.length + code.length)
  input.set(identity, rom.length + code.length + data.length)
  return c.load_st018(rom.length, code.length, data.length)
}

export function fixture(words = []) {
  const code = Buffer.alloc(131072),
    data = Buffer.alloc(32768)
  words.forEach((op, i) => code.writeUInt32LE(op >>> 0, i * 4))
  return [code, data]
}

export function start(
  file,
  { rom, pair },
  root = 'build/g' + (process.env.RIPPLE_ST018 || 140) + '/probe',
) {
  return session(file, rom, root, 18, (c) => install(c, rom, pair))
}

export const status = 0x3804,
  hostPort = 0x3802,
  reply = 0x3800
export function wait({ code }, mask, value) {
  // LDA status / AND / CMP / BNE back
  code.push(0xad, 4, 0x38, 0x29, mask, 0xc9, value, 0xd0, 0xf7)
}
export function echo(pal = false) {
  const pair = fixture([
    0xe3a00101, // r0 = bridge base
    0xe5d01020,
    0xe3110008,
    0x0afffffc, // poll input
    0xe5d02010,
    0xe222205a, // read and XOR with $5a
    0xe5c02000,
    0xe5c02010, // post reply and signal
    0xeafffffe,
  ])
  const rom = program(pal, (h) => {
    const { write, read, dma } = h
    write(status, 1)
    read(status, 0)
    write(status, 0)
    wait(h, 128, 128)
    write(hostPort, 0x9a)
    wait(h, 5, 5)
    read(status, 1)
    dma(reply, 1, 2)
    read(status, 3)
    read(hostPort, 4)
    read(status, 5)
  })
  return { rom, pair }
}
