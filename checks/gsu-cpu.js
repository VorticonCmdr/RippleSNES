import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { playback } from '../web/playback.js'
import { cartridge } from './cartridge.js'
import { instructionProgram } from './gsu-rom.js'
import { sha } from '../lab/suite.js'

const files = ['player.wasm', 'player-simd.wasm']
function core(file, site = process.env.RIPPLE_SITE || 'build/g28/site') {
  const module = new WebAssembly.Module(readFileSync(site + '/' + file))
  assert.deepEqual(WebAssembly.Module.imports(module), [])
  return new WebAssembly.Instance(module).exports
}
function load(c, bytes) {
  new Uint8Array(c.memory.buffer, c.rom_buffer(), bytes.length).set(bytes)
  return c.load_rom(bytes.length)
}
const result = (c) => [...new Uint8Array(c.memory.buffer, c.wram(), 8)]
const expected = [255, 255, 255, 255, 128, 0, 224, 3]

for (const file of files) {
  test(file + ' GSU handoff, loop, STOP, IRQ acknowledgement, RAM and reset', () => {
    const c = core(file)
    for (const prefix of [0, 512]) {
      for (const pal of [false, true]) {
        assert.equal(load(c, instructionProgram(prefix, pal)), 5)
        assert.equal(c.is_pal(), +pal)
        assert.equal(c.battery_size(), 0)
        for (let i = 0; i < 6; i++) assert.ok(c.run_frame(0, 0))
        assert.deepEqual(result(c), expected)
        c.power_on()
        c.run_frame(0, 0)
        assert.deepEqual(result(c), Array(8).fill(0))
        assert.equal(load(c, cartridge()), 1)
      }
    }
  })
}

test('in-flight loop survives prediction, rewind and cross-module restore', () => {
  const [a, b] = files.map((name) => core(name))
  const previous = core(files[0], process.env.RIPPLE_PREVIOUS || 'build/g28/g27')
  for (const c of [a, b, previous]) assert.equal(load(c, instructionProgram()), 5)
  const old = playback(previous)
  old.run(0, 0)
  const t = playback(a)
  t.action('ahead', true)
  t.run(0, 0)
  const first = t.action('save')
  assert.throws(() => t.action('restore', old.action('save')), /Invalid state|Incompatible/)
  const other = playback(b)
  other.action('restore', first)
  for (let i = 0; i < 5; i++) {
    t.run(0, 0)
    other.run(0, 0)
    assert.equal(sha(t.action('save').bytes), sha(other.action('save').bytes))
  }
  assert.deepEqual(result(b), expected)
  t.action('rewind')
  assert.equal(sha(t.action('save').bytes), sha(first.bytes))
  for (let i = 0; i < 5; i++) t.run(0, 0)
  assert.deepEqual(result(a), expected)
})

if (process.env.RIPPLE_PREVIOUS) {
  const previousFrame = process.env.RIPPLE_PREVIOUS.endsWith('/g28') ? 4 : 2
  test('G29 cache hits complete the RAM loop on frame two in both builds', () => {
    for (const file of files) {
      for (const [site, frame] of [[process.env.RIPPLE_PREVIOUS, previousFrame], [process.env.RIPPLE_SITE, 2]]) {
        const c = core(file, site)
        assert.equal(load(c, instructionProgram()), 5)
        for (let i = 1; i <= frame; ++i) {
          assert.ok(c.run_frame(0, 0))
          assert.deepEqual(result(c), i === frame ? expected : Array(8).fill(0))
        }
      }
    }
  })
}
