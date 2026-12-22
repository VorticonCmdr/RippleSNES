// G51 retail replay on the real player. All reference material stays in memory.
import assert from 'node:assert/strict'
import { files, session, sameState } from './gsu-session.js'
import { cartridge, frames, route } from './kirby-input.js'
import { offsets } from './sa1-program.js'
import { concurrent } from './gsu-compat-rom.js'
import { sha } from '../lab/suite.js'

const rom = cartridge(process.argv[2]), pads = route()
const a = session(files[1], rom, undefined, 7)
const b = session(files[0], Buffer.concat([Buffer.alloc(512), rom]), undefined, 7)
const start = 1410, end = 1620
const checkpoints = new Map(), expected = []
const battery = p => new Uint8Array(p.c.memory.buffer, p.c.battery_buffer(), p.c.battery_size())
assert.equal(a.c.battery_size(), 8192)
let pairs = 0, partial = 0
for (let f = 1; f <= frames; ++f) {
  const pcm = a.t.run(pads[f - 1], 0)
  pairs += pcm.length / 2
  if (f > 120 && f < 750 || f > 762 && f < start) continue
  const state = a.save(), bytes = Buffer.from(state.bytes)
  if (bytes[offsets(bytes).timing + 29]) ++partial
  if ([1, 107, 750, start].includes(f)) checkpoints.set(f, state)
  expected[f] = [sha(pcm), sha(a.video()), sha(state.bytes)]
}
assert.ok(partial)
assert.equal(pairs, Math.floor(frames * 480000 / 601))
const last = a.save(), ram = battery(a).slice()
console.log({ frames, pairs, partial, nonzeroBattery: ram.filter(Boolean).length })
b.t.action('battery', ram)
assert.deepEqual(battery(b), ram)
function through(p, until, ahead = false) {
  p.t.action('ahead', ahead)
  for (let f = p.t.position + 1; f <= until; ++f) {
    assert.equal(sha(p.t.run(pads[f - 1], 0)), expected[f][0], 'audio ' + f)
    assert.equal(sha(p.save().bytes), expected[f][2], 'state ' + f)
    if (!ahead || pads[f - 1] === pads[f])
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
assert.equal(a.load(rom), 7)
a.restore(b.save())
through(a, frames)
sameState(a.save(), last)
assert.deepEqual(battery(a), ram)
console.log('PASS cross-build restore, prediction, rewind, Super FX swap and battery')
