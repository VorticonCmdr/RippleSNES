import { test } from 'node:test'
import assert from 'node:assert/strict'
import { exportProfile, importProfile, profileStore } from '../web/profiles.js'
import { compileProfile } from '../web/pointing.js'
import { playback } from '../web/playback.js'
import { cartridge } from './cartridge.js'
import { catalog, fixture, load } from './pointing-fixture.js'

const digest = fixture.sha256
const pack = (...profiles) => JSON.stringify({ version: 1, profiles })
const local = { ...fixture, name: 'Community version', mode: 'Level 1', button: 'A' }
function memory() {
  const values = new Map()
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  }
}

test('round trip every built-in with only the matching record, including dynamic bounds', () => {
  for (const record of catalog.profiles) {
    const matching = importProfile(JSON.stringify(catalog), record.sha256)
    const text = exportProfile(matching)
    assert.deepEqual(JSON.parse(text), { version: 1, profiles: [record] })
    assert.deepEqual(importProfile(text, record.sha256), record)
  }
  assert.throws(() => importProfile(JSON.stringify(catalog), digest), /loaded ROM/)
  assert.throws(() => importProfile(pack(fixture, fixture), digest), /Duplicate/)
})

test('reject malformed, excessive, unversioned, executable and unsafe data, even in unrelated entries', () => {
  const other = catalog.profiles[0]
  for (const text of [
    '<script>',
    'x'.repeat(262145),
    'null',
    '[]',
    '{}',
    JSON.stringify(fixture),
    JSON.stringify({ status: 'unverified', candidate: fixture }),
    pack(null),
    pack(fixture, { ...other, script: 'alert(1)' }),
    pack(fixture, other, other),
    pack(fixture).replace('"version":1', '"version":2'),
    pack(fixture).replace('"version":1', '"version":2,"version":1'),
    pack(fixture).replace('"version":1', '"version":1,"__proto__":{}'),
    ...[
      { name: '<img onerror=alert(1)>' },
      { name: '   ' },
      { mode: '\u202eabc' },
      { sha256: 'bad' },
      { trigger: { ...fixture.trigger, code: 'doSomething()' } },
      { guard: { address: '1FFFF', equals: '0000' } },
      { button: 'eval()' },
      { clickFrames: 13 },
      { x: { ...fixture.x, type: 'uint16', address: '1ffff' } },
      { y: { ...fixture.y, address: '0040' } },
      { x: { ...fixture.x, max: { address: '1FFFE', subtract: 2 } } },
      { display: { ...fixture.display, scaleX: 0 } },
      { inputs: '000 000' },
      { bytes: [1, 2] },
    ].map((fields) => pack({ ...fixture, ...fields })),
  ])
    assert.throws(() => importProfile(text, digest))
})

test('per-ROM override survives reopen, never modifies the bundle and falls back on removal', async () => {
  const db = memory()
  for (const builtin of [undefined, fixture]) {
    const open = () => profileStore(digest, builtin ? pack(builtin) : pack(), () => db)
    const a = open()
    assert.equal(a.source, builtin ? 'Built-in' : 'None')
    let active
    const apply = (p) => {
      active = p
    }
    await a.change(local, apply)
    assert.deepEqual(active, compileProfile(local))
    assert.equal(db.values.size, 1)
    const b = open()
    assert.equal(b.source, 'Local')
    assert.ok(b.same(Object.fromEntries(Object.entries(local).reverse())))
    assert.equal(profileStore(catalog.profiles[0].sha256, pack(), () => db).source, 'None')
    await b.change(fixture, apply)
    assert.equal(open().record.name, fixture.name)
    await b.change(null, apply)
    assert.equal(db.values.size, 0)
    assert.deepEqual(active, builtin ? compileProfile(fixture) : null)
    assert.deepEqual(open().record, builtin)
  }
})

test('bad storage, stale tabs, invalid replacements and failed runtime changes preserve the last choice', async () => {
  const db = memory(),
    open = () => profileStore(digest, pack(fixture), () => db)
  const a = open(),
    stale = open()
  const apply = () => {}
  await a.change(local, apply)
  await assert.rejects(stale.change(fixture, apply), /elsewhere/)
  await assert.rejects(a.change(catalog.profiles[0], apply), /Wrong ROM/)
  await assert.rejects(a.change({ ...local, button: 'invalid' }, apply), /Invalid/)
  await assert.rejects(
    a.change(null, () => {
      throw Error('offline')
    }),
    /offline/,
  )
  assert.deepEqual(open().record, local)
  const key = [...db.values.keys()][0]
  db.setItem(key, 'broken')
  const corrupt = open()
  assert.equal(corrupt.source, 'Built-in')
  assert.ok(corrupt.removable && corrupt.warning)
  await corrupt.change(null, apply)
  assert.equal(db.values.size, 0)
  const blocked = profileStore(digest, pack(fixture), () => {
    throw Error('disabled')
  })
  assert.equal(blocked.source, 'Built-in')
  await assert.rejects(blocked.change(local, apply), /storage/)
  db.setItem = () => {
    throw Error('quota')
  }
  await assert.rejects(open().change(local, apply), /storage/)
  assert.deepEqual(open().record, fixture)
})

for (const file of ['player.wasm', 'player-simd.wasm']) {
  test(
    file + ' changing handlers clears pending clicks without resetting the timeline or rewind',
    () => {
      const c = load(cartridge(), file),
        t = playback(c)
      const p = compileProfile(fixture)
      for (let i = 0; i < 35; i++) t.run(0, 0)
      const before = t.action('save')
      t.action('profile', p)
      assert.deepEqual(t.action('save'), before)
      const point = { x: 170, y: 100, click: true }
      const ram = () => new DataView(c.memory.buffer, c.wram())
      t.point(point)
      t.run(0, 0)
      assert.equal(ram().getUint8(64), 170)
      assert.equal(ram().getUint8(0), 1)
      t.point({ ...point, x: 12 })
      t.action('profile', compileProfile(local))
      t.run(0, 0)
      assert.equal(ram().getUint8(0), 0)
      assert.equal(ram().getUint8(64), 170)
      t.action('profile', null)
      t.point({ ...point, x: 20 })
      t.run(0, 0)
      assert.equal(ram().getUint8(64), 170)
      assert.equal(t.action('rewind').position, 30)
      assert.equal(ram().getUint8(64), 0)
      t.action('movie', new Uint16Array(4))
      assert.throws(() => t.action('profile', p), /Cannot change/)
      assert.throws(() => playback(c, true).action('profile', p), /Cannot change/)
    },
  )
}
