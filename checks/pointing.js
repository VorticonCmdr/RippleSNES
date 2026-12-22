import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { crc32 } from 'node:zlib'
import { normalizedPixels } from '../lab/pixels.js'
import { sha } from '../lab/suite.js'
import { bindings, gestures } from '../web/gestures.js'
import { matchProfile, mousePoint } from '../web/pointing.js'
import { playback } from '../web/playback.js'
import { cartridge } from './cartridge.js'
import { catalog, fixture, load, site } from './pointing-fixture.js'

const profile = (p = fixture) => matchProfile({ version: 1, profiles: [p] }, p.sha256)
const state = (c) => {
  const size = c.save_state()
  return sha(new Uint8Array(c.memory.buffer, c.rom_buffer(), size))
}
const ram = (c) => new DataView(c.memory.buffer, c.wram(), 0x20000)
const point = { x: 240, y: 318, click: true }

test('catalog is bundled exactly, versioned and unambiguous', () => {
  const html = readFileSync(site + '/index.html', 'utf8')
  assert.deepEqual(
    JSON.parse(html.match(/id="pointing" type="application\/json">(.*?)<\/script>/)[1]),
    catalog,
  )
  for (const entry of catalog.profiles) assert.ok(matchProfile(catalog, entry.sha256))
  assert.equal(matchProfile(catalog, fixture.sha256), null)
  assert.throws(() => matchProfile({ version: 2, profiles: [] }, fixture.sha256))
  assert.throws(() =>
    matchProfile({ version: 1, profiles: [fixture, fixture] }, fixture.sha256),
  )
  for (const edit of [
    { clickFrames: 0 },
    { clickFrames: 13 },
    { button: 'R2' },
    { script: 'test' },
    { x: { ...fixture.x, type: 'float' } },
    { x: { ...fixture.x, address: '0021' } },
    { y: { ...fixture.y, address: '1FFFF' } },
    { y: { ...fixture.y, address: '003F' } },
    { guard: { address: '20000', equals: '0000' } },
    { trigger: { pc: '00:XYZ0', directPage: 0 } },
    { x: { ...fixture.x, max: { address: '0040', subtract: 2 } } },
    { display: { ...fixture.display, scaleX: 0 } },
  ])
    assert.throws(() => profile({ ...fixture, ...edit }))
})

test('CSS scaling, bounds, primary mouse only', () => {
  const d = catalog.profiles[0].display
  const rect = { left: 15, top: 25, width: 1024, height: 720 }
  const event = {
    pointerType: 'mouse',
    isPrimary: true,
    type: 'pointerdown',
    button: 0,
    clientX: 875,
    clientY: 544,
  }
  assert.deepEqual(mousePoint(event, rect, d), { x: 210, y: 160, click: true })
  for (const change of [
    { pointerType: 'touch' },
    { button: 2 },
    { clientX: 5 },
    { isPrimary: false },
  ])
    assert.equal(mousePoint({ ...event, ...change }, rect, d), undefined)
  assert.deepEqual(
    mousePoint({ ...event, type: 'pointermove', clientX: 15, clientY: 25 }, rect, d),
    { x: 0, y: 0, click: false },
  )
})

for (const file of ['player.wasm', 'player-simd.wasm']) {
  test(file + ' exact opcode entry, both WRAM banks, clamping, pulse and cancellation', () => {
    const c = load(cartridge(), file),
      t = playback(c, false, profile())
    t.run(0, 0)
    t.point(point)
    t.point({ x: 1, y: 2, click: false })
    for (let i = 0; i < 5; i++) {
      t.run(0, 1)
      assert.equal(ram(c).getUint8(0), +(i < 4))
      assert.equal(ram(c).getUint8(1), 1)
      assert.equal(ram(c).getUint8(64), 225)
      assert.equal(ram(c).getUint16(0x1fffe, true), 318)
    }
    t.point(point)
    t.point(null)
    t.run(0, 0)
    assert.equal(ram(c).getUint8(0), 0)
    const saved = t.action('save')
    t.point({ x: 20, y: 10, click: true })
    t.run(0, 0)
    t.action('restore', saved)
    t.run(0, 0)
    assert.equal(ram(c).getUint8(0), 0)
    assert.equal(ram(c).getUint8(64), 225)
    t.action('restart')
    t.run(0, 0)
    t.run(0, 0)
    t.point(point)
    t.action('rewind')
    t.run(0, 0)
    assert.equal(ram(c).getUint8(64), 0)
    t.action('ahead', true)
    t.point(point)
    t.run(0, 0)
    assert.equal(ram(c).getUint8(64), 225)
  })

  test(
    file + ' misses, invalid dynamic bound, playback and recording leave no side effects',
    () => {
      const control = load(cartridge(), file)
      control.run_frame(0, 0)
      control.run_frame(0, 0)
      const expected = state(control)
      for (const edit of [
        { trigger: { ...fixture.trigger, pc: '80:8019' } },
        { trigger: { ...fixture.trigger, directPage: 1 } },
        { guard: { ...fixture.guard, equals: '0001' } },
        { y: { ...fixture.y, max: { address: '0024', subtract: 2 } } },
        'record',
        'movie',
      ]) {
        const c = load(cartridge(), file)
        const t = playback(
          c,
          edit === 'record',
          profile(typeof edit === 'string' ? fixture : { ...fixture, ...edit }),
        )
        if (edit === 'movie') t.action('movie', new Uint16Array(4))
        t.run(0, 0)
        t.point(point)
        t.run(0, 0)
        assert.equal(state(c), expected, JSON.stringify(edit))
      }
    },
  )
}

// On G21, drive the same winning sequence through CSS-scaled touch
// events. A drag returns to the start, then a separate tap assigns A.
function levelInput(t, profile) {
  if (!readFileSync(site + '/index.html', 'utf8').includes('data-gestures')) {
    return (f) => {
      if (f === 1551) t.point({ x: 210, y: 160 })
      if (f === 1560 || f === 1614) t.point({ x: 124, y: 80, click: f === 1614 })
    }
  }
  const screen = new EventTarget()
  screen.setPointerCapture = () => {}
  screen.getBoundingClientRect = () => ({ left: 10, top: 15, width: 384, height: 288 })
  const config = { display: profile.display, mapping: bindings(profile.button) }
  gestures(screen, () => config, t.point)
  function finger(type, x = 258, y = 186) {
    screen.dispatchEvent(
      Object.assign(new Event(type), {
        pointerId: 17,
        pointerType: 'touch',
        button: 0,
        clientX: 10 + x * 0.75,
        clientY: 15 + y * 0.6,
      }),
    )
  }
  return (f) => {
    if (f === 1551) {
      finger('pointerdown')
      finger('pointermove', 430, 346)
    }
    if (f === 1560) {
      finger('pointermove')
      finger('pointerup')
    }
    if (f === 1614) {
      finger('pointerdown')
      finger('pointerup')
    }
  }
}

const manifest = process.env.RIPPLE_POINTING_MANIFEST
if (manifest) {
  const recordings = JSON.parse(readFileSync(manifest))
  function inputs(id) {
    const row = recordings.find((r) => r.id === id)
    const rom = readFileSync(row.rom)
    const profile = matchProfile(catalog, sha(rom.subarray(rom.length % 32768)))
    assert.ok(profile)
    const pads = readFileSync(row.pads, 'utf8')
      .trim()
      .split('\n')
      .map((l) => l.split(' ').map((m) => parseInt(m, 16)))
    return { rom, profile, pads }
  }
  for (const file of ['player.wasm', 'player-simd.wasm']) {
    test(
      file + ' Lemmings USA 1.1 one-frame pointing, limits, four-frame A and Level 1 win',
      () => {
        const { rom, profile, pads } = inputs('level1-win')
        const c = load(rom, file),
          t = playback(c, false, profile)
        const position = () => [
          ram(c).getUint16(112, true) / 256,
          ram(c).getUint16(114, true) / 256,
        ]
        for (let i = 0; i < 1550; i++) t.run(...pads[i])
        const saved = t.action('save')
        t.point({ x: 500, y: 500 })
        t.run(0, 0)
        assert.deepEqual(position(), [ram(c).getUint8(56) - 2, 214])
        t.action('restore', saved)
        const input = levelInput(t, profile)
        for (let f = 1551; f <= 4118; f++) {
          input(f)
          t.run(0, 0)
          if (f === 1551) assert.deepEqual(position(), [210, 160])
          if (f === 1560) assert.deepEqual(position(), [124, 80])
        }
        const pixels = normalizedPixels(c, new Uint32Array(512 * 480))
        const bytes = Buffer.alloc(pixels.byteLength)
        pixels.forEach((v, i) => bytes.writeUInt32BE(v & 0xffffff, i * 4))
        assert.equal(crc32(bytes).toString(16), '427061b4')
      },
    )
  }
  test('Lemmings menus and multiplayer ignore every mouse event', () => {
    const { rom, profile, pads } = inputs('two-player')
    const a = load(rom),
      b = load(rom)
    const t = playback(b, false, profile)
    let dual = 0
    for (const pad of pads) {
      a.run_frame(...pad)
      t.point(point)
      t.run(...pad)
      if (ram(b).getUint16(80, true) === 0xb636) dual++
    }
    assert.ok(dual > 0)
    assert.equal(state(a), state(b))
  })
}
