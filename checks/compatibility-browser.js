import assert from 'node:assert/strict'
import { launch } from '../lab/engine.js'
import { serve } from '../lab/serve.js'
import { boards, expansion, extended } from './boards.js'
import { cartridge } from './cartridge.js'
import { boardRom, instructionProgram, pixelProgram } from './gsu-rom.js'

const mario = process.argv.includes('--mario')
const pixels = mario || process.argv.includes('--gsu-pixels')
const interpreter = pixels || process.argv.includes('--gsu-cpu')
const gsu = interpreter || process.argv.includes('--gsu')

const { server, url } = await serve(process.env.RIPPLE_SITE || 'build/site')
async function exercise(browser, schedule) {
  const page = await browser.newPage()
  const errors = []
  page.setDefaultTimeout(10000)
  page.on('pageerror', (err) => errors.push(err.message))
  const info = () => page.locator('#screen').evaluate((e) => ({ ...e.dataset }))
  const file = (bytes, name) => ({ name, buffer: bytes, mimeType: 'application/octet-stream' })
  try {
    if (schedule === 'main')
      await page.addInitScript(() => {
        WebAssembly.validate = () => false
      })
    await page.goto(url + '?schedule=' + schedule)
    await page.waitForSelector('#choose:enabled')
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#choose')])
    await chooser.setFiles(file(extended(true, 512), 'extended.smc'))
    await page.waitForSelector('#region:text("ExLoROM · PAL")')
    await page.waitForSelector('#pause:enabled')
    // A delayed audio interruption can pause Firefox during startup.
    await page.bringToFront()
    for (let attempt=0;attempt<3;attempt++) {
      try {
        await page.waitForFunction(() => +document.querySelector('#screen').dataset.frame >= 5,
          null, {timeout: 3000})
        break
      } catch (error) {
        if (error.name !== 'TimeoutError' || attempt===2) throw error
        if (await page.isVisible('#resume')) await page.click('#resume')
      }
    }
    const start = await info()
    assert.equal(start.thread, schedule === 'main' ? 'main' : 'worker')
    assert.equal(start.module, schedule === 'main' ? 'player.wasm' : 'player-simd.wasm')
    for (const chip of ['DSP-2', 'SA-1', 'Super FX', 'CX4', 'S-DD1']) {
      await page.setInputFiles(
        '#rom',
        file(expansion(boards.find((b) => b[2] === chip)), 'board.sfc'),
      )
      await page.locator('#error').filter({ hasText: chip }).waitFor()
      assert.equal(await page.textContent('#session'), 'extended.smc')
      assert.equal((await info()).state, 'running')
    }
    await page.waitForFunction(
      (n) => +document.querySelector('#screen').dataset.frame > n,
      +start.frame,
    )
    await page.click('#tools')
    await page.click('#saveState')
    await page.locator('#toolMessage').filter({ hasText: 'Saved frame' }).waitFor()
    const position = (await info()).frame
    await page.click('#closeTools')
    await page.setInputFiles('#rom', file(cartridge(), 'base.sfc'))
    await page.waitForSelector('#region:text("LoROM · NTSC")')
    assert.equal(await page.isVisible('#error'), false)
    if (gsu) {
      const probe = pixels ? pixelProgram(4, 512) : interpreter ? instructionProgram(512) : boardRom(10, false, 512)
      await page.setInputFiles('#rom', file(probe, 'probe.smc'))
      const label = mario ? 'MARIO' : interpreter ? 'experimental' : 'board only'
      await page.waitForSelector('#region:text("Super FX · ' + label + ' · NTSC")')
      await page.waitForSelector('#pause:enabled')
      if (await page.isVisible('#resume')) await page.click('#resume')
      await page.waitForFunction(() => +document.querySelector('#screen').dataset.frame >= 5)
      if (pixels) {
        await page.waitForFunction(() => {
          const ctx = document.createElement('canvas').getContext('2d')
          ctx.imageSmoothingEnabled = false
          ctx.drawImage(document.querySelector('#screen'), 0, 0, 256, 240)
          const block = ctx.getImageData(120, 120, 8, 8).data
          const counts = [0, 0, 0]
          for (let i = 0; i < block.length; i += 4)
            for (let c = 0; c < 3; c++) if (block[i + c] === 255) counts[c]++
          return counts[0] === 32 && counts[1] === 31 && counts[2] === 1
        })
      } else if (interpreter) {
        await page.waitForFunction(() => {
          const ctx = document.createElement('canvas').getContext('2d')
          ctx.drawImage(document.querySelector('#screen'), 0, 0, 1, 1)
          const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
          return r === 0 && g === 255 && b === 0
        })
      }
      assert.equal(await page.isVisible('#error'), false)
      await page.setInputFiles('#rom', file(boardRom(11), 'oversized.sfc'))
      await page.locator('#error').filter({ hasText: 'Super FX' }).waitFor()
      assert.equal(await page.textContent('#session'), 'probe.smc')
      assert.equal((await info()).state, 'running')
    }
    await page.setInputFiles('#rom', file(extended(true), 'renamed.sfc'))
    await page.waitForSelector('#region:text("ExLoROM · PAL")')
    await page.waitForSelector('#pause:enabled')
    await page.click('#tools')
    await page.click('#loadState')
    await page.locator('#toolMessage').filter({ hasText: 'Loaded frame' }).waitFor()
    assert.equal((await info()).frame, position)
    assert.deepEqual(errors, [])
    console.log(
      browser.version(),
      start.thread,
      start.module,
      'PASS ExLoROM, unsupported boards, replacement and state' + (gsu ? ', MARIO board' : ''),
    )
  } finally {
    await page.close()
  }
}
try {
  for (const name of (process.env.RIPPLE_ENGINES || 'chrome').split(',')) {
    const browser = await launch(name, 'build/g12')
    try {
      await exercise(browser, 'poll')
      await exercise(browser, 'main')
    } finally {
      await browser.close()
    }
  }
} finally {
  server.close()
}
