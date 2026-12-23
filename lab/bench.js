import { measure } from './measure.js'
import { normalizedPixels } from './pixels.js'
import { launch } from './engine.js'
import { readFileSync, writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { parseArgs } from 'node:util'
import { brotliCompressSync } from 'node:zlib'
import { padText, select, sha } from './suite.js'
import { mouseInput, mouseWord } from '../web/mouse.js'
import { playback } from '../web/playback.js'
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
    overall: { type: 'boolean' },
    release: { type: 'string' },
    trials: { type: 'boolean' },
    mapped: { type: 'boolean' },
    reads: { type: 'boolean' },
    render: { type: 'boolean' },
    g13: { type: 'boolean' },
    g14: { type: 'boolean' },
    g15: { type: 'boolean' },
    g16: { type: 'boolean' },
    g17: { type: 'boolean' },
    g18: { type: 'boolean' },
    g19: { type: 'boolean' },
    g26: { type: 'boolean' },
    g27: { type: 'boolean' },
    g28: { type: 'boolean' },
    g29: { type: 'boolean' },
    g30: { type: 'boolean' },
    g32: { type: 'boolean' },
    g34: { type: 'boolean' },
    g42: { type: 'boolean' },
    g52: { type: 'boolean' },
    g124: { type: 'boolean' },
    g114: { type: 'boolean' },
    g105: { type: 'boolean' },
    g98: { type: 'boolean' },
    g89: { type: 'boolean' },
    g82: { type: 'boolean' },
    g76: { type: 'boolean' },
    g67: { type: 'boolean' },
    g60: { type: 'boolean' },
    scalar: { type: 'boolean' },
    blank: { type: 'boolean' },
    original: { type: 'string' },
    variants: { type: 'string' },
    engines: { type: 'string', default: 'chrome' },
    cases: { type: 'string' },
    manifest: { type: 'string' },
    tag: { type: 'string' },
    repeats: { type: 'string', default: '2' },
    blocks: { type: 'string', default: '4' },
  },
})
const { original, trials, render, reads, scalar, release = 'g12' } = values
if (values.release !== undefined && (!values.overall || !['g12', 'g18'].includes(release)))
  throw Error('--release requires --overall and takes g12 or g18')
const pairs = ['g13', 'g14', 'g15', 'g16', 'g17', 'g18', 'g19', 'g26', 'g27', 'g28', 'g29', 'g30', 'g32', 'g34', 'g42', 'g52', 'g60', 'g67', 'g76', 'g82', 'g89', 'g98', 'g105', 'g114', 'g124'].filter((key) => values[key])
const [pair] = pairs
const threeBuilds = values.g124 || values.g114 || values.g105 || values.g98 || values.g89 || values.g82 || values.g76 || values.g67 || values.g60 || values.g52 || values.g42
const previous = threeBuilds || values.g34 || values.g32 ? 'g25' : reads ? 'g18' : render ? 'g15' : pair ? 'g' + (Number(pair.slice(1)) - 1) : 'g12'
const comparePlayback = trials || render || reads || !!pair
const overall = values.overall || comparePlayback
if ([trials, render, reads, ...pairs, values.overall].filter(Boolean).length > 1)
  throw Error('Choose one comparison')
if (scalar && !pair) throw Error('--scalar requires --g13, --g14, --g15, --g16, --g17, --g18, --g19, --g26, --g27, --g28, --g29, --g30, --g32, --g34, --g42, --g52, --g60, --g67, --g76 or --g82 or --g89 or --g98 or --g105, --g114 or --g124')
if (values.tag !== undefined && (!pair || !/^[a-z0-9-]+$/.test(values.tag)))
  throw Error('--tag requires a paired benchmark and a lowercase filename label')
if (values.blank && !trials) throw Error('--blank requires --trials')
if (values.mapped && !reads) throw Error('--mapped requires --reads')
const trialNames = values.mapped
  ? ['combined', 'page-guard', 'mapped']
  : reads
    ? ['split', 'page', 'guard', 'clock', 'combined']
    : render
      ? ['split', 'sprites', 'palette', 'setup', 'combined']
      : values.blank
        ? ['blank', 'clock-read-bulk', 'clock-read-bulk-blank']
        : ['clock', 'read', 'clock-read', 'bulk', 'clock-read-bulk']
if (values.original !== undefined && (!values.overall || !original))
  throw Error('--original needs --overall and a path to the original stock Wasm')
if (overall && (values.variants || Object.keys(values).some((k) => /^g[2-9]$/.test(k))))
  throw Error('The selected comparison uses its own set of players')
const full = overall && values.blocks === 'all'
const repeats = Number(values.repeats),
  blocks = full ? 1 : Number(values.blocks)
if (![repeats, blocks].every((n) => Number.isSafeInteger(n) && n >= 1))
  throw Error('Expected positive counts')
const warmup = 600,
  span = 100,
  end = warmup + span * blocks
function comparison() {
  if (!overall) return matrix(values)
  if (values.g124) return { root: 'build/g124', variants: ['stock', 'g114', 'g124'], stage: 'overall' }
  if (values.g114) return { root: 'build/g114', variants: ['stock', 'g105', 'g114'], stage: 'overall' }
  if (values.g105) return { root: 'build/g105', variants: ['stock', 'g98', 'g105'], stage: 'overall' }
  if (values.g98) return { root: 'build/g98', variants: ['stock', 'g89', 'g98'], stage: 'overall' }
  if (values.g89) return { root: 'build/g89', variants: ['stock', 'g82', 'g89'], stage: 'overall' }
  if (values.g82) return { root: 'build/g82', variants: ['stock', 'g76', 'g82'], stage: 'overall' }
  if (values.g76) return { root: process.env.RIPPLE_G76_ROOT || 'build/g76', variants: ['stock', 'g67', 'g76'], stage: 'overall' }
  if (values.g67) return { root: 'build/g67', variants: ['stock', 'g60', 'g67'], stage: 'overall' }
  if (values.g60) return { root: 'build/g60', variants: ['stock', 'g52', 'g60'], stage: 'overall' }
  if (values.g52) return { root: 'build/g52', variants: ['stock', 'g42', 'g52'], stage: 'overall' }
  if (values.g42) return { root: 'build/g42', variants: ['stock', 'g34', 'g42'], stage: 'overall' }
  if (pair) return { root: 'build/' + pair, variants: ['stock', pair], stage: 'overall' }
  if (reads || render)
    return {
      root: reads ? 'build/reads' : 'build/render',
      variants: ['stock', ...trialNames],
      stage: 'overall',
    }
  if (trials) return { root: 'build/profile', variants: ['stock', ...trialNames], stage: 'overall' }
  return {
    root: release === 'g18' ? 'build/overall-g18' : 'build/overall',
    variants: ['stock', 'scalar', 'simd', 'rewind'],
    stage: 'overall',
  }
}
const { root: out, variants, toolchain, stage } = comparison()
const graphics = ['lo-tiles-ntsc', 'hi-modes-pal', 'layer-mix', 'raster-mix', 'dense-sprites']
const suiteName = render ? 'render' : values.g16 || values.g17 || values.g18 ? pair : stage
const defaults = {
  g18: [...graphics, 'palette-dma', 'priority-switch'],
  g17: [...graphics, 'palette-dma'],
  g16: graphics,
  render: ['lo-tiles-ntsc', 'hi-modes-pal', 'layer-mix', 'raster-mix'],
  overall: [
    'cpu-loop',
    'bus-copy',
    'dma-stream',
    'lo-tiles-ntsc',
    'hi-modes-pal',
    'raster-mix',
    'brr',
  ],
  g9: ['cpu-loop', 'bus-copy', 'ram-code', 'lo-tiles-ntsc'],
  g8: ['lo-tiles-ntsc', 'bus-copy', 'echo', 'brr'],
  g7: ['layer-mix', 'raster-mix', 'video-switch', 'echo'],
  g6: ['hi-modes-pal', 'raster-mix', 'video-switch'],
  g5: ['lo-tiles-ntsc', 'layer-mix', 'video-switch'],
  g4: ['lo-tiles-ntsc', 'video-switch'],
  g3: ['bus-copy', 'dma-stream', 'hi-modes-pal'],
}[suiteName] ?? ['lo-tiles-ntsc', 'hi-modes-pal', 'noise']
const workloads = select(
  values.manifest,
  values.cases,
  defaults,
  overall ? { g9: true, [suiteName]: true } : values,
)
if (original && workloads.some((w) => w.pal || w.mapper !== 1 || w.rom.length !== 1048576))
  throw Error('The original stock ABI requires 1 MiB NTSC LoROM inputs')
if (overall && new Set(workloads.map((w) => w.id)).size !== workloads.length)
  throw Error('Use distinct workloads to avoid double counting')
if (toolchain)
  for (const name of variants) {
    const variant = toolchain.variants[name]
    if (variant.train) holdout(workloads, variant.training)
  }
const profiles = !toolchain && !overall
const player = scalar ? '/player.wasm' : '/player-simd.wasm'
const scalarTrial = values.g18 && scalar
if (scalarTrial) console.log('Benchmarking the experimental scalar renderer. G18 ships G17 scalar.')
const finalPaths = pair
  ? {
      stock: out + '/' + previous + player,
      ...(values.g124 && { g114: out + '/g114' + player }),
      ...(values.g114 && { g105: out + '/g105' + player }),
      ...(values.g105 && { g98: out + '/g98' + player }),
      ...(values.g98 && { g89: out + '/g89' + player }),
      ...(values.g89 && { g82: out + '/g82' + player }),
      ...(values.g82 && { g76: out + '/g76' + player }),
      ...(values.g76 && { g67: out + '/g67' + player }),
      ...(values.g67 && { g60: out + '/g60' + player }),
      ...(values.g60 && { g52: out + '/g52' + player }),
      ...(values.g52 && { g42: out + '/g42' + player }),
      ...(values.g42 && { g34: out + '/g34' + player }),
      [pair]: scalarTrial ? out + '/scalar-trial.wasm' : out + '/site' + player,
    }
  : {
      stock:
        reads || render
          ? out + '/release/player.wasm'
          : trials
            ? out + '/player-simd.wasm'
            : original || out + '/stock/player.wasm',
      ...Object.fromEntries(trialNames.map((name) => [name, out + '/' + name + '/player.wasm'])),
      scalar: out + '/' + release + '/player.wasm',
      simd: out + '/' + release + '/player-simd.wasm',
    }
const modules = Object.fromEntries(
  variants
    .filter((name) => !overall || name !== 'rewind')
    .concat(profiles ? ['profile'] : [])
    .map((name) => {
      const file = name === 'profile' ? 'stock/profile' : name + '/player'
      const bytes = readFileSync(overall ? finalPaths[name] : out + '/' + file + '.wasm')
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
if (values.overall) modules.rewind = modules.simd
if ((reads || render) && new Set(variants.map((k) => modules[k].sha256)).size !== variants.length)
  throw Error('Expected distinct comparison modules')
if (pair && modules.stock.sha256 === modules[pair].sha256)
  throw Error('Identical control and candidate binaries')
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
      ...(values.overall && values.release && { release }),
      ...(overall && {
        baseline: comparePlayback
          ? previous.toUpperCase() + (scalar ? ' scalar' : ' SIMD') + ' with rewind'
          : original
            ? 'original'
            : 'G0',
        ...(comparePlayback && { finalStateCompared: true }),
        playback: sha(readFileSync('web/playback.js')),
        checks:
          'WRAM, normalized RGBA, stereo sample count and PCM every 100 frames including warmup',
      }),
      toolchain,
      workloads: [],
    }
    console.log(engine, report.version, report.cpu, variants.join(','))
    for (const item of workloads) {
      const { id, mapper, pal, rom } = item
      const frames = item.frames.slice(0, full ? Math.floor(item.frames.length / span) * span : end)
      if (frames.length < end) throw Error(id + ' needs ' + end + ' frames')
      const row = {
        id,
        ...(overall && { mapper, pal, frames: frames.length }),
        rom: sha(rom),
        pads: sha(padText(frames)),
        runs: [],
      }
      for (let round = 0; round < repeats + Number(profiles); round++) {
        const profile = round === repeats
        const names = profile ? ['profile'] : [...variants]
        // Rotate module initialization as well as interleaved timing order.
        if (threeBuilds) {
          // Six repeats cover every initialization order for three players.
          names.push(...names.splice(0, round % 3))
          if (round % 2) names.reverse()
        } else if ((toolchain || overall) && round % 2) names.reverse()
        const images = names.map((name) => [name, modules[name].data])
        const page = await browser.newPage()
        await page.addScriptTag({
          content:
            'window.normalizedPixels = ' +
            normalizedPixels.toString() +
            (overall ? ';' + [mouseWord, mouseInput, playback].join('\n') : ''),
        })
        const result = await page.evaluate(measure, {
          images,
          rom: rom.toString('base64'),
          frames,
          mapper,
          pal,
          warmup,
          span,
          // For a pair, reversing initialization already reverses the first timed block.
          round: pair ? 0 : round,
          profile,
          splitCompile: stage === 'g9' || !!overall,
          original: !!original,
          overall: !!overall,
          comparePlayback: !!comparePlayback,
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
      // Publish an overall result only after every requested workload passes.
      if (!overall || report.workloads.length === workloads.length) {
        let suffix = original ? '-original' : values.variants ? '-subset' : ''
        if (comparePlayback) suffix = (full ? '-full' : '-mixed') + (values.blank ? '-blank' : '')
        if (values.mapped) suffix += '-mapped'
        if (pair) suffix += scalar ? '-scalar' : '-simd'
        // Keep focused repeats separate from the complete comparison.
        if (values.tag) suffix += '-' + values.tag
        writeFileSync(out + '/' + engine + suffix + '.json', JSON.stringify(report, null, 2) + '\n')
      }
      console.log(
        id,
        variants.map((k) => row.summary[k].mean.toFixed(3)),
        row.profile?.breakdown ?? '',
      )
    }
    if (overall) {
      console.table(
        variants.map((name) => {
          const r = report.weighted[name]
          return {
            name,
            'ms/frame': r.mean.toFixed(3),
            'p95 block': r.p95.toFixed(3),
            'weighted speedup': r.speedup.toFixed(2) + '×',
            'equal case speedup':
              (report.equalTitle.stock / report.equalTitle[name]).toFixed(2) + '×',
            'faster blocks': name === 'stock' ? '—' : r.wins + '/' + r.blocks,
          }
        }),
      )
    }
  } finally {
    await browser.close()
  }
}
