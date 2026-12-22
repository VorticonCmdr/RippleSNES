import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { crc32 } from 'node:zlib'
import { discover } from '../lab/discovery.js'
import { normalizedPixels } from '../lab/pixels.js'
import { sha } from '../lab/suite.js'
import { matchProfile, screenPoint } from '../web/pointing.js'
import { playback } from '../web/playback.js'
import { localFiles, mice } from './revision-files.js'
import { catalog, load, site } from './pointing-fixture.js'

// Build the P1/P2 input locally. The PAL title accepts a selection earlier.
function pads(f, pal, dual) {
  const pulse = (first, length) => f >= first && f < first + length
  if (pulse(321, 180)) return [8, 0]
  if (dual) {
    if (pulse(pal ? 535 : 665, 4)) return [32, 0]
    if (pulse(561, 4) || (!pal && pulse(675, 4))) return [8, 0]
    if (pulse(839, 6)) return [8, 8]
    if (pulse(1445, 28)) return [0xa0, 0x60]
    if (pulse(1473, 13)) return [32, 32]
    if (pulse(1496, 5) || pulse(1507, 5)) return [256, 256]
  } else {
    if (pulse(561, 4) || pulse(665, 5) || pulse(880, 5) || pulse(1075, 6)) return [8, 0]
    if (pulse(1351, 6)) return [2, 0]
  }
  return [0, 0]
}

function pixels(c) {
  const rgb = normalizedPixels(c, new Uint32Array(512 * 480))
  const bytes = Buffer.alloc(rgb.byteLength)
  rgb.forEach((v, i) => bytes.writeUInt32BE(v & 0xffffff, i * 4))
  return crc32(bytes).toString(16)
}

function checkRelease(rom, record, file) {
  const c = load(rom, file)
  const pal = !!c.is_pal(),
    frame = pal ? 1440 : 1550
  const inputs = Array.from({ length: frame }, (_, i) =>
    pads(i + 1, pal, false)
      .map((n) => n.toString(16).padStart(3, '0'))
      .join(' '),
  ).join('\n')
  // Independently find the fields, then reproduce all four pad movements.
  const scan = discover({
    module: new WebAssembly.Module(readFileSync(join(site, file))),
    rom,
    movie: JSON.stringify([{ sha256: sha(rom), pal, mapper: 1, inputs }]),
    profile: record,
  })
  assert.deepEqual(scan.candidate.display, record.display)
  assert.equal(scan.evidence.profileMovementChecked, true)
  const profile = matchProfile(catalog, scan.candidate.sha256)
  const t = playback(c, false, profile)
  const word = (i) => new DataView(c.memory.buffer, c.wram()).getUint16(i, true)
  const position = () => [word(112) / 256, word(114) / 256]
  const point = (x, y, click = false) =>
    t.point(
      screenPoint(
        { clientX: x, clientY: y },
        { left: 0, top: 0, width: 512, height: 480 },
        profile.display,
        click,
      ),
    )
  for (let f = 1; f <= frame; f++) t.run(...pads(f, pal, false))
  assert.equal(word(80), 0xb6c6)
  assert.deepEqual(position(), [124, 80])
  const saved = t.action('save')
  for (const [x, y, expected] of [
    [0, 0, [0, 0]],
    [512, 480, [246, 214]],
    [430, 346, [210, 160]],
  ]) {
    t.action('restore', saved)
    point(x, y)
    t.run(0, 0)
    assert.deepEqual(position(), expected)
  }
  t.action('restore', saved)
  const click = pal ? 1571 : 1614
  for (let f = frame + 1; f <= 4118; f++) {
    if (f === click - 60) point(430, 346)
    if (f === click - 50 || f === click) point(258, 186, f === click)
    t.run(0, 0)
    if (f === click - 60) assert.deepEqual(position(), [210, 160])
    if (f === click - 50) assert.deepEqual(position(), [124, 80])
    if (f === click - 1) assert.equal(word(156) & 255, 10)
    if (f === click + 60) assert.equal(word(156) & 255, 9)
  }
  assert.equal(pixels(c), record.name.includes('Japan') ? '4a00a41e' : '427061b4')
  // The result screen may retain a stale single-player guard. Compare
  // with a control restored from this exact state, including the exit.
  const control = load(rom, file),
    original = playback(control)
  original.action('restore', t.action('save'))
  for (let i = 0; i < 120; i++) {
    const start = i >= 48 && i < 54 ? 8 : 0
    point(430, 346, true)
    t.run(start, 0)
    original.run(start, 0)
  }
  const compare = () =>
    assert.equal(sha(t.action('save').bytes), sha(original.action('save').bytes))
  compare()
  t.action('restart')
  original.action('restart')
  let dual = 0
  for (let f = 1; f <= 2071; f++) {
    const input = pads(f, pal, true)
    point(430, 346, true)
    t.run(...input)
    original.run(...input)
    if (word(80) === 0xb636) dual++
    if ([520, 800, 1400, 2071].includes(f)) compare()
  }
  assert.ok(dual > 800, 'Did not reach split-screen play')
}

const releases = catalog.profiles.filter((p) => p.name.startsWith('Lemmings ('))
test('each Lemmings release has its own verified digest and single-player guard', () => {
  assert.equal(releases.length, 6)
  for (const record of releases) {
    const p = matchProfile(catalog, record.sha256)
    assert.deepEqual(p.trigger, [0xb6c6, 0, 0x50, 0xb6c6])
    assert.equal(p.button, 'A')
    assert.equal(p.clickFrames, 4)
  }
})

test('the bundled port hints contain only the reviewed digests and no direct writes', () => {
  const html = readFileSync(join(site, 'index.html'), 'utf8')
  const map = JSON.parse(
    html.match(/id="mousePorts" type="application\/json">(.*?)<\/script>/)[1],
  )
  assert.deepEqual(map, Object.fromEntries(mice.map((p) => [p.sha256, p.port])))
  for (const entry of mice) assert.equal(matchProfile(catalog, entry.sha256), null)
})

const folder = process.env.RIPPLE_PROFILE_ROMS
if (folder) {
  const files = localFiles(folder)
  for (const record of releases) {
    const path = files.get(record.sha256)
    assert.ok(path, 'Missing local ROM for ' + record.name)
    for (const file of ['player.wasm', 'player-simd.wasm']) {
      test(
        record.name + ' ' + file + ' discovery, bounds, dig, results, menus and split screen',
        () => checkRelease(readFileSync(path), record, file),
      )
    }
  }
}
