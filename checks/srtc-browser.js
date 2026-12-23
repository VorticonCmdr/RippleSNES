import { storageRom } from './srtc-rom.js'
import { storageRom as spc } from './spc7110-rom.js'

// Keep the same Wasm instance across swaps. The UI tests separately
// cover page reloads, file inputs, IndexedDB and both scheduling modes.
export async function clocks(browser, url) {
  const page = await browser.newPage()
  try {
    const fixtures = [storageRom(false, true), spc(false, 4), spc(false, 1)]
    await page.route('**/clock-test-*', (route) =>
      route.fulfill({ body: fixtures[Number(route.request().url().at(-1))] }),
    )
    await page.goto(url)
    await page.evaluate(async () => {
      const { playback } = await import('./playback.js')
      const { batteryClock, readBattery, saveBattery } = await import('./storage.js')
      const { instance } = await WebAssembly.instantiateStreaming(fetch('player.wasm'))
      const c = instance.exports
      const check = (v, msg) => {
        if (!v) throw Error(msg)
      }
      const load = async (id, count) => {
        const rom = new Uint8Array(await (await fetch('clock-test-' + id)).arrayBuffer())
        new Uint8Array(c.memory.buffer, c.rom_buffer(), rom.length).set(rom)
        check(c.load_rom(rom.length) === (id ? 10 : 11), 'wrong board')
        check(c.rtc_size() === count, 'wrong clock')
        check(!new Uint8Array(c.memory.buffer, c.battery_buffer(), 8192).some(Boolean), 'SRAM leak')
        return playback(c)
      }
      const at = new Date(2024, 1, 28, 23, 59, 59).getTime()
      const meta = { sharp: true }
      saveBattery('test', new Uint8Array(8192).fill(42), { ...batteryClock(meta, at), at })
      const t = await load(0, 13)
      t.action('battery', readBattery('test', 8192, meta))
      const clock = batteryClock(meta, at - 60000)
      check(clock.elapsed === 0, 'negative elapsed time')
      t.action('calendar', clock)
      t.run(0, 0)
      const state = t.action('save')
      const bad = structuredClone(state)
      const end = new DataView(bad.bytes.buffer, bad.bytes.byteOffset).getUint32(8, true)
      bad.bytes[end - 14] = 15
      let rejected = false
      try {
        t.action('restore', bad)
      } catch {
        rejected = true
      }
      check(rejected && t.action('save').bytes.every((v, i) => v === state.bytes[i]), 'bad restore')
      t.action('movie', new Uint16Array(2))
      const epoch = [0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 10, 6]
      const digits = new Uint8Array(c.memory.buffer, c.rtc_buffer(), 13)
      check(digits.every((v, i) => v === epoch[i]), 'movie calendar')
      check(!new Uint8Array(c.memory.buffer, c.battery_buffer(), 8192).some(Boolean), 'movie SRAM')
      t.run(0, 0)
      check(!t.changed(), 'movie persisted')
      const epson = await load(1, 16)
      epson.action('calendar', batteryClock(null, at))
      epson.run(0, 0)
      check(epson.changed().rtc.length === 16, 'Epson clock')
      await load(2, 0)
      check(c.rtc_buffer() === 0, 'clock leak')
      const again = await load(0, 13)
      again.action('restore', state)
      check(again.action('save').bytes.every((v, i) => v === state.bytes[i]), 'swap restore')
    })
    console.log(browser.version(), 'PASS Sharp clock rollback, corruption, movie and board swaps')
  } finally {
    await page.close()
  }
}
