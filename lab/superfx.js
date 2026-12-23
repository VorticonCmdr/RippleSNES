import { windows as dsp3Windows } from '../checks/dsp3-workloads.js'
import * as roc from '../checks/roc-input.js'
import { windows as dsp4Windows } from '../checks/dsp4-workloads.js'
import { windows as st010Windows } from '../checks/st010-workloads.js'
import { windows as scopeWindows, workload as scopeCartridge } from '../checks/obc1-workloads.js'
import * as dungeon from '../checks/dungeon-input.js'
import { scene as dsp2Scene } from '../checks/dsp2-scene.js'
import * as daikaijuu from '../checks/daikaijuu-input.js'
import { scene as sharpScene } from '../checks/srtc-scene.js'
import * as league from '../checks/league-input.js'
import { scene } from '../checks/spc7110-scene.js'
// Local ROMs travel to an isolated blank browser page in memory only.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { brotliCompressSync } from 'node:zlib'
import { cpus } from 'node:os'
import { parseArgs } from 'node:util'
import { webview } from './superfx-webview.js'
import { launch } from './engine.js'
import { mouseInput, mouseWord } from '../web/mouse.js'
import { playback } from '../web/playback.js'
import { normalizedPixels } from './pixels.js'
import { measure } from './measure.js'
import * as flight from '../checks/flight-input.js'
import * as kart from './race.js'
import * as alpha from '../checks/alpha-input.js'
import { stress as sdd1Stress } from '../checks/sdd1-stress.js'
import * as x2 from '../checks/x2-input.js'
import { stress, workloads } from '../checks/cx4-stress.js'
import * as kirby from '../checks/kirby-input.js'
import { charProgram } from '../checks/sa1-char-rom.js'
import * as doom from '../checks/doom-input.js'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    race: { type: 'boolean' },
    g42: { type: 'boolean' },
    alpha: { type: 'boolean' },
    sdd1: { type: 'boolean' },
    spc: { type: 'boolean' },
    inputs: { type: 'boolean' },
    dsp3: { type: 'boolean' },
    gx: { type: 'boolean' },
    g124: { type: 'boolean' },
    dsp4: { type: 'boolean' },
    gear: { type: 'boolean' },
    g114: { type: 'boolean' },
    roc: { type: 'boolean' },
    st010: { type: 'boolean' },
    g105: { type: 'boolean' },
    obc1: { type: 'boolean' },
    g98: { type: 'boolean' },
    dsp2: { type: 'boolean' },
    dungeon: { type: 'boolean' },
    g89: { type: 'boolean' },
    sharp: { type: 'boolean' },
    daikaijuu: { type: 'boolean' },
    g82: { type: 'boolean' },
    league: { type: 'boolean' },
    component: { type: 'string' },
    g76: { type: 'boolean' },
    g67: { type: 'boolean' },
    g60: { type: 'boolean' },
    x2: { type: 'boolean' },
    cx4: { type: 'boolean' },
    g52: { type: 'boolean' },
    sa1: { type: 'boolean' },
    conversion: { type: 'boolean' },
    webview: { type: 'string' },
    profile: { type: 'string' },
    engines: { type: 'string', default: 'chrome' },
    scalar: { type: 'boolean' },
  },
})
const { race, sa1, conversion, g52, component } = values
if (component && (!values.spc || values.profile || !['colors','both'].includes(component)))
  throw Error('Use --spc --component both or --spc --component colors for an isolated pair')
const dsp2Workload = values.dsp2 || values.dungeon
const dsp3 = values.dsp3 || values.gx
if ((dsp3 || values.g124) && (values.g114 || values.g105 || values.g98 || values.g89 || values.g82 || values.g76 || values.g67 || values.g60 || values.g52 || values.g42 || component || (values.g124 && dsp3)))
  throw Error('Choose --dsp3 or --gx for G123, --g124 for earlier boards')
const dsp4 = values.dsp4 || values.gear
if (values.roc && !values.g114 && !values.g124) throw Error('Use --roc with --g114 or --g124')
if ((dsp4 || values.g114) && (values.g105 || values.g98 || values.g89 || values.g82 || values.g76 || values.g67 || values.g60 || values.g52 || values.g42 || component || (values.g114 && dsp4)))
  throw Error('Choose --dsp4 or --gear for G113, --g114 for earlier boards')
if (values.g105 && (values.st010 || component))
  throw Error('Use --g105 for earlier boards and controllers only')
if (values.g98 && (values.obc1 || component))
  throw Error('Use --g98 for earlier boards and controllers only')
if (values.g89 && (dsp2Workload || component || values.g82) || dsp2Workload && values.g82)
  throw Error('Use --g89 for earlier boards only')
const sharpWorkload = values.sharp || values.daikaijuu
const spcWorkload = values.league || values.spc
if (values.g82 && (sharpWorkload || component))
  throw Error('Use --g82 for earlier boards only')
if ([values.g105 || values.st010, values.g98 || (!values.g105 && values.obc1), values.g89 || values.g82 || (!values.g105 && !values.g98 && (dsp2Workload || sharpWorkload || spcWorkload)), values.g76, values.g67, values.g60, values.g52, values.g42].filter(Boolean).length > 1)
  throw Error('Choose a single benchmark generation')
const sdd1Workload = values.alpha || values.sdd1
const cx4Workload = values.x2 || values.cx4
const sa1Workload = sa1 || conversion
if ([values.dsp3, values.gx, values.dsp4, values.gear, values.roc, values.inputs, values.st010, values.obc1, values.dsp2, values.dungeon, values.sharp, values.daikaijuu, values.league, values.spc, values.alpha, values.sdd1, race, sa1, conversion, values.x2, values.cx4, values.g42].filter(Boolean).length > 1 ||
    [values.g60, g52, values.g42, sdd1Workload, values.g67 || cx4Workload].filter(Boolean).length > 1)
  throw Error('Choose one expansion workload')
const [before, after] = dsp3 ? [123, 124]
  : values.g124 ? [114, 124]
  : dsp4 ? [113, 114]
  : values.g114 ? [105, 114]
  : values.st010 ? [104, 105]
  : values.g105 ? [98, 105]
  : values.obc1 ? [97, 98]
  : values.g98 ? [89, 98]
  : dsp2Workload ? [88, 89]
  : values.g89 ? [82, 89]
  : sharpWorkload ? [81, 82]
  : values.g82 ? [76, 82]
  : spcWorkload ? [75, 76]
  : values.g76 ? [67,76]
  : sdd1Workload ? [66,67]
  : values.g67 ? [60,67]
  : cx4Workload ? [59, 60]
  : values.g60 ? [52, 60]
  : sa1Workload ? [51, 52]
  : g52 ? [42, 52]
  : race ? [41, 42]
  : values.g42 ? [34, 42]
  : [33, 34]
const root = (after === 76 && process.env.RIPPLE_G76_ROOT) || 'build/g' + after
const names = ['g' + before, 'g' + after]
if (values.profile) {
  assert.ok(names.includes(values.profile))
  if (values.profile === names[0] && before + 1 !== after)
    throw Error('Use the G' + before + ' paired build to profile this control')
}
function workloadsToRun() {
  if (dsp3) {
    assert.equal(positionals.length, values.gx ? 1 : 0)
    return dsp3Windows(positionals[0])
  }
  if (dsp4) {
    assert.equal(positionals.length, values.gear ? 1 : 0)
    return dsp4Windows(positionals[0])
  }
  if (values.roc) {
    assert.equal(positionals.length, 1)
    const rom = roc.cartridge(positionals[0])
    // Use one untimed G103 pass for a common set of controller inputs.
    const masks = Array.from(roc.route(rom), (p) => [p, 0])
    return [['roc', { cartridge: () => rom, mapper: 14, route: () => masks.slice(0, 3600) }, 3000]]
  }
  if (values.st010) {
    assert.equal(positionals.length, 0)
    return st010Windows()
  }
  if (values.inputs) {
    if (!values.g98 && !values.g105 && !values.g114 && !values.g124) throw Error('Use --inputs with --g98, --g105, --g114 or --g124')
    return [0, 1, 2].map((ports) => [
      'input-' + ports,
      {
        cartridge: () => scopeCartridge('scope-pad'),
        mapper: 1,
        route: () => Array.from({ length: 1200 }, (_, i) => [
          ports ? mouseWord(i & 63, 0, 0) : i & 1,
          ports === 2 ? mouseWord(0, i & 63, 0) : 0,
        ]),
      },
      600,
    ])
  }
  if (values.obc1) {
    assert.equal(positionals.length, 0)
    return scopeWindows()
  }
  const generated = (each) => ({ cartridge: each, route: () => new Uint16Array(1200) })
  if (values.dungeon) {
    assert.equal(positionals.length, 1)
    return [['entry', dungeon, 1000, positionals[0]], ['walk', dungeon, 1900, positionals[0]]]
  }
  if (values.dsp2) {
    assert.equal(positionals.length, 0)
    return ['poll','bitmap','dma','play'].map(id => [
      'dsp2-' + id,
      {
        cartridge: () => dsp2Scene(id),
        route: () => Uint16Array.from({ length: 1200 }, (_, i) => (i >> 4) & 1),
      }, 600,
    ])
  }
  if (values.daikaijuu) {
    assert.equal(positionals.length, 1)
    return [['setup', daikaijuu, 1200, positionals[0]], ['cave', daikaijuu, 11800, positionals[0]]]
  }
  if (values.sharp) {
    assert.equal(positionals.length, 0)
    return ['idle', 'poll', 'play'].map((id) => [
      'sharp-' + id,
      {
        cartridge: () => sharpScene(id),
        route: () => Uint16Array.from({ length: 1200 }, (_, i) => (i >> 4) & 1),
      },
      600,
    ])
  }
  if (values.league) {
    assert.equal(positionals.length, 1)
    return [['stadium', league, 1800, positionals[0]], ['batting', league, 2500, positionals[0]]]
  }
  if (values.spc) {
    assert.equal(positionals.length, 0)
    const ids = component ? ['play', 'decode'] : ['load', 'play', 'rom', 'ports', 'decode', 'dma']
    return ids.map(id => {
      // Short profiles isolate startup from the active scene. Unprofiled
      // pairs always warm and measure six complete blocks each.
      const start = values.profile ? (id === 'load' ? 0 : 100) : 600
      const length = values.profile ? (id === 'load' ? 100 : 400) : 1200
      const game = {
        cartridge: () => scene(4, id),
        route: () => Uint16Array.from({ length }, (_, i) => (i >> 4) & 1),
      }
      return [id, game, start]
    })
  }
  if (values.alpha) {
    assert.equal(positionals.length,1)
    return [['load',alpha,2600,positionals[0]], ['fight',alpha,3800,positionals[0]]]
  }
  if (values.sdd1) return [['decode',generated(sdd1Stress),600]]
  if (conversion || values.cx4) {
    assert.equal(positionals.length, 0, 'Generated input only')
    if (conversion) return [['tiles', generated(() => charProgram(false, true, 8, 0, true).rom), 600]]
    return workloads.map(id => [id, generated(() => stress(id)), 600])
  }
  if (values.x2 || sa1 || race) {
    assert.equal(positionals.length, 1, 'Pass the local cartridge path')
    if (values.x2) return [['x2', x2, 2300, positionals[0]]]
    if (sa1) return [['kirby', kirby, 1400, positionals[0]]]
    return [1, 2].map(n => ['race' + n, kart, kart.start, positionals[0], n])
  }
  assert.equal(positionals.length, 2, 'Pass Star Fox then Doom')
  return [
    ['doom', doom, 900, positionals[1]],
    ['flight', flight, 5600, positionals[0]],
  ]
}
const games = workloadsToRun()
const directPads = dsp3 || dsp4 || values.roc || values.st010 || values.obc1 || values.inputs
const suffix = values.scalar ? '.wasm' : '-simd.wasm'
const mode = values.scalar ? 'scalar' : 'simd'
function bytes(build, name = 'player') {
  return readFileSync(root + '/' + (build === names[0] ? build : component || 'site') + '/' + name + suffix)
}
const setup = [mouseWord, mouseInput, playback, normalizedPixels].join('\n')
async function sample(page, build, data) {
  const wasm = bytes(build, 'named')
  assert.ok(wasm.subarray(0, bytes(build).length).equals(bytes(build)))
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Profiler.enable')
  await cdp.send('Profiler.setSamplingInterval', { interval: 250 })
  await page.evaluate(
    async ({ wasm, rom, frames, start, mapper, resets }) => {
      const decode = (s) => Uint8Array.from(atob(s), (x) => x.charCodeAt(0))
      const {
        instance: { exports: c },
      } = await WebAssembly.instantiate(decode(wasm))
      const cart = decode(rom)
      new Uint8Array(c.memory.buffer, c.rom_buffer(), cart.length).set(cart)
      if (c.load_rom(cart.length) !== mapper) throw Error('wrong board')
      const t = window.playback(c)
      let i = 0
      window.run = (end) => {
        const begin = performance.now()
        while (i < end) {
          if (resets?.includes(i + 1)) t.action('restart')
          t.run(...frames[i++])
          t.changed()
        }
        return performance.now() - begin
      }
      window.run(start)
    },
    { ...data, wasm: wasm.toString('base64') },
  )
  await cdp.send('Profiler.start')
  const ms = await page.evaluate((n) => window.run(n), data.frames.length)
  const { profile } = await cdp.send('Profiler.stop')
  const functions = new Map(profile.nodes.map((n) => [n.id, n.callFrame.functionName || '(anonymous)']))
  const hits = {}
  for (const id of profile.samples) {
    const k = functions.get(id)
    hits[k] = (hits[k] || 0) + 1
  }
  return {
    ms,
    samples: profile.samples.length,
    hits: Object.fromEntries(Object.entries(hits).sort((a, b) => b[1] - a[1])),
  }
}
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length
async function compare(page, data) {
  const images = names.map((name) => [name, bytes(name).toString('base64')])
  const runs = []
  // Each pair starts at reset. Reverse first player for the second replay.
  for (let i = 0; i < 2; i++) {
    runs.push(
      Object.fromEntries(
        (
          await page.evaluate(measure, {
            images,
            rom: data.rom,
            frames: data.frames,
            warmup: data.start,
            frameTimes: directPads || dsp2Workload || sharpWorkload || spcWorkload || sdd1Workload,
            resets: data.resets,
            span: 100,
            round: 0,
            mapper: data.mapper,
            pal: false,
            comparePlayback: true,
            splitCompile: true,
          })
        ).map((p) => [p.name, p]),
      ),
    )
    images.reverse()
  }
  const times = names.map((name) => runs.flatMap((run) => run[name].times))
  const summary = Object.fromEntries(
    names.map((name, i) => {
      const wasm = bytes(name)
      return [
        name,
        {
          sha256: flight.digest(wasm),
          raw: wasm.length,
          brotli: brotliCompressSync(wasm).length,
          mean: mean(times[i]),
          p95: [...times[i]].sort((a, b) => a - b)[Math.ceil(0.95 * times[i].length) - 1],
        },
      ]
    }),
  )
  return {
    summary,
    speedup: summary[names[0]].mean / summary[names[1]].mean,
    wins: times[1].filter((v, i) => v < times[0][i]).length,
    pairs: times[1].length,
    runs,
  }
}
for (const engine of values.webview ? ['android'] : values.engines.split(',')) {
  const browser = values.webview ? await webview(values.webview) : await launch(engine, root)
  try {
    const rows = []
    for (const [id, game, start, path, players] of games) {
      const rom = game.cartridge(path).toString('base64')
      const frames = directPads ? game.route() : values.alpha ? alpha.route() : race ? game.race(players) : Array.from(game.route(), (p) => [p, 0])
      // Keep profile and paired windows identical, with complete 100-frame blocks.
      if (values.dungeon || values.league || values.daikaijuu) frames.length = start + 600
      if (values.alpha) frames.length = start + 600
      if (sa1) frames.length = 2100
      if (values.x2) frames.length = 3300
      const data = { rom, frames, start, resets: values.league ? league.resets : game.resets, mapper: directPads ? game.mapper : dsp2Workload ? 12 : sharpWorkload ? 11 : spcWorkload ? 10 : sdd1Workload ? 9 : cx4Workload ? 8 : sa1Workload ? 7 : race ? 6 : 5 }
      const page = await browser.newPage()
      await page.addScriptTag({ content: setup })
      const result = values.profile
        ? {
            sha256: flight.digest(bytes(values.profile)),
            ...(await sample(page, values.profile, data)),
          }
        : await compare(page, data)
      if (values.profile)
        console.log(engine, id, result.samples, Object.entries(result.hits).slice(0, 16))
      else {
        console.log(engine, id, result.summary, result.speedup, result.wins, result.pairs)
        rows.push(result)
      }
      const window = (values.g124 || values.g114 || values.g105 || values.g98 || values.g89 || values.g76 || values.g82) && values.alpha ? 'alpha-' + id : id
      const filename = [engine, values.profile || component || 'pair', mode, window].join('-')
      writeFileSync(
        root + '/' + filename + '.json',
        JSON.stringify(
          {
            engine,
            version: browser.version(),
            cpu: cpus()[0].model,
            start,
            end: frames.length,
            ...result,
          },
          null,
          2,
        ) + '\n',
      )
      await page.close()
    }
    if (rows.length)
      console.log(
        engine,
        'equal-title ratio',
        mean(rows.map((r) => r.speedup)),
        'frame-weighted ratio',
        mean(rows.map((r) => r.pairs * r.summary[names[0]].mean)) /
          mean(rows.map((r) => r.pairs * r.summary[names[1]].mean)),
      )
  } finally {
    await browser.close()
  }
}
