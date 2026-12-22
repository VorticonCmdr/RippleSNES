import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { launch } from '../lab/engine.js'
import { serve } from '../lab/serve.js'
import { sha } from '../lab/suite.js'
import { cartridge } from './cartridge.js'
import { checkStored, gesturesBrowser } from './gestures-browser.js'
import { fixture, site } from './pointing-fixture.js'

// Keep a sticky copy of B at $10 so delayed presentation cannot hide a click.
const gestures = process.argv.includes('--gestures')
const bytes = cartridge()
const loop = bytes.indexOf(Buffer.from([0x4c, 0x14, 0x80]))
assert.ok(loop > 0)
bytes.set([0xa5, 0, 0x05, 0x10, 0x85, 0x10, 0x4c, 0x14, 0x80], loop)
const profile = { ...fixture, sha256: sha(bytes) }
const file = (buffer, name) => ({ buffer, name, mimeType: 'application/octet-stream' })
const { server, url } = await serve(site)

// Feed a private replay through the regular save slot to start at a known
// level. No ROM, state, or test data is served by the site.
async function level(page, next) {
  const rows = JSON.parse(readFileSync(process.env.RIPPLE_POINTING_MANIFEST))
  const row = rows.find((r) => r.id === 'level1-win')
  const rom = readFileSync(row.rom)
  const key = 'g12:' + sha(rom.subarray(rom.length % 32768))
  const pads = readFileSync(row.pads, 'utf8')
    .trim()
    .split('\n')
    .slice(0, 1550)
    .map((l) => l.split(' ').map((m) => parseInt(m, 16)))
  await page.waitForSelector('#pause:enabled')
  await page.evaluate(() => {
    document.querySelector('#rom').addEventListener(
      'change',
      (e) => {
        window.testFile = e.target.files[0]
      },
      { capture: true, once: true },
    )
  })
  await page.setInputFiles('#rom', file(rom, 'local.sfc'))
  await page.waitForSelector('#session:text("local.sfc")')
  await page.waitForSelector('#pause:enabled')
  assert.equal(
    await page.textContent('#mouseHint'),
    gestures ? 'Single-player levels · Tap for A' : 'Single-player levels · Click for A',
  )
  await page.check('#directMouse')
  await page.click('#tools')
  await page.evaluate(
    async ({ pads, key }) => {
      const { saveSlot } = await import('./storage.js')
      const { instance } = await WebAssembly.instantiateStreaming(fetch('player.wasm'))
      const c = instance.exports
      window.testConsole = c
      const rom = new Uint8Array(await window.testFile.arrayBuffer())
      new Uint8Array(c.memory.buffer, c.rom_buffer(), rom.length).set(rom)
      if (!c.load_rom(rom.length)) throw Error('Rejected recording cartridge')
      for (const pair of pads) c.run_frame(...pair)
      const size = c.save_state()
      await saveSlot(key, {
        position: pads.length,
        bytes: new Uint8Array(c.memory.buffer, c.rom_buffer(), size).slice(),
      })
    },
    { pads, key },
  )
  await page.click('#loadState')
  await page.locator('#toolMessage').filter({ hasText: 'Loaded frame 1550' }).waitFor()
  await page.click('#returnGame')
  await page.waitForSelector('#screen[data-state="running"]')
  const box = await page.locator('#screen').boundingBox()
  if (gestures)
    await page.touchscreen.tap(
      box.x + (box.width * 430) / 512,
      box.y + (box.height * 346) / 480,
    )
  else await page.mouse.move(box.x + (box.width * 430) / 512, box.y + (box.height * 346) / 480)
  await next()
  await page.click('#tools')
  await page.click('#saveState')
  await page.locator('#toolMessage').filter({ hasText: 'Saved frame' }).waitFor()
  const [x, y] = await page.evaluate(async (key) => {
    const { readSlot } = await import('./storage.js')
    const { bytes } = await readSlot(key)
    const c = window.testConsole
    new Uint8Array(c.memory.buffer, c.rom_buffer(), bytes.length).set(bytes)
    if (!c.load_state(bytes.length)) throw Error('Failed to restore pointed frame')
    const ram = new DataView(c.memory.buffer, c.wram())
    return [ram.getUint16(112, true) / 256, ram.getUint16(114, true) / 256]
  }, key)
  assert.ok(Math.abs(x - 210) <= 1 && Math.abs(y - 160) <= 1, JSON.stringify([x, y]))
  console.log('PASS Level 1 browser pointing', x, y)
}

async function exercise(browser, schedule, engine) {
  const page = await browser.newPage({
    hasTouch: gestures,
    viewport: { width: 1280, height: 840 },
  })
  const errors = []
  page.setDefaultTimeout(10000)
  page.on('pageerror', (err) => errors.push(err.message))
  try {
    if (schedule === 'main')
      await page.addInitScript(() => {
        WebAssembly.validate = () => false
      })
    await page.goto(url + '?schedule=' + schedule)
    await page.waitForSelector('#choose:enabled')
    const data = await page.locator('#screen').evaluate((e) => ({ ...e.dataset }))
    assert.equal(data.thread, schedule === 'main' ? 'main' : 'worker')
    assert.equal(data.module, schedule === 'main' ? 'player.wasm' : 'player-simd.wasm')
    await page.evaluate((p) => {
      const tag = document.querySelector('#pointing')
      const catalog = JSON.parse(tag.textContent)
      catalog.profiles.push(p)
      tag.textContent = JSON.stringify(catalog)
    }, profile)
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.click('#choose'),
    ])
    await chooser.setFiles(file(Buffer.concat([Buffer.alloc(512), bytes]), 'pointer.smc'))
    await page.waitForSelector('#mouseOption:visible')
    await page.waitForSelector('#pause:enabled')
    if (await page.isVisible('#resume')) await page.click('#resume')
    await page.waitForFunction(() => +document.querySelector('#screen').dataset.frame >= 5)
    assert.equal(await page.isChecked('#directMouse'), false)
    const next = async () => {
      const first = await page.locator('#screen').evaluate((e) => +e.dataset.frame)
      await page.waitForFunction(
        (n) => +document.querySelector('#screen').dataset.frame > n + 8,
        first,
      )
    }
    async function read() {
      await page.click('#tools')
      await page.click('#saveState')
      await page.locator('#toolMessage').filter({ hasText: 'Saved frame' }).waitFor()
      const result = await page.evaluate(
        async ({ key, rom }) => {
          const { readSlot } = await import('./storage.js')
          const { bytes } = await readSlot('g12:' + key)
          const { instance } = await WebAssembly.instantiateStreaming(fetch('player.wasm'))
          const c = instance.exports
          const write = (b) => new Uint8Array(c.memory.buffer, c.rom_buffer(), b.length).set(b)
          write(rom)
          if (!c.load_rom(rom.length)) throw Error('load')
          write(bytes)
          if (!c.load_state(bytes.length)) throw Error('restore')
          const ram = new DataView(c.memory.buffer, c.wram())
          return [ram.getUint8(64), ram.getUint16(0x1fffe, true), ram.getUint8(16)]
        },
        { key: profile.sha256, rom: [...bytes] },
      )
      await page.click('#returnGame')
      return result
    }
    if (gestures) await gesturesBrowser(page, engine, next, read)
    else {
      const click = async () => {
        const r = await page.locator('#screen').boundingBox()
        await page.mouse.click(r.x + r.width * 0.625, r.y + r.height * 0.75)
        await next()
      }
      await click()
      assert.deepEqual(await read(), [0, 0, 0])
      await page.check('#directMouse')
      await click()
      const [x, y, b] = await read()
      assert.ok(
        Math.abs(x - 160) <= 1 && Math.abs(y - 360) <= 1 && b === 1,
        JSON.stringify([x, y, b]),
      )
      await page.uncheck('#directMouse')
    }
    await page.setInputFiles('#rom', file(cartridge(), 'pointer.smc'))
    await page.waitForSelector('#mouseOption', { state: 'hidden' })
    await page.setInputFiles('#rom', file(bytes, 'renamed.sfc'))
    await page.waitForSelector('#mouseOption:visible')
    assert.equal(await page.isChecked('#directMouse'), false)
    assert.equal(await page.isVisible('#error'), false)
    if (gestures) await checkStored(page, next, read)
    if (process.env.RIPPLE_POINTING_MANIFEST) await level(page, next)
    assert.deepEqual(errors, [])
    console.log(
      browser.version(),
      data.thread,
      data.module,
      'PASS opt-in, movement, click, state readback and hot swap',
    )
  } finally {
    await page.close()
  }
}
try {
  for (const name of (process.env.RIPPLE_ENGINES || 'chrome').split(',')) {
    const browser = await launch(name, gestures ? 'build/g21' : 'build/g20')
    try {
      await exercise(browser, 'poll', name)
      await exercise(browser, 'main', name)
    } finally {
      await browser.close()
    }
  }
} finally {
  server.close()
}
