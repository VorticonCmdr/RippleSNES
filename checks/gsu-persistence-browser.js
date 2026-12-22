import assert from 'node:assert/strict'
import { launch } from '../lab/engine.js'
import { serve } from '../lab/serve.js'
import { concurrent, variant } from './gsu-compat-rom.js'
import { site } from './gsu-session.js'

const { server, url } = await serve(site)
async function exercise(browser, pal, model = 0) {
  const name = model ? 'GSU-' + model : 'MARIO'
  const cartridge = (region) => model
    ? variant(concurrent(region, model === 1 ? 10 : 11), { ram: 6 })
    : concurrent(region)
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.setDefaultTimeout(15000)
  const click = (id) => page.click('#' + id)
  const frame = () => page.locator('#screen').evaluate((e) => +e.dataset.frame)
  const until = (n) => page.waitForFunction(
    (n) => +document.querySelector('#screen').dataset.frame >= n, n,
  )
  const message = (text) => page.locator('#toolMessage').filter({ hasText: text }).waitFor()
  const load = async (scalar, bytes, region) => {
    await page.goto(url + '?schedule=' + (scalar ? 'main' : 'worker'))
    await page.waitForSelector('#choose:enabled')
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), click('choose')])
    await chooser.setFiles({
      name: scalar ? 'renamed.smc' : 'board.sfc', buffer: bytes, mimeType: 'application/octet-stream',
    })
    await page.waitForSelector('#region:text("Super FX · ' + name + ' · ' + (region ? 'PAL' : 'NTSC') + '")')
    await page.waitForSelector('#pause:enabled')
    if (await page.isVisible('#resume')) await click('resume')
    await until(8)
    const info = await page.locator('#screen').evaluate((e) => ({ ...e.dataset }))
    assert.equal(info.thread, scalar ? 'main' : 'worker')
    assert.equal(info.module, scalar ? 'player.wasm' : 'player-simd.wasm')
    await click('tools')
    await page.waitForSelector('#playback[open]')
    assert.equal(await page.isVisible('#exportRam'), false)
  }
  try {
    await page.addInitScript(() => {
      if (location.search === '?schedule=main') WebAssembly.validate = () => false
    })
    const rom = cartridge(pal)
    await load(pal, rom, pal)
    await click('ahead')
    await click('returnGame')
    await until(40)
    await click('pause')
    await page.waitForSelector('#resume')
    // Recover the first automatic checkpoint. The pixel transfer is
    // pending on frame one regardless of how quickly this browser runs.
    while ((await frame()) > 1) {
      const current = await frame()
      await click('rewind')
      await page.waitForFunction((n) => +document.querySelector('#screen').dataset.frame < n, current)
    }
    await click('tools')
    await click('saveState')
    await message('Saved frame 1')
    // The other region has the same header layout and filename.
    await load(pal, cartridge(!pal), !pal)
    await click('loadState')
    await message('No saved state')
    await load(!pal, Buffer.concat([Buffer.alloc(512), rom]), pal)
    await click('loadState')
    await message('Loaded frame 1')
    assert.equal(await frame(), 1)
    await click('closeTools')
    for (const [pressed, n] of [[true, 2], [false, 3]]) {
      if (pressed) await page.keyboard.down('z')
      else await page.keyboard.up('z')
      await click('step')
      await until(n)
      assert.equal(await frame(), n)
      await page.waitForFunction((red) => {
        const ctx = document.createElement('canvas').getContext('2d')
        ctx.drawImage(document.querySelector('#screen'), 0, 0, 256, 240)
        const [r, g, b] = ctx.getImageData(128, 120, 1, 1).data
        return r === red && !g && !b
      }, pressed ? 0 : 255)
    }
    assert.deepEqual(errors, [])
    console.log(browser.version(), name, pal ? 'PAL scalar → SIMD' : 'NTSC SIMD → scalar',
      'PASS rollback, rewind, IndexedDB, region isolation and both B-button edges')
  } catch (error) {
    console.error(await page.locator('#screen').evaluate((e) => ({ ...e.dataset })), errors)
    throw error
  } finally {
    await page.close()
  }
}

try {
  for (const engine of (process.env.RIPPLE_ENGINES || 'chrome').split(',')) {
    const browser = await launch(engine, 'build/g32')
    try {
      await exercise(browser, false)
      await exercise(browser, true)
      if (process.argv.includes('--variants')) {
        await exercise(browser, false, 1)
        await exercise(browser, true, 2)
      }
    } finally {
      await browser.close()
    }
  }
} finally {
  server.close()
}
