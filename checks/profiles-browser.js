import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { launch } from '../lab/engine.js'
import { serve } from '../lab/serve.js'
import { cartridge } from './cartridge.js'
import { fixture, site } from './pointing-fixture.js'

const { server, url } = await serve(site)
const pack = (...profiles) => JSON.stringify({ version: 1, profiles })
const local = {
  ...fixture,
  name: 'Community cursor',
  mode: 'Test level',
  x: { ...fixture.x, max: 99 },
}
const file = (buffer, name) => ({ name, buffer, mimeType: 'application/octet-stream' })

async function exercise(browser, engine, schedule) {
  const main = schedule === 'main'
  const page = await browser.newPage({
    viewport: main ? { width: 390, height: 844 } : { width: 1280, height: 840 },
    hasTouch: main,
  })
  const errors = []
  page.setDefaultTimeout(10000)
  page.on('pageerror', (err) => errors.push(err.message))
  const click = (id) => page.click('#' + id)
  const text = (id) => page.textContent('#' + id)
  const wait = (id, value) =>
    page
      .locator('#' + id)
      .filter({ hasText: value })
      .waitFor()
  const send = async (data) => {
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      click('importProfile'),
    ])
    await chooser.setFiles(file(Buffer.from(data), 'profile.json'))
  }
  async function download() {
    const [event] = await Promise.all([page.waitForEvent('download'), click('exportProfile')])
    const data = await readFile(await event.path(), 'utf8')
    assert.match(event.suggestedFilename(), /^pointing-[a-f0-9]{12}\.json$/)
    return data
  }
  async function open(builtin = false) {
    await page.goto(url + '?schedule=' + schedule)
    await page.waitForSelector('#choose:enabled')
    if (builtin)
      await page.evaluate((p) => {
        document.querySelector('#pointing').textContent = JSON.stringify({
          version: 1,
          profiles: [p],
        })
      }, fixture)
    assert.equal(await page.getAttribute('#screen', 'data-thread'), main ? 'main' : 'worker')
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), click('choose')])
    const rom = builtin ? Buffer.concat([Buffer.alloc(512), cartridge()]) : cartridge()
    await chooser.setFiles(file(rom, builtin ? 'renamed.smc' : 'private.sfc'))
    await page.waitForSelector('#pause:enabled')
    if (await page.isVisible('#resume')) await click('resume')
    await page.waitForFunction(() => +document.querySelector('#screen').dataset.frame >= 5)
    await click('tools')
    await page.click('#profiles > summary')
    await page.waitForSelector('#profiles[open]')
  }
  const screenShot = async (id) => {
    if (process.env.RIPPLE_PROFILE_SHOTS && engine === 'chrome')
      await page.screenshot({ path: 'build/g25/' + schedule + '-' + id + '.png' })
  }
  try {
    if (main)
      await page.addInitScript(() => {
        WebAssembly.validate = () => false
      })
    await open()
    assert.equal(await text('profileSource'), 'None')
    assert.equal(await text('profileDigest'), fixture.sha256)
    assert.ok(await page.isDisabled('#exportProfile'))
    assert.ok(await page.isHidden('#removeProfile'))
    await screenShot('empty')
    await send(pack({ ...local, script: 'malicious' }))
    await wait('toolMessage', 'Invalid')
    assert.ok(await page.isHidden('#confirmation'))
    await send(pack({ ...local, sha256: 'f'.repeat(64) }))
    await wait('toolMessage', 'no profile')
    await send(pack(local))
    await wait('confirmAction', 'Import')
    await screenShot('prompt')
    await click('cancelAction')
    assert.equal(await text('profileSource'), 'None')
    await send(pack(local))
    await click('confirmAction')
    await wait('profileSource', 'Local')
    await screenShot('local')
    if (main) {
      await page.setViewportSize({ width: 568, height: 320 })
      await screenShot('landscape')
      await page.setViewportSize({ width: 320, height: 568 })
      await page.click('#profileIdentity summary')
      assert.ok(
        await page.locator('#playback').evaluate((el) => el.scrollWidth <= el.clientWidth),
      )
      await screenShot('narrow')
      await page.click('#profileIdentity summary')
      await page.setViewportSize({ width: 390, height: 844 })
    }
    assert.equal(await page.isChecked('#directMouse'), false)
    const exported = await download()
    assert.deepEqual(JSON.parse(exported), JSON.parse(pack(local)))
    await send(exported)
    await wait('toolMessage', 'already selected')
    await click('returnGame')
    await page.check('#directMouse')
    const rect = await page.locator('#screen').boundingBox()
    await page.mouse.move(rect.x + rect.width * 0.75, rect.y + rect.height * 0.5)
    const before = await page.getAttribute('#screen', 'data-frame')
    await page.waitForFunction(
      (f) => +document.querySelector('#screen').dataset.frame > +f + 6,
      before,
    )
    await click('tools')
    await click('saveState')
    await wait('toolMessage', 'Saved frame')
    const coordinate = await page.evaluate(
      async ({ key, rom }) => {
        const { readSlot } = await import('./storage.js')
        const { bytes } = await readSlot('g12:' + key)
        const { instance } = await WebAssembly.instantiateStreaming(fetch('player.wasm'))
        const c = instance.exports
        const put = (data) =>
          new Uint8Array(c.memory.buffer, c.rom_buffer(), data.length).set(data)
        put(rom)
        if (!c.load_rom(rom.length)) throw Error('Invalid test cartridge')
        put(bytes)
        if (!c.load_state(bytes.length)) throw Error('Invalid state')
        return new DataView(c.memory.buffer, c.wram()).getUint8(64)
      },
      { key: fixture.sha256, rom: [...cartridge()] },
    )
    assert.equal(coordinate, 99)
    await page.click('#profiles > summary')
    await send(pack(fixture))
    await wait('confirmAction', 'Replace')
    await click('cancelAction')
    assert.equal(await text('profileName'), local.name)
    await send(pack(fixture))
    await click('confirmAction')
    await wait('profileName', fixture.name)
    assert.equal(await page.isChecked('#directMouse'), false)
    await click('removeProfile')
    await click('confirmAction')
    await wait('profileSource', 'None')
    assert.ok(await page.isHidden('#mouseOption'))
    await open(true)
    assert.equal(await text('profileSource'), 'Built-in')
    assert.deepEqual(JSON.parse(await download()), JSON.parse(pack(fixture)))
    await send(exported)
    await wait('confirmAction', 'Override')
    await click('confirmAction')
    await wait('profileSource', 'Local')
    await open()
    assert.equal(await text('profileName'), local.name)
    await open(true)
    assert.equal(await text('profileSource'), 'Local')
    await click('removeProfile')
    await click('cancelAction')
    assert.equal(await text('profileSource'), 'Local')
    await click('removeProfile')
    await click('confirmAction')
    await wait('profileSource', 'Built-in')
    assert.equal(await text('profileName'), fixture.name)
    await page.click('#profiles > summary')
    await click('recordMovie')
    await click('confirmAction')
    await page.waitForSelector('#status:text("Recording")', { state: 'attached' })
    await click('tools')
    assert.ok(await page.isHidden('#profiles'))
    assert.deepEqual(errors, [])
    console.log(
      engine,
      schedule,
      'PASS JSON import, live cursor, export, conflicts, persistence and removal',
    )
  } catch (e) {
    console.log(engine, schedule, await text('toolMessage'), errors)
    await screenShot('failure')
    throw e
  } finally {
    await page.close()
  }
}
try {
  for (const name of (process.env.RIPPLE_ENGINES || 'chrome').split(',')) {
    const browser = await launch(name, 'build/g25')
    try {
      for (const schedule of ['poll', 'main']) await exercise(browser, name, schedule)
    } finally {
      await browser.close()
    }
  }
} finally {
  server.close()
}
