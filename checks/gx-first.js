import { cartridge } from './gx-input.js'
import { files, session } from './gsu-session.js'
import { boardName } from '../web/loader.js'
import { cartridge as plain } from './cartridge.js'
import assert from 'node:assert/strict'
const rom = cartridge(process.argv[2])
for (const f of files) {
  const old = session(f, plain(), 'build/g115/g114', 1)
  assert.equal(old.load(rom), 0)
  assert.equal(boardName(old.c.cartridge_board()), 'DSP-3')
  const { c } = session(f, rom, 'build/g115/probe', 16)
  let found = false
  for (let i = 1; i <= 3600; i++) {
    c.run_frame(i % 120 < 5 ? 8 : 0, 0)
    const log = Buffer.from(c.memory.buffer, c.dsp3_trace(), 262176)
    if (log.readUInt32LE(12)) {
      assert.deepEqual(
        [i, log.readUInt32LE(8), log.readUInt32LE(12), log[32], log[33]],
        [3, 0x3f8000, 0x3f8000, 3, 47],
      )
      assert.equal(log.readUInt32LE(4), 0)
      console.log(
        f,
        i,
        log.readUInt32LE(8).toString(16),
        log.readUInt32LE(12).toString(16),
        log.readUInt32LE(),
        log.subarray(32, Math.min(68, 32 + log.readUInt32LE())),
      )
      found = true
      break
    }
  }
  assert.ok(found)
}
