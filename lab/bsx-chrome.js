import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { launch } from './engine.js'
import { workloads, program } from './bsx-workloads.js'
const modules = [153, 154].map((v) =>
  readFileSync('build/g' + v + '/probe/player-simd.wasm', 'base64'),
)
const browser = await launch('chrome', 'build/g154')
const report = { chrome: browser.version(), workloads: {} }
try {
  const page = await browser.newPage()
  for (const name of workloads) {
    const { rom, pack } = program(name)
    const body = Buffer.concat([rom, pack, Buffer.from([1, 0, 0, 0, 0])])
    const staged = Buffer.concat([body, createHash('sha256').update(body).digest()]).toString(
      'base64',
    )
    report.workloads[name] = await page.evaluate(
      ({ name, modules, staged }) => {
        const bytes = (s) => Uint8Array.from(atob(s), (x) => x.charCodeAt(0))
        const data = bytes(staged)
        function save(c) {
          const n = c.save_state()
          if (!n) throw Error('Missing snapshot')
          return new Uint8Array(c.memory.buffer, c.rom_buffer(), n).slice()
        }
        function run(c, n) {
          let samples = 0
          for (let i = 0; i < n; i++) {
            samples += c.run_frame(0, 0)
            if (name === 'rewind') save(c)
          }
          return samples
        }
        const pair = modules.map((encoded, i) => {
          const binary = bytes(encoded)
          const mark = performance.now()
          const c = new WebAssembly.Instance(new WebAssembly.Module(binary)).exports
          new Uint8Array(c.memory.buffer, c.rom_buffer(), data.length).set(data)
          if (c.load_bsx(1048576, 1048576, 1, 0) !== 19) throw Error('Load')
          const load = performance.now() - mark
          const firstStart = performance.now()
          run(c, 1)
          const first = performance.now() - firstStart
          run(c, 599)
          return { v: 153 + i, c, times: [], load, first }
        })
        for (let i = 0; i < 12; i++) {
          for (const m of i % 2 ? [...pair].reverse() : pair) {
            const start = performance.now()
            m.samples = run(m.c, 100)
            m.times.push(performance.now() - start)
          }
          const [a, b] = pair.map((m) => save(m.c))
          if (
            a.length !== b.length ||
            !a.every((v, j) => v === b[j]) ||
            pair[0].samples !== pair[1].samples
          )
            throw Error('Mismatch on ' + name)
        }
        return pair.map(({ c, ...m }) => m)
      },
      { name, modules, staged },
    )
  }
  console.log(JSON.stringify(report, null, 2))
} finally {
  await browser.close()
}
