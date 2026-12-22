// Canonical 512 x 480 view, including borders. Expansion is verification
// work only. This function also runs in the browser outside timed blocks.
export function normalizedPixels(core, scratch) {
  const width = core.frame_width?.() ?? 512
  const height = core.frame_height?.() ?? 480
  const memory = core.memory.buffer
  const ptr = core.framebuffer()
  if (width === 512 && height === 480) return new Uint32Array(memory, ptr, 512 * 480)
  if (width !== 256 || height !== 240) throw Error('Unexpected framebuffer dimensions')
  const src = new Uint32Array(memory, ptr, 256 * 240)
  for (let y = 0; y < 240; y++) {
    const row = y * 1024
    for (let x = 0; x < 256; x++) {
      const i = row + 2 * x
      scratch[i] = scratch[i + 1] = src[y * 256 + x]
    }
    scratch.copyWithin(row + 512, row, row + 512)
  }
  return scratch
}
