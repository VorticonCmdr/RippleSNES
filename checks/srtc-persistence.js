import { playback } from '../web/playback.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { session, files, sameState } from './gsu-session.js'
import { storageRom, probe, control } from './srtc-rom.js'
import { storageRom as spc } from './spc7110-rom.js'
import { batteryClock, readBattery, saveBattery } from '../web/storage.js'

for (const writing of [false, true])
  test('Sharp snapshot during ' + (writing ? 'write' : 'read'), () => {
    const rom = storageRom(writing, writing)
    const [a, b] = files.map((f) => session(f, rom, probe, 11))
    a.t.run(0, 0)
    const snap = a.save()
    const bytes = Buffer.from(snap.bytes),
      start = bytes.readUInt32LE(8) - 28
    assert.equal(bytes.readUInt32LE(25), 0x4f01)
    assert.deepEqual([...bytes.subarray(start + 13, start + 16)], [writing ? 3 : 2, 1, 1])
    b.restore(snap)
    sameState(snap, b.save())
    b.t.action('ahead', true)
    for (let i = 0; i < 65; i++) {
      assert.deepEqual(a.t.run(i & 1, 0), b.t.run(i & 1, 0))
      sameState(a.save(), b.save())
    }
    while (a.t.position > 1) a.t.action('rewind')
    sameState(snap, a.save())
    for (const [index, value] of [
      [25 - start, 0],
      [-9, 0],
      [-1, 1],
      [0, 13],
      [12, 7],
      [13, 4],
      [14, 15],
      [15, 0],
      [19, 255],
      [27, 255],
    ]) {
      const bad = { ...snap, bytes: snap.bytes.slice() }
      assert.notEqual(bad.bytes[start + index], value)
      bad.bytes[start + index] = value
      assert.throws(() => a.restore(bad), /Incompatible/)
      sameState(a.save(), snap)
    }
    assert.equal(a.load(spc(false, 4)), 10)
    assert.throws(() => a.restore(snap), /Invalid|Incompatible/)
  })

test('Sharp, legacy Epson and clock-free battery isolation', () => {
  const storage = new Map()
  globalThis.localStorage = {
    getItem: (k) => storage.get(k) ?? null,
    setItem: (k, v) => storage.set(k, v),
  }
  try {
    const p = session(files[0], storageRom(), probe, 11)
    const at = new Date(2024, 1, 28, 23, 59, 59).getTime()
    const ram = new Uint8Array(8192).fill(17)
    const saved = { sharp: true }
    saveBattery('sharp', ram, { ...batteryClock(saved, at), at })
    assert.deepEqual(readBattery('sharp', 8192, saved), ram)
    assert.throws(() => readBattery('sharp', 8192, {}))
    assert.equal(batteryClock(saved, at - 1000).elapsed, 0)
    p.t.action('battery', ram)
    p.t.action('calendar', batteryClock(saved, at + 1000))
    const leap = [0, 0, 0, 0, 0, 0, 9, 2, 2, 4, 2, 10, 4]
    assert.deepEqual([...p.t.changed().rtc], leap)
    assert.equal(p.t.changed(), undefined)
    const digits = () => [...new Uint8Array(p.c.memory.buffer, p.c.rtc_buffer(), p.c.rtc_size())]
    const bad = { digits: Uint8Array.from(leap), elapsed: 0 }
    bad.digits[12] = 7
    assert.throws(() => p.t.action('calendar', bad))
    assert.deepEqual(digits(), leap)
    for (let i = 0; i < 61; i++) p.t.run(0, 0)
    assert.equal(p.t.changed().rtc[0], 1)
    p.t.action('restart')
    assert.equal(digits()[0], 1)
    p.t.action('movie', new Uint32Array(2))
    assert.deepEqual(digits(), [0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 10, 6])
    assert.equal(p.t.changed(), undefined)
    assert.throws(() => p.t.action('calendar', batteryClock(saved, at)))
    const epson = spc(false, 4)
    const old = session(files[1], epson, control, 10)
    old.t.action('calendar', batteryClock(null, at))
    old.t.run(0, 0)
    const clock = old.t.changed().rtc
    saveBattery('epson', ram, { digits: clock, at })
    assert.throws(() => readBattery('epson', 8192, { sharp: true }))
    const meta = {}
    assert.deepEqual(readBattery('epson', 8192, meta), ram)
    assert.deepEqual(meta.digits, clock)
    assert.equal(p.load(epson), 10)
    playback(p.c).action('restore', old.save())
    assert.deepEqual(digits(), [...clock])
    assert.equal(p.load(spc(false, 1)), 10)
    assert.equal(p.c.rtc_size(), 0)
    assert.equal(p.c.rtc_buffer(), 0)
    assert.equal(p.load(storageRom()), 11)
    assert.equal(p.c.rtc_size(), 13)
    assert.equal(digits()[11], 10)
    assert.ok(new Uint8Array(p.c.memory.buffer, p.c.battery_buffer(), 8192).every((v) => !v))
  } finally {
    delete globalThis.localStorage
  }
})
