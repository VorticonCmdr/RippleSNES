// File identities from Libretro's System.dat. Validate local files before
// touching the player. No network or browser storage access.
export function setaProbe(name, mapper, parts) {
  async function validate(program, data) {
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
  async function open(core, bytes, program, data) {
    const rom = new Uint8Array(bytes)
    if (![524288, 524800].includes(rom.length))
      throw Error('Expected a 512 KiB ' + name + ' cartridge.')
    const [code, table] = await validate(program, data)
    const combined = new Uint8Array(code.length + table.length)
    combined.set(code)
    combined.set(table, code.length)
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', combined))
    const input = new Uint8Array(core.memory.buffer, core.rom_buffer(), core.rom_capacity())
    input.set(rom)
    input.set(combined, rom.length)
    input.set(digest, rom.length + combined.length)
    if (core['load_' + name.toLowerCase()](rom.length, code.length, table.length) !== mapper)
      throw Error('Invalid ' + name + ' cartridge.')
    return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('')
  }

  // A movie carries only an identity alongside the standard cartridge fields.
  function movie(text, firmware) {
    const records = JSON.parse(text)
    if (
      !Array.isArray(records) ||
      records.length !== 1 ||
      records[0]?.mapper !== mapper ||
      !/^[a-f0-9]{64}$/.test(firmware) ||
      records[0].firmware !== firmware
    )
      throw Error('This replay needs different ' + name + ' firmware.')
    return text
  }
  return { validate, open, movie }
}
