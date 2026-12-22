import assert from 'node:assert/strict'
import test from 'node:test'
import { replay } from '../web/playback.js'
import { digest, frames, recording, route, steering } from './flight-input.js'
import { compare, differences, picture, timeline } from './flight-metrics.js'

test('flight route survives the recording format with a neutral second pad', () => {
  const rom = Buffer.from('generated')
  const pad = route()
  assert.equal(pad.length, frames)
  assert.equal(pad[648], 0)
  assert.equal(pad[649], 8)
  assert.equal(pad[673], 0)
  assert.equal(pad[steering - 2], 0)
  assert.equal(pad[steering - 1], 128)
  const movie = replay(recording(rom, pad), {
    sha256: digest(rom), pal: false, mapper: 5, nativeMouse: true,
  })
  assert.equal(movie.length, frames * 2)
  for (let i = 0; i < frames; ++i) {
    assert.equal(movie[i * 2], pad[i])
    assert.equal(movie[i * 2 + 1], 0)
  }
})

test('compare five RGB bits, excluding replicated green and alpha', () => {
  const image = picture([0xff0000ff, 0xff00ff00, 0xffff0000, 0x00ffffff])
  assert.equal(differences(image, [0xf800, 0x07e0, 0x001f, 0xffff]), 0)
  assert.equal(differences(image, [0xf000, 0x07a0, 0x001e, 0xffff]), 3)
})

test('keep same-frame errors and bound the search for the closest match', () => {
  const t = timeline()
  const probe = compare(new Map([[300, [1, 2]]]), t)
  probe.add(179, [1, 2])
  probe.add(201, [1, 3])
  probe.add(295, [0, 2])
  probe.add(300, [0, 0])
  probe.add(421, [1, 2])
  const [row] = probe.results(t)
  assert.equal(row.same, 2)
  assert.equal(row.best, 1)
  assert.equal(row.offset, -5)
})

test('audio levels weight sample pairs and timing counts blank transitions', () => {
  const t = timeline()
  t.add(false, [])
  t.add(true, [0, 0])
  t.add(true, [-32768, 0, -32768, 0, -32768, 0])
  t.add(false, [])
  t.add(true, [])
  assert.deepEqual(t.summary(), { frames: 5, starts: [2, 5], firstSound: 3, pairs: 4 })
  assert.deepEqual(t.level(3, 1), [-1.2, null])
  assert.deepEqual(t.level(3, 0), [0, null])
})

test('launch comparison collapses repeats and ignores the spare green bit', () => {
  function run(pictures) {
    const t = timeline()
    for (let i = 0; i < 4; ++i) {
      t.add(true, [])
      t.add(false, [])
    }
    for (const pixel of pictures) t.add(true, [], () => Uint16Array.of(pixel))
    t.add(false, [])
    return t
  }
  const a = run([1, 1, 2, 1])
  const b = run([1, 34, 34, 34, 3])
  assert.deepEqual(a.sequence(), { pictures: 3, duration: 4 })
  assert.deepEqual(b.sequence(), { pictures: 3, duration: 5 })
  assert.equal(a.matches(b), 2)
})
