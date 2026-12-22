import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { prioritySwitch, suite, videoSwitch } from '../lab/suite.js'
import { normalizedPixels } from '../lab/pixels.js'
import { playback } from '../web/playback.js'

// Each renderer inherits the previous cases and adds its own stress test.
const site = process.env.RIPPLE_SITE || 'build/g15/site'
const root = dirname(site)
const version = basename(root)
assert.ok(['g15', 'g16', 'g17', 'g18', 'g19'].includes(version))
const previous = 'g' + (Number(version.slice(1)) - 1)
const cases = suite(null, { g9: true, [version === 'g19' ? 'g18' : version]: true })
for (const pal of [false, true]) {
  const rom = videoSwitch(true)
  rom[0x7fd9] = pal ? 2 : 1
  // HDMA to INIDISP. Blank across the mode change at IRQ 96 and again
  // across the overscan boundary. Resume drawing in between.
  rom.set([64, 15, 64, 0x8f, 90, 15, 24, 0x80, 0], 0x1300)
  cases.push({
    id: 'bands-' + (pal ? 'pal' : 'ntsc'),
    rom,
    pal,
    mapper: 1,
    frames: cases[0].frames,
  })
}

function load(module, { rom, mapper, pal }) {
  const c = new WebAssembly.Instance(module).exports
  new Uint8Array(c.memory.buffer, c.rom_buffer(), rom.length).set(rom)
  assert.equal(c.load_rom(rom.length), mapper)
  assert.equal(c.is_pal(), +pal)
  return { c, timeline: playback(c) }
}

function frame({ c }) {
  return Buffer.from(c.memory.buffer, c.framebuffer(), c.frame_width() * c.frame_height() * 4)
}

// The state includes raw CGRAM. Verify both the transfer and its final
// wraparound order independently of how the renderer displays the colors.
function checkDma(item, state) {
  const offset = 0x3000 + ((state.position - 1) & 1) * 512
  const expected = Buffer.from(item.rom.subarray(offset, offset + 512))
  for (let i = 0; i < 224; i++) {
    const index = 2 * ((0xc0 + i) & 255)
    expected[index] = i * 7
    expected[index + 1] = i * 13
  }
  assert.ok(Buffer.from(state.bytes).includes(expected), 'Unexpected DMA/HDMA colors')
}

// Disable one priority flag at a time in the control. Require visible
// differences confined to exactly the lines on which that flag changed.
function checkPriorities(module, item, player) {
  assert.equal(player.c.frame_width(), 256)
  const pixels = frame(player)
  for (const phase of [1, 3]) {
    const control = load(module, { ...item, rom: prioritySwitch(phase !== 1, phase !== 3) })
    for (const input of item.frames.slice(0, 34)) control.timeline.run(...input)
    const other = frame(control)
    const changed = new Set()
    for (let y = 0; y < 240; y++) {
      const row = (data) => data.subarray(y * 1024, (y + 1) * 1024)
      if (!row(pixels).equals(row(other))) changed.add(y % 4)
    }
    assert.deepEqual([...changed], [phase])
  }
}

for (const file of ['player.wasm', 'player-simd.wasm']) {
  const bytes = [join(root, previous), site].map((dir) => readFileSync(join(dir, file)))
  if (version === 'g18' && file === 'player.wasm') {
    assert.ok(bytes[0].equals(bytes[1]), 'G18 ships the G17 scalar fallback')
    bytes[1] = readFileSync(join(root, 'scalar-trial.wasm'))
  }
  assert.ok(!bytes[0].equals(bytes[1]))
  const modules = bytes.map((data) => new WebAssembly.Module(data))
  assert.ok(!WebAssembly.Module.exports(modules[1]).some((e) => e.name === 'blank_rows'))
  const label = file + ' ' + previous.toUpperCase() + ' rendering and state exchange on '
  for (const item of cases)
    test(label + item.id, () => {
      const [a, b] = modules.map((m) => load(m, item))
      function compare(input) {
        assert.deepEqual(a.timeline.run(...input), b.timeline.run(...input))
        assert.deepEqual(a.timeline.changed(), b.timeline.changed())
        assert.equal(a.c.frame_width(), b.c.frame_width())
        assert.equal(a.c.frame_height(), b.c.frame_height())
        assert.ok(frame(a).equals(frame(b)), 'RGBA mismatch')
      }
      for (const input of item.frames.slice(0, 33)) compare(input)
      const before = item.id === 'palette-dma' && Buffer.from(frame(b))
      if (before) checkDma(item, b.timeline.action('save'))
      compare(item.frames[33])
      if (item.id === 'priority-switch') checkPriorities(modules[0], item, b)
      if (item.id.startsWith('bands-')) {
        // Sample inside each band, away from overscan and border differences.
        const pixels = normalizedPixels(b.c, new Uint32Array(512 * 480))
        const black = (y) => pixels.subarray(512 * y, 512 * (y + 1)).every((v) => v === 0xff000000)
        assert.deepEqual([70, 190, 350, 458].map(black), [false, true, false, true])
      }
      const left = a.timeline.action('save')
      const right = b.timeline.action('save')
      assert.deepEqual(left, right)
      if (before) {
        checkDma(item, right)
        assert.ok(!before.equals(frame(b)), 'Palette DMA must change visible pixels')
      }
      assert.deepEqual(a.timeline.action('rewind'), b.timeline.action('rewind'))
      compare([0, 0])
      a.timeline.action('restore', right)
      b.timeline.action('restore', left)
      assert.ok(frame(a).equals(frame(b)))
      for (const { timeline } of [a, b]) timeline.action('ahead', true)
      for (const input of item.frames.slice(34, 50)) compare(input)
      assert.deepEqual(a.timeline.action('save'), b.timeline.action('save'))
    })
}
