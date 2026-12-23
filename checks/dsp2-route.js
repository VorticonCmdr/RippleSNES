import assert from 'node:assert/strict'
import test from 'node:test'
import { files, session } from './gsu-session.js'
import { scene } from './dsp2-scene.js'
import { probe, wram } from './dsp2-rom.js'
import { replay } from './flight-snes9x.js'
import { picture, differences } from './flight-metrics.js'

test('DSP-2 tile to VRAM and controller edges', async () => {
  const rom = scene()
  const players = files.map((f) => session(f, rom, probe, 12))
  const pads = Uint16Array.from({ length: 60 }, (_, i) => +(i >= 20 && i < 40))
  const changes = []
  let previous
  function frame(f, pixels, pcm, trace) {
    if (pcm) assert.ok(pcm.length && !pcm.some(Boolean))
    for (const p of players) {
      const { c } = p
      const audio = p.t.run(pads[f - 1], 0)
      assert.ok(audio.length && !audio.some(Boolean))
      const video = picture(new Uint32Array(c.memory.buffer, c.framebuffer() + 8192, 256 * 224))
      pixels ??= video
      assert.equal(differences(video, pixels), 0, 'picture ' + f)
      const mem = wram(p, 0x10000, 33)
      if (f > 1) {
        assert.equal(mem[32], pads[f - 1])
        assert.equal(new Set(video).size, 2)
        assert.deepEqual([...mem.subarray(0, 4)], [170, 85, 85, 170])
        if (trace) assert.deepEqual(mem, trace.subarray(-1040, -1007))
      }
      if (c.dungeon_trace && trace) {
        const pos = c.dungeon_trace()
        const header = Buffer.from(c.memory.buffer, pos, 32)
        assert.equal(header.readUInt32LE(4), 0)
        assert.deepEqual(
          Buffer.from(c.memory.buffer, pos + 32, header.readUInt32LE()),
          trace.subarray(32, -1040),
        )
        header.fill(0)
      }
    }
    if (!previous || differences(previous, pixels)) changes.push(f)
    previous = pixels.slice()
  }
  if (process.env.DSP2_REFERENCE) await replay(rom, pads, frame, 'dungeon')
  else for (let f = 1; f <= pads.length; f++) frame(f)
  assert.deepEqual(changes, [1, 2, 21, 41])
})
