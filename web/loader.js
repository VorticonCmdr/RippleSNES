// A function returning i8x16.splat(0). Validation needs no network round trip.
export function supportsSimd() {
  // prettier-ignore
  return WebAssembly.validate(Uint8Array.of(
    0,97,115,109,1,0,0,0, 1,5,1,96,0,1,123, 3,2,1,0, 10,8,1,6,0,65,0,253,15,11,
  ))
}

export let loadedModule

async function instantiate(file) {
  const response = await fetch(file)
  if (!response.ok) throw Error('Could not load ' + file + '. Rebuild the site.')
  const { instance } = await WebAssembly.instantiateStreaming(response)
  loadedModule = file
  return instance.exports
}

export async function loadCore(preferSimd) {
  if (preferSimd && supportsSimd()) {
    try {
      return await instantiate('player-simd.wasm')
    } catch (error) {
      console.warn('SIMD build unavailable. Loading the scalar player.', error)
    }
  }
  return instantiate('player.wasm')
}

// A header identifies the likely board family. These diagnostics never
// enable a device or override the core's admission checks.
export function boardName(header) {
  const mode = header & 255
  const type = (header >>> 8) & 255
  const exponent = (header >>> 16) & 255
  const maker = header >>> 24
  if (type === 3) return mode === 0x30 ? 'DSP-4' : 'DSP-1'
  if (type === 5) {
    if (mode === 0x20) return 'DSP-2'
    return mode === 0x30 && maker === 0xb2 ? 'DSP-3' : 'DSP-1'
  }
  if ([0x13, 0x14, 0x15, 0x1a].includes(type) && [0x20, 0x30].includes(mode)) return 'Super FX'
  switch (header & 0xffff) {
    case 0x3423:
    case 0x3523:
      return 'SA-1'
    case 0xf320:
      return 'CX4'
    case 0x4332:
    case 0x4532:
      return 'S-DD1'
    case 0x2530:
      return 'OBC1'
    case 0x5535:
      return 'S-RTC'
    case 0xf53a:
      return 'SPC7110'
    case 0xf93a:
      return 'SPC7110 with RTC'
    case 0xf530:
      return 'ST018'
    case 0xf630:
      return exponent === 9 ? 'ST011' : 'ST010'
    default:
      return null
  }
}
