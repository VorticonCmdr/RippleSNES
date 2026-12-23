import { storageRom as dsp3Rom } from './dsp3-rom.js'
import { image as dsp4Rom } from './dsp4-rom.js'
import { storageRom as st010Rom } from './st010-rom.js'
import { storageRom as obc1Rom } from './obc1-rom.js'
import { swaps } from './dsp2-browser.js'
import { storageRom as dsp2Rom } from './dsp2-rom.js'
import { clocks } from './srtc-browser.js'
import assert from 'node:assert/strict'
import { launch } from '../lab/engine.js'
import { serve } from '../lab/serve.js'
import { concurrent, variant } from './gsu-compat-rom.js'
import { layouts, portRom } from './dsp1-rom.js'
import { storageRom } from './sa1-rom.js'
import { storageRom as cx4Rom } from './cx4-rom.js'
import { storageRom as sdd1Rom } from './sdd1-rom.js'
import { storageRom as sharpRom } from './srtc-rom.js'
import { storageRom as spcRom } from './spc7110-rom.js'
import { site } from './gsu-session.js'

const { server, url } = await serve(site)
async function exercise(browser, pal, model = 0, layout) {
  const sa1 = layout?.sa1
  const cx4 = layout?.cx4
  const sdd1 = layout?.sdd1
  const dsp3 = layout?.dsp3
  const dsp4 = layout?.dsp4
  const st010 = layout?.st010
  const obc1 = layout?.obc1
  const dsp2 = layout?.dsp2
  const sharp = layout?.sharp
  const spc = layout?.spc
  const name = dsp3 ? 'DSP-3' : dsp4 ? 'DSP-4' : st010 ? 'ST010' : obc1 ? 'OBC-1' : dsp2 ? 'DSP-2' : sharp ? 'S-RTC' : spc ? (spc===4 ? 'SPC7110 with RTC' : 'SPC7110') : sdd1 ? 'S-DD1' : cx4 ? 'CX4' : sa1 ? 'SA-1' : layout
    ? 'DSP-1 · ' + ['', 'Small LoROM', 'Large LoROM', 'HiROM'][layout.model]
    : 'Super FX · ' + (model ? 'GSU-' + model : 'MARIO')
  const battery = layout?.ram ? 1024 << layout.ram : 0
  const cartridge = (region) => dsp3 ? dsp3Rom(region) : dsp4 ? dsp4Rom(region) : st010 ? st010Rom(region) : obc1 ? obc1Rom(region) : dsp2 ? dsp2Rom(region) : sharp ? sharpRom(region) : spc ? spcRom(region,spc) : sdd1 ? sdd1Rom(region, !!battery) : cx4 ? cx4Rom(region, layout.split) : sa1 ? storageRom(region, !!battery) : layout ? portRom(layout, region) : model
    ? variant(concurrent(region, model === 1 ? 10 : 11), { ram: 6 })
    : concurrent(region)
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.setDefaultTimeout(15000)
  const click = (id) => page.click('#' + id)
  const frame = () => page.locator('#screen').evaluate((e) => +e.dataset.frame)
  const until = (n) => page.waitForFunction(
    (n) => +document.querySelector('#screen').dataset.frame >= n, n,
  )
  const message = (text) => page.locator('#toolMessage').filter({ hasText: text }).waitFor()
  const load = async (scalar, bytes, region) => {
    await page.goto(url + '?schedule=' + (scalar ? 'main' : 'worker'))
    await page.waitForSelector('#choose:enabled')
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), click('choose')])
    await chooser.setFiles({
      name: scalar ? 'renamed.smc' : 'board.sfc', buffer: bytes, mimeType: 'application/octet-stream',
    })
    await page.waitForSelector('#region:text("' + name + ' · ' + (region ? 'PAL' : 'NTSC') + '")')
    await page.waitForSelector('#pause:enabled')
    // Firefox may interrupt audio more than once across reloads. Keep
    // trying the visible Play button throughout the startup wait.
    const deadline = Date.now() + 20000
    for (;;) {
      await page.bringToFront()
      try {
        await page.waitForFunction(() => +document.querySelector('#screen').dataset.frame >= 8,
          null, { timeout: 1500 })
        break
      } catch (error) {
        if (error.name !== 'TimeoutError' || Date.now() >= deadline) throw error
        if (await page.isVisible('#resume')) await click('resume')
      }
    }
    const info = await page.locator('#screen').evaluate((e) => ({ ...e.dataset }))
    assert.equal(info.thread, scalar ? 'main' : 'worker')
    assert.equal(info.module, scalar ? 'player.wasm' : 'player-simd.wasm')
    await click('tools')
    await page.waitForSelector('#playback[open]')
    assert.equal(await page.isVisible('#exportRam'), !!battery)
    if (layout) assert.match(await page.textContent('#expansions'), dsp3 ? /DSP-3/ : dsp4 ? /DSP-4/ : st010 ? /ST010/ : obc1 ? /OBC-1/ : dsp2 ? /DSP-2/ : sharp ? /S-RTC/ : spc ? /SPC7110/ : sdd1 ? /S-DD1/ : cx4 ? /CX4/ : sa1 ? /SA-1/ : /DSP-1/)
  }
  async function exported() {
    const [download] = await Promise.all([page.waitForEvent('download'), click('exportRam')])
    const parts = []
    for await (const part of await download.createReadStream()) parts.push(part)
    return Buffer.concat(parts)
  }
  async function imported(bytes) {
    await page.setInputFiles('#ramFile', {
      name: 'synthetic.srm', buffer: bytes, mimeType: 'application/octet-stream',
    })
    if (bytes.length !== battery) return message('Expected ' + battery)
    await click('confirmAction')
    await message('Battery imported')
  }
  try {
    await page.addInitScript(() => {
      if (location.search === '?schedule=main') WebAssembly.validate = () => false
    })
    const rom = cartridge(pal)
    await load(pal, rom, pal)
    if (battery) {
      const expected = Buffer.alloc(battery)
      expected[0] = 0x5a
      expected[battery - 1] = 0xa5
      assert.deepEqual(await exported(), expected)
      await imported(Buffer.alloc(battery - 1))
      assert.deepEqual(await exported(), expected)
      await imported(Buffer.alloc(battery, 0x37))
    }
    await click('ahead')
    await click('returnGame')
    await until(40)
    await click('pause')
    await page.waitForSelector('#resume')
    // Frame one has a pixel transfer, partial raster word or pending chip IRQ.
    while ((await frame()) > 1) {
      const current = await frame()
      await click('rewind')
      await page.waitForFunction((n) => +document.querySelector('#screen').dataset.frame < n, current)
    }
    await click('tools')
    await click('saveState')
    await message('Saved frame 1')
    if (battery) await imported(Buffer.alloc(battery, 0x64))
    if (spc || sharp) {
      // The raw export remains 8 KiB. Only the RTC layout carries a
      // private clock trailer. Age that battery by exactly one leap day.
      const length = await page.evaluate((rtc) => {
        const key = Object.keys(localStorage).find(k=>k.startsWith('ripple:srm:'))
        const bytes = Uint8Array.from(atob(localStorage.getItem(key)), c=>c.charCodeAt(0))
        if (rtc) {
          const digits = rtc === 13 ? [0,0,0,0,2,1,8,2,2,4,2,10,3] : [0,0,0,0,2,1,8,2,2,0,4,2,3,2,0,4]
          bytes.set(digits,8192)
          new DataView(bytes.buffer).setFloat64(8192+rtc,Date.now()-86400000,true)
          localStorage.setItem(key,btoa(String.fromCharCode(...bytes)))
        }
        return bytes.length
      },sharp ? 13 : spc===4 ? 16 : 0)
      assert.equal(length,sharp ? 8213 : spc===4 ? 8216 : 8192)
    }
    // The other region has the same header layout and filename.
    await load(pal, cartridge(!pal), !pal)
    await click('loadState')
    await message('No saved state')
    await load(!pal, Buffer.concat([Buffer.alloc(512), rom]), pal)
    if (sharp || spc===4) {
      await page.waitForFunction(()=>Object.keys(localStorage).some(k=>{
        if (!k.startsWith('ripple:srm:')) return false
        const data = atob(localStorage.getItem(k))
        return data.charCodeAt(0)===90 && data.charCodeAt(1)===100 &&
          data.charCodeAt(8198)===9 && data.charCodeAt(8199)===2 && data.charCodeAt(8200)===2
      }))
    }
    if (battery) {
      const expected = Buffer.alloc(battery, 0x64)
      expected[0] = 0x5a
      expected[battery - 1] = 0xa5
      assert.deepEqual(await exported(), expected)
    }
    await click('loadState')
    await message('Loaded frame 1')
    if (battery) {
      const expected = Buffer.alloc(battery, 0x37)
      // SA-1 writes both endpoints before frame one. The DSP-1
      // cartridge waits for the next VBlank to finish its transfer.
      if (dsp3 || st010 || obc1 || dsp2 || sa1 || sdd1 || spc || sharp) {
        expected[0] = 0x5a
        expected[battery - 1] = 0xa5
      }
      assert.deepEqual(await exported(), expected)
    }
    assert.equal(await frame(), 1)
    await click('closeTools')
    for (const [pressed, n] of [[true, 2], [false, 3]]) {
      if (pressed) await page.keyboard.down('z')
      else await page.keyboard.up('z')
      await click('step')
      await until(n)
      assert.equal(await frame(), n)
      await page.waitForFunction((red) => {
        const ctx = document.createElement('canvas').getContext('2d')
        ctx.drawImage(document.querySelector('#screen'), 0, 0, 256, 240)
        const [r, g, b] = ctx.getImageData(128, 120, 1, 1).data
        return r === red && !g && !b
      }, pressed ? 0 : 255)
    }
    if (layout) {
      const invalid = Buffer.from(rom)
      invalid[sharp ? 0x40ffd7 : spc || layout.model === 3 ? 0xffd7 : 0x7fd7] = 15
      await page.setInputFiles('#rom', {
        name: 'invalid.sfc', buffer: invalid, mimeType: 'application/octet-stream',
      })
      await page.locator('#error').filter({ hasText: dsp3 ? 'Unsupported DSP-3 layout' : dsp4 ? 'Unsupported DSP-4 layout' : st010 ? 'Unsupported ST010 layout' : obc1 ? 'Unsupported OBC-1 layout' : dsp2 ? 'Unsupported DSP-2 layout' : sharp ? 'Unsupported S-RTC layout' : spc ? 'Unsupported SPC7110 layout' : sdd1 ? 'Unsupported S-DD1 layout' : cx4 ? 'Unsupported CX4 layout' : sa1 ? 'Unsupported SA-1 layout' : 'Unsupported DSP-1 layout' }).waitFor()
      assert.equal(await frame(), 3)
    }
    assert.deepEqual(errors, [])
    console.log(browser.version(), name, pal ? 'PAL scalar → SIMD' : 'NTSC SIMD → scalar',
      'PASS rollback, rewind, IndexedDB, region isolation and both B-button edges')
  } catch (error) {
    console.error(await page.locator('#screen').evaluate((e) => ({ ...e.dataset })), errors, await page.textContent('#error'))
    throw error
  } finally {
    await page.close()
  }
}

try {
  for (const engine of (process.env.RIPPLE_ENGINES || 'chrome').split(',')) {
    const browser = await launch(engine, 'build/g32')
    try {
      if (process.argv.includes('--dsp3')) {
        await swaps(browser, url, dsp3Rom(), 16, 8192)
        for (const pal of [false,true]) await exercise(browser, pal, 0, { dsp3: true, ram: 3 })
        continue
      } else if (process.argv.includes('--dsp4')) {
        await swaps(browser, url, dsp4Rom(), 15, 0)
        for (const pal of [false,true]) await exercise(browser, pal, 0, { dsp4: true, ram: 0 })
        continue
      }
      if (process.argv.includes('--st010')) {
        await swaps(browser, url, st010Rom(), 14, 4096)
        for (const pal of [false,true]) await exercise(browser, pal, 0, { st010: true, ram: 2 })
        continue
      }
      if (process.argv.includes('--obc1')) {
        for (const pal of [false,true]) await exercise(browser, pal, 0, { obc1: true, ram: 3 })
        continue
      }
      if (process.argv.includes('--dsp2')) {
        await swaps(browser, url)
        for (const pal of [false,true]) await exercise(browser, pal, 0, { dsp2: true, ram: 5 })
        continue
      }
      if (process.argv.includes('--sharp')) {
        await clocks(browser, url)
        for (const pal of [false,true]) await exercise(browser, pal, 0, { sharp: true, ram: 3 })
        continue
      }
      if (process.argv.includes('--spc')) {
        for (const spc of [1,2,4]) await exercise(browser, spc===2, 0, { spc, ram: 3 })
        continue
      }
      if (process.argv.includes('--sdd1')) {
        for (const pal of [false, true]) for (const ram of [0,3])
          await exercise(browser, pal, 0, { sdd1: true, ram })
        continue
      }
      if (process.argv.includes('--cx4')) {
        for (const pal of [false, true]) await exercise(browser, pal, 0, { cx4: true, split: !pal })
        continue
      }
      if (process.argv.includes('--sa1')) {
        for (const pal of [false, true]) await exercise(browser, pal, 0, { sa1: true, ram: 3 })
        await exercise(browser, false, 0, { sa1: true, ram: 0 })
        continue
      }
      if (process.argv.includes('--dsp1')) {
        for (const [i, layout] of layouts.entries()) await exercise(browser, !!(i % 2), 0, layout)
        continue
      }
      await exercise(browser, false)
      await exercise(browser, true)
      if (process.argv.includes('--variants')) {
        await exercise(browser, false, 1)
        await exercise(browser, true, 2)
      }
    } finally {
      await browser.close()
    }
  }
} finally {
  server.close()
}
