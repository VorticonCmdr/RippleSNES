import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mouseInput, mouseWord as word } from '../web/mouse.js'
import { playback, replay } from '../web/playback.js'
import { load } from './pointing-fixture.js'
import { mouseRom } from './mouse-rom.js'
import { sha } from '../lab/suite.js'

const ram = (c) => new Uint8Array(c.memory.buffer, c.wram(), 64)
const packet = (c, port = 0) =>
  Buffer.from(ram(c).slice(port * 4, port * 4 + 4)).toString('hex')
const digest = (c) => {
  const size = c.save_state()
  return sha(new Uint8Array(c.memory.buffer, c.rom_buffer(), size))
}

test('mouse input keeps fractional travel, quick clicks and independent pad buttons', () => {
  const m = mouseInput()
  m.input({ port: 0, x: 0.6, y: -0.8, buttons: 1 })
  m.input({ port: 0, x: 0.6, y: -0.8, buttons: 0 })
  assert.equal(m.frame(0, 0), 0xbfff0005)
  assert.equal(m.frame(1, 1), 0x80000002)
  m.input({ port: 0, x: 0.9, y: -0.5, buttons: 2 })
  assert.equal(m.frame(0, 256), 0xbfff0007)
  assert.equal(m.frame(0, 0), 0x80000002)
  m.clear()
  assert.equal(m.frame(0, 0), 0x80000000)
})

for (const file of ['player.wasm', 'player-simd.wasm']) {
  for (const auto of [false, true])
    for (const pal of [false, true]) {
      test(
        file +
          ' ' +
          (auto ? 'automatic header' : 'serial') +
          ' ' +
          (pal ? 'PAL' : 'NTSC') +
          ' on both ports',
        () => {
          const c = load(mouseRom(auto, pal), file)
          const submit = (a, b) => {
            c.run_frame(a, b)
            if (auto) c.run_frame(a & 0x80000000, b & 0x80000000)
          }
          if (!auto) c.run_frame(0, 0)
          submit(word(-5, 12, 1), 1)
          assert.equal(packet(c), '00410c85')
          assert.equal(packet(c, 1), '8000ffff')
          assert.deepEqual([...ram(c).slice(8, 10)], [1, 1])
          submit(0x100, word(100, -62, 2))
          assert.equal(packet(c), '0080ffff')
          assert.equal(packet(c, 1), '0081be64')
          submit(word(-9, 0, 3), word(0, -1, 0))
          assert.equal(packet(c), '00c10089')
          assert.equal(packet(c, 1), '00018100')
          submit(word(0, 0, 0), word(0, 0, 0))
          assert.equal(packet(c), '00010080')
          assert.equal(packet(c, 1), '00018000')
        },
      )
    }
  test(file + ' speed cycling, overflow, unpolled motion and reset', () => {
    const c = load(mouseRom(), file)
    c.run_frame(word(0, 0, 0), 0)
    const send = (x, y) => c.run_frame(word(x, y, 0), word(4, -2, 2))
    ram(c)[0x30] = 1
    send(10, -4)
    send(125, -1)
    ram(c)[0x30] = 0
    send(0, 2)
    assert.equal(packet(c), '0001837f')
    send(0, 0)
    assert.equal(packet(c), '00018008')
    ram(c)[0x31] = 1
    for (const result of ['00111588', '00211c8c', '00010a84']) {
      send(-4, 10)
      assert.equal(packet(c), result)
      assert.equal(packet(c, 1), '00818204')
    }
    ram(c)[0x32] = 1
    send(-2, 3)
    assert.equal(packet(c, 1), '00918208')
    c.reset()
    assert.equal(c.mouse_ports(), 3)
    send(0, 0)
    send(0, 0)
    assert.equal(packet(c), '00010000')
    assert.equal(packet(c, 1), '00818408')
  })
}

test('automatic polling saves a partially consumed report, then restores across modules and devices', () => {
  const a = load(mouseRom(true)),
    b = load(mouseRom(true), 'player-simd.wasm')
  const t = playback(a, false, null, 1),
    other = playback(b)
  t.mouse({ port: 0, x: -6, y: 12, buttons: 3 })
  t.run(0, 1)
  const snapshot = t.action('save')
  other.run(0, 1)
  const legacy = other.action('save')
  assert.equal(snapshot.bytes.length, legacy.bytes.length + 24)
  const bad = snapshot.bytes.slice()
  const block = new DataView(bad.buffer, bad.byteOffset).getUint32(8, true)
  bad[block + 22] = 3
  assert.throws(() =>
    other.action('restore', { position: 1, bytes: snapshot.bytes.slice(0, -24) }),
  )
  assert.throws(() => other.action('restore', { position: 1, bytes: bad }))
  assert.equal(digest(b), sha(legacy.bytes))
  assert.equal(other.action('restore', snapshot).ports, 1)
  t.action('ahead', true)
  for (const timeline of [t, other]) {
    timeline.mouse({ port: 0, x: 4, y: 3, buttons: 0 })
    timeline.run(0, 0)
  }
  assert.equal(packet(b), '00c10c86')
  assert.equal(digest(a), digest(b))
  t.run(0, 0)
  assert.equal(packet(a), '00010304')
  assert.equal(t.action('restore', legacy).ports, 0)
  assert.equal(digest(a), sha(legacy.bytes))
})

test('rewind and state restore preserve the device, sensitivity and unread travel', () => {
  const c = load(mouseRom())
  const t = playback(c, false, null, 2)
  t.run(0, 0)
  ram(c)[0x32] = 1
  t.run(0, 0)
  ram(c)[0x32] = 0
  ram(c)[0x30] = 1
  t.mouse({ port: 1, x: 4, y: -5, buttons: 0 })
  for (let i = 2; i < 30; i++) t.run(0, 0)
  const s = t.action('save')
  t.action('ports', 0)
  t.run(0, 0)
  assert.equal(t.action('rewind').ports, 2)
  assert.equal(digest(c), sha(s.bytes))
  ram(c)[0x30] = 0
  t.run(0, 0)
  assert.equal(packet(c, 1), '00118a08')
})

test('per-frame recording includes port changes and step, replay ignores live motion', () => {
  const rom = mouseRom(),
    a = load(rom),
    b = load(rom, 'player-simd.wasm')
  const t = playback(a, true, null, 1)
  const id = { sha256: sha(rom), mapper: 1, pal: false, nativeMouse: true }
  const lines = []
  for (let i = 0; i < 60; i++) {
    if (i === 14) t.action('ports', 3)
    if (i === 40) t.action('ports', 2)
    t.mouse({ port: i % 2, x: i - 20, y: -i, buttons: i % 4 })
    if (i === 3) t.action('step', [0, 0])
    else t.run(1, 256)
    lines.push(t.lastInputs.map((n) => n.toString(16).padStart(3, '0')).join(' '))
  }
  const text = JSON.stringify([{ ...id, inputs: lines.join('\n') + '\n' }])
  assert.throws(() => replay(text, { ...id, nativeMouse: false }))
  assert.throws(() => replay(text.replace(lines[0], 'c0000000 000'), id))
  const movie = playback(b)
  movie.action('movie', replay(text, id))
  assert.throws(() => movie.action('ports', 1))
  for (let i = 0; i < 2; i++) {
    if (i) movie.action('restart')
    while (!movie.ended()) {
      movie.mouse({ port: 0, x: 100, y: 100, buttons: 3 })
      movie.run(0xfff, 0xfff)
    }
    assert.equal(digest(b), digest(a))
  }
})
