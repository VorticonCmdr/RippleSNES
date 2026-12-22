import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { serve } from '../lab/serve.js'
import { cartridge } from './cartridge.js'
import { sound } from '../lab/suite.js'

const root = process.env.RIPPLE_SITE || 'build/site'
const browser = await chromium.launch({
  channel: 'chrome',
  ignoreDefaultArgs: ['--disable-back-forward-cache'],
})

async function exercise(url, fallback) {
  const page = await browser.newPage()
  const errors = []
  page.setDefaultTimeout(7500)
  page.on('pageerror', (e) => errors.push(e.message))
  if (fallback === 'worker')
    await page.addInitScript(() => {
      delete window.Worker
    })
  if (fallback === 'canvas')
    await page.addInitScript(() => {
      delete HTMLCanvasElement.prototype.transferControlToOffscreen
    })
  const info = () => page.locator('#screen').evaluate((e) => ({ ...e.dataset }))
  const load = (buffer) =>
    page.locator('#rom').setInputFiles({
      name: 'local.sfc',
      buffer,
      mimeType: 'application/octet-stream',
    })
  const ready = () =>
    page.waitForFunction(() => +document.querySelector('#screen').dataset.frame > 12)
  const mode = fallback === 'canvas' ? 'late' : 'poll'
  await page.goto(url + '?schedule=' + mode + '&record')
  await page.waitForSelector('#choose:enabled')
  const initial = await info()
  assert.equal(initial.thread, fallback === 'worker' ? 'main' : 'worker')
  assert.equal(initial.video, 'canvas')
  assert.equal(initial.feedback, fallback ? 'port' : 'poll')
  assert.equal(initial.audio, fallback ? 'messages' : 'ring')
  const [dialog] = await Promise.all([page.waitForEvent('filechooser'), page.click('#choose')])
  await dialog.setFiles({
    name: 'noise.sfc',
    buffer: sound(),
    mimeType: 'application/octet-stream',
  })
  await ready()
  await page.waitForFunction(() => +document.querySelector('#screen').dataset.peak > 0)
  await load(Buffer.alloc(32768))
  await page.waitForSelector('#error')
  assert.equal(await page.textContent('#session'), 'noise.sfc')
  assert.equal((await info()).state, 'running')
  await load(cartridge())
  await page.waitForSelector('#session:text("local.sfc")')
  await ready()
  assert.equal(+(await info()).peak, 0)
  await page.keyboard.down('z')
  await page.waitForTimeout(100)
  await page.keyboard.up('z')
  await page.click('#restart')
  await page.waitForFunction(() => +document.querySelector('#screen').dataset.frame <= 10)
  await ready()
  await page.click('#pause')
  await page.waitForTimeout(100)
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#saveReplay')])
  const text = await (await download.createReadStream()).toArray()
  const [{ inputs }] = JSON.parse(Buffer.concat(text))
  assert.equal(inputs, '000 000\n'.repeat(+(await info()).frame))
  await page.click('#resume')
  // An actual navigation fires pagehide, even when the headless browser
  // keeps all tabs visible. A bfcache restore must stay paused.
  await page.evaluate(() => {
    window.addEventListener('pagehide', (event) => {
      sessionStorage.setItem(
        'leaving',
        JSON.stringify({
          state: document.querySelector('#screen').dataset.state,
          persisted: event.persisted,
        }),
      )
    })
  })
  await page.goto(url + 'license.txt')
  const leaving = await page.evaluate(() => JSON.parse(sessionStorage.getItem('leaving')))
  assert.equal(leaving.state, 'paused')
  await page.goBack({ waitUntil: 'commit' })
  await page.waitForSelector('#screen', { state: 'attached' })
  const back = await info()
  assert.ok(['empty', 'paused'].includes(back.state))
  if (back.state === 'paused') {
    await page.click('#resume')
    await page.waitForFunction(
      (n) => +document.querySelector('#screen').dataset.frame > n,
      +back.frame,
    )
  }
  assert.deepEqual(errors, [])
  console.log(initial.thread, initial.video, initial.audio, 'pagehide', leaving, 'back', back.state)
  await page.close()
}

try {
  for (const isolated of [false, true]) {
    const { server, url } = await serve(root, 0, isolated)
    try {
      for (const fallback of isolated ? [null] : ['worker', 'canvas']) await exercise(url, fallback)
    } finally {
      server.close()
    }
  }
} finally {
  await browser.close()
}
