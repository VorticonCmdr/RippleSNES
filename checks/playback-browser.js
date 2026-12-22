import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { launch } from '../lab/engine.js'
import { serve } from '../lab/serve.js'
import { cartridge } from './cartridge.js'

const root = process.env.RIPPLE_SITE || 'build/site'
const out = 'build/g11'
mkdirSync(out, { recursive: true })
const rom = cartridge()
rom[0x7fd6] = 2
rom[0x7fd8] = 3
// Hold B to write $57 to the first LoROM SRAM byte.
rom.set([
  0x78, 0xa9, 1, 0x8d, 0x16, 0x40, 0xad, 0x16, 0x40, 0x29, 1, 0xf0, 6, 0xa9, 0x57, 0x8f, 0, 0, 0x70,
  0x80, 0xf1,
])
const file = (name, buffer) => ({ name, buffer, mimeType: 'application/octet-stream' })

async function exercise(browser, url, engine, schedule, mobile) {
  const page = await browser.newPage(
    mobile ? { hasTouch: true, viewport: { width: 390, height: 844 } } : {},
  )
  const errors = []
  if (process.env.RIPPLE_DEBUG) page.on('console', (m) => console.log(m.text().slice(0, 200)))
  page.setDefaultTimeout(7500)
  page.on('pageerror', (err) => {
    errors.push(err.message)
    console.error(err)
  })
  const info = () => page.locator('#screen').evaluate((e) => ({ ...e.dataset }))
  const frame = async () => +(await info()).frame
  const click = (selector) => page.click(selector)
  const tools = async () => {
    await click('#tools')
    await page.waitForSelector('#playback[open]')
  }
  const until = async (n) =>
    page.waitForFunction((n) => +document.querySelector('#screen').dataset.frame >= n, n)
  const download = async (selector) => {
    const [item] = await Promise.all([page.waitForEvent('download'), click(selector)])
    return Buffer.concat(await (await item.createReadStream()).toArray())
  }
  async function load(bytes = rom) {
    await page.waitForSelector('#choose:enabled')
    const [dialog] = await Promise.all([page.waitForEvent('filechooser'), click('#choose')])
    await dialog.setFiles(file('save.sfc', bytes))
    await page.waitForSelector('#pause:enabled')
    if (await page.isVisible('#resume')) await click('#resume')
    await until(12)
    assert.equal((await info()).thread, schedule === 'main' ? 'main' : 'worker')
  }
  async function message(text) {
    await page.locator('#toolMessage').filter({ hasText: text }).waitFor()
  }
  try {
    await page.goto(url + '?schedule=' + schedule)
    await load()
    await page.keyboard.down('z')
    await until(38)
    await page.keyboard.up('z')
    await tools()
    const saved = await frame()
    if (engine === 'chrome') await page.screenshot({ path: out + '/' + schedule + '.png' })
    const ram = await download('#exportRam')
    assert.equal(ram.length, 8192)
    assert.equal(ram[0], 0x57)
    await click('#saveState')
    await message('Saved frame ' + saved)
    await click('#closeTools')
    await click('#step')
    await until(saved + 1)
    assert.equal(await frame(), saved + 1)
    await click('#rewind')
    await page.waitForFunction((n) => {
      const f = +document.querySelector('#screen').dataset.frame
      return f > 0 && f < n
    }, saved + 1)
    assert.equal((await info()).state, 'paused')
    await page.reload()
    await load(Buffer.concat([Buffer.alloc(512), rom]))
    await tools()
    assert.deepEqual(await download('#exportRam'), ram)
    await page.setInputFiles('#ramFile', file('bad.srm', Buffer.alloc(64)))
    await message('Expected 8192')
    await page.setInputFiles('#ramFile', file('saved.srm', Buffer.alloc(8192, 31)))
    await click('#cancelAction')
    assert.deepEqual(await download('#exportRam'), ram)
    await page.setInputFiles('#ramFile', file('saved.srm', Buffer.alloc(8192, 31)))
    await click('#confirmAction')
    await message('Battery imported')
    assert.deepEqual(await download('#exportRam'), Buffer.alloc(8192, 31))
    await click('#returnGame')
    await page.waitForTimeout(500)
    if (await page.isVisible('#resume')) await click('#resume')
    await until(10)
    await tools()
    await click('#loadState')
    await message('Loaded frame ' + saved)
    assert.equal(await frame(), saved)
    assert.deepEqual(await download('#exportRam'), ram)
    const rates = []
    for (const speed of [0.5, 2]) {
      await click('[data-speed="' + speed + '"]')
      await page.waitForSelector('[data-speed="' + speed + '"][aria-pressed=true]')
      await click('#returnGame')
      await page.waitForTimeout(300)
      const rate = await page.evaluate(async () => {
        const d = document.querySelector('#screen').dataset
        const n = +d.frame,
          t = performance.now()
        await new Promise((resolve) => setTimeout(resolve, 1100))
        return (1000 * (+d.frame - n)) / (performance.now() - t)
      })
      rates.push(rate.toFixed(1))
      assert.ok(Math.abs(rate - 60.1 * speed) < 10, 'speed ' + speed + ' got ' + rate)
      await tools()
    }
    await click('[data-speed="1"]')
    await page.waitForSelector('[data-speed="1"][aria-pressed=true]')
    await click('#ahead')
    await click('#returnGame')
    await until((await frame()) + 15)
    await tools()
    await click('#recordMovie')
    await click('#confirmAction')
    await page.waitForSelector('#saveReplay:enabled')
    await until(20)
    await click('#pause')
    await page.waitForSelector('#resume')
    const before = await frame()
    await page.keyboard.down('z')
    for (let i = 1; i <= 2; i++) {
      await click('#step')
      await until(before + i)
    }
    await page.keyboard.up('z')
    const recording = await download('#saveReplay')
    const count = JSON.parse(recording)[0].inputs.trim().split('\n').length
    assert.equal(count, await frame())
    assert.ok(JSON.parse(recording)[0].inputs.endsWith('001 000\n001 000\n'))
    await page.reload()
    await load(Buffer.concat([Buffer.alloc(512), rom]))
    await tools()
    await page.setInputFiles('#movieFile', file('demo.json', recording))
    await page.waitForSelector('#resume:text("Replay again")')
    assert.equal(await frame(), count)
    await page.waitForTimeout(150)
    assert.equal(await frame(), count)
    await page.reload()
    await load()
    await tools()
    assert.deepEqual(await download('#exportRam'), ram)
    assert.deepEqual(errors, [])
    console.log(
      engine,
      schedule,
      'battery/state reload, rewind, step, prediction, replay',
      count,
      'frames, slow/turbo',
      rates.join('/'),
      'fps',
    )
  } catch (err) {
    console.error(
      await info(),
      await page.textContent('#error'),
      await page.textContent('#toolMessage'),
    )
    await page.screenshot({ path: out + '/error.png' })
    throw err
  } finally {
    await page.close()
  }
}

for (const engine of (process.env.RIPPLE_ENGINES || 'chrome').split(',')) {
  const browser = await launch(engine, out)
  try {
    for (const schedule of ['poll', 'main', 'late']) {
      const { server, url } = await serve(root, 0, schedule !== 'late')
      try {
        await exercise(browser, url, engine, schedule, schedule === 'main')
      } finally {
        server.close()
      }
    }
  } finally {
    await browser.close()
  }
}
