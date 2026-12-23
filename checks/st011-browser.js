import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { launch } from '../lab/engine.js'
import { scene } from './st011-scene.js'

const root = 'build/g' + (process.env.RIPPLE_ST011 || 133) + '/probe'
const encoded = (b) => b.toString('base64')
const modules = ['player.wasm', 'player-simd.wasm'].map((f) =>
  encoded(readFileSync(root + '/' + f)),
)
for (const engine of ['chrome', 'firefox', 'webkit']) {
  const browser = await launch(engine, root)
  try {
    const page = await browser.newPage()
    // Intercept the test origin locally. No cartridge or firmware is served.
    await page.route('**/*', (route) => {
      const path = new URL(route.request().url()).pathname
      if (path === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' })
      if (!/^\/[a-z]+[0-9]*\.js$/.test(path)) return route.abort()
      return route.fulfill({ contentType: 'text/javascript', body: readFileSync('web' + path) })
    })
    await page.goto('http://127.0.0.1/')
    for (const pal of [false, true]) {
      const { rom, pair } = scene(pal)
      const id = createHash('sha256').update(pair[0]).update(pair[1]).digest()
      const staged = encoded(Buffer.concat([rom, ...pair, id]))
      await page.evaluate(
        async ({ modules, staged, pal, id }) => {
          const { playback, replay } = await import('/playback.js')
          const { checkSt011Movie, openSt011 } = await import('/st011.js')
          const bytes = (s) => Uint8Array.from(atob(s), (x) => x.charCodeAt(0))
          const check = (v, msg) => {
            if (!v) throw Error(msg)
          }
          const [a, b] = modules.map((m) => {
            const c = new WebAssembly.Instance(new WebAssembly.Module(bytes(m))).exports
            new Uint8Array(c.memory.buffer, c.rom_buffer(), (staged.length * 3) / 4).set(
              bytes(staged),
            )
            check(c.load_st011(524288, 49152, 4096) === 17, 'load')
            return { c, t: playback(c) }
          })
          const save = (p) => p.t.action('save')
          const equal = (x, y) =>
            x.position === y.position &&
            x.bytes.length === y.bytes.length &&
            x.bytes.every((v, i) => y.bytes[i] === v)
          a.t.run(0, 0)
          const half = save(a)
          b.t.action('restore', half)
          b.t.action('ahead', true)
          a.t.run(1, 0)
          b.t.run(1, 0)
          check(equal(save(a), save(b)), 'prediction')
          const busy = save(b)
          a.t.action('rewind')
          check(equal(save(a), half), 'rewind')
          a.t.action('restore', busy)
          const corrupt = structuredClone(busy)
          const end = new DataView(corrupt.bytes.buffer).getUint32(8, true)
          corrupt.bytes[end - 100] ^= 1
          let rejected = false
          try {
            a.t.action('restore', corrupt)
          } catch {
            rejected = true
          }
          check(rejected && equal(save(a), busy), 'atomic restore')
          let error
          try {
            await openSt011(
              a.c,
              new Uint8Array(524288),
              new Uint8Array(49152),
              new Uint8Array(4096),
            )
          } catch (e) {
            error = e.message
          }
          check(error?.includes('Unrecognized') && equal(save(a), busy), 'firmware validation')
          const record = {
            mapper: 17,
            sha256: 'generated',
            pal,
            firmware: id,
            inputs: '000 000\n001 000',
          }
          const text = JSON.stringify([record])
          rejected = false
          try {
            checkSt011Movie(text, '0'.repeat(64))
          } catch {
            rejected = true
          }
          check(rejected, 'firmware mismatch')
          const battery = (p) =>
            new Uint8Array(p.c.memory.buffer, p.c.battery_buffer(), p.c.battery_size())
          const ram = battery(a).slice()
          check(ram.length === 4096 && ram[0] === 52 && ram[1] === 18, 'export')
          b.t.action('battery', ram)
          check(
            battery(b).every((v, i) => ram[i] === v),
            'import',
          )
          a.t.action('movie', replay(checkSt011Movie(text, id), record))
          a.t.run(0, 0)
          a.t.run(0, 0)
          check(a.t.ended() && battery(a)[1] === 18, 'movie')
        },
        { modules, staged, pal, id: id.toString('hex') },
      )
      console.log(
        engine,
        pal ? 'PAL' : 'NTSC',
        'cross-build state, rewind, prediction, battery and movie passed',
      )
    }
  } finally {
    await browser.close()
  }
}
