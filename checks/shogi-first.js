import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { files, session, sameState } from './gsu-session.js'
import { cartridge } from './cartridge.js'
import { boardName } from '../web/loader.js'

const rom = readFileSync(process.argv[2])
assert.equal(rom.length, 0x80000)
assert.equal(rom.readUInt16LE(0x7ffc), 0x8003)
assert.equal(rom.reduce((s, b) => s + b, 0) & 65535, 0xaea7)
for (const file of files) {
  const old = session(file, cartridge(), 'build/g125/g124', 1)
  const before = old.save()
  assert.equal(old.load(rom), 0)
  assert.equal(boardName(old.c.cartridge_board()), 'ST011')
  sameState(before, old.save())
  const { c } = session(file, rom, 'build/g125/probe', 17)
  const log = new Uint32Array(c.memory.buffer, c.st011_trace(), 4)
  let frame = 0
  while (!log[0] && ++frame <= 3600)
    c.run_frame(frame % 90 < 4 ? 8 : frame % 90 === 45 ? 256 : 0, 0)
  console.log(
    file,
    frame,
    [...log].map((v) => v.toString(16)),
  )
  assert.deepEqual([frame, ...log], [362, 0x600001, 0, 0x680180, 0])
}
