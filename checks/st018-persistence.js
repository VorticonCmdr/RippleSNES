import test from 'node:test'
import assert from 'node:assert/strict'
import { files, session, sameState } from './gsu-session.js'
import { scene, start, device, battery } from './st018-scene.js'
import { image, program, fixture, status, install } from './st018-rom.js'
import { scene as previous, start as launch011 } from './st011-scene.js'
import { image as st010 } from './st010-rom.js'
import { cartridge } from './cartridge.js'
import { openSt018 } from '../web/st018.js'

const root = 'build/g' + (process.env.RIPPLE_ST018 || 143) + '/probe'
function corrupt(p, saved) {
  const { bytes, tail: t } = device(saved)
  const cpu = t + 64
  assert.equal(bytes.readUInt32LE(25), 1)
  for (const offset of [
    25,
    74,
    t - 16384 - 9,
    t - 16384 - 1,
    t,
    t + 31,
    t + 32,
    t + 39,
    t + 47,
    t + 51,
    t + 55,
    t + 59,
    t + 63,
    cpu + 60,
    cpu + 65,
    cpu + 70,
    cpu + 175,
    cpu + 179,
    cpu + 183,
    cpu + 191,
  ]) {
    const bad = Buffer.from(bytes)
    bad[offset] ^= [74, t + 32, cpu + 60].includes(offset) ? 1 : 128
    assert.throws(() => p.restore({ ...saved, bytes: bad }), /Incompatible/, 'offset ' + offset)
    sameState(saved, p.save())
  }
  assert.throws(() => p.restore({ ...saved, bytes: bytes.subarray(1) }))
  sameState(saved, p.save())
}

for (const pal of [true, false]) {
  const pair = (s) => (pal ? files.slice().reverse() : files).map((f) => start(f, s, root))
  test('ST018 snapshot and replay PAL=' + pal, async () => {
    const s = scene(pal)
    const [a, b] = pair(s)
    a.t.run(0, 0)
    const waiting = a.save()
    assert.equal(device(waiting).status, 129)
    corrupt(a, waiting)
    b.restore(waiting)
    b.t.action('ahead', true)
    for (const pad of [0, 1, 1, 0]) {
      a.t.run(pad, 0)
      b.t.run(pad, 0)
      sameState(a.save(), b.save())
    }
    const busy = a.save()
    corrupt(a, busy)
    a.t.action('rewind')
    sameState(waiting, a.save())
    a.restore(busy)
    b.restore(busy)
    a.t.run(0, 0)
    b.t.run(0, 0)
    sameState(a.save(), b.save())
    const live = a.save()
    await assert.rejects(openSt018(a.c, s.rom, ...s.pair), /Unrecognized/)
    assert.throws(() => a.t.action('battery', new Uint8Array(4096)))
    sameState(live, a.save())
    const ram = Uint8Array.from(battery(a))
    const reopened = start(files[0], s, root)
    reopened.t.action('battery', ram)
    assert.ok(battery(reopened).equals(ram))
    assert.ok(device(reopened.save()).ram.every((x) => !x))
    const other = scene(pal)
    other.pair[1][4095] ^= 1
    const wrong = start(files[0], other, root)
    wrong.t.run(0, 0)
    const initial = wrong.save()
    assert.throws(() => wrong.restore(waiting), /Incompatible/)
    sameState(initial, wrong.save())
    for (const p of [a, b]) {
      p.t.action('movie', new Uint16Array([0, 0, 1, 0, 0, 0]))
      p.t.run(0, 0)
      assert.ok(
        device({
          bytes: Buffer.from(p.c.memory.buffer, p.c.rom_buffer(), p.c.save_state()),
        }).ram.every((x) => !x),
      )
      p.t.run(0, 0)
      p.t.run(0, 0)
      assert.ok(p.t.ended())
      assert.equal(battery(p)[4096], 163)
      assert.equal(p.load(st010()), 14)
      assert.equal(p.load(cartridge()), 1)
    }
  })
  test('ST018 restore during boot and block store PAL=' + pal, () => {
    const rom = program(pal, ({ write, code }) => {
      write(status, 1)
      // Delay reset release until shortly before first vblank.
      code.push(0xa0, 26, 0xa2, 0, 0xca, 0xd0, 0xfd, 0x88, 0xd0, 0xf8)
      write(status, 0)
    })
    const [a, b] = pair({ rom, pair: fixture([0xe3a0020e, 0xe2811001, 0xe8801ffe, 0xeafffffc]) })
    a.t.run(0, 0)
    const boot = a.save()
    assert.ok(device(boot).boot > 0 && device(boot).boot < 65536, 'boot ' + device(boot).boot)
    b.restore(boot)
    let pending
    for (let i = 0; i < 16; i++) {
      a.t.run(0, 0)
      b.t.run(0, 0)
      sameState(a.save(), b.save())
      if (device(a.save()).pending === 4) {
        pending = a.save()
        break
      }
    }
    assert.ok(pending)
    corrupt(a, pending)
    b.restore(pending)
    a.t.run(0, 0)
    b.t.run(0, 0)
    sameState(a.save(), b.save())
  })
}

for (const file of files)
  test(file + ' G134 state compatibility and firmware separation', () => {
    const old = root + '/../g134'
    const s = previous(false)
    const a = launch011(file, s, old),
      b = launch011(file, s, root)
    a.t.run(0, 0)
    b.restore(a.save())
    for (const p of [a, b]) p.t.run(1, 0)
    sameState(a.save(), b.save())
    const live = b.save()
    assert.equal(install(b.c, s.rom, fixture()), 0)
    assert.equal(b.load(image()), 0)
    sameState(live, b.save())
    for (const [rom, id] of [
      [cartridge(), 1],
      [st010(), 14],
    ]) {
      const a = session(file, rom, old, id),
        b = session(file, rom, root, id)
      a.t.run(0, 0)
      b.restore(a.save())
      sameState(a.save(), b.save())
    }
  })
