// Opt in with ?record. Record what the core consumes, including frames run
// between paints. Only a digest, filename, mapping and port samples are exported.
export function recorder(button) {
  let header, bytes, masks
  button.hidden = false
  button.disabled = true
  button.onclick = () => {
    const json = JSON.stringify([{ ...header, inputs: masks.join('') }])
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
    link.download = 'recorded.ripple.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }
  const hex = (n) => n.toString(16).padStart(3, '0')
  return {
    async identify(data) {
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
      return Array.from(digest, (x) => x.toString(16).padStart(2, '0')).join('')
    },
    begin(rom, sha256, mapper, pal, data) {
      header = { id: 'recorded', rom, sha256, mapper, pal }
      bytes = data
      masks = []
      button.disabled = true
    },
    frame(p1, p2) {
      masks.push(hex(p1) + ' ' + hex(p2) + '\n')
      if (masks.length === 1) button.disabled = false
    },
    // Recordings always start from power-on with blank cartridge RAM.
    restart(core) {
      if (core) {
        new Uint8Array(core.memory.buffer, core.rom_buffer(), bytes.length).set(bytes)
        if (!core.load_rom(bytes.length)) throw Error('Could not reload recording cartridge.')
      }
      masks = []
      button.disabled = true
      return bytes
    },
  }
}
