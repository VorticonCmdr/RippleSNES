// Isolated BS-X media loader. The public player never imports this module.
// SHA-1 identifies the published BS-X.bin in Libretro dat/System.dat.
const firmware = '604556b2e62860af18db5a77f2956ebc75450020'
const size = 1 << 20
const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
async function digest(bytes, algorithm = 'SHA-256') {
  return new Uint8Array(await crypto.subtle.digest(algorithm, bytes))
}
function image(bytes, role) {
  if (!(bytes instanceof Uint8Array) || (bytes.length !== size && bytes.length !== size + 512))
    throw Error('Expected a 1 MiB BS-X ' + role + '.')
  return new Uint8Array(bytes.subarray(bytes.length - size))
}

// Tests provide their own generated firmware identity. Never infer a board
// from a .bs extension or map a pack as an ordinary cartridge.
export function bsxLoader(expected = firmware) {
  return async function prepare({ bios, pack, slot, receiver = 1, seed = 0 }) {
    const base = image(bios, 'BIOS')
    if (!['empty', 'blank', 'pack'].includes(slot) || (slot === 'pack') !== (pack != null))
      throw Error('Choose an empty slot, new blank pack or local pack.')
    if (![0, 1, 2].includes(receiver) || !Number.isInteger(seed) || seed < 0 || seed >= 86400)
      throw Error('Invalid receiver or time seed.')
    const flash =
      slot === 'pack' ? image(pack, 'pack') : new Uint8Array(slot === 'blank' ? size : 0).fill(255)
    if (hex(await digest(base, 'SHA-1')) !== expected) throw Error('Unrecognized BS-X BIOS.')
    if (flash.length && hex(await digest(flash, 'SHA-1')) === expected)
      throw Error('BIOS in pack slot.')
    const baseId = hex(await digest(base)),
      packId = hex(await digest(flash))
    return { base, flash, receiver, seed, baseId, packId }
  }
}
export const prepareBSX = bsxLoader()

export async function mountBSX(c, media) {
  const { base, flash, receiver, seed } = media
  const body = new Uint8Array(base.length + flash.length + 5)
  body.set(base)
  body.set(flash, base.length)
  body[body.length - 5] = receiver
  new DataView(body.buffer).setUint32(body.length - 4, seed, true)
  const identity = await digest(body)
  const input = new Uint8Array(c.memory.buffer, c.rom_buffer(), c.rom_capacity())
  input.set(body)
  input.set(identity, body.length)
  if (c.load_bsx(base.length, flash.length, receiver, seed) !== 19)
    throw Error('Invalid BS-X selection.')
  return hex(identity)
}
