import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { launch } from '../lab/engine.js'
import { serve } from '../lab/serve.js'
import { sha } from '../lab/suite.js'
import { fixture, site } from './pointing-fixture.js'
import { mouseRom } from './mouse-rom.js'

const { server, url } = await serve(site)
const bytes = mouseRom(true)
const key = sha(bytes)
const rom = { name: 'ports.sfc', mimeType: 'application/octet-stream', buffer: bytes }

async function exercise(browser, engine, schedule) {
  const page = await browser.newPage({
    viewport: schedule === 'main' ? { width: 390, height: 844 } : { width: 1280, height: 840 },
    hasTouch: true,
  })
  const errors = []
  page.setDefaultTimeout(10000)
  page.on('pageerror', (err) => errors.push(err.message))
  const click = (id) => page.click('#' + id)
  const frame = () => page.locator('#screen').evaluate((e) => +e.dataset.frame)
  const more = async () => {
    const now = await frame()
    await page.waitForFunction(
      (n) => +document.querySelector('#screen').dataset.frame >= n + 6,
      now,
    )
  }
  async function load() {
    await page.waitForSelector('#choose:enabled')
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), click('choose')])
    await chooser.setFiles(rom)
    await page.waitForSelector('#pause:enabled')
    if (await page.isVisible('#resume')) await click('resume')
    await more()
  }
  async function motion() {
    const r = await page.locator('#screen').boundingBox()
    const x = r.x + r.width * 0.5,
      y = r.y + r.height * 0.5
    await page.mouse.move(x, y)
    await page.mouse.move(x + r.width / 16, y - r.height / 20)
    await page.mouse.click(x + r.width / 16, y - r.height / 20, { button: 'right' })
    await more()
    await page.touchscreen.tap(x, y)
    await more()
  }
  try {
    if (schedule === 'main')
      await page.addInitScript(() => {
        WebAssembly.validate = () => false
      })
    await page.goto(url + '?schedule=' + schedule)
    await page.evaluate(
      (p) => {
        document.querySelector('#pointing').textContent = JSON.stringify({
          version: 1,
          profiles: [p],
        })
      },
      { ...fixture, sha256: key },
    )
    await load()
    assert.equal(
      await page.getAttribute('#screen', 'data-thread'),
      schedule === 'main' ? 'main' : 'worker',
    )
    assert.ok(await page.isVisible('#directMouse'))
    await click('controllerSetup')
    assert.equal(await page.inputValue('#port1'), 'pad')
    await page.selectOption('#port2', 'mouse')
    await page.waitForSelector('#deviceStatus:text("Mouse 2")')
    await click('returnGame')
    assert.ok(!(await page.isVisible('#directMouse')))
    if (engine === 'chrome' && schedule === 'poll') {
      await click('lockMouse')
      await page.waitForFunction(
        () => document.pointerLockElement === document.querySelector('#screen'),
      )
      await page.mouse.move(350, 310)
      await page.evaluate(() => document.exitPointerLock())
      await page.waitForFunction(() => !document.pointerLockElement)
    }
    await motion()
    await click('tools')
    await click('saveState')
    await page.waitForSelector('#toolMessage:text("Saved frame")')
    const report = await page.evaluate(
      async ({ key, rom }) => {
        const { readSlot } = await import('./storage.js')
        const { bytes } = await readSlot('g12:' + key)
        const { instance } = await WebAssembly.instantiateStreaming(fetch('player.wasm'))
        const c = instance.exports
        const write = (b) => new Uint8Array(c.memory.buffer, c.rom_buffer(), b.length).set(b)
        write(rom)
        if (!c.load_rom(rom.length)) throw Error('ROM')
        write(bytes)
        if (!c.load_state(bytes.length)) throw Error('State')
        const ram = new Uint8Array(c.memory.buffer, c.wram(), 24)
        return [c.mouse_ports(), ...ram.slice(20, 24)]
      },
      { key, rom: [...bytes] },
    )
    assert.deepEqual(report.slice(0, 3), [2, 0, 193])
    assert.ok(report[3] & 128 && report[3] & 127 && report[4], JSON.stringify(report))
    await page.click('#devices summary')
    await page.selectOption('#port1', 'mouse')
    await page.waitForSelector('#targetRow:visible')
    await page.selectOption('#mouseTarget', '0')
    await page.waitForFunction(
      () => document.querySelector('#controllerSetup').textContent === 'Mouse on port 1',
    )
    await page.click('#devices summary')
    await click('loadState')
    await page.waitForSelector('#toolMessage:text("Loaded frame")')
    await page.click('#devices summary')
    assert.equal(await page.inputValue('#port1'), 'pad')
    assert.equal(await page.inputValue('#port2'), 'mouse')
    await page.click('#devices summary')
    await click('recordMovie')
    await click('confirmAction')
    await page.waitForSelector('#status:text("Recording")', { state: 'attached' })
    await more()
    await motion()
    await click('pause')
    await page.waitForSelector('#step:enabled')
    const before = await frame()
    await click('step')
    await page.waitForFunction(
      (n) => +document.querySelector('#screen').dataset.frame === n + 1,
      before,
    )
    const [download] = await Promise.all([page.waitForEvent('download'), click('saveReplay')])
    const data = await readFile(await download.path())
    const lines = JSON.parse(data)[0].inputs.trim().split('\n')
    assert.equal(lines.length, await frame())
    assert.ok(
      lines.every((l) => /^000 [89ab][0-9a-f]{7}$/.test(l)),
      lines.slice(0, 3).join(),
    )
    assert.ok(lines.some((l) => parseInt(l.slice(4), 16) & 2))
    assert.ok(lines.some((l) => parseInt(l.slice(4), 16) & 1))
    assert.ok(lines.some((l) => parseInt(l.slice(4), 16) & 0x3ffffffc))
    await page.reload()
    await load()
    await click('controllerSetup')
    assert.equal(await page.inputValue('#port1'), 'mouse')
    assert.equal(await page.inputValue('#port2'), 'mouse')
    assert.equal(await page.inputValue('#mouseTarget'), '0')
    await page.click('#devices summary')
    await page.setInputFiles('#movieFile', {
      name: 'test.json',
      mimeType: 'application/json',
      buffer: data,
    })
    await page.waitForSelector('#resume:text("Replay again")')
    assert.equal(await frame(), lines.length)
    assert.equal(await page.isVisible('#controllerSetup'), false)
    assert.deepEqual(errors, [])
    console.log(
      engine,
      browser.version(),
      schedule,
      'PASS device selection, relative input, both buttons, state, step, recording and replay',
      report,
    )
  } catch (err) {
    console.log('failure', engine, schedule, await page.textContent('#error'), errors)
    throw err
  } finally {
    await page.close()
  }
}
try {
  for (const name of (process.env.RIPPLE_ENGINES || 'chrome').split(',')) {
    const browser = await launch(name, 'build/g22')
    try {
      await exercise(browser, name, 'poll')
      await exercise(browser, name, 'main')
    } finally {
      await browser.close()
    }
  }
} finally {
  server.close()
}
