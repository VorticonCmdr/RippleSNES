import assert from 'node:assert/strict'
import { session, files } from './gsu-session.js'
import { data, probe, program, wram } from './dsp2-rom.js'
import { replay } from './flight-snes9x.js'

// Pack several requests into each generated cartridge. The native reference
// and both Wasm modules see the same writes and leave reports at $7F0000.
export async function vectors(rows, reference = true) {
  let color = 0
  while (rows.length) {
    const expected = []
    // Restore the last selected color when a batch starts with an overlay.
    const initial = rows[0][0][0] === 5 ? color : null
    const rom = program(false, ({ write, read, code }) => {
      if (initial !== null) { write(data,3); write(data,initial) }
      while (rows.length) {
        const [request, result] = rows[0]
        if (expected.length + result.length > 1040 ||
            code.length + 6*request.length + 8*result.length > 32000) break
        if (request[0] === 3) color = request[1]
        for (const byte of request) write(data, byte)
        for (const byte of result) {
          read(data, 0x10000 + expected.length)
          expected.push(byte)
        }
        rows.shift()
      }
    })
    assert.ok(expected.length)
    const report = Buffer.from(expected)
    for (const file of files) {
      const p = session(file, rom, probe, 12)
      for (let i=0; i<3; ++i) p.c.run_frame(0,0)
      assert.deepEqual(wram(p,0x10000,report.length), report)
    }
    if (reference && process.env.DSP2_REFERENCE)
      await replay(rom, new Uint16Array(3), (f, video, pcm, trace) => {
        if (f === 3) assert.deepEqual(trace.subarray(-1040).subarray(0,report.length), report)
      }, 'dungeon')
  }
}
