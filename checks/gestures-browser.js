import assert from 'node:assert/strict'

const sizes = [
  [320, 568],
  [390, 844],
  [768, 1024],
  [1024, 768],
  [844, 390],
  [568, 320],
]
async function layout(page) {
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    const errors = await page.evaluate(() => {
      const problems = []
      const box = (e) => e.getBoundingClientRect()
      const screen = box(document.querySelector('#screen'))
      if (document.documentElement.scrollWidth > innerWidth) problems.push('overflow')
      for (const target of document.querySelectorAll('#touchPad button, .bar button')) {
        const r = box(target)
        if (!r.width) continue
        if (r.left < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || r.top < 0)
          problems.push(target.id || target.textContent)
        if (
          r.right > screen.left &&
          r.left < screen.right &&
          r.bottom > screen.top &&
          r.top < screen.bottom
        )
          problems.push('overlap ' + target.id)
      }
      return problems
    })
    assert.deepEqual(errors, [], width + '×' + height + ' ' + errors.join(', '))
  }
  await page.setViewportSize({ width: 390, height: 844 })
}

async function multitouch(page, next, read) {
  const session = await page.context().newCDPSession(page)
  const r = await page.locator('#screen').boundingBox()
  const pad = await page.locator('#touchPad [data-bit="8"]').boundingBox()
  const contact = (x, y) => ({ id: 2, x: r.x + r.width * x, y: r.y + r.height * y })
  const hold = { id: 1, x: pad.x + pad.width / 2, y: pad.y + pad.height / 2 }
  const touch = (type, ...touchPoints) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints })
  await touch('touchStart', hold)
  await touch('touchStart', hold, contact(0.2, 0.3))
  await touch('touchMove', hold, contact(0.5, 0.4))
  await next()
  assert.ok(
    await page
      .locator('#touchPad [data-bit="8"]')
      .evaluate((e) => e.classList.contains('active')),
  )
  await touch('touchEnd', hold)
  await touch('touchEnd')
  await next()
  const [x, y, b] = await read()
  assert.ok(Math.abs(x - 128) < 2 && Math.abs(y - 192) < 2 && !b, JSON.stringify([x, y, b]))
  await touch('touchStart', contact(0.6, 0.5))
  await touch('touchCancel')
  await next()
  assert.equal((await read())[2], 0)
  await session.detach()
}

export async function gesturesBrowser(page, engine, next, read) {
  await layout(page)
  await page.tap('#configurePoint')
  await page.waitForSelector('#pointBindings[open]')
  await page.check('#pointEnabled')
  await page.selectOption('select[name=left]', 'X')
  await page.selectOption('select[name=right]', 'B')
  await page.selectOption('select[name=middle]', 'Y')
  await page.selectOption('select[name=tap]', '')
  await page.tap('#returnGame')
  await page.waitForSelector('#screen.aim[data-state="running"]')
  await page.evaluate(() => window.scrollTo(0, 0))
  if (engine === 'chrome') await multitouch(page, next, read)
  const canvas = page.locator('#screen')
  async function tap(x, y, expectedB) {
    // The test driver sends device pixels. Check the exact conversion of
    // the delivered event, including fractional CSS sizes in fullscreen.
    await canvas.evaluate((el) => {
      delete el.lastTouch
      el.addEventListener(
        'pointerup',
        (e) => {
          const { left, top, width, height } = el.getBoundingClientRect()
          el.lastTouch = { x: e.clientX - left, y: e.clientY - top, width, height }
        },
        { once: true },
      )
    })
    const r = await canvas.boundingBox()
    await page.touchscreen.tap(Math.round(r.x + r.width * x), Math.round(r.y + r.height * y))
    await next()
    const touch = await canvas.evaluate((el) => el.lastTouch)
    assert.ok(
      touch &&
        Math.abs(touch.x - x * touch.width) <= 1 &&
        Math.abs(touch.y - y * touch.height) <= 1,
      JSON.stringify(touch),
    )
    assert.deepEqual(await read(), [
      Math.round((touch.x * 256) / touch.width),
      Math.round((touch.y * 480) / touch.height),
      expectedB,
    ])
  }
  await tap(0.375, 0.25, 0)
  await canvas.click()
  await next()
  assert.equal((await read())[2], 0)
  await canvas.click({ button: 'right' })
  await next()
  assert.equal((await read())[2], 1)
  await page.click('#fullscreen')
  await page.waitForSelector('#player:is(.expanded,:fullscreen)')
  await page.tap('#tools')
  await page.tap('#pointBindings summary')
  await page.selectOption('select[name=tap]', 'B')
  await page.tap('#returnGame')
  await tap(0.625, 0.75, 1)
  await page.click('#fullscreen')
  await page.waitForFunction(
    () =>
      !document.fullscreenElement &&
      !document.querySelector('#player').classList.contains('expanded'),
  )
  console.log('PASS touch layouts, fullscreen, remapping and tap position', engine)
}

export async function checkStored(page, next, read) {
  await page.tap('#configurePoint')
  assert.equal(await page.inputValue('select[name=left]'), 'X')
  assert.equal(await page.inputValue('select[name=right]'), 'B')
  assert.equal(await page.inputValue('select[name=middle]'), 'Y')
  assert.equal(await page.inputValue('select[name=tap]'), 'B')
  await page.tap('#resetPoint')
  assert.equal(await page.inputValue('select[name=left]'), 'B')
  assert.equal(await page.inputValue('select[name=right]'), '')
  await page.check('#pointEnabled')
  await page.tap('#returnGame')
  await page.locator('#screen').tap()
  await next()
  assert.equal((await read())[2], 1)
}
