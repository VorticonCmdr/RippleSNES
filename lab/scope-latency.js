// Measure pointer dispatch through the first canvas submission that
// contains the response. No clock synchronization with the Node driver.
import assert from 'node:assert/strict'
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { launch } from './engine.js'
import { serve } from './serve.js'
import { program } from '../checks/obc1-rom.js'
import { blank } from '../checks/obc1-scene.js'
import { digest } from '../checks/flight-input.js'
const root = 'build/g98'
const rom = program(false, (h) => {
  const { write, code } = h
  write(0x2100, 15)
  const loop = code.length
  blank(h)
  write(0x4016, 1)
  write(0x4016, 0)
  // Toggle the backdrop on every Fire with a new beam latch.
  code.push(0xad, 0x3f, 0x21, 0x29, 64, 0xf0, 0)
  const noBeam = code.length - 1
  code.push(0xad, 0x17, 0x40, 0x29, 1, 0xf0, 0)
  const noFire = code.length - 1
  write(0x2121, 0)
  code.push(0xa5, 16, 0x49, 31, 0x85, 16, 0x8d, 0x22, 0x21)
  write(0x2122, 0)
  for (const i of [noBeam, noFire]) code[i] = code.length - i - 1
  code.push(0x4c, loop & 255, 128 + (loop >> 8))
})
const browser = await launch('chrome', root)
async function run(build, schedule) {
  const dir = await mkdtemp(tmpdir() + '/scope-latency-')
  const source = root + '/' + (build === 'g97' ? build : 'site')
  await cp(source, dir, { recursive: true })
  const js = dir + '/video.js'
  const blit = 'ctx.putImageData(image, 0, 0)'
  await writeFile(
    js,
    (await readFile(js, 'utf8')).replace(
      blit,
      blit +
        `
 const red=image.data[4*width*120]
 if (globalThis.red!==red) {
  globalThis.red=red
  console.log('paint',performance.timeOrigin+performance.now())
 }`,
    ),
  )
  const { url, server } = await serve(dir)
  const page = await browser.newPage()
  const events = []
  page.on('console', (m) => {
    const [key, n] = m.text().split(' ')
    if (key === 'paint' || key === 'press') events.push([key, Number(n)])
  })
  try {
    await page.goto(url + '?schedule=' + schedule)
    await page.waitForSelector('#choose:enabled')
    await page.setInputFiles('#rom', {
      name: 'latency.sfc',
      mimeType: 'application/octet-stream',
      buffer: rom,
    })
    await page.waitForSelector('#pause:enabled')
    if (await page.isVisible('#resume')) await page.click('#resume')
    await page.click('#controllerSetup')
    await page.selectOption('#port2', 'scope')
    await page.waitForSelector('#deviceStatus:text("Scope 2")')
    await page.click('#returnGame')
    await page.waitForSelector('#scopeKeys')
    await page
      .locator('#screen')
      .evaluate((s) =>
        s.addEventListener(
          'pointerdown',
          () => console.log('press', performance.timeOrigin + performance.now()),
          true,
        ),
      )
    const data = await page.locator('#screen').evaluate((s) => [s.dataset.thread, s.dataset.module])
    const [thread, module] = data
    assert.equal(thread, schedule === 'main' ? 'main' : 'worker')
    const box = await page.locator('#screen').boundingBox()
    const ms = []
    for (let i = 0; i < 27; i++) {
      await page.waitForTimeout(70 + ((17 * i) % 39))
      events.length = 0
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
      for (let j = 0; j < 120 && events.length < 2; j++) await page.waitForTimeout(10)
      const a = events.find((v) => v[0] === 'press')
      const b = events.find((v) => v[0] === 'paint' && v[1] >= a?.[1])
      assert.ok(a && b, JSON.stringify(events))
      if (i >= 3) ms.push(b[1] - a[1])
    }
    const result = {
      build,
      thread,
      module,
      sha256: digest(await readFile(source + '/' + module)),
      version: browser.version(),
      ms,
    }
    await writeFile(
      root + '/chrome-latency-' + build + '-' + thread + '.json',
      JSON.stringify(result) + '\n',
    )
    console.log(build, thread, ms.sort((a, b) => a - b)[12], ms[22])
  } finally {
    await page.close()
    server.close()
    await rm(dir, { recursive: true, force: true })
  }
}
try {
  for (const schedule of ['main', 'poll'])
    for (const build of ['g97', 'g98']) await run(build, schedule)
} finally {
  await browser.close()
}
