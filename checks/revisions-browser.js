import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { launch } from '../lab/engine.js'
import { serve } from '../lab/serve.js'
import { sha } from '../lab/suite.js'
import { cartridge } from './cartridge.js'
import { catalog, site } from './pointing-fixture.js'
import { localFiles, mice } from './revision-files.js'

const folder = process.env.RIPPLE_PROFILE_ROMS
const files = folder && localFiles(folder)
const { server, url } = await serve(site)

async function exercise(browser, engine) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true })
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.setDefaultTimeout(10000)
  let number = 0
  async function load(buffer) {
    const name = 'local-' + ++number + '.sfc'
    await page.setInputFiles('#rom', { name, buffer, mimeType: 'application/octet-stream' })
    await page.waitForFunction(
      (n) => document.querySelector('#session').textContent === n,
      name,
    )
    await page.waitForSelector('#controllerSetup:visible')
    await page.waitForSelector('#pause:enabled')
    if (await page.isVisible('#resume')) await page.click('#resume')
  }
  const label = () => page.textContent('#controllerSetup')
  try {
    await page.goto(url)
    await page.waitForSelector('#choose:enabled')
    const rom = cartridge()
    await page.evaluate((key) => {
      const tag = document.querySelector('#mousePorts')
      tag.textContent = JSON.stringify({ ...JSON.parse(tag.textContent), [key]: 2 })
    }, sha(rom))
    await load(rom)
    assert.match(await label(), /Try mouse on P2/)
    await page.click('#controllerSetup')
    assert.match(await page.textContent('#portHint'), /SNES mouse on port 2/)
    assert.equal(await page.inputValue('#port2'), 'pad')
    await page.selectOption('#port1', 'mouse')
    await page.waitForSelector('#deviceStatus:text("Mouse 1")')
    await page.click('#returnGame')
    const unknown = Buffer.from(rom)
    unknown[0x4000] ^= 1
    await load(unknown)
    assert.equal(await label(), 'Controller ports')
    assert.doesNotMatch(await page.textContent('#portHint'), /Try SNES/)
    await load(Buffer.concat([Buffer.alloc(512), rom]))
    assert.equal(await label(), 'Mouse on port 1')
    if (files) {
      for (const record of [...mice, ...catalog.profiles]) {
        const path = files.get(record.sha256)
        assert.ok(path, 'Missing local ROM for ' + record.name)
        await load(readFileSync(path))
        assert.equal(await page.isVisible('#directMouse'), !record.port)
        if (record.port) {
          assert.equal(await label(), 'Controller ports · Try mouse on P' + record.port)
          assert.match(await page.textContent('#portHint'), new RegExp('port ' + record.port))
        } else {
          assert.equal(await label(), 'Controller ports')
          assert.equal(await page.isChecked('#directMouse'), false)
        }
      }
    }
    assert.deepEqual(errors, [])
    console.log(
      engine,
      browser.version(),
      'PASS recommendations, saved choice, header and hot swap',
      number,
      'loads',
    )
  } finally {
    await page.close()
  }
}
try {
  for (const name of (process.env.RIPPLE_ENGINES || 'chrome').split(',')) {
    const browser = await launch(name, 'build/g24')
    try {
      await exercise(browser, name)
    } finally {
      await browser.close()
    }
  }
} finally {
  server.close()
}
