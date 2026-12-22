import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { cartridge } from './cartridge.js'

const url = 'http://127.0.0.1:' + Number(process.env.RIPPLE_PORT || 5196) + '/'
const browser = await chromium.launch({ channel: 'chrome' })
const errors = []
try {
  for (const mobile of [false, true]) {
    const page = await browser.newPage({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 },
      hasTouch: mobile,
      isMobile: mobile,
    })
    const modules = []
    if (process.env.RIPPLE_FALLBACK)
      await page.addInitScript(() => {
        WebAssembly.validate = () => false
      })
    if (process.env.RIPPLE_WASM)
      await page.route(url + 'player.wasm', (route) =>
        route.fulfill({ path: process.env.RIPPLE_WASM, contentType: 'application/wasm' }),
      )
    page.setDefaultTimeout(6000)
    page.on('pageerror', (err) => errors.push(err.message))
    page.on('request', (req) => {
      if (req.url().endsWith('.wasm')) modules.push(req.url().slice(url.length))
      if (!req.url().startsWith(url) || req.method() !== 'GET')
        errors.push('Unexpected request ' + req.url())
    })
    // Count frames coalesced by the live player separately from uncapped timings.
    await page.addInitScript(() => {
      const proto = CanvasRenderingContext2D.prototype
      const put = proto.putImageData
      proto.putImageData = function (...args) {
        if (this.canvas.id !== 'screen') return put.apply(this, args)
        const previous = Number(this.canvas.dataset.frame)
        const start = performance.now()
        put.apply(this, args)
        const elapsed = performance.now() - start
        queueMicrotask(() => {
          const frame = Number(this.canvas.dataset.frame)
          if (!previous) window.draws = { count: 0, skipped: 0, ms: 0 }
          else {
            window.draws.count++
            window.draws.skipped += frame - previous - 1
            window.draws.ms += elapsed
          }
        })
      }
    })
    await page.goto(mobile ? url : url + '?record')
    await page.waitForSelector('#choose:enabled')
    if (process.env.RIPPLE_EXPECT_MODULE)
      assert.deepEqual(modules, [process.env.RIPPLE_EXPECT_MODULE])
    const label = mobile ? 'phone' : 'desktop'
    await page.screenshot({ path: 'build/' + label + '.png' })
    const input = page.locator('#rom')
    const load = async (buffer, name = 'input.sfc') => {
      await input.setInputFiles({ name, buffer, mimeType: 'application/octet-stream' })
    }
    const untilFrame = async (n) =>
      page.waitForFunction((n) => Number(document.querySelector('#screen').dataset.frame) >= n, n)
    const color = async (red) =>
      page.waitForFunction((r) => {
        const screen = document.querySelector('#screen')
        return (
          screen.getContext('2d').getImageData(screen.width / 2, screen.height / 2, 1, 1)
            .data[0] === r
        )
      }, red)
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#choose')])
    await chooser.setFiles({
      name: 'pad.sfc',
      buffer: cartridge(),
      mimeType: 'application/octet-stream',
    })
    await untilFrame(18)
    await color(255)
    if (mobile) {
      await page.tap('#touchPlayer')
      assert.equal(await page.textContent('#touchPlayer'), 'P2')
      await page.tap('.faces [data-bit="0"]')
    } else await page.keyboard.down('z')
    await color(0)
    if (!mobile) await page.keyboard.up('z')
    await color(255)
    await page.click('#pause')
    await page.waitForSelector('#resume')
    if (!mobile) {
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.click('#saveReplay'),
      ])
      const path = 'build/recorded.ripple.json'
      await download.saveAs(path)
      writeFileSync('build/pad.sfc', cartridge())
      const { select } = await import('../lab/suite.js')
      const [{ frames }] = select(path, 'recorded')
      assert.equal(frames.length, Number(await page.getAttribute('#screen', 'data-frame')))
      assert.ok(frames.some(([p1, p2]) => p1 === 1 && p2 === 0))
    }
    await page.click('#resume')
    await load(Buffer.alloc(32768))
    await page.waitForSelector('#error')
    assert.equal(await page.textContent('#session'), 'pad.sfc')
    await color(255)
    await load(cartridge(2, true, 512), 'pal.smc')
    await page.waitForSelector('#region:text("HiROM · PAL")')
    await untilFrame(65)
    const fps = parseFloat(await page.textContent('#metrics'))
    assert.ok(fps >= 46 && fps <= 54, 'PAL rate ' + fps)
    await page.click('#restart')
    await page.waitForFunction(() => Number(document.querySelector('#screen').dataset.frame) < 35)
    await untilFrame(20)
    await load(cartridge(3))
    await page.waitForSelector('#region:text("ExHiROM · NTSC")')
    await untilFrame(75)
    const ntsc = parseFloat(await page.textContent('#metrics'))
    assert.ok(ntsc >= 56 && ntsc <= 64, 'NTSC rate ' + ntsc)
    assert.equal(await page.isVisible('#error'), false)
    console.log(label, 'passed', fps, 'PAL fps,', ntsc, 'NTSC fps')
    const presentation = await page.evaluate(() => ({
      ...window.draws,
      underruns: Number(document.getElementById('screen').dataset.underruns),
    }))
    assert.ok(presentation.count > 0 && presentation.skipped >= 0)
    console.log('ExHiROM after priming', presentation)
    if (!mobile && process.env.RIPPLE_ROM) {
      await input.setInputFiles(process.env.RIPPLE_ROM)
      await page.waitForFunction(
        () => document.querySelector('#session').textContent !== 'input.sfc',
      )
      await page.waitForFunction(
        () => Number(document.querySelector('#screen').dataset.peak) > 0,
        null,
        { timeout: 30000 },
      )
      console.log(
        'Private cartridge produced audio',
        await page.locator('#screen').evaluate((e) => ({ ...e.dataset })),
      )
    }
    await page.close()
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
