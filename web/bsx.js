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

// Town saves belong to the BIOS. Flash and lock metadata belong to
// the original pack. Bind replay and state to both starting contents.
export async function mountBSX(c, media, saved = {}) {
  const { base, flash, receiver, seed, baseId, packId } = media
  const ram = new Uint8Array(32768)
  const info = new Uint8Array(68)
  info.fill(255, 0, 2)
  for (let i = 4; i < 68; i += 4) info[i] = 1
  if (saved.town) {
    if (
      saved.town.id !== baseId ||
      !(saved.town.bytes instanceof Uint8Array) ||
      saved.town.bytes.length !== ram.length
    )
      throw Error('Wrong BS-X town save.')
    ram.set(saved.town.bytes)
  }
  const body = new Uint8Array(base.length + flash.length + 5)
  body.set(base)
  body.set(flash, base.length)
  if (saved.pack) {
    const p = saved.pack
    if (
      p.id !== packId ||
      !flash.length ||
      !(p.bytes instanceof Uint8Array) ||
      p.bytes.length !== size ||
      !(p.info instanceof Uint8Array) ||
      p.info.length !== 68 ||
      p.info[2] ||
      p.info[3]
    )
      throw Error('Wrong BS-X pack save.')
    body.set(p.bytes, base.length)
    info.set(p.info)
  }
  body[body.length - 5] = receiver
  new DataView(body.buffer).setUint32(body.length - 4, seed, true)
  const original = new TextEncoder().encode(baseId + packId)
  const material = new Uint8Array(body.length + ram.length + info.length + original.length)
  let at = 0
  for (const part of [body, ram, info, original]) {
    material.set(part, at)
    at += part.length
  }
  const identity = await digest(material)
  const input = new Uint8Array(c.memory.buffer, c.rom_buffer(), c.rom_capacity())
  input.set(body)
  input.set(identity, body.length)
  if (c.load_bsx(base.length, flash.length, receiver, seed) !== 19)
    throw Error('Invalid BS-X selection.')
  new Uint8Array(c.memory.buffer, c.battery_buffer(), ram.length).set(ram)
  if (flash.length) new Uint8Array(c.memory.buffer, c.bsx_info(), info.length).set(info)
  return hex(identity)
}

export function exportBSX(c, { baseId, packId }) {
  const copy = (ptr, n) => new Uint8Array(c.memory.buffer, ptr, n).slice()
  const town = { id: baseId, bytes: copy(c.battery_buffer(), 32768) }
  const pack = c.bsx_flash()
    ? { id: packId, bytes: copy(c.bsx_flash(), size), info: copy(c.bsx_info(), 68) }
    : null
  return { town, pack }
}
