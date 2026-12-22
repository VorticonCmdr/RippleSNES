import test from 'node:test'
import assert from 'node:assert/strict'
import { cartridge } from './cartridge.js'
import { boardRom, instructionProgram } from './gsu-rom.js'
import { concurrent } from './gsu-compat-rom.js'
import { device, files, sameState, session } from './gsu-session.js'
import { playback } from '../web/playback.js'
import { sha } from '../lab/suite.js'

function input(frame) {
  return [frame & 1, (frame >> 1) & 1]
}

for (const pal of [false, true]) {
  const region = pal ? 'PAL' : 'NTSC'
  const interval = pal ? 25 : 30
  for (const exponent of [9, 10]) {
    test(region + ' ' + (1 << exponent) + ' KiB GSU, echo, input, pending pixel restore and rewind', () => {
      const rom = concurrent(pal, exponent)
      const a = session(files[0], rom)
      const b = session(files[1], Buffer.concat([Buffer.alloc(512), rom]))
      assert.equal(a.c.is_pal(), +pal)
      assert.equal(b.c.is_pal(), +pal)
      assert.equal(a.c.battery_size(), 0)
      const frames = []
      let pairs = 0, stopped = 0
      for (let frame = 1; frame <= 65; ++frame) {
        const pcm = a.t.run(...input(frame))
        pairs += pcm.length / 2
        assert.equal(pairs, Math.floor(frame * 480000 / (pal ? 500 : 601)))
        // Allow the first frame for SPC upload and the echo delay.
        if (frame > 1) assert.ok(pcm.some((v, i) => i % 2 && v && pcm[i - 1] && v !== pcm[i - 1]))
        assert.deepEqual([...new Uint8Array(a.c.memory.buffer, a.c.wram(), 2)], input(frame))
        const state = a.save()
        const g = device(state)
        if (!stopped && !g.active) stopped = frame
        frames[frame] = { pcm: sha(pcm), video: sha(a.video()), state: sha(state.bytes) }
        if (frame === 2) {
          assert.ok(g.active && g.pixel)
          b.restore(state)
          sameState(state, b.save())
          assert.ok(a.video().equals(b.video()))
          b.t.action('ahead', true)
        }
        if (frame > 2) {
          const sound = b.t.run(...input(frame))
          assert.equal(sha(sound), frames[frame].pcm)
          sameState(state, b.save())
          // The controller probe displays black if either B button is down.
          // Run a real extra frame with held inputs to verify the prediction.
          if (frame <= 5 || frame === interval) {
            a.t.run(...input(frame))
            assert.ok(a.video().equals(b.video()))
            a.restore(state)
          }
        }
      }
      assert.equal(stopped, pal ? 26 : 30)
      b.t.action('ahead', false)
      b.t.action('rewind')
      assert.equal(b.t.action('rewind').position, interval)
      assert.equal(sha(b.save().bytes), frames[interval].state)
      assert.equal(sha(b.video()), frames[interval].video)
      for (let frame = interval + 1; frame <= 65; ++frame) {
        assert.equal(sha(b.t.run(...input(frame))), frames[frame].pcm)
        assert.equal(sha(b.video()), frames[frame].video)
        assert.equal(sha(b.save().bytes), frames[frame].state)
      }
    })
  }

  test(region + ' reject incompatible states and swaps without changing the live console', () => {
    const rom = concurrent(pal)
    const a = session(files[+pal], rom)
    const other = session(files[+!pal], concurrent(!pal))
    a.t.run(1, 0)
    other.t.run(0, 1)
    const before = a.save()
    assert.ok(device(before).pixel)
    const rejected = (state) => {
      assert.throws(() => a.restore(state), /Incompatible|Invalid state/)
      assert.equal(a.c.is_pal(), +pal)
      sameState(a.save(), before)
    }
    rejected(other.save())
    for (const offset of [12, 21, 25, 29]) {
      // Mapper, board, device version and serialized region.
      const bad = a.save()
      bad.bytes[offset] ^= 1
      rejected(bad)
    }
    rejected({ ...before, bytes: before.bytes.slice(0, -1) })
    for (const invalid of [boardRom(11), rom.subarray(0, 0xf8000)]) {
      assert.equal(a.load(invalid), 0)
      sameState(a.save(), before)
    }
    const next = new Uint8Array(a.t.run(0, 1).slice().buffer)
    const after = a.save()
    const battery = cartridge()
    battery.set([2, 5, 3], 0x7fd6)
    assert.equal(a.load(battery), 1)
    assert.equal(a.c.battery_size(), 8192)
    const plain = playback(a.c)
    assert.throws(() => plain.action('restore', before), /Invalid state|Incompatible/)
    assert.ok(a.c.run_frame(1, 0))
    assert.equal(a.load(rom), 5)
    assert.equal(a.c.battery_size(), 0)
    const fresh = playback(a.c)
    fresh.action('restore', before)
    assert.equal(sha(fresh.run(0, 1)), sha(next))
    sameState(fresh.action('save'), after)
  })
}

test('reject malformed MARIO and ambiguous or incomplete expansion headers', () => {
  for (const file of files) {
    const a = session(file, instructionProgram())
    a.t.run(0, 0)
    const before = a.save()
    assert.ok(device(before).active)
    for (const [offset, value] of [
      [0x15, 0x30], [0x16, 0x14], [0x16, 0x15], [0x16, 0x1a],
      [0x17, 9], [0x18, 5], [0x1d, 0], [0x3d, 0],
    ]) {
      const bytes = boardRom()
      bytes[0x7fc0 + offset] = value
      assert.equal(a.load(bytes), 0)
    }
    const duplicate = boardRom()
    cartridge(2).copy(duplicate, 0x8000, 0x8000)
    assert.equal(a.load(duplicate), 0)
    const hi = cartridge(2, false, 0, 0x100000)
    hi.set([0x20, 0x13, 10, 0], 0xffd5)
    assert.equal(a.load(hi), 0)
    sameState(before, a.save())
  }
})
