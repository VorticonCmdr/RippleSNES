// Exercise the normal local file picker, movie import and end-of-replay pause.
import assert from 'node:assert/strict'
import { launch } from '../lab/engine.js'
import { serve } from '../lab/serve.js'
import { recording } from './flight-input.js'

const doom = process.argv.includes('--doom')
const { cartridge, frames, route, site = 'build/site' } = doom
  ? await import('./doom-input.js') : await import('./flight-input.js')

const rom = cartridge(process.argv[2])
const movie = Buffer.from(recording(rom, route()))
const { server, url } = await serve(site)
try {
  for (const engine of (process.env.RIPPLE_ENGINES || 'chrome').split(',')) {
    const browser = await launch(engine, doom ? 'build/g33' : 'build/g31')
    try {
      const page = await browser.newPage()
      const errors = []
      page.on('pageerror', (err) => errors.push(err.message))
      const file = (name, buffer) => ({ name, buffer, mimeType: 'application/octet-stream' })
      await page.goto(url + '?schedule=worker')
      await page.waitForSelector('#choose:enabled')
      await page.setInputFiles('#rom', file('local.sfc', rom))
      await page.waitForSelector('#pause:enabled')
      if (doom) assert.equal(await page.textContent('#region'), 'Super FX · GSU-2 · NTSC')
      if (await page.isVisible('#resume')) await page.click('#resume')
      await page.click('#tools')
      await page.waitForSelector('#playback[open]')
      await page.click('[data-speed="2"]')
      await page.waitForSelector('[data-speed="2"][aria-pressed=true]')
      await page.setInputFiles('#movieFile', file('flight.json', movie))
      await page.waitForSelector('#resume:text("Replay again")', { timeout: 240000 })
      const state = await page.locator('#screen').evaluate((screen) => {
        const ctx = document.createElement('canvas').getContext('2d')
        ctx.canvas.width = 256
        ctx.canvas.height = 240
        ctx.imageSmoothingEnabled = false
        ctx.drawImage(screen, 0, 0, 256, 240)
        const pixels = ctx.getImageData(0, 8, 256, 224).data
        const colors = new Set(new Uint32Array(pixels.buffer))
        return { ...screen.dataset, colors: colors.size }
      })
      assert.equal(+state.frame, frames)
      assert.equal(state.thread, 'worker')
      assert.ok(state.colors > 32, 'expected a rendered game scene')
      assert.deepEqual(errors, [])
      console.log(engine, browser.version(), state.thread, state.frame, 'frames,', state.colors, 'colors')
    } finally {
      await browser.close()
    }
  }
} finally {
  server.close()
}
