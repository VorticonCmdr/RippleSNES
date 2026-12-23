import { scene as dsp3Scene } from '../checks/dsp3-scene.js'
import { pad as gearPad, workload as gearWorkload } from '../checks/dsp4-workloads.js'
import { race as st010Race, racePad } from '../checks/st010-scene.js'
import { gallery, shots } from '../checks/scope-scene.js'
import { scene as dsp2Scene } from '../checks/dsp2-scene.js'
import { scene as sharpScene } from '../checks/srtc-scene.js'
import { scene } from '../checks/spc7110-scene.js'
// Exercise actual paced playback separately from core throughput.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { launch } from './engine.js'
import { serve } from './serve.js'
import * as flight from '../checks/flight-input.js'
import * as kart from './race.js'
import * as alpha from '../checks/alpha-input.js'
import * as x2 from '../checks/x2-input.js'
import * as kirby from '../checks/kirby-input.js'
import * as doom from '../checks/doom-input.js'

const race = process.argv[2] === '--race'
const sa1 = process.argv[2] === '--sa1'
const cx4 = process.argv[2] === '--x2'
const sdd1 = ['--alpha','--alpha-g66'].includes(process.argv[2])
const dsp3 = ['--dsp3','--dsp3-g123'].includes(process.argv[2])
const dsp4 = ['--dsp4','--dsp4-g113'].includes(process.argv[2])
const st010 = ['--st010','--st010-g104'].includes(process.argv[2])
const obc1 = ['--obc1','--obc1-g97'].includes(process.argv[2])
const dsp2 = ['--dsp2','--dsp2-g88'].includes(process.argv[2])
const sharp = ['--sharp','--sharp-g81'].includes(process.argv[2])
const spc = ['--spc','--spc-g75'].includes(process.argv[2])
const baseline = ['--dsp3-g123','--dsp4-g113','--st010-g104','--obc1-g97','--dsp2-g88','--alpha-g66','--spc-g75','--sharp-g81'].includes(process.argv[2])
const root = dsp3 ? 'build/g124' : dsp4 ? 'build/g114' : st010 ? 'build/g105' : obc1 ? 'build/g98' : dsp2 ? 'build/g89' : sharp ? 'build/g82' : spc ? (process.env.RIPPLE_G76_ROOT || 'build/g76')
  : sdd1 ? 'build/g67' : cx4 ? 'build/g60' : sa1 ? 'build/g52' : race ? 'build/g42' : 'build/g34'
function movieText(rom, players) {
  const frames = dsp3 ? Array.from({ length: 420 }, (_, i) => [(i >> 3) & 1, 0]) : dsp4 ? Array.from({ length: 420 }, (_, i) => gearPad(i)) : st010 ? Array.from({ length: 420 }, (_, i) => [racePad(i), 0]) : obc1 ? shots(420) : dsp2 || sharp || spc ? Array.from({ length: 420 }, (_, i) => [(i >> 4) & 1, 0])
    : sdd1 ? alpha.route()
    : sa1 || cx4 ? Array.from((cx4 ? x2 : kirby).route(), p => [p, 0])
    : kart.race(players)
  const inputs = frames.map((pads) =>
    pads.map((v) => v.toString(16).padStart(3, '0')).join(' ')).join('\n')
  return JSON.stringify([{ sha256: flight.digest(rom), mapper: dsp3 ? 16 : dsp4 ? 15 : st010 ? 14 : obc1 ? 13 : dsp2 ? 12 : sharp ? 11 : spc ? 10 : sdd1 ? 9 : cx4 ? 8 : sa1 ? 7 : 6, pal: false, inputs }])
}
const { server, url } = await serve(root + (baseline ? (dsp3 ? '/g123' : dsp4 ? '/g113' : st010 ? '/g104' : obc1 ? '/g97' : dsp2 ? '/g88' : sharp ? '/g81' : spc ? '/g75' : '/g66') : '/site'))
const file = (name, buffer) => ({ name, buffer, mimeType: 'application/octet-stream' })
try {
  for (const engine of (process.env.RIPPLE_ENGINES || 'chrome').split(',')) {
    const browser = await launch(engine, root)
    try {
      const games = dsp3
        ? [[baseline ? 'dsp3-g123' : 'dsp3', { frames: 420, cartridge: () => dsp3Scene() }, null, 100]]
        : dsp4
        ? [[baseline ? 'dsp4-g113' : 'dsp4', { frames: 420, cartridge: () => gearWorkload('split') }, null, 100]]
        : st010
        ? [[baseline ? 'st010-g104' : 'st010', { frames: 420, cartridge: () => st010Race() }, null, 100]]
        : obc1
        ? [[baseline ? 'obc1-g97' : 'obc1', { frames: 420, cartridge: () => gallery(false, true) }, null, 100]]
        : dsp2
        ? [[baseline ? 'dsp2-g88' : 'dsp2', { frames: 420, cartridge: () => dsp2Scene('audio') }, null, 100]]
        : sharp
        ? [[baseline ? 'sharp-g81' : 'sharp', { frames: 420, cartridge: () => sharpScene('audio') }, null, 100]]
        : spc
        ? [[baseline ? 'spc-g75' : 'spc', { frames: 420, cartridge: () => scene(4, 'audio') }, null, 100]]
        : sdd1 ? [[baseline ? 'alpha-g66' : 'alpha', alpha, process.argv[3], 2600]]
        : cx4 ? [['x2', x2, process.argv[3], 2300]]
        : sa1 ? [['kirby', kirby, process.argv[3], 1400]]
        : race ? [1, 2].map((p) => ['race' + p, kart, process.argv[3], kart.start, p])
        : [
            ['doom', doom, process.argv[3], 900],
            ['flight', flight, process.argv[2], 5600],
          ]
      for (const [id, game, path, start, players] of games) {
        const rom = game.cartridge(path)
        const movie = Buffer.from(dsp3 || dsp4 || st010 || obc1 || dsp2 || sharp || spc || sdd1 || cx4 || sa1 || race ? movieText(rom, players) : flight.recording(rom, game.route()))
        const page = await browser.newPage()
        const errors = []
        page.on('pageerror', (err) => errors.push(err.message))
        await page.goto(url)
        await page.waitForSelector('#choose:enabled')
        await page.setInputFiles('#rom', file('local.sfc', rom))
        await page.waitForSelector('#pause:enabled')
        if (await page.isVisible('#resume')) await page.click('#resume')
        await page.click('#tools')
        await page.waitForSelector('#playback[open]')
        await page.setInputFiles('#movieFile', file('local.json', movie))
        const read = async (frame) => {
          const handle = await page.waitForFunction(
            (n) => {
              const d = document.querySelector('#screen').dataset
              if (+d.frame >= n) {
                const {
                  thread,
                  video,
                  audio,
                  frame,
                  produced,
                  draws,
                  drawMs,
                  coalesced,
                  underruns,
                  peak,
                } = d
                return {
                  thread,
                  video,
                  audio,
                  frame: +frame,
                  produced: +produced,
                  draws: +draws,
                  drawMs: +drawMs,
                  coalesced: +coalesced,
                  underruns: +underruns,
                  peak: +peak,
                  ms: performance.now(),
                }
              }
            },
            frame,
            { timeout: 180000 },
          )
          return handle.jsonValue()
        }
        const begin = await read(start)
        const end = await read(game.frames - 20)
        const draws = end.draws - begin.draws
        assert.equal(end.thread, 'worker')
        assert.ok(draws > 0 && end.peak > 0 && end.frame < game.frames)
        assert.deepEqual(errors, [])
        const result = {
          engine,
          version: browser.version(),
          begin,
          end,
          fps: ((end.produced - begin.produced) * 1000) / (end.ms - begin.ms),
          drawMs: (end.drawMs - begin.drawMs) / draws,
          draws,
          coalesced: end.coalesced - begin.coalesced,
          underruns: end.underruns - begin.underruns,
        }
        console.log(id, result)
        writeFileSync(
          root + '/' + engine + '-player-' + id + '.json',
          JSON.stringify(result, null, 2) + '\n',
        )
        await page.close()
      }
    } finally {
      await browser.close()
    }
  }
} finally {
  server.close()
}
