// Time the player's real Canvas2D submission separately from emulation.
import { launch } from './engine.js'
import { readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { presenter } from '../web/video.js'
import { matrix } from './matrix.js'
import { videoSwitch } from './suite.js'

async function exercise({ modules, cart, blocks, span }) {
  const decode = (s) => Uint8Array.from(atob(s), (x) => x.charCodeAt(0))
  const rom = decode(cart)
  const players = []
  function display() {
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 480
    canvas.style.cssText = 'width:640px;height:480px;image-rendering:pixelated'
    document.body.append(canvas)
    return { canvas, output: window.presenter(canvas) }
  }
  for (const [name, bytes] of modules) {
    const { instance } = await WebAssembly.instantiate(decode(bytes))
    const c = instance.exports
    new Uint8Array(c.memory.buffer, c.rom_buffer(), rom.length).set(rom)
    if (c.load_rom(rom.length) !== 1) throw Error('Mapper mismatch')
    players.push({ name, c, ...display(), sequence: [] })
  }

  // Read back a separate 2x nearest-neighbor canvas, comparing even the
  // black borders and alpha with the original 512 x 480 framebuffer.
  const check = document.createElement('canvas')
  check.width = 512
  check.height = 480
  const ctx = check.getContext('2d', { willReadFrequently: true })
  ctx.imageSmoothingEnabled = false
  for (let frame = 0; frame < 32; frame++) {
    for (const { c, canvas, output, name, sequence } of players) {
      c.run_frame(0, 0)
      output.paint(c)
      const reference = players[0].c
      const expected = new Uint32Array(reference.memory.buffer, reference.framebuffer(), 512 * 480)
      ctx.drawImage(canvas, 0, 0, 512, 480)
      const actual = new Uint32Array(ctx.getImageData(0, 0, 512, 480).data.buffer)
      for (let i = 0; i < expected.length; i++)
        if (actual[i] !== expected[i])
          throw Error(name + ' canvas mismatch on frame ' + (frame + 1) + ', pixel ' + i)
      if (frame >= 16) {
        const address = c.framebuffer(),
          width = canvas.width,
          height = canvas.height
        sequence.push({
          memory: c.memory,
          framebuffer: () => address,
          frame_width: () => width,
          frame_height: () => height,
        })
      }
    }
  }

  // Use fresh canvases for timing so that readback cannot switch the
  // implementation to a different backing store. Reuse real Wasm views
  // in the observed order. No cartridge execution inside the timer.
  const rows = []
  for (const player of players) player.canvas.remove()
  for (const [label, indices] of [
    ['low', [0, 1]],
    ['wide', [2, 3]],
    ['switch', Array.from({ length: 16 }, (_, i) => i)],
  ]) {
    const order = players.slice(1).map(({ name, sequence }) => {
      const frames = indices.map((i) => sequence[i])
      const row = { name, label, widths: frames.map((f) => f.frame_width()), times: [] }
      rows.push(row)
      return { ...display(), frames, row }
    })
    for (let block = -1; block < blocks; block++) {
      for (const { output, frames, row } of order) {
        await new Promise(requestAnimationFrame)
        const start = performance.now()
        for (let i = 0; i < span; ++i) output.paint(frames[i % frames.length])
        const elapsed = performance.now() - start
        if (block >= 0) row.times.push(elapsed / span)
      }
      order.reverse()
    }
    for (const { canvas } of order) canvas.remove()
  }
  return rows
}

const { values } = parseArgs({ options: { engines: { type: 'string', default: 'chrome' } } })
const { root, variants } = matrix({ g4: true, variants: 'stock,direct-burst,burst-compact' })
const modules = variants.map((name) => [
  name,
  readFileSync(root + '/' + name + '/player.wasm', 'base64'),
])
for (const engine of values.engines.split(',')) {
  const browser = await launch(engine, root)
  try {
    const page = await browser.newPage()
    await page.addScriptTag({ content: 'window.presenter = ' + presenter.toString() })
    const blocks = 8,
      span = 64
    const rows = await page.evaluate(exercise, {
      modules,
      cart: videoSwitch().toString('base64'),
      blocks,
      span,
    })
    const data = { engine, version: browser.version(), blocks, span, rows }
    writeFileSync(root + '/' + engine + '-canvas.json', JSON.stringify(data, null, 2) + '\n')
    console.log(
      engine,
      '32 frames matched',
      rows.map((r) => [r.name, r.label, (r.times.reduce((a, b) => a + b) / blocks).toFixed(4)]),
    )
  } finally {
    await browser.close()
  }
}
