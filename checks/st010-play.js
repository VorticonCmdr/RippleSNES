import test from 'node:test'
import assert from 'node:assert/strict'
import { files, session, sameState } from './gsu-session.js'
import { race, racePad } from './st010-scene.js'
import { probe, stage, battery, wram } from './st010-rom.js'
import { replay } from './flight-snes9x.js'
import { picture, differences } from './flight-metrics.js'

for (const pal of [false, true])
  test('generated ST010 race PAL=' + pal, async () => {
    const rom = race(pal),
      pads = Uint16Array.from({ length: 180 }, (_, i) => racePad(i))
    const players = files.map((file) => session(file, rom, probe, 14))
    const [a, b] = players
    const stats = { pal, requests: 0, ripplePairs: 0, referencePairs: 0 }
    let firstAudio, firstShadow, firstLead
    function step(i, pix, audio, t) {
      const mask = pads[i - 1]
      const pcm = a.t.run(mask, 0)
      assert.deepEqual(pcm, b.t.run(mask, 0))
      assert.ok(a.video().equals(b.video()))
      const work = wram(a, 0, 131072)
      assert.ok(work.equals(wram(b, 0, 131072)))
      assert.ok(battery(a).equals(battery(b)))
      if (i >= 3) {
        assert.equal(work[0], mask)
        assert.equal(work[4], battery(a)[202])
        assert.ok(work[7] >= work[8])
        if (work[5] === 1) firstLead ??= i
      }
      const commands = i < 3 ? Buffer.alloc(0) : Buffer.from([5, 128, 2, 128, 7, 128])
      stats.requests += commands.length / 2
      for (const p of players) {
        if (stage !== 103) {
          assert.equal(p.c.st010_trace, undefined)
          continue
        }
        const log = Buffer.from(p.c.memory.buffer, p.c.st010_trace(), 32 + commands.length)
        assert.equal(log.readUInt32LE(4), 0)
        assert.equal(log.readUInt32LE(), commands.length)
        assert.deepEqual(log.subarray(32), commands)
        log.writeUInt32LE(0)
      }
      stats.ripplePairs += pcm.length / 2
      if (!t) return
    assert.equal(t.readUInt32LE(28), 1)
      assert.deepEqual(t.subarray(32, -135168), commands)
      const ram = t.subarray(-135168, -131072)
      if (ram[32] !== battery(a)[32]) firstShadow ??= i
      // Compare the shared data store separately from the command shadow.
      ram[32] = battery(a)[32]
      assert.ok(ram.equals(battery(a)), 'ST010 data frame ' + i)
      assert.ok(t.subarray(-131072).equals(work), 'WRAM frame ' + i)
      const rgba = new Uint32Array(a.c.memory.buffer, a.c.framebuffer() + 8192, 256 * 224)
      assert.equal(differences(picture(rgba), pix), 0, 'picture frame ' + i)
      stats.referencePairs += audio.length / 2
      assert.notEqual(pcm.length, audio.length)
      if (!firstAudio) {
        const index = pcm.findIndex((v, j) => v !== audio[j])
        if (index !== -1) firstAudio = { frame: i, index }
      }
    }
    if (process.env.ST010_REFERENCE) {
      await replay(rom, pads, step, 'st010')
      assert.equal(firstShadow, 3)
      assert.equal(firstAudio.frame, 1)
    } else for (let i = 1; i <= pads.length; i++) step(i)
    assert.equal(firstLead, 98)
    sameState(a.save(), b.save())
    console.log(JSON.stringify({ ...stats, firstAudio, firstShadow, firstLead }))
  })
