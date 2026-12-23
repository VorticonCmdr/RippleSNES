import test from 'node:test'
import assert from 'node:assert/strict'
import { files, session, sameState } from './gsu-session.js'
import { probe, control, wram, program } from './obc1-rom.js'
import { gallery, shots } from './scope-scene.js'
import { mouseRom } from './mouse-rom.js'
import { playback, replay } from '../web/playback.js'
const aim = (t, x, y, buttons) => t.mouse({ port: 2, x, y, buttons })
const pair = (rom = gallery(), mapper = 13) => files.map((f) => session(f, rom, probe, mapper))
test('OBC-1 + Scope over save, prediction, rewind and corrupt records', () => {
  const [a, b] = pair()
  a.t.action('ports', 5)
  for (let i = 0; i < 5; i++) a.t.run(0, 0)
  aim(a.t, 43, 52, 128)
  a.t.run(0, 0)
  const snapshot = a.save(),
    s = Buffer.from(snapshot.bytes),
    end = s.readUInt32LE(8)
  assert.equal(s.toString('ascii', end, end + 4), 'SCP1')
  assert.equal(s[end + 17], 128)
  assert.equal(b.restore(snapshot).ports, 5)
  sameState(snapshot, b.save())
  for (const [i, v] of [
    [25, 2],
    [end - 9, 1],
    [end - 1, 1],
    [end - 9 - 8192 - 6, 1],
    [end, 0],
    [end + 12, 3],
    [end + 15, 240],
    [end + 16, 4],
    [end + 17, 1],
    [end + 18, 2],
    [end + 19, 2],
    [end + 23, 1],
  ]) {
    const bytes = s.slice().map((x, j) => (j === i ? v : x))
    assert.throws(() => b.restore({ ...snapshot, bytes }), 'index ' + i)
    sameState(snapshot, b.save())
  }
  assert.throws(() => b.restore({ ...snapshot, bytes: s.subarray(0, -24) }))
  sameState(snapshot, b.save())
  b.t.action('ahead', true)
  for (let i = 0; i < 33; i++) {
    for (const p of [a, b]) {
      aim(p.t, 43, 52, 128)
      p.t.run(0, 0)
    }
    assert.equal(wram(b, 23, 1)[0], 1)
  }
  sameState(a.save(), b.save())
  b.t.action('ports', 0)
  b.t.run(0, 0)
  assert.equal(b.t.action('rewind').ports, 5)
  assert.equal(b.t.position, 30)
  assert.equal(wram(b, 23, 1)[0], 1)
  assert.equal(b.load(mouseRom()), 1)
  assert.equal(b.c.mouse_ports(), 0)
})
test('Serial state keeps an unfinished shift across scalar / SIMD', () => {
  const rom = program(
    false,
    (h) => {
      const { write, code, read } = h
      const wait = () => code.push(0xad, 0x12, 0x42, 0x30, 0xfb, 0xad, 0x12, 0x42, 0x10, 0xfb)
      wait()
      write(0x4016, 1)
      write(0x4016, 0)
      for (let i = 0; i < 3; i++) read(0x4017, 16 + i)
      wait()
      for (let i = 3; i < 18; i++) read(0x4017, 16 + i)
    },
    true,
  )
  const [a, b] = pair(rom, 1)
  a.t.run(0, 0x40708090)
  a.t.run(0, 0x40708000)
  b.restore(a.save())
  for (const p of [a, b]) {
    p.t.action('ports', 4)
    p.t.run(0, 0)
  }
  sameState(a.save(), b.save())
  assert.equal([...wram(b, 16, 18)].map((x) => x & 1).join(''), '100100001111111111')
})
test('Existing pad and MSE1 saves load unchanged', () => {
  for (const mask of [0, 1, 2, 3]) {
    const a = session(files[0], mouseRom(), control, 1),
      b = session(files[1], mouseRom(), probe, 1)
    a.t.action('ports', mask)
    a.t.run(1, 2)
    const s = a.save()
    assert.equal(b.restore(s).ports, mask)
    sameState(s, b.save())
  }
})
test('Absolute recordings, misses and device changes are isolated', () => {
  const [a, b] = pair(),
    t = playback(a.c, true, null, 4)
  const lines = []
  for (const [i, [pad, word]] of shots(50).entries()) {
    if (i === 28) t.action('ports', 2)
    if (i === 30) t.action('ports', 0)
    if (i === 33) t.action('ports', 4)
    aim(t, (word >> 8) & 255, (word >> 16) & 255, word & 255)
    t.run(pad, 0)
    lines.push(t.lastInputs.map((n) => n.toString(16).padStart(3, '0')).join(' '))
  }
  const id = { sha256: 'local', mapper: 13, pal: false, nativeMouse: true, nativeScope: true }
  const movie = (inputs) => JSON.stringify([{ ...id, inputs }])
  const text = movie(lines.join('\n'))
  for (const bad of [
    '000 40f00000',
    '000 40300004',
    '000 40000001',
    '40300000 000',
    '000 4000000f',
  ])
    assert.throws(() => replay(movie(bad), id))
  assert.throws(() => replay(text, { ...id, nativeScope: false }))
  b.t.action('movie', replay(text, id))
  assert.throws(() => b.t.action('ports', 0))
  assert.throws(() => b.save())
  while (!b.t.ended()) {
    aim(b.t, 0, 0, 130)
    b.t.run(1, 1)
  }
  assert.equal(b.t.changed(), undefined)
  const state = (c) => Buffer.from(c.memory.buffer, c.rom_buffer(), c.save_state())
  assert.ok(state(a.c).equals(state(b.c)))
  assert.ok(wram(b, 23, 1)[0] >= 4)
})
