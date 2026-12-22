import { measure } from './measure.js'
import { normalizedPixels } from './pixels.js'
import { launch } from './engine.js'
import { readFileSync, writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { parseArgs } from 'node:util'
import { brotliCompressSync } from 'node:zlib'
import { padText, select, sha } from './suite.js'
import { matrix, holdout } from './matrix.js'

const { values } = parseArgs({
  options: {
    g2: { type: 'boolean' },
    g3: { type: 'boolean' },
    g4: { type: 'boolean' },
    g5: { type: 'boolean' },
    g6: { type: 'boolean' },
    g7: { type: 'boolean' },
    g8: { type: 'boolean' },
    g9: { type: 'boolean' },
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
const { root: out, variants, toolchain, stage } = matrix(values)
const defaults = {
  g9: ['cpu-loop', 'bus-copy', 'ram-code', 'lo-tiles-ntsc'],
  g8: ['lo-tiles-ntsc', 'bus-copy', 'echo', 'brr'],
  g7: ['layer-mix', 'raster-mix', 'video-switch', 'echo'],
  g6: ['hi-modes-pal', 'raster-mix', 'video-switch'],
  g5: ['lo-tiles-ntsc', 'layer-mix', 'video-switch'],
  g4: ['lo-tiles-ntsc', 'video-switch'],
  g3: ['bus-copy', 'dma-stream', 'hi-modes-pal'],
}[stage] ?? ['lo-tiles-ntsc', 'hi-modes-pal', 'noise']
const workloads = select(values.manifest, values.cases, defaults, values)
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
          splitCompile: stage === 'g9',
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
