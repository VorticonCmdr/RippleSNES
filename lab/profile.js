// Chrome samples the warmed player. Keep full stacks and all inputs local.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { cpus } from 'node:os'
import { parseArgs } from 'node:util'
import { launch } from './engine.js'
import { select, sha } from './suite.js'
import { playback } from '../web/playback.js'

const { values } = parseArgs({
  options: {
    render: { type: 'string' },
    cases: { type: 'string' },
    manifest: { type: 'string' },
    scalar: { type: 'boolean' },
    core: { type: 'boolean' },
    repeats: { type: 'string', default: '2' },
    blocks: { type: 'string', default: '4' },
  },
})
const { render } = values
if (render && (!['release', 'split'].includes(render) || values.scalar || values.core))
  throw Error('--render takes release or split and uses G15 SIMD with rewind')
const root = render ? 'build/render/' + render : 'build/profile'
const label =
  (values.blocks === 'all' ? 'full-' : 'mixed-') +
  (values.scalar ? 'scalar' : 'simd') +
  (values.core ? '-core' : '-rewind')
const suffix = values.scalar || render ? '' : '-simd'
const bytes = (name) => readFileSync(root + '/' + name + suffix + '.wasm')
const player = bytes('player')
const named = bytes('named')
if (
  !named.subarray(0, player.length).equals(player) ||
  !WebAssembly.Module.customSections(new WebAssembly.Module(named), 'name').length
)
  throw Error('Rebuild profiles to get matching symbols')
const inputs = select(
  values.manifest,
  values.cases,
  render
    ? ['lo-tiles-ntsc', 'hi-modes-pal', 'layer-mix', 'raster-mix']
    : ['cpu-loop', 'bus-copy', 'dma-stream', 'lo-tiles-ntsc', 'hi-modes-pal', 'raster-mix', 'brr'],
  { g9: true },
)
if (new Set(inputs.map((w) => w.id)).size !== inputs.length) throw Error('Use distinct workloads')
const warmup = 600
const repeats = Number(values.repeats)
const blocks = values.blocks === 'all' ? null : Number(values.blocks)
if (![repeats, blocks ?? 1].every((n) => Number.isSafeInteger(n) && n > 0))
  throw Error('Expected positive counts')

async function sample(browser, item, round, interval) {
  const end = blocks === null ? Math.floor(item.frames.length / 100) * 100 : warmup + 100 * blocks
  if (end > item.frames.length || end <= warmup) throw Error('Insufficient input for ' + item.id)
  const page = await browser.newPage()
  try {
    const session = await page.context().newCDPSession(page)
    await session.send('Profiler.enable')
    await session.send('Profiler.setSamplingInterval', { interval })
    await page.addScriptTag({ content: 'window.playback = ' + playback.toString() })
    await page.evaluate(
      async ({ wasm, rom, frames, mapper, pal, warmup, history }) => {
        const decode = (s) => Uint8Array.from(atob(s), (x) => x.charCodeAt(0))
        const c = (await WebAssembly.instantiate(decode(wasm))).instance.exports
        const cart = decode(rom)
        new Uint8Array(c.memory.buffer, c.rom_buffer(), cart.length).set(cart)
        if (c.load_rom(cart.length) !== mapper || !!c.is_pal() !== pal)
          throw Error('Cartridge mismatch')
        const timeline = history && window.playback(c)
        let i = 0
        window.profileFrames = function profileFrames(limit) {
          const begin = performance.now()
          for (; i < limit; i++) {
            const pair = frames[i]
            if (timeline) {
              timeline.run(pair[0], pair[1])
              timeline.changed()
            } else c.run_frame(pair[0], pair[1])
          }
          return performance.now() - begin
        }
        window.profileFrames(warmup)
      },
      {
        wasm: named.toString('base64'),
        rom: item.rom.toString('base64'),
        frames: item.frames.slice(0, end),
        mapper: item.mapper,
        pal: item.pal,
        warmup,
        history: !values.core,
      },
    )
    await session.send('Profiler.start')
    const ms = await page.evaluate((limit) => window.profileFrames(limit), end)
    const { profile } = await session.send('Profiler.stop')
    const file = root + '/' + label + '/' + item.id + '-' + round + '.cpuprofile'
    writeFileSync(file, JSON.stringify(profile))
    return { frames: end - warmup, interval, ms, profile }
  } finally {
    await page.close()
  }
}

// Each sample is charged once. Inlined work belongs to its compiled caller.
// Keep Wasm leaves even if the sampler could not unwind the full stack.
function summarize(profile) {
  const nodes = new Map(profile.nodes.map((n) => [n.id, n]))
  const hits = new Map()
  for (const id of profile.samples) {
    const { functionName, url } = nodes.get(id).callFrame
    const name = url.startsWith('wasm://') ? functionName : 'js:' + (functionName || '(anonymous)')
    hits.set(name, (hits.get(name) || 0) + 1)
  }
  if (!hits.has('snes_runCycles') || !hits.has('dsp_cycle')) throw Error('Missing Wasm symbols')
  return Object.fromEntries([...hits].sort((a, b) => b[1] - a[1]))
}

mkdirSync(root + '/' + label, { recursive: true })
const browser = await launch('chrome', root)
const report = {
  label,
  render,
  chrome: browser.version(),
  cpu: cpus()[0].model,
  release: sha(player),
  named: sha(named),
  warmup,
  workloads: [],
}
try {
  for (const item of inputs) {
    const runs = []
    for (let round = 0; round < repeats; round++) {
      const { frames, interval, ms, profile } = await sample(
        browser,
        item,
        round,
        [173, 263][round % 2],
      )
      const hits = summarize(profile)
      runs.push({ frames, interval, ms, hits })
      console.log(item.id, round, frames, profile.samples.length, (ms / frames).toFixed(3))
    }
    report.workloads.push({ id: item.id, runs })
  }
  writeFileSync(root + '/' + label + '.json', JSON.stringify(report, null, 2) + '\n')
} finally {
  await browser.close()
}
