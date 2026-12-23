import { storageRom } from './dsp2-rom.js'
import { small, image } from './dsp1-rom.js'
import { cartridge } from './cartridge.js'

// Keep the same module alive when changing cartridge families.
export async function swaps(browser, url, fixture = storageRom(), mapper = 12, size = 32768) {
  const page = await browser.newPage()
  const roms = [fixture, image(small), cartridge()]
  try {
    await page.route('**/fixture-*', (r) =>
      r.fulfill({ body: roms[Number(r.request().url().at(-1))] }),
    )
    await page.goto(url)
    await page.evaluate(async ({mapper, size}) => {
      const { playback } = await import('./playback.js')
      const { instance } = await WebAssembly.instantiateStreaming(fetch('player.wasm'))
      const c = instance.exports
      const load = async (id) => {
        const bytes = new Uint8Array(await (await fetch('fixture-' + id)).arrayBuffer())
        new Uint8Array(c.memory.buffer, c.rom_buffer(), bytes.length).set(bytes)
        if (c.load_rom(bytes.length) !== [mapper, 6, 1][id]) throw Error('wrong board')
        if (c.battery_size() !== (id ? 0 : size)) throw Error('wrong SRAM size')
        return playback(c)
      }
      const ram = () => new Uint8Array(c.memory.buffer, c.battery_buffer(), size)
      const t = await load(0)
      if (size) t.action('battery', new Uint8Array(size).fill(17))
      t.run(0, 0)
      const saved = t.action('save')
      t.action('movie', new Uint32Array([1, 0, 0, 0]))
      if (ram().some(Boolean)) throw Error('movie inherited SRAM')
      t.run(0, 0)
      t.run(0, 0)
      if (t.changed() || (size && ram()[0] !== 90)) throw Error('movie write isolation')
      for (const id of [1, 2]) {
        const other = await load(id)
        other.run(0, 0)
        let rejected = false
        try {
          other.action('restore', saved)
        } catch {
          rejected = true
        }
        if (!rejected) throw Error('cross-board restore')
        const back = await load(0)
        if (ram().some(Boolean)) throw Error('cartridge inherited SRAM')
        back.action('restore', saved)
        if (!back.action('save').bytes.every((v, i) => v === saved.bytes[i]))
          throw Error('partial transfer after swap')
      }
    }, {mapper, size})
    console.log(browser.version(), 'PASS', mapper === 16 ? 'DSP-3' : mapper === 15 ? 'DSP-4' : mapper === 14 ? 'ST010' : 'DSP-2', 'movies and swaps with DSP-1 and LoROM')
  } finally {
    await page.close()
  }
}
