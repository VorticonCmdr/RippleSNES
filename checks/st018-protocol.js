import { spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { files } from './gsu-session.js'
import { fixture, program, start, wait, wram, hostPort, reply } from './st018-rom.js'

// Synthetic transport only. Upload 81 squares plus 16 auxiliary bytes.
// Return a length and a prefix of the upload, one mailbox at a time.
function exchange(pal, length) {
  const payload = Array.from({ length: 97 }, (_, i) => (i * 31 + length) & 255)
  const words = [0xe3a00101, 0xe3a0320e] // r0=bridge, r3=$e0000000
  for (let i = 0; i < 97; i++)
    words.push(0xe5d01020, 0xe3110008, 0x0afffffc, 0xe5d02010, 0xe5c32000 + i)
  for (let i = -1; i < length; i++)
    words.push(
      0xe5d01020,
      0xe3110001,
      0x1afffffc,
      i < 0 ? 0xe3a02000 + length : 0xe5d32000 + i,
      0xe5c02000,
    )
  words.push(0xe5c02010, 0xeafffffe)
  const rom = program(pal, (h) => {
    wait(h, 128, 128)
    for (const v of payload) {
      wait(h, 8, 0)
      h.write(hostPort, v)
    }
    for (let i = 0; i <= length; i++) {
      wait(h, 1, 1)
      h.read(reply, i)
    }
    wait(h, 4, 4)
    h.read(hostPort, 200)
  })
  return { rom, pair: fixture(words), expected: [length, ...payload.slice(0, length)], payload }
}

function run(file, s, root = 'build/g141/probe') {
  const p = start(file, s, root)
  p.t.run(0, 0)
  assert.deepEqual([...wram(p, 0, s.expected.length)], s.expected)
  const log = Buffer.from(p.c.memory.buffer, p.c.st018_trace(), 8 + 65536 * 16)
  assert.equal(log.readUInt32LE(4), 0)
  const count = log.readUInt32LE()
  assert.ok(count > 97)
  const snapshot = Buffer.from(p.save().bytes)
  const at = snapshot.readUInt32LE(8) - 264 - 16384
  const ram = snapshot.subarray(at, at + 16384)
  assert.deepEqual([...ram.subarray(0, 97)], s.payload)
  const end = Buffer.alloc(16)
  end.writeBigUInt64LE(snapshot.readBigUInt64LE(74))
  return Buffer.concat([
    Buffer.from([p.c.is_pal()]),
    ...s.pair,
    log.subarray(0, 4),
    log.subarray(8, 8 + 16 * count),
    end,
    ram,
  ])
}
const cases = []
for (const pal of [false, true])
  for (const length of [0, 2, 97]) {
    const s = exchange(pal, length)
    const [a, b] = files.map((f) => run(f, s))
    assert.ok(a.equals(b))
    if (process.argv.includes('--fast')) {
      for (const f of files) assert.ok(a.equals(run(f, s, 'build/g144/trace')))
    }
    cases.push(a)
  }
const result = spawnSync('python3', ['checks/st018-reference.py', '--trace'], {
  input: Buffer.concat(cases),
  stdio: ['pipe', 'inherit', 'inherit'],
})
assert.equal(result.status, 0)
