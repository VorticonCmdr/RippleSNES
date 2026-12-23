// G52 release differential. Include the conversion stress program, where
// ending the frame mid-row is common, and optionally the local retail run.
import assert from 'node:assert/strict'
import { files, session, sameState } from './gsu-session.js'
import { offsets } from './sa1-program.js'
import { charProgram } from './sa1-char-rom.js'
import { cartridge, route } from './kirby-input.js'

function compare(file, rom, pads, tiles) {
  const [a, b] = ['g51', 'site'].map(name => session(file, rom, 'build/g52/' + name, 7))
  const ram = p => Buffer.from(p.c.memory.buffer, p.c.wram(), 131072)
  let batches = 0, last = 0, rows = 0
  for (let i = 0; i < pads.length; ++i) {
    assert.deepEqual(a.t.run(pads[i], 0), b.t.run(pads[i], 0))
    assert.ok(a.video().equals(b.video()), 'picture at ' + (i + 1))
    assert.ok(ram(a).equals(ram(b)), 'WRAM at ' + (i + 1))
    const state = a.save()
    sameState(state, b.save())
    if (tiles) {
      const current = ram(a)[0]
      const delta = (current - last) & 255
      assert.ok(delta >= 75 && delta < 125)
      if (i >= 600) batches += delta
      last = current
      const bytes = Buffer.from(state.bytes)
      if (bytes[offsets(bytes).chars + 26]) ++rows
    }
    if (!i || i % 100 === 99 || (tiles && i < 50)) {
      b.restore(state)
      sameState(state, b.save())
    }
  }
  if (tiles) assert.ok(rows > 100 && batches > 50000)
  console.log('PASS', file, pads.length, 'frames', tiles ? { batches, rows } : 'Kirby')
}

for (const file of files) {
  for (const pal of [false, true])
    compare(file, charProgram(pal, true, 8, 0, true).rom, new Uint16Array(1200), true)
}
if (process.argv[2]) compare(files[1], cartridge(process.argv[2]), route(), false)
