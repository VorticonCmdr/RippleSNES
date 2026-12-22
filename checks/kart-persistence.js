// The G40 route on the uninstrumented player. No ROM-derived files.
import assert from 'node:assert/strict'
import { cartridge, frames, route, run } from './kart-input.js'
import { files, session, sameState } from './gsu-session.js'
import { concurrent } from './gsu-compat-rom.js'
import { sha } from '../lab/suite.js'

const rom = cartridge(process.argv[2])
for (const players of [1, 2]) {
  const pads = route(players)
  const a = session(files[1], rom, undefined, 6)
  const b = session(files[0], Buffer.concat([Buffer.alloc(512), rom]), undefined, 6)
  const samples = new Map(), expected = []
  const start = 2010, stop = 2220
  assert.equal(a.c.battery_size(), 2048)
  const battery = (p) => new Uint8Array(p.c.memory.buffer, p.c.battery_buffer(), 2048)
  let pairs = 0
  for (let f = 1; f <= frames; ++f) {
    const pcm = run(a, pads, f)
    pairs += pcm.length / 2
    if (f > 140 && f < start) continue
    const state = a.save()
    const bytes = Buffer.from(state.bytes.buffer, state.bytes.byteOffset, state.bytes.length)
    const end = bytes.readUInt32LE(8)
    const stage = state.bytes[end - 3]
    assert.ok(stage < 8)
    if (f <= 128 && stage && !samples.has(stage)) samples.set(stage, state)
    if (f === start) samples.set('race', state)
    expected[f] = [sha(pcm), sha(a.video()), sha(state.bytes)]
  }
  assert.equal(pairs, Math.floor(frames * 480000 / 601))
  for (const stage of [4, 5, 6]) assert.ok(samples.has(stage), 'missing DSP stage ' + stage)
  const last = a.save()
  const ram = battery(a).slice()
  console.log('Nonzero battery bytes at race start', ram.filter(Boolean).length)
  b.t.action('battery', ram)
  assert.deepEqual(battery(b), ram)
  function through(p, until, ahead = false) {
    p.t.action('ahead', ahead)
    for (let f = p.t.position + 1; f <= until; ++f) {
      assert.equal(sha(run(p, pads, f)), expected[f][0], 'audio ' + f)
      assert.equal(sha(p.save().bytes), expected[f][2], 'state ' + f)
      const i = 2 * f
      if (!ahead || (pads[i - 2] === pads[i] && pads[i - 1] === pads[i + 1]))
        assert.equal(sha(p.video()), expected[f + Number(ahead)][1], 'video ' + f)
    }
  }
  for (const [phase, state] of samples) {
    if (phase === 'race') continue
    b.restore(state)
    sameState(b.save(), state)
    assert.equal(sha(b.video()), expected[state.position][1])
    through(b, state.position + 12)
  }
  b.restore(samples.get('race'))
  through(b, stop, true)
  for (let n = 1; n <= 3; ++n) {
    const f = b.t.action('rewind').position
    assert.equal(f, stop - 30 * n)
    assert.equal(sha(b.save().bytes), expected[f][2])
    assert.equal(sha(b.video()), expected[f][1])
  }
  through(b, stop)
  assert.equal(a.load(concurrent()), 5)
  a.c.run_frame(0, 0)
  assert.equal(a.load(rom), 6)
  a.restore(b.save())
  through(a, frames)
  sameState(a.save(), last)
  assert.deepEqual(battery(a), ram)
  console.log('PASS', players + 'P', frames, 'frames, prediction, rewind, battery, swap and partial restores',
    [...samples].map(([stage, s]) => [stage, s.position]))
}
