// Optional private flight. Only frame numbers and counts leave memory.
import assert from 'node:assert/strict'
import { cartridge, digest, frames, route } from './flight-input.js'
import { device, files, sameState, session } from './gsu-session.js'
import { cartridge as ordinary } from './cartridge.js'
import { boardRom } from './gsu-rom.js'

const rom = cartridge(process.argv[2])
const pad = route()
const live = session(files[1], rom)
const samples = new Map(), expected = [], saves = new Map()
const start = 5600
let loud = 0, pairs = 0
for (let frame = 1; frame <= frames; ++frame) {
  const pcm = live.t.run(pad[frame - 1], 0)
  pairs += pcm.length / 2
  if (frame < start) continue
  if (pcm.some((x) => Math.abs(x) > 100)) loud++
  const state = live.save()
  const pending = device(state)
  // Sample actual frame boundaries, including transfers spanning VBlank.
  if (pending.active && frame < frames - 30) {
    for (const [kind, value] of Object.entries(pending))
      if (value && !samples.has(kind)) samples.set(kind, state)
  }
  if (frame === start || frame === 6000 || frame === frames) saves.set(frame, state)
  expected[frame] = { video: digest(live.video()), pcm: digest(pcm), state: digest(state.bytes) }
}
assert.equal(pairs, Math.floor(frames * 480000 / 601))
assert.ok(loud > 600)
for (const kind of ['cpu', 'row', 'ram', 'rom', 'pixel'])
  assert.ok(samples.has(kind), 'missing pending ' + kind)
assert.equal(live.c.battery_size(), 0)

function replayRange(player, end, ahead = false) {
  player.t.action('ahead', ahead)
  for (let frame = player.t.position + 1; frame <= end; ++frame) {
    const pcm = player.t.run(pad[frame - 1], 0)
    assert.equal(digest(pcm), expected[frame].pcm, 'PCM ' + frame)
    assert.equal(digest(player.save().bytes), expected[frame].state, 'state ' + frame)
    // Prediction holds this frame's buttons for its extra display frame.
    if (!ahead || pad[frame - 1] === pad[frame])
      assert.equal(digest(player.video()), expected[frame + Number(ahead)].video, 'video ' + frame)
  }
}

const other = session(files[0], rom)
for (const state of new Set(samples.values())) {
  other.restore(state)
  sameState(other.save(), state)
  assert.equal(digest(other.video()), expected[state.position].video)
  replayRange(other, state.position + 30)
}
other.restore(saves.get(start))
replayRange(other, 6000, true)
sameState(other.save(), saves.get(6000))
for (let i = 1; i <= 3; ++i) {
  const frame = other.t.action('rewind').position
  assert.equal(frame, 6000 - 30 * i)
  assert.equal(digest(other.save().bytes), expected[frame].state)
  assert.equal(digest(other.video()), expected[frame].video)
}
replayRange(other, 6000)
const resume = other.save()
// Accept a state made by the scalar player after a real cartridge swap.
const last = live.save()
assert.equal(live.load(boardRom(11)), 0)
sameState(live.save(), last)
assert.equal(live.load(ordinary()), 1)
assert.ok(live.c.run_frame(1, 0))
assert.equal(live.load(rom), 5)
live.restore(resume)
replayRange(live, frames)
sameState(live.save(), last)
console.log('PASS Star Fox USA 1.2', {
  frames, pairs, loud, pending: Object.fromEntries([...samples].map(([k, v]) => [k, v.position])),
  predicted: 6000 - start, rewound: 90, resumed: frames - 6000,
})
