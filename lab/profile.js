// Chrome samples the warmed player. Keep full stacks and all inputs local.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { cpus } from 'node:os'
import { parseArgs } from 'node:util'
import { launch } from './engine.js'
import { padText, select, sha } from './suite.js'
import { playback } from '../web/playback.js'

const { values } = parseArgs({
  options: {
    reads: { type: 'string' },
    render: { type: 'string' },
    g18: { type: 'boolean' },
    match: { type: 'string' },
    cases: { type: 'string' },
    manifest: { type: 'string' },
    scalar: { type: 'boolean' },
    core: { type: 'boolean' },
    repeats: { type: 'string', default: '2' },
    blocks: { type: 'string', default: '4' },
  },
})
const { render, reads } = values
if (
  reads !== undefined &&
  (!['release', 'split'].includes(reads) || render || values.g18 || values.scalar || values.core)
)
  throw Error('--reads takes release or split and uses G18 SIMD with rewind')
const g18 = values.g18 || !!reads
if (render && (!['release', 'split'].includes(render) || values.scalar || values.core))
  throw Error('--render takes release or split and uses SIMD with rewind')
const split = render === 'split'
const root = reads
  ? 'build/reads/' + reads
  : g18
    ? 'build/overall-g18/' + (split ? 'split' : 'g18')
    : render
      ? 'build/render/' + render
      : 'build/profile'
const label =
  (values.blocks === 'all' ? 'full-' : 'mixed-') +
  (values.scalar ? 'scalar' : 'simd') +
  (values.core ? '-core' : '-rewind')
const suffix = reads || values.scalar || split || (render && !g18) ? '' : '-simd'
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
  render && !g18
    ? ['lo-tiles-ntsc', 'hi-modes-pal', 'layer-mix', 'raster-mix']
    : ['cpu-loop', 'bus-copy', 'dma-stream', 'lo-tiles-ntsc', 'hi-modes-pal', 'raster-mix', 'brr'],
  { g9: true, g18 },
)
if (new Set(inputs.map((w) => w.id)).size !== inputs.length) throw Error('Use distinct workloads')
const warmup = 600
const repeats = Number(values.repeats)
const blocks = values.blocks === 'all' ? null : Number(values.blocks)
if (![repeats, blocks ?? 1].every((n) => Number.isSafeInteger(n) && n > 0))
  throw Error('Expected positive counts')

function frameLimit(item) {
  const end = blocks === null ? Math.floor(item.frames.length / 100) * 100 : warmup + 100 * blocks
  if (end > item.frames.length || end <= warmup) throw Error('Insufficient input for ' + item.id)
  return end
}

// Validate against the local, unsanitized timing report before sampling.
// Only the diagnostic build differs when separating inlined helpers.
const match = values.match === undefined ? null : JSON.parse(readFileSync(values.match))
if (match) {
  const local = reads && match.baseline === 'G18 SIMD with rewind'
  const target = local ? 'stock' : values.scalar ? 'scalar' : 'simd'
  const release = reads
    ? readFileSync('build/reads/release/player.wasm')
    : split
      ? readFileSync('build/overall-g18/g18/player-simd.wasm')
      : player
  if (
    !g18 ||
    (!local && match.release !== 'g18') ||
    match.engine !== 'chrome' ||
    match.modules[target]?.sha256 !== sha(release) ||
    match.warmup !== warmup ||
    match.workloads.length !== inputs.length ||
    match.repeats !== repeats ||
    match.playback !== sha(readFileSync('web/playback.js'))
  )
    throw Error('Expected a matching local G18 Chrome benchmark')
  for (const [i, item] of inputs.entries()) {
    const row = match.workloads[i]
    if (
      item.id !== row.id ||
      item.mapper !== row.mapper ||
      item.pal !== row.pal ||
      frameLimit(item) !== row.frames ||
      sha(item.rom) !== row.rom ||
      sha(padText(item.frames.slice(0, row.frames))) !== row.pads
    )
      throw Error('Benchmark inputs differ for ' + item.id)
  }
}

async function sample(browser, item, round, interval) {
  const end = frameLimit(item)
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

// Keep immediate Wasm callers for the hottest shared helpers. These
// subdivide the leaf hits above and never add to the subsystem totals.
function callers(profile) {
  const parent = new Map()
  const byId = new Map(profile.nodes.map((n) => [n.id, n.callFrame]))
  for (const n of profile.nodes) for (const id of n.children ?? []) parent.set(id, n.callFrame)
  const targets = new Set(['snes_cpuRead', 'snes_runCycles', 'memcpy'])
  if (reads) targets.add('snes_rread')
  const result = {}
  for (const id of profile.samples) {
    const leaf = byId.get(id)
    if (!leaf.url.startsWith('wasm://') || !targets.has(leaf.functionName)) continue
    const site = parent.get(id)
    const name = site?.url.startsWith('wasm://') ? site.functionName : '(unresolved)'
    const row = (result[leaf.functionName] ??= {})
    row[name] = (row[name] ?? 0) + 1
  }
  return result
}

mkdirSync(root + '/' + label, { recursive: true })
const browser = await launch('chrome', root)
const report = {
  label,
  ...(g18 && { version: 'g18', baseline: match?.baseline }),
  render,
  reads,
  chrome: browser.version(),
  cpu: cpus()[0].model,
  release: sha(player),
  named: sha(named),
  warmup,
  workloads: [],
}
try {
  if (match && (match.version !== report.chrome || match.cpu !== report.cpu))
    throw Error('Benchmark used a different Chrome version or CPU')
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
      runs.push({ frames, interval, ms, hits, ...(g18 && { callers: callers(profile) }) })
      console.log(item.id, round, frames, profile.samples.length, (ms / frames).toFixed(3))
    }
    report.workloads.push({ id: item.id, runs })
  }
  writeFileSync(root + '/' + label + '.json', JSON.stringify(report, null, 2) + '\n')
} finally {
  await browser.close()
}
