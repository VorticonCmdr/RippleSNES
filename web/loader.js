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
