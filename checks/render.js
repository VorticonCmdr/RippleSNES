import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { suite, videoSwitch } from '../lab/suite.js'
import { playback } from '../web/playback.js'

const reads = process.env.RIPPLE_OVERALL === 'reads'
const g18 = reads || process.env.RIPPLE_OVERALL === 'g18'
const variants = reads
  ? [
      'release/player',
      'release/named',
      'split/player',
      'split/named',
      'counts/player',
      'page/player',
      'guard/player',
      'clock/player',
      'combined/player',
      'page-guard/player',
      'mapped/player',
    ]
  : g18
    ? ['g18/player-simd', 'g18/named-simd', 'split/player', 'split/named']
    : ['release', 'split', 'counts', 'sprites', 'palette', 'setup', 'combined'].map(
        (v) => v + '/player',
      )
const root = reads ? 'build/reads/' : g18 ? 'build/overall-g18/' : 'build/render/'
const modules = variants.map((name) => new WebAssembly.Module(readFileSync(root + name + '.wasm')))
const cases = suite(null, { g9: true, g18 })
// Keep switching modes and rewriting CGRAM in VBlank. A state exchange
// across frames must restore the decoded palette as well as the raw words.
const rom = videoSwitch(true)
const nmi = rom.subarray(0x800, 0x840)
const end = nmi.indexOf(Buffer.from([0x68, 0x40]))
assert.ok(end > 0)
const writes = [0x9c, 0x21, 0x21, 0xa5, 0, 0x8d, 0x22, 0x21, 0x8d, 0x22, 0x21, 0x68, 0x40]
nmi.set(writes, end)
cases.push({ id: 'cgram', mapper: 1, pal: false, rom, frames: cases[0].frames })

function open(module, item) {
  const c = new WebAssembly.Instance(module).exports
  new Uint8Array(c.memory.buffer, c.rom_buffer(), item.rom.length).set(item.rom)
  assert.equal(c.load_rom(item.rom.length), item.mapper)
  assert.equal(c.is_pal(), +item.pal)
  return { c, t: playback(c) }
}

function pixels(c) {
  return Buffer.from(c.memory.buffer, c.framebuffer(), c.frame_width() * c.frame_height() * 4)
}

const label = g18 ? ' matches G18 across diagnostics' : ' matches G15 across diagnostics and trials'
for (const item of cases)
  test(item.id + label, () => {
    const players = modules.map((m) => open(m, item))
    function compare(frame) {
      const samples = players.map(({ t }) => t.run(...item.frames[frame]))
      const ref = players[0].c
      for (const [i, { c }] of players.entries()) {
        assert.deepEqual(samples[i], samples[0])
        assert.equal(c.frame_width(), ref.frame_width())
        assert.equal(c.frame_height(), ref.frame_height())
        assert.ok(pixels(c).equals(pixels(ref)), variants[i] + ' pixels on frame ' + frame)
      }
    }
    for (let i = 0; i < 17; i++) compare(i)
    const states = players.map(({ t }) => t.action('save'))
    for (let i = 17; i < 33; i++) compare(i)
    for (const [i, { t }] of players.entries()) {
      assert.deepEqual(states[i], states[0])
      t.action('rewind')
      t.action('restore', states[(i + 1) % players.length])
    }
    for (let i = 17; i < 25; i++) compare(i)
    for (const { t } of players) t.action('ahead', true)
    for (let i = 25; i < 33; i++) compare(i)
    const expected = players[0].t.action('save')
    for (const { t } of players) assert.deepEqual(t.action('save'), expected)
  })
