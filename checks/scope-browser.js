import assert from 'node:assert/strict'
import { readFile, mkdtemp, cp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { launch } from '../lab/engine.js'
import { serve } from '../lab/serve.js'
import { probe, program, stage } from './obc1-rom.js'
import { objectVideo, blank } from './obc1-scene.js'

// Keep the actual presenter, controls and worker. Observe only completed
// frames in a disposable copy. The test cartridge publishes its counters.
const root = await mkdtemp(tmpdir() + '/scope-')
await cp(probe, root, { recursive: true })
const file = root + '/playback.js'
await writeFile(
  file,
  (await readFile(file, 'utf8')).replace(
    'position++',
    `position++
if (ports & 4 && globalThis.lastGun !== p2) {
  globalThis.lastGun = p2
  console.log('aim ' + p2)
}
if (ports & 4) {
 const ram=new Uint8Array(core.memory.buffer,core.wram()+16,5)
 if (ram[0]&64) console.log('beam '+(ram[1]+256*(ram[2]&1))+' '+ram[3])
}`,
  ),
)
const { server, url } = await serve(root)
function grid(mode) {
  return program(
    false,
    (h) => {
      const { write, dma, code, read, rom } = h
      objectVideo(h)
      write(0x2133, mode)
      for (let i = 0; i < 128; i++)
        rom.set(
          i < 9 ? [28 + 96 * (i % 3), 28 + 80 * Math.floor(i / 3), 0, 48] : [0, 240, 0, 0],
          0x10000 + 4 * i,
        )
      write(0x2102, 0, 2)
      dma(0x028000, 544, 0, 0, 4)
      write(0x2100, 15)
      const loop = code.length
      blank(h)
      ;[0x213f, 0x213c, 0x213c, 0x213d, 0x213d].forEach((a, i) => read(a, 16 + i))
      write(0x4016, 1)
      write(0x4016, 0)
      code.push(0x4c, loop & 255, 128 + (loop >> 8))
    },
    true,
  )
}
async function exercise(browser, engine, schedule) {
  const mobile = schedule === 'main'
  const mode = mobile ? 13 : 0
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 840 },
    hasTouch: mobile,
  })
  const click = (id) => page.click('#' + id)
  page.setDefaultTimeout(7500)
  const log = [],
    errors = []
  page.on('console', (m) => {
    if (/^(aim|beam) /.test(m.text())) log.push(m.text())
  })
  page.on('pageerror', (err) => errors.push(err.message))
  const more = async () => {
    const now = await page.locator('#screen').evaluate((e) => +e.dataset.frame)
    await page.waitForFunction(
      (n) => +document.querySelector('#screen').dataset.frame >= n + 7,
      now,
    )
  }
  try {
    await page.goto(url + '?schedule=' + schedule)
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), click('choose')])
    await chooser.setFiles({
      name: 'grid.sfc',
      mimeType: 'application/octet-stream',
      buffer: grid(mode),
    })
    await page.waitForSelector('#pause:enabled')
    if (await page.isVisible('#resume')) await click('resume')
    await more()
    assert.equal(await page.getAttribute('#screen', 'data-thread'), mobile ? 'main' : 'worker')
    await click('controllerSetup')
    assert.equal(await page.inputValue('#port2'), 'pad')
    await page.selectOption('#port2', 'scope')
    await page.waitForSelector('#deviceStatus:text("Scope 2")')
    await click('returnGame')
    await page.waitForSelector('#scopeKeys')
    const target = async (x, y, kind) => {
      const r = await page.locator('#screen').boundingBox()
      const a = r.x + ((x + 0.5) * r.width) / 256,
        b = r.y + ((y + 0.5) * r.height) / 240
      log.length = 0
      if (kind === 'touch') await page.touchscreen.tap(a, b)
      else if (kind === 'pen')
        await page.locator('#screen').evaluate(
          (s, [x, y]) => {
            for (const buttons of [1, 0])
              s.dispatchEvent(
                new PointerEvent(buttons ? 'pointermove' : 'pointerup', {
                  pointerType: 'pen',
                  clientX: x,
                  clientY: y,
                  buttons,
                }),
              )
          },
          [a, b],
        )
      else await page.mouse.click(a, b)
      await more()
      const hit = log.find((line) => line.startsWith('beam '))
      if (y < 8 && !mode) return assert.equal(hit, undefined)
      assert.ok(hit, log.join())
      const [, h, v] = hit.split(' ').map(Number)
      assert.ok(
        Math.abs(h - 40 - x) <= 1 && Math.abs(v + (mode ? 0 : 7) - y) <= 1,
        JSON.stringify({ x, y, h, v }),
      )
    }
    for (const i of [0, 4, 8])
      await target(
        32 + 96 * (i % 3),
        32 + 80 * Math.floor(i / 3) + (mode ? 0 : 7),
        mobile ? 'touch' : 'mouse',
      )
    await target(32, 112, 'pen')
    if (!mobile) await target(100, 2, 'mouse')
    if (mobile) await page.setViewportSize({ width: 844, height: 390 })
    else if (engine === 'chrome') await click('fullscreen')
    await more()
    await target(128, 112, mobile ? 'touch' : 'mouse')
    const key = (n) => page.locator('[data-action="' + n + '"]')
    await key(32).click()
    await more()
    assert.equal(await key(32).getAttribute('aria-pressed'), 'true')
    for (const n of [16, 64, 130]) {
      log.length = 0
      await key(n).click()
      await more()
      assert.ok(
        log.some((s) => s.startsWith('aim ') && (+s.slice(4) & n) === n),
        log.join(),
      )
      if (n === 130) assert.ok(!log.some((s) => s.startsWith('beam ')))
    }
    await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    await more()
    assert.equal(await key(32).getAttribute('aria-pressed'), 'false')
    assert.ok(!(await page.isVisible('#sight')))
    if (stage >= 97) {
      if (!mobile && engine === 'chrome') await click('fullscreen')
      await click('tools')
      await click('saveState')
      await page.waitForSelector('#toolMessage:text("Saved frame")')
      await page.click('#devices summary')
      await page.selectOption('#port2', 'pad')
      await page.waitForSelector('#deviceStatus:text("Two pads")')
      await page.click('#devices summary')
      await click('loadState')
      await page.waitForSelector('#toolMessage:text("Loaded frame")')
      assert.equal(await page.inputValue('#port2'), 'scope')
      await click('recordMovie')
      await click('confirmAction')
      await page.waitForSelector('#status:text("Recording")', { state: 'attached' })
      await more()
      await target(128, 112, mobile ? 'touch' : 'mouse')
      await more()
      await more()
      await click('pause')
      await page.waitForSelector('#step:enabled')
      const [download] = await Promise.all([page.waitForEvent('download'), click('saveReplay')])
      const data = await readFile(await download.path())
      const lines = JSON.parse(data)[0].inputs.trim().split('\n')
      assert.ok(lines.every((line) => /^000 40[0-9a-f]{6}$/.test(line)))
      assert.ok(lines.some((line) => line.endsWith('80')))
      await page.reload()
      await page.waitForSelector('#choose:enabled')
      await page.setInputFiles('#rom', {
        name: 'grid.sfc',
        mimeType: 'application/octet-stream',
        buffer: grid(mode),
      })
      await page.waitForSelector('#pause:enabled')
      if (await page.isVisible('#resume')) await click('resume')
      await more()
      await click('tools')
      await page.waitForSelector('#playback[open]')
      await page.setInputFiles('#movieFile', {
        name: 'scope.json',
        mimeType: 'application/json',
        buffer: data,
      })
      await page.waitForSelector('#resume:text("Replay again")')
      assert.equal(await page.isVisible('#scopeKeys'), false)
    }
    assert.deepEqual(errors, [])
    console.log(engine, schedule, 'Scope grid passed')
  } catch (e) {
    console.error(engine, schedule, log.slice(-6), errors, await page.textContent('#error'),await page.textContent('#toolMessage'),await page.textContent('#status'),await page.textContent('#resume'))
    throw e
  } finally {
    await page.close()
  }
}
try {
  for (const engine of (process.env.RIPPLE_ENGINES || 'chrome').split(',')) {
    const browser = await launch(engine, 'build/g95')
    try {
      for (const schedule of ['poll', 'main']) await exercise(browser, engine, schedule)
    } finally {
      await browser.close()
    }
  }
} finally {
  server.close()
  await rm(root, { recursive: true, force: true })
}
