// A compact progressive frame points directly into one of two PPU fields.
// A wide or interlaced frame can follow it without a cartridge change.
export function presenter(canvas) {
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) throw Error('A 2D canvas is required.')
  const views = new Map()
  let memory
  return {
    clear() {
      views.clear()
      ctx.clearRect(0, 0, canvas.width, canvas.height)
    },
    paint(core) {
      if (memory !== core.memory.buffer) {
        views.clear()
        memory = core.memory.buffer
      }
      const address = core.framebuffer()
      const width = core.frame_width?.() ?? 512
      const height = core.frame_height?.() ?? 480
      let image = views.get(address)
      if (!image || image.width !== width || image.height !== height) {
        image = new ImageData(
          new Uint8ClampedArray(memory, address, width * height * 4),
          width,
          height,
        )
        views.set(address, image)
      }
      this.blit(image)
    },
    blit(image) {
      const { width, height } = image
      // CSS keeps the viewport at 4:3 and uses pixelated scaling.
      if (canvas.width !== width) canvas.width = width
      if (canvas.height !== height) canvas.height = height
      ctx.putImageData(image, 0, 0)
    },
  }
}
