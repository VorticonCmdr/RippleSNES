import { normalizedPixels } from './pixels.js'
import { launch } from './engine.js'
import { readFileSync, writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { parseArgs } from 'node:util'
import { brotliCompressSync } from 'node:zlib'
import { padText, select, sha } from './suite.js'
import { matrix, holdout } from './matrix.js'

// Runs on a blank page. No web server or file URLs for private inputs.
async function measure({ images, rom, frames, warmup, span, round, mapper, pal, profile }) {
  const decode = (s) => Uint8Array.from(atob(s), (x) => x.charCodeAt(0))
  const cart = decode(rom)
  const players = []
  const now = () => performance.now()
  for (const [name, b64] of images) {
    const bytes = decode(b64)
    const begin = now()
    const {
      instance: { exports: c },
    } = await WebAssembly.instantiate(bytes, { lab: { now } })
    const ready = now()
    new Uint8Array(c.memory.buffer, c.rom_buffer(), cart.length).set(cart)
    if (c.load_rom(cart.length) !== mapper || !!c.is_pal() !== pal)
      throw Error('Mapper or region mismatch')
    const loaded = now()
    const memory = c.memory.buffer
    const ram = new Uint8Array(memory, c.wram(), 131072)
    const scratch = c.frame_width && new Uint32Array(512 * 480)
    const pcm = new Uint32Array(memory, c.audio_buffer(), 960)
    players.push({
      name,
      c,
      ram,
      scratch,
      pcm,
      stats: {
        name,
        instantiate: ready - begin,
        load: loaded - ready,
        memory: memory.byteLength,
        times: [],
      },
    })
  }
  const order = [...players]
  let startCounters
  const counters = (c) => [c.elapsed(0), c.elapsed(1), c.elapsed(2)]
  for (let i = 0; i < round % order.length; i++) order.push(order.shift())
  for (let start = 0; start + span <= frames.length; start += span) {
    for (const p of order) {
      const c = p.c
      if (profile && start === warmup) startCounters = counters(c)
      let count = 0
      const t = now()
      for (let j = start; j < start + span; j++) count = c.run_frame(frames[j][0], frames[j][1])
      const ms = now() - t
      if (start >= warmup) p.stats.times.push(ms / span)
      p.count = count
      p.pixels = window.normalizedPixels(c, p.scratch)
    }
    const a = players.find((p) => p.name === 'stock') ?? players[0]
    for (const b of players) {
      if (b === a) continue
      if (!a.count || b.count !== a.count) throw Error('PCM count mismatch')
      for (const field of ['ram', 'pixels', 'pcm']) {
        const n = field === 'pcm' ? a.count : a[field].length
        for (let i = 0; i < n; i++)
          if (a[field][i] !== b[field][i])
            throw Error(b.name + ' ' + field + ' mismatch at block ending ' + (start + span))
      }
    }
    order.push(order.shift())
  }
  if (profile) {
    const p = players[0]
    const n = p.stats.times.length
    const [ppu, apu, frame] = counters(p.c).map((v, i) => (v - startCounters[i]) / (n * span))
    const total = p.stats.times.reduce((a, b) => a + b) / n
    p.stats.breakdown = { ppu, apu, cpuBusClockDma: frame - ppu - apu, output: total - frame }
  }
  return players.map((p) => p.stats)
}

const { values } = parseArgs({
  options: {
    g2: { type: 'boolean' },
    g3: { type: 'boolean' },
    g4: { type: 'boolean' },
    g5: { type: 'boolean' },
    g6: { type: 'boolean' },
    variants: { type: 'string' },
    engines: { type: 'string', default: 'chrome' },
    cases: { type: 'string' },
    manifest: { type: 'string' },
    repeats: { type: 'string', default: '2' },
    blocks: { type: 'string', default: '4' },
  },
})
const repeats = Number(values.repeats),
  blocks = Number(values.blocks)
if (![repeats, blocks].every((n) => Number.isSafeInteger(n) && n >= 1))
  throw Error('Expected positive counts')
const warmup = 600,
  span = 100,
  end = warmup + span * blocks
const defaults = values.g6
  ? ['hi-modes-pal', 'raster-mix', 'video-switch']
  : values.g5
    ? ['lo-tiles-ntsc', 'layer-mix', 'video-switch']
    : values.g4
      ? ['lo-tiles-ntsc', 'video-switch']
      : values.g3
        ? ['bus-copy', 'dma-stream', 'hi-modes-pal']
        : ['lo-tiles-ntsc', 'hi-modes-pal', 'noise']
const workloads = select(values.manifest, values.cases, defaults, values)
const { root: out, variants, toolchain } = matrix(values)
if (toolchain)
  for (const name of variants) {
    const variant = toolchain.variants[name]
    if (variant.train) holdout(workloads, variant.training)
  }
const profiles = !toolchain
const modules = Object.fromEntries(
  variants.concat(profiles ? ['profile'] : []).map((name) => {
    const file = name === 'profile' ? 'stock/profile' : name + '/player'
    const bytes = readFileSync(out + '/' + file + '.wasm')
    return [
      name,
      {
        bytes: bytes.length,
        brotli: brotliCompressSync(bytes).length,
        sha256: sha(bytes),
        data: bytes.toString('base64'),
      },
    ]
  }),
)
const meta = Object.fromEntries(Object.entries(modules).map(([k, { data, ...rest }]) => [k, rest]))
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length
function summarize(rows) {
  const samples = Object.fromEntries(
    variants.map((name) => [name, rows.filter((r) => r.name === name).flatMap((r) => r.times)]),
  )
  return Object.fromEntries(
    variants.map((name) => {
      const a = samples[name],
        base = samples.stock
      return [
        name,
        {
          mean: mean(a),
          p95: [...a].sort((a, b) => a - b)[Math.ceil(0.95 * a.length) - 1],
          speedup: mean(base) / mean(a),
          wins: a.filter((v, i) => v < base[i]).length,
          blocks: a.length,
        },
      ]
    }),
  )
}
for (const engine of values.engines.split(',')) {
  const browser = await launch(engine, out)
  try {
    const report = {
      engine,
      version: browser.version(),
      cpu: cpus()[0].model,
      warmup,
      span,
      repeats,
      modules: meta,
      toolchain,
      workloads: [],
    }
    console.log(engine, report.version, report.cpu, variants.join(','))
    for (const item of workloads) {
      const { id, mapper, pal, rom } = item
      const frames = item.frames.slice(0, end)
      if (frames.length < end) throw Error(id + ' needs ' + end + ' frames')
      const row = { id, rom: sha(rom), pads: sha(padText(frames)), runs: [] }
      for (let round = 0; round < repeats + Number(profiles); round++) {
        const profile = round === repeats
        const names = profile ? ['profile'] : [...variants]
        // Rotate module initialization as well as interleaved timing order.
        if (toolchain && round % 2) names.reverse()
        const images = names.map((name) => [name, modules[name].data])
        const page = await browser.newPage()
        await page.addScriptTag({
          content: 'window.normalizedPixels = ' + normalizedPixels.toString(),
        })
        const result = await page.evaluate(measure, {
          images,
          rom: rom.toString('base64'),
          frames,
          mapper,
          pal,
          warmup,
          span,
          round,
          profile,
        })
        await page.close()
        if (profile) row.profile = result[0]
        else row.runs.push(result)
      }
      row.summary = summarize(row.runs.flat())
      report.workloads.push(row)
      report.weighted = summarize(report.workloads.flatMap((r) => r.runs.flat()))
      report.equalTitle = Object.fromEntries(
        variants.map((name) => [name, mean(report.workloads.map((r) => r.summary[name].mean))]),
      )
      writeFileSync(
        out + '/' + engine + (values.variants ? '-subset' : '') + '.json',
        JSON.stringify(report, null, 2) + '\n',
      )
      console.log(
        id,
        variants.map((k) => row.summary[k].mean.toFixed(3)),
        row.profile?.breakdown ?? '',
      )
    }
  } finally {
    await browser.close()
  }
}
