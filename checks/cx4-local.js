// Optional local trace. Keep the image, PCM and frames out of the build.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { boardName } from '../web/loader.js'
import { cartridge } from './cartridge.js'
import { files, session, sameState } from './gsu-session.js'
import { control, probe, ports } from './cx4-rom.js'

const path = process.argv[2]
if (!path) throw Error('Pass the local Mega Man X2 USA revision 0 cartridge.')
const bytes = readFileSync(path)
const rom = bytes.length === 0x180200 ? bytes.subarray(512) : bytes
assert.equal(createHash('sha256').update(rom).digest('hex'),
  'f3246755f608a1e1dc9c848b61da3b824c7853b29b3be40df6fc7f2793a887ed')

const trace = execFileSync('python3', ['checks/cx4.py', path], { encoding: 'utf8' })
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
