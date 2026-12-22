import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { cartridge } from './cartridge.js'

const url = 'http://127.0.0.1:5196/'
const browser = await chromium.launch({ channel: 'chrome' })
const errors = []
try {
  for (const mobile of [false, true]) {
    const page = await browser.newPage({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 },
      hasTouch: mobile,
      isMobile: mobile,
    })
    page.setDefaultTimeout(6000)
    page.on('pageerror', (err) => errors.push(err.message))
    page.on('request', (req) => {
      if (!req.url().startsWith(url) || req.method() !== 'GET')
        errors.push('Unexpected request ' + req.url())
    })
    await page.goto(url)
    await page.waitForSelector('#choose:enabled')
    const label = mobile ? 'phone' : 'desktop'
    await page.screenshot({ path: 'build/' + label + '.png' })
    const input = page.locator('#rom')
    const load = async (buffer, name = 'input.sfc') => {
      await input.setInputFiles({ name, buffer, mimeType: 'application/octet-stream' })
    }
    const untilFrame = async (n) =>
      page.waitForFunction((n) => Number(document.querySelector('#screen').dataset.frame) >= n, n)
    const color = async (red) =>
      page.waitForFunction(
        (r) =>
          document.querySelector('#screen').getContext('2d').getImageData(256, 240, 1, 1)
            .data[0] === r,
        red,
      )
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
