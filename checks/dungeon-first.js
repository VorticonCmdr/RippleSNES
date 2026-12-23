import assert from 'node:assert/strict'
import { files, session } from './gsu-session.js'
import { cartridge } from './dungeon-input.js'

const rom = cartridge(process.argv[2])
for (const file of files) {
  const { c } = session(file, rom, 'build/g83/probe', 12)
  const address = c.dungeon_trace()
  let reads = 0, polls = 0, writes = 0
  for (let frame = 1; frame <= 3600; frame++) {
    c.run_frame(frame % 120 < 6 ? 8 : 0, 0)
    const trace = Buffer.from(c.memory.buffer, address, 32 + 262144)
    assert.equal(trace.readUInt32LE(4), 0)
    for (let i = 32; i < 32 + trace.readUInt32LE(); i += 2) {
      if (trace[i] === 0) reads++
      if (trace[i] === 2) polls++
      if (trace[i] !== 1) continue
      if (trace[i + 1] === 128) { writes++; continue }
      assert.deepEqual([frame, trace.readUInt32LE(8), trace[i+1], reads, polls, writes], [1, 0x3f8000, 15, 0, 0, 0])
      console.log(file, { frame, port: trace.readUInt32LE(8).toString(16), command: trace[i+1], reads, polls, writes })
      break
    }
    if (trace.readUInt32LE(8)) break
    trace.fill(0, 0, 32)
    assert.ok(frame < 3600, 'No DSP-2 command')
  }
}
