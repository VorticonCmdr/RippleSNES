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
    const hex = Array.from(hash, b => b.toString(16).padStart(2, '0')).join('')
    if (hex !== parts[i][2]) throw Error('Unrecognized ' + parts[i][0] + '.')
  }
  return copies
}
