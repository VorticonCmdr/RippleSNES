// Optional local handoff only. Never copy a commercial image into the build.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { boardName } from '../web/loader.js'
import { cartridge } from './cartridge.js'
import { files, session, sameState } from './gsu-session.js'
import { cpuState } from './sa1-program.js'
import { control, probe, handoff } from './sa1-rom.js'

const path = process.argv[2]
if (!path) throw Error('Pass the local Kirby Super Star USA revision 0 cartridge.')
const bytes = readFileSync(path)
const rom = bytes.length === 0x400200 ? bytes.subarray(512) : bytes
assert.equal(rom.length, 0x400000)
assert.deepEqual([...rom.subarray(0x7fd5, 0x7fdc)], [0x23, 0x35, 12, 3, 1, 0x33, 0])
const cpu = process.env.RIPPLE_SA1_CPU === '1'
const trace = execFileSync('python3', ['checks/sa1.py', ...(cpu ? ['--cpu'] : []), path], { encoding: 'utf8' })
process.stdout.write(trace)
assert.match(trace, /Frame 1, clock 2776, \$00:2200 = \$00, entry \$00:8BF4/)
const [a, b] = files.map((file) => {
  const old = session(file, cartridge(), control, 1)
  assert.equal(old.load(bytes), 0)
  assert.equal(boardName(old.c.cartridge_board()), 'SA-1')
  const p = session(file, bytes, probe, 7)
  assert.equal(p.c.is_pal(), 0)
  assert.equal(p.c.battery_size(), 8192)
  return p
})
assert.deepEqual(a.t.run(0, 0), b.t.run(0, 0))
assert.ok(a.video().equals(b.video()))
const first = a.save()
sameState(first, b.save())
assert.deepEqual(handoff(first), {
  vectors: [0xf4, 0x8b, 0, 0, 0, 0], sie: 0, ccnt: 0, entry: 0x8bf4, released: 1,
})
console.log('PASS matching video, PCM and full state through the first reset release')

if (cpu) {
  // Host frozen after frame one. These are isolated interpreter steps.
  const checkpoints = new Map([[0, 0x8bf4], [512, 0x8c20], [4096, 0x8c2c], [16384, 0x8c58]])
  for (let i = 0; i <= 16384; ++i) {
    const n = a.c.step_sa1()
    assert.ok(n > 1 && n === b.c.step_sa1())
    if (checkpoints.has(i)) {
      const state = a.save()
      sameState(state, b.save())
      const regs = cpuState(state)
      assert.equal(regs.e, +(i === 0))
      assert.equal(regs.k, 0)
      assert.equal(regs.pc, checkpoints.get(i))
    }
  }
  console.log('PASS matching SA-1 reset and 16,384 isolated instruction steps')
}
