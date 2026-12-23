import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { files, session } from './gsu-session.js'
import { scene } from './srtc-scene.js'
import { probe, wram } from './srtc-rom.js'
import { replay } from './flight-snes9x.js'
import { differences, picture } from './flight-metrics.js'

test('Sharp generated scene and leap-day deadline', async () => {
  const rom = scene()
  const pads = Uint16Array.from({ length: 130 }, (_, i) => +(i >= 20 && i < 40))
  const players = files.map((f) => session(f, rom, probe, 11))
  const digest = createHash('sha256')
  const changes = []
  let prior
  function frame(f, pixels, pcm, trace) {
    const log = trace?.subarray(32, -1040)
    let report = trace?.subarray(-1040, -1024)
    if (pcm) assert.ok(pcm.length && !pcm.some(Boolean))
    for (const p of players) {
      const audio = p.t.run(pads[f - 1], 0)
      assert.ok(audio.length && !audio.some(Boolean))
      const data = wram(p, 0x10000, 16)
      const video = picture(new Uint32Array(p.c.memory.buffer, p.c.framebuffer() + 8192, 256 * 224))
      report ??= data
      pixels ??= video
      if (f > 1)
        assert.deepEqual(
          data,
          report,
          'WRAM ' + f + ' ' + data.toString('hex') + ' ' + report.toString('hex'),
        )
      assert.equal(differences(video, pixels), 0, 'picture ' + f)
      if (p.c.sharp_trace && log) {
        const offset = p.c.sharp_trace()
        const header = Buffer.from(p.c.memory.buffer, offset, 32)
        assert.equal(header.readUInt32LE(4), 0)
        assert.deepEqual(
          Buffer.from(p.c.memory.buffer, offset + 32, header.readUInt32LE()),
          log,
          'trace ' + f,
        )
        header.fill(0)
      }
    }
    const normalized = Uint16Array.from(pixels, (v) => v & 0xffdf)
    if (!prior || differences(prior, normalized)) changes.push(f)
    prior = normalized
    digest.update(normalized)
    if (f > 1) digest.update(report)
  }
  if (process.env.SRTC_REFERENCE) await replay(rom, pads, frame, 'sharp')
  else for (let f = 1; f <= pads.length; f++) frame(f)
  assert.deepEqual(changes, [1, 2, 21, 41, 62, 122])
  assert.equal(
    digest.digest('hex'),
    'd63ccc4328a8f2f34fa3c215dd8c7c6fa0847e673e26a027ff004ae0de029b0c',
  )
})
