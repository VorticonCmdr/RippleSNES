import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { cpus } from 'node:os'
import { launch } from './engine.js'
import { serve } from './serve.js'
import { sha } from './suite.js'
import { schedules } from '../web/scheduling.js'
import { cartridge } from '../checks/cartridge.js'

const { values } = parseArgs({
  options: {
    engines: { type: 'string', default: 'chrome' },
    schedules: { type: 'string' },
    repeats: { type: 'string', default: '2' },
    samples: { type: 'string', default: '24' },
    scalar: { type: 'boolean' },
    ordinary: { type: 'boolean' },
  },
})
const names = values.schedules?.split(',') ?? schedules
const repeats = Number(values.repeats)
const samples = Number(values.samples)
assert.ok(names.every((name) => schedules.includes(name)))
assert.ok([repeats, samples].every((n) => Number.isSafeInteger(n) && n > 0))
const root = process.env.RIPPLE_SITE || 'build/site'
const out = process.env.RIPPLE_RESULTS || 'build/g10'
mkdirSync(out, { recursive: true })

// Each NMI puts P1 B in red and a seven-bit serial number in green/blue.
// Reading one output pixel observes the presented canvas independently
// of the emulation thread's message and frame counters.
function beacon() {
  const rom = cartridge()
  // prettier-ignore
  rom.set([
    0x78,0x18,0xfb,
    0xa9,15,0x8d,0,0x21,0xa9,0x80,0x8d,0,0x42,
    0xcb,0x80,0xfd,
  ])
  // prettier-ignore
  rom.set([
    0xa9,1,0x8d,0x16,0x40,0x9c,0x16,0x40,
    0xad,0x16,0x40,0x29,1,0xf0,2,0xa9,31,
    0x9c,0x21,0x21,0x8d,0x22,0x21,
    0xe6,0,0xa5,0,0x8d,0x22,0x21,0x40,
  ], 0x1000)
  rom.set([0, 0x90], 0x7fea)
  return rom
}

async function measure(samples) {
  const screen = document.querySelector('#screen')
  const d = screen.dataset
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  const next = () => new Promise(requestAnimationFrame)
  const delay = (ms) => new Promise((ok) => setTimeout(ok, ms))
  let previous,
    changed = 0,
    skipped = 0,
    repeats = 0
  function observe() {
    ctx.drawImage(screen, screen.width >> 1, screen.height >> 1, 1, 1, 0, 0, 1, 1)
    const [red, green, blue] = ctx.getImageData(0, 0, 1, 1).data
    const serial = ((blue >> 3) << 2) | (green >> 6)
    if (previous !== undefined) {
      const delta = (serial - previous) & 127
      if (delta) {
        changed++
        skipped += delta - 1
      } else repeats++
    }
    previous = serial
    return red > 128
  }
  for (let i = 0; i < 4; i++) {
    await next()
    observe()
  }
  previous = undefined
  changed = skipped = repeats = 0
  if (observe()) throw Error('Unexpected initial button state')
  const start = performance.now()
  const initial = { ...d }
  const latency = []
  for (let i = 0; i < samples; i++) {
    // Vary delivery phase across the refresh interval.
    await delay((i * 7) % 17)
    const down = i % 2 === 0
    const begin = performance.now()
    window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code: 'KeyZ' }))
    for (;;) {
      await next()
      if (observe() === down) break
      if (performance.now() - begin > 1500)
        throw Error('Missing button response ' + JSON.stringify(d))
    }
    latency.push(performance.now() - begin)
    await next()
    observe()
  }
  const steady = {
    latency,
    changed,
    skipped,
    repeats,
    ms: performance.now() - start,
    produced: +d.produced - initial.produced,
    draws: +d.draws - initial.draws,
    drawMs: +d.drawMs - initial.drawMs,
    underruns: +d.underruns - initial.underruns,
    startUnderruns: +initial.underruns,
    target: +d.target,
  }
  if (Math.abs(changed + skipped - steady.produced) > 4)
    throw Error('Frame counter disagrees with console progress ' + JSON.stringify(steady))
  const before = { ...d }
  const stall = performance.now()
  while (performance.now() - stall < 160) {}
  const blockedMs = performance.now() - stall
  await delay(350)
  return {
    thread: d.thread,
    video: d.video,
    audio: d.audio,
    isolated: crossOriginIsolated,
    steady,
    stress: { blockedMs, underruns: +d.underruns - before.underruns, target: +d.target },
  }
}

async function visibility(page) {
  // A second tab can remain visible in automation. Drive the same handler
  // on every engine and explicitly label this simulated lifecycle.
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await page.waitForTimeout(300)
  await page.evaluate(() => {
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await page.waitForSelector('#screen[data-state="paused"]', { state: 'attached' })
  await page.waitForTimeout(100)
  const read = () => page.locator('#screen').evaluate((e) => ({ ...e.dataset }))
  const paused = await read()
  await page.waitForTimeout(250)
  assert.equal((await read()).produced, paused.produced)
  await page.click('#resume')
  const ms = await page.evaluate(async (frame) => {
    const start = performance.now()
    const d = document.querySelector('#screen').dataset
    while (+d.frame <= frame) {
      if (performance.now() - start > 1500) throw Error('Resume stalled')
      await new Promise(requestAnimationFrame)
    }
    return performance.now() - start
  }, +paused.frame)
  await page.waitForTimeout(350)
  const resumed = await read()
  return { simulated: true, ms, underruns: +resumed.underruns - paused.underruns }
}

const { server, url } = await serve(root, 0, !values.ordinary)
try {
  for (const engine of values.engines.split(',')) {
    const browser = await launch(engine, out)
    try {
      const module = values.scalar ? 'player.wasm' : 'player-simd.wasm'
      const report = {
        engine,
        version: browser.version(),
        cpu: cpus()[0].model,
        module,
        sha256: sha(readFileSync(root + '/' + module)),
        runs: [],
      }
      const suffix = (values.scalar ? '-scalar' : '') + (values.ordinary ? '-ordinary' : '')
      // Synchronous reads of a transferred canvas can block Firefox
      // for seconds. Keep explicit selections available for investigation.
      const cases =
        engine === 'firefox' && !values.schedules
          ? names.filter((name) => ['main', 'worker', 'late-copy', 'poll'].includes(name))
          : names
      for (let round = 0; round < repeats; round++) {
        for (const name of round % 2 ? [...cases].reverse() : cases) {
          const page = await browser.newPage()
          const errors = []
          page.setDefaultTimeout(9000)
          page.on('pageerror', (err) => errors.push(err.message))
          page.on('console', (m) => {
            if (['error', 'warning'].includes(m.type())) console.warn(m.text().slice(0, 300))
          })
          if (values.scalar)
            await page.addInitScript(() => {
              WebAssembly.validate = () => false
            })
          await page.goto(url + '?schedule=' + name)
          await page.waitForSelector('#choose:enabled')
          const [choose] = await Promise.all([
            page.waitForEvent('filechooser'),
            page.click('#choose'),
          ])
          await choose.setFiles({
            name: 'beacon.sfc',
            buffer: beacon(),
            mimeType: 'application/octet-stream',
          })
          await page.waitForSelector('#pause:enabled')
          if (await page.isVisible('#resume')) await page.click('#resume')
          await page
            .waitForFunction(() => +document.querySelector('#screen').dataset.frame >= 270)
            .catch(async (err) => {
              console.error(
                errors,
                await page.locator('#screen').evaluate((e) => ({ ...e.dataset })),
                await page.textContent('#error'),
              )
              throw err
            })
          assert.equal(await page.getAttribute('#screen', 'data-module'), module)
          const data = await page.evaluate(measure, samples)
          const resume = await visibility(page)
          assert.deepEqual(errors, [])
          assert.equal(await page.isVisible('#error'), false)
          assert.ok(data.steady.changed > 0)
          report.runs.push({ round, name, ...data, resume })
          console.log(
            engine,
            name,
            data.thread,
            data.video,
            data.audio,
            data.steady.skipped,
            data.steady.underruns,
            data.stress.underruns,
            resume.underruns,
          )
          writeFileSync(
            out + '/' + engine + suffix + '.json',
            JSON.stringify(report, null, 2) + '\n',
          )
          await page.close()
        }
      }
    } finally {
      await browser.close()
    }
  }
} finally {
  server.close()
}
