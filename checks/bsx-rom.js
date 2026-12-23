import { cartridge } from './cartridge.js'
import { host } from './spc7110-rom.js'
import { session } from './gsu-session.js'
import { createHash } from 'node:crypto'
export { wram } from './spc7110-rom.js'
export const size = 1 << 20
export const root = 'build/g' + (process.env.RIPPLE_BSX || 153) + '/probe'
export function bios(assemble = () => {}) {
  const b = cartridge(1, false, 0, size)
  b.set([0x20, 0, 10, 5, 0], 0x7fd5)
  return host(1, false, assemble, b, 0)
}
export function install(c, b, pack = null, receiver = 1, seed = 0) {
  const bytes = Buffer.alloc(size + (pack?.length || 0) + 5)
  bytes.set(b)
  if (pack) bytes.set(pack, size)
  bytes[bytes.length - 5] = receiver
  bytes.writeUInt32LE(seed, bytes.length - 4)
  const input = Buffer.from(c.memory.buffer, c.rom_buffer(), c.rom_capacity())
  input.set(bytes)
  input.set(createHash('sha256').update(bytes).digest(), bytes.length)
  return c.load_bsx(size, pack?.length || 0, receiver, seed)
}
export function start(file, { rom = bios(), pack, receiver, seed } = {}, path = root) {
  return session(file, rom, path, 19, (c, b) => install(c, b, pack, receiver, seed))
}
