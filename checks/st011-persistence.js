import test from 'node:test'
import assert from 'node:assert/strict'
import { files, session, sameState } from './gsu-session.js'
import { scene, start } from './st011-scene.js'
import { battery, image as st010 } from './st010-rom.js'
import { cartridge } from './cartridge.js'
import { openSt011 } from '../web/st011.js'

const root = 'build/g' + (process.env.RIPPLE_ST011 || 133) + '/probe'
function corrupt(p, saved) {
  const original = Buffer.from(saved.bytes)
  const at = original.readUInt32LE(8) - 104
  assert.equal(original.readUInt32LE(25), 1)
  for (const i of [
    25,
    74,
    at - 9,
    at - 1,
    at,
    at + 4,
    at + 35,
    at + 37,
    at + 69,
    at + 71,
    at + 73,
    at + 75,
    at + 101,
    at + 103,
  ]) {
    const bytes = Buffer.from(original)
    bytes[i] ^= i === at || i === 74 ? 1 : 128
    assert.throws(() => p.restore({ ...saved, bytes }), /Incompatible/)
    sameState(saved, p.save())
  }
  assert.throws(() => p.restore({ ...saved, bytes: original.subarray(1) }))
  sameState(saved, p.save())
}

for (const pal of [false, true])
  test('ST011 state PAL=' + pal, async () => {
    const s = scene(pal)
    const [a, b] = (pal ? files.slice().reverse() : files).map((f) => start(f, s, root))
    a.t.run(0, 0)
    const half = a.save()
    const at = Buffer.from(half.bytes).readUInt32LE(8) - 104
    assert.equal(half.bytes[at + 99], 0x90)
    corrupt(a, half)
    b.restore(half)
    b.t.action('ahead', true)
    for (const pad of [0, 1, 1, 0]) {
      a.t.run(pad, 0)
      b.t.run(pad, 0)
      sameState(a.save(), b.save())
    }
    const busy = a.save()
    corrupt(a, busy)
    a.t.action('rewind')
    sameState(half, a.save())
    a.restore(busy)
    b.restore(busy)
    a.t.run(0, 0)
    b.t.run(0, 0)
    sameState(a.save(), b.save())
    const live = a.save()
    await assert.rejects(openSt011(a.c, s.rom, ...s.pair), /Unrecognized/)
    assert.throws(() => a.t.action('battery', new Uint8Array(4095)))
    sameState(live, a.save())
    const ram = Uint8Array.from(battery(a))
    b.t.action('battery', ram)
    assert.deepEqual([...battery(b)], [...ram])
    const other = scene(pal)
    other.pair[1][4095] ^= 1
    const wrong = start(files[0], other, root)
    wrong.t.run(0, 0)
    const initial = wrong.save()
    assert.throws(() => wrong.restore(half), /Incompatible/)
    sameState(initial, wrong.save())
    const movie = new Uint16Array([0, 0, 1, 0, 0, 0])
    for (const p of [a, b]) {
      p.t.action('movie', movie)
      for (let i = 0; i < 3; i++) p.t.run(0, 0)
      assert.ok(p.t.ended())
      assert.equal(battery(p).readUInt16LE(), 0x1234)
      assert.equal(p.load(st010()), 14)
      assert.equal(p.load(cartridge()), 1)
    }
  })
for (const file of files)
  test(file + ' G124 save compatibility', () => {
    for (const [rom, id] of [
      [cartridge(), 1],
      [st010(), 14],
    ]) {
      const old = session(file, rom, root + '/../g124', id)
      const p = session(file, rom, root, id)
      old.t.run(0, 0)
      p.restore(old.save())
      for (const player of [old, p]) player.t.run(1, 0)
      sameState(old.save(), p.save())
    }
  })
