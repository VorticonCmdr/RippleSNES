import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { files, session } from './gsu-session.js'
import { cartridge } from './cartridge.js'
import { program, fixture, ld, jp, install, wram } from './st011-rom.js'
import { st011Firmware } from '../web/st011.js'

// A synthetic byte receiver. Preserve every byte, including row padding.
// The board layout remains a hypothesis until a retail replay confirms it.
function exchange(pal) {
  const payload = Array.from({ length: 128 }, (_, i) => (i * 13 + 7) & 255)
  const words = [ld(7, 1024)]
  const rom = program(pal, ({ write, read }) => {
    for (const [i, v] of [1, ...payload].entries()) {
      words.push(ld(4, i), ld(6, 0), jp(0xbe, words.length + 2), 0x9f)
      read(0x600001, 256 + i)
      write(0x600000, v)
    }
    words.push(jp(0x100, words.length))
    for (let i = 0; i < 129; i++) read(0x680000 + 2 * i, i)
  })
  return { rom, pair: fixture(words), frames: 1, expected: [1, ...payload] }
}

async function retail(path, prog, data) {
  const pair = await st011Firmware(readFileSync(prog), readFileSync(data))
  return { rom: readFileSync(path), pair, frames: 420 }
}

function run(file, { rom, pair, frames, expected }) {
  const p = session(file, cartridge(), 'build/g131/probe', 1)
  assert.equal(install(p.c, rom, pair), 17)
  const c = p.c
  const log = Buffer.from(c.memory.buffer, c.st011_trace(), 8 + 65536 * 16)
  const parts = [...pair, Buffer.from([c.is_pal()])]
  for (let i = 1; i <= frames; i++) {
    c.run_frame(i % 90 < 4 ? 8 : i % 90 === 45 ? 256 : 0, 0)
    assert.equal(log.readUInt32LE(4), 0, 'trace overflow')
    const count = log.readUInt32LE()
    if (count) parts.push(Buffer.from(log.subarray(8, 8 + 16 * count)))
    log.writeUInt32LE(0)
  }
  assert.ok(parts.length > 3)
  if (expected) {
    assert.deepEqual([...wram(p, 0, expected.length)], expected)
    assert.ok(wram(p, 256, expected.length).every((v) => v === 0x84))
  } else {
    let transfers = 0,
      first = 0
    for (const part of parts.slice(3))
      for (let i = 0; i < part.length; i += 16) {
        const address = part.readUInt32LE(i + 8)
        if ((address & 0x780001) !== 0x600000) continue
        const value = part.readUInt32LE(i + 12)
        if (value & 256) {
          if (!transfers) first = value & 255
          transfers++
        }
      }
    console.log(file, 'data writes', transfers, 'first', first.toString(16))
    assert.ok(transfers, 'No data writes reached')
  }
  const end = Buffer.alloc(16)
  end.writeBigUInt64LE(Buffer.from(p.save().bytes).readBigUInt64LE(74))
  parts.push(end, Buffer.from(c.memory.buffer, c.battery_buffer(), 4096))
  return Buffer.concat(parts)
}

const cases = process.argv[2]
  ? [await retail(...process.argv.slice(2))]
  : [exchange(false), exchange(true)]
for (const scenario of cases) {
  const [scalar, simd] = files.map((file) => run(file, scenario))
  assert.ok(scalar.equals(simd), 'scalar and SIMD traces differ')
  const result = spawnSync('python3', ['checks/st011-reference.py', '--trace'], {
    input: scalar,
    stdio: ['pipe', 'inherit', 'inherit'],
  })
  assert.equal(result.status, 0)
}
