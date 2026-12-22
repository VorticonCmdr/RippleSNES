import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { suite } from '../lab/suite.js'
import { playback } from '../web/playback.js'
import { extended } from './boards.js'

const site = process.env.RIPPLE_SITE || 'build/g13/site'
const root = dirname(site)
const version = basename(root)
assert.ok(['g13', 'g19'].includes(version))
const control = version === 'g19' ? 'g18' : 'g12'
const cases = suite(null, { g9: true })
for (const pal of [false, true])
  cases.push({
    id: pal ? 'exlo-pal' : 'exlo-ntsc',
    mapper: 4,
    pal,
    rom: extended(pal),
    frames: cases[0].frames,
  })

function load(module, { rom, mapper, pal }) {
  const c = new WebAssembly.Instance(module).exports
  new Uint8Array(c.memory.buffer, c.rom_buffer(), rom.length).set(rom)
  assert.equal(c.load_rom(rom.length), mapper)
  assert.equal(c.is_pal(), +pal)
  return { c, timeline: playback(c) }
}

function bytes(c, ptr, length) {
  return Buffer.from(c.memory.buffer, ptr, length)
}

function compareFrame(a, b, input) {
  assert.deepEqual(a.timeline.run(...input), b.timeline.run(...input))
  assert.deepEqual(a.timeline.changed(), b.timeline.changed())
  const x = a.c,
    y = b.c
  assert.equal(x.frame_width(), y.frame_width())
  assert.equal(x.frame_height(), y.frame_height())
  const size = x.frame_width() * x.frame_height() * 4
  assert.ok(bytes(x, x.framebuffer(), size).equals(bytes(y, y.framebuffer(), size)), 'RGBA')
  assert.ok(bytes(x, x.wram(), 131072).equals(bytes(y, y.wram(), 131072)), 'WRAM')
}

for (const file of ['player.wasm', 'player-simd.wasm']) {
  const modules = [join(root, control), site].map(
    (folder) => new WebAssembly.Module(readFileSync(join(folder, file))),
  )
  for (const item of cases)
    test(file + ' ' + control.toUpperCase() + ' parity and state exchange on ' + item.id, () => {
      const [a, b] = modules.map((module) => load(module, item))
      for (const input of item.frames.slice(0, 60)) compareFrame(a, b, input)
      const previous = a.timeline.action('save')
      const next = b.timeline.action('save')
      assert.deepEqual(previous, next)
      for (const { timeline } of [a, b]) timeline.action('rewind')
      a.timeline.action('restore', next)
      b.timeline.action('restore', previous)
      for (const input of item.frames.slice(60, 68)) compareFrame(a, b, input)
      assert.deepEqual(a.timeline.action('save'), b.timeline.action('save'))
    })

  for (const pal of [false, true])
    test(file + ' unbroken BRR audio ' + (pal ? 'PAL' : 'NTSC'), () => {
      // No periodic saves here. Leave the derived clock cache live across frames.
      const rom = Buffer.from(cases.find((c) => c.id === 'brr').rom)
      rom[0x7fd9] = pal ? 2 : 1
      const [a, b] = modules.map((module) => load(module, { rom, mapper: 1, pal }))
      let heard = false
      for (let frame = 0; frame < 1200; ++frame) {
        const n = a.c.run_frame(0, 0)
        assert.ok(n > 0)
        assert.equal(b.c.run_frame(0, 0), n)
        const pcm = bytes(a.c, a.c.audio_buffer(), 4 * n)
        assert.ok(pcm.equals(bytes(b.c, b.c.audio_buffer(), 4 * n)), 'PCM at frame ' + frame)
        heard ||= pcm.some((value) => value !== 0)
      }
      assert.ok(heard)
      assert.deepEqual(a.timeline.action('save'), b.timeline.action('save'))
    })
}
