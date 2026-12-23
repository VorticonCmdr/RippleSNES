// File identities from Libretro's System.dat. Validate local files before
// touching the player. No network or browser storage access.
const parts = [
  ['st011.program.rom', 49152, '375eca92592621e83881f3a9d7fd5ea3e5b306dc'],
  ['st011.data.rom', 4096, '798ab84110ca93a6e73a540f4146d21f8d9e1442'],
]

export async function st011Firmware(program, data) {
  const copies = [program, data].map((bytes, i) => {
    const [name, length] = parts[i]
    if (!(bytes instanceof Uint8Array) || bytes.length !== length)
      throw Error('Expected ' + name + ' (' + length + ' bytes).')
    return new Uint8Array(bytes)
  })
  for (const [i, bytes] of copies.entries()) {
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-1', bytes))
    const hex = Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('')
    if (hex !== parts[i][2]) throw Error('Unrecognized ' + parts[i][0] + '.')
  }
  return copies
}

// For isolated probes until the retail replay passes. Validate before
// staging anything, including when a user cancels the second file dialog.
export async function openSt011(core, bytes, program, data) {
  const rom = new Uint8Array(bytes)
  if (![524288, 524800].includes(rom.length)) throw Error('Expected a 512 KiB ST011 cartridge.')
  const [code, table] = await st011Firmware(program, data)
  const combined = new Uint8Array(code.length + table.length)
  combined.set(code)
  combined.set(table, code.length)
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', combined))
  const input = new Uint8Array(core.memory.buffer, core.rom_buffer(), core.rom_capacity())
  input.set(rom)
  input.set(combined, rom.length)
  input.set(digest, rom.length + combined.length)
  if (core.load_st011(rom.length, code.length, table.length) !== 17)
    throw Error('Invalid ST011 cartridge.')
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('')
}

// A movie carries only an identity alongside the standard cartridge fields.
export function checkSt011Movie(text, firmware) {
  const records = JSON.parse(text)
  if (
    !Array.isArray(records) ||
    records.length !== 1 ||
    records[0]?.mapper !== 17 ||
    !/^[a-f0-9]{64}$/.test(firmware) ||
    records[0].firmware !== firmware
  )
    throw Error('This replay needs different ST011 firmware.')
  return text
}
