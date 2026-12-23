// Optional local trace. Keep the image, PCM and frames out of the build.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { boardName } from '../web/loader.js'
import { cartridge } from './cartridge.js'
import { files, session, sameState } from './gsu-session.js'
import { control, probe, ports, image } from './cx4-rom.js'
import { buildAdapter, referencePorts } from './flight-snes9x.js'

const cache = process.argv[2] === '--cache'
const path = process.argv[cache ? 3 : 2]
if (!path) throw Error('Pass the local Mega Man X2 USA revision 0 cartridge.')
const bytes = readFileSync(path)
const rom = bytes.length === 0x180200 ? bytes.subarray(512) : bytes
assert.equal(createHash('sha256').update(rom).digest('hex'),
  'f3246755f608a1e1dc9c848b61da3b824c7853b29b3be40df6fc7f2793a887ed')

const trace = execFileSync('python3', ['checks/cx4.py', ...(cache ? ['--cache'] : []), path], { encoding: 'utf8' })
process.stdout.write(trace)
assert.ok(trace.includes('Frame 62, clock 21763012, $00:7F48 = $00, base $028000, page $000E, PC $00, address $029C00'))
assert.ok(trace.includes('Frame 62, clock 21763178, $00:7F4F = $5C, base $028000, page $000E, PC $5C, address $029CB8'))

const [a, b] = files.map((file) => {
  const old = session(file, cartridge(), control, 1)
  assert.equal(old.load(bytes), 0)
  assert.equal(boardName(old.c.cartridge_board()), 'CX4')
  const p = session(file, bytes, probe, 8)
  assert.equal(p.c.cartridge_model(), 2)
  assert.equal(p.c.is_pal(), 0)
  assert.equal(p.c.battery_size(), 0)
  return p
})
for (let frame = 1; frame <= 62; ++frame) {
  assert.deepEqual(a.t.run(0, 0), b.t.run(0, 0))
  assert.ok(a.video().equals(b.video()))
  const snapshot = a.save()
  sameState(snapshot, b.save())
  assert.deepEqual(ports(snapshot), [
    0,0,0,0,0,0,0,0, 0,0,0x80,2,0, frame < 62 ? 0 : 14,0,frame < 62 ? 0 : 0x5c, 0x44,1,0,
  ])
}
console.log('PASS matching video, PCM, state and host latches through the first launch request')

// Ask the independent command emulator for the same two startup reports
// with generated SNES code. No cartridge instructions go to the adapter.
function reference(pc, address, count) {
  const test = image()
  const code = [0x78, 0xa9,14,0x8d,0x4d,0x7f, 0xa9,pc,0x8d,0x4f,0x7f]
  for (let i = 0; i < count; ++i)
    code.push(0xad, (address + i) & 255, (address + i) >> 8, 0x85, 16 + i)
  code.push(0x80,0xfe)
  test.set(code)
  return referencePorts(test, false).subarray(0, count)
}

if (cache) {
  buildAdapter()
  for (const [pc, count] of [[0x5c, 195], [0x89, 21509]]) {
    if (pc === 0x89) assert.deepEqual(a.t.run(0, 0), b.t.run(0, 0))
    assert.equal(ports(a.save())[15], pc)
    for (let i = 0; i < count; ++i) {
      const elapsed = a.c.step_cx4()
      assert.ok(elapsed && elapsed === b.c.step_cx4())
    }
    assert.equal(a.c.step_cx4(), 0)
    assert.equal(b.c.step_cx4(), 0)
    const result = a.save()
    sameState(result, b.save())
    const state = Buffer.from(result.bytes)
    const end = state.readUInt32LE(8)
    if (pc === 0x5c) {
      const expected = Buffer.concat([reference(pc, 0x6000, 24), reference(pc, 0x6018, 24)])
      assert.deepEqual(state.subarray(end - 3171, end - 3171 + 48), expected)
    } else {
      assert.deepEqual(state.subarray(end - 48, end - 45), reference(pc, 0x7f80, 3))
    }
    console.log('PASS isolated entry', pc.toString(16), count, 'instructions, matching Snes9x output')
  }
}
