import { session } from './gsu-session.js'
import { cartridge, route } from './gear-input.js'
import { spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
const rom = cartridge(process.argv[2])
for (const dual of [false, true]) {
  const { c } = session('player-simd.wasm', rom, 'build/g112/probe', 15)
  const frames = []
  for (const pad of route(dual)) {
    c.run_frame(...pad)
    const log = Buffer.from(c.memory.buffer, c.dsp4_trace(), 262176)
    assert.equal(log.readUInt32LE(4), 0)
    frames.push(Buffer.from(log.subarray(32, 32 + log.readUInt32LE())))
    log.writeUInt32LE(0)
  }
  const r = spawnSync('build/g107/dsp4-reference', ['--traffic'], { input: Buffer.concat(frames) })
  console.log(dual ? 'split' : 'full', String(r.stdout))
  if (r.status !== 0) process.exitCode = 1
}
