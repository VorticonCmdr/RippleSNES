// Fixed-frame saves isolate serialization from CPU/PPU execution. Snapshot
// includes the player copy and 16 retained states. Ahead includes playback.
import { readFileSync, writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { launch } from './engine.js'
import { sha, videoSwitch } from './suite.js'
import { playback } from '../web/playback.js'

const root = 'build/g14'
const modules = ['g13', 'site'].map((folder) =>
  readFileSync(root + '/' + folder + '/player-simd.wasm'),
)
const images = modules.map((b) => b.toString('base64'))
const counts = { warmup: 200, blocks: 10, span: 64 }

async function measure({ images, rom, warmup, blocks, span, ram }) {
  const decode = (s) => Uint8Array.from(atob(s), (x) => x.charCodeAt(0))
  const cart = decode(rom)
  const players = []
  for (const image of images) {
    const c = (await WebAssembly.instantiate(decode(image))).instance.exports
    new Uint8Array(c.memory.buffer, c.rom_buffer(), cart.length).set(cart)
    if (c.load_rom(cart.length) !== 1 || c.battery_size() !== ram) throw Error('Wrong cartridge')
    const timeline = window.playback(c)
    for (let i = 0; i < warmup; i++) timeline.run(i, i * 3)
    const n = c.state_size()
    const history = []
    const operations = {
      serialize() {
        if (c.save_state() !== n) throw Error('Save failed')
      },
      snapshot() {
        if (history.length === 16) history.shift()
        history.push(timeline.action('save'))
      },
      ahead() {
        timeline.run(timeline.position, 0)
        timeline.changed()
      },
    }
    players.push({ operations, timeline, n })
  }
  function check() {
    const [a, b] = players.map((p) => p.timeline.action('save'))
    if (a.position !== b.position || a.bytes.length !== b.bytes.length)
      throw Error('State size or position mismatch')
    for (let i = 0; i < a.bytes.length; i++)
      if (a.bytes[i] !== b.bytes[i]) throw Error('State mismatch at ' + i)
  }
  check()
  const results = []
  for (const mode of ['serialize', 'snapshot', 'ahead']) {
    if (mode === 'ahead') for (const p of players) p.timeline.action('ahead', true)
    const times = [[], []]
    for (let i = -1; i < blocks; i++) {
      for (const index of i % 2 ? [1, 0] : [0, 1]) {
        const run = players[index].operations[mode]
        const start = performance.now()
        for (let j = 0; j < span; j++) run()
        const elapsed = performance.now() - start
        if (i >= 0) times[index].push(elapsed / span)
      }
      check()
    }
    const [g13, g14] = times.map((a) => a.reduce((x, y) => x + y, 0) / blocks)
    results.push({ mode, ram, size: players[0].n, g13, g14, speedup: g13 / g14, times })
  }
  return results
}

for (const engine of (process.env.RIPPLE_ENGINES || 'chrome').split(',')) {
  const browser = await launch(engine, root)
  try {
    const results = []
    for (const exponent of [3, 9]) {
      const page = await browser.newPage()
      const cart = videoSwitch()
      cart[0x7fd8] = exponent
      await page.addScriptTag({ content: 'window.playback = ' + playback.toString() })
      results.push(
        ...(await page.evaluate(measure, {
          images,
          rom: cart.toString('base64'),
          ram: 1024 << exponent,
          ...counts,
        })),
      )
      await page.close()
    }
    const report = {
      engine,
      version: browser.version(),
      cpu: cpus()[0].model,
      sha256: modules.map((b) => sha(b)),
      ...counts,
      results,
    }
    console.log(engine)
    console.table(results.map(({ times, ...result }) => result))
    writeFileSync(root + '/' + engine + '-snapshots.json', JSON.stringify(report, null, 2) + '\n')
  } finally {
    await browser.close()
  }
}
