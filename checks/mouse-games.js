import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { localFiles, mice } from './revision-files.js'
import { load } from './pointing-fixture.js'
import { playback } from '../web/playback.js'

// Optional local European releases. Drive the same relative events as the
// player. Inspect the compact display without modifying game memory.
const folder = process.env.RIPPLE_MOUSE_ROMS
const files = folder && localFiles(folder)
function game(name, file, port) {
  const entry = mice.find((p) => p.name === name)
  const path = files.get(entry.sha256)
  assert.ok(path, 'Missing verified ROM for ' + name)
  const c = load(readFileSync(path), file)
  assert.equal(c.is_pal(), 1)
  const t = playback(c, false, null, 1 << port)
  function run(frames, x = 0, y = 0, buttons = 0) {
    for (let i = 0; i < frames; i++) {
      t.mouse({ port, x, y, buttons })
      t.run(0, 0)
    }
  }
  function frame() {
    assert.equal(c.frame_width(), 256)
    return new Uint32Array(c.memory.buffer, c.framebuffer(), 256 * 240).slice()
  }
  return { run, frame, save: () => t.action('save'), restore: (s) => t.action('restore', s) }
}

if (folder)
  for (const file of ['player.wasm', 'player-simd.wasm']) {
    test(file + ' Mario Paint PAL port 1 opens the canvas and paints a red stroke', () => {
      const { run, frame } = game('Mario Paint (Europe)', file, 0)
      run(500)
      run(10, -6, 2)
      run(1)
      run(4, 0, 0, 1)
      run(835)
      run(8, 3, -4)
      run(2)
      const blank = frame()
      run(36, 1, 0, 1)
      run(6, 0, 3)
      const stroke = frame()
      for (let x = 98; x < 120; x++) {
        const i = 122 * 256 + x
        assert.equal(blank[i], 0xfff7f7f7)
        assert.equal(stroke[i], 0xff0000ff)
      }
    })
    for (const port of [0, 1])
      test(
        file +
          ' Cannon Fodder PAL port ' +
          (port + 1) +
          ' starts mission 1, moves, orders and targets',
        () => {
          const { run, frame, save, restore } = game('Cannon Fodder (Europe)', file, port)
          run(500)
          for (let i = 0; i < 4; i++) {
            run(5, 0, 0, 1)
            run(75)
          }
          run(250)
          run(5, 0, 0, 1)
          run(120)
          const gold = 0xff73e7ff,
            red = 0xff0029ff
          assert.equal(frame()[105 * 256 + 136], gold)
          run(5, 2, 1)
          run(3)
          assert.equal(frame()[110 * 256 + (port ? 145 : 153)], gold)
          const initial = save()
          function branch(buttons) {
            restore(initial)
            run(6, 0, 0, buttons)
            run(34)
            return frame()
          }
          const idle = branch(0),
            walk = branch(1),
            target = branch(2)
          const troops = (img) => img.slice(139 * 256, 214 * 256)
          assert.notDeepEqual(troops(walk), troops(idle))
          const reticle = (img) =>
            img.slice(98 * 256, 125 * 256).filter((pixel) => pixel === red).length
          assert.equal(reticle(idle), 0)
          assert.equal(reticle(target), 36)
        },
      )
  }
