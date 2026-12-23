// G66 retail replay on the real player. All reference material stays in memory.
import assert from 'node:assert/strict'
import { files, session, sameState } from './gsu-session.js'
import { cartridge, frames, route } from './alpha-input.js'
import { concurrent } from './gsu-compat-rom.js'
import { sha } from '../lab/suite.js'

const rom = cartridge(process.argv[2]), pads = route()
const a = session(files[1], rom, undefined, 9)
const b = session(files[0], Buffer.concat([Buffer.alloc(512), rom]), undefined, 9)
const start = 3850, end = 4080
const checkpoints = new Map(), expected = []
assert.equal(a.c.battery_size(), 0)
assert.equal(b.c.battery_buffer(), 0)
let pairs = 0
for (let f = 1; f <= frames; ++f) {
  const pcm = a.t.run(...pads[f - 1])
  pairs += pcm.length / 2
  if (f > 75 && f < 2750 || f > 2762 && f < start) continue
  const state = a.save()
  if ([1, 9, 2750, start].includes(f)) checkpoints.set(f, state)
  expected[f] = [sha(pcm), sha(a.video()), sha(state.bytes)]
}
assert.equal(pairs, Math.floor(frames * 480000 / 601))
const last = a.save()
console.log({ frames, pairs })
function through(p, until, ahead = false) {
  p.t.action('ahead', ahead)
  for (let f = p.t.position + 1; f <= until; ++f) {
    assert.equal(sha(p.t.run(...pads[f - 1])), expected[f][0], 'audio ' + f)
    assert.equal(sha(p.save().bytes), expected[f][2], 'state ' + f)
    if (!ahead || pads[f - 1].every((v,i)=>v===pads[f][i]))
      assert.equal(sha(p.video()), expected[f + Number(ahead)][1], 'video ' + f)
  }
}
for (const [f, state] of checkpoints) {
  b.restore(state)
  sameState(b.save(), state)
  assert.equal(sha(b.video()), expected[f][1])
  through(b, f === start ? end : f + 12, f === start)
}
for (let i = 1; i <= 3; ++i) {
  const f = b.t.action('rewind').position
  assert.equal(f, end - 30 * i)
  assert.equal(sha(b.save().bytes), expected[f][2])
  assert.equal(sha(b.video()), expected[f][1])
}
through(b, end)
assert.equal(a.load(concurrent()), 5)
a.c.run_frame(0, 0)
assert.equal(a.load(rom), 9)
a.restore(b.save())
through(a, frames)
sameState(a.save(), last)
console.log('PASS cross-build restore, prediction, rewind, Super FX swap and zero battery')
