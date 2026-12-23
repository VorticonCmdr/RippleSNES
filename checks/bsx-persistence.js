import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { files, sameState } from './gsu-session.js'
import { scene } from './bsx-scene.js'
import { start, wram, bios, size } from './bsx-rom.js'
import { bsxLoader, mountBSX, exportBSX } from '../web/bsx.js'
import { playback, replay } from '../web/playback.js'

function active(erase) {
  const rom = bios(({ read, write, code }) => {
    write(0x0c5000, 128)
    write(0x0d5000, 128)
    write(0x0e5000, 128)
    write(0x2188, 2)
    write(0x218b, 1)
    write(0x218c, 1)
    read(0x218b, 32)
    read(0x218c, 33)
    write(0x085000, 0)
    write(0xc00000, erase ? 0x20 : 0x40)
    if (erase) write(0xc00000, 0xd0)
    write(0x4016, 1)
    code.push(0xad, 0x16, 0x40, 0x29, 1, 0xf0, 0xf9)
    write(0x0e5000, 128)
    read(0x085000, 34)
    read(0x218c, 35)
    if (!erase) write(0xc00008, 0x3c)
    read(0xc00000, 36)
    write(0xc00000, 255)
    read(0xc00008, 37)
  })
  return { rom, pack: Buffer.alloc(size, erase ? 0 : 255), receiver: 2 }
}
for (const erase of [false, true])
  test('restore partial MCC, packet and ' + (erase ? 'erase' : 'program'), () => {
    const media = active(erase)
    const [a, b] = files.map((f) => start(f, media))
    a.t.run(0, 0)
    const snapshot = a.save()
    b.restore(snapshot)
    for (let i = 0; i < 21; i++) {
      for (const p of [a, b]) p.t.run(+(i === 20), 0)
    }
    sameState(a.save(), b.save())
    assert.deepEqual([...wram(a, 32, 6)], [16, 128, 0, 129, 128, erase ? 255 : 60])
    const final = b.save()
    for (const pos of [1, 34, 32 + 64 + 4 + 556, 32 + 64 + 4 + 556 + 68 + size + 524288 + 1]) {
      const bad = structuredClone(snapshot)
      const end = Buffer.from(bad.bytes).readUInt32LE(8)
      bad.bytes[end - pos] ^= 255
      assert.throws(() => b.restore(bad))
      sameState(b.save(), final)
    }
    a.t.action('rewind')
    sameState(a.save(), snapshot)
  })
test('pack, seed and save binding, prediction and movie restart', async () => {
  const { rom, pack } = scene()
  const prepare = bsxLoader(createHash('sha1').update(rom).digest('hex'))
  const media = await prepare({ bios: rom, pack, slot: 'pack' })
  const [a, b] = files.map((file) => start(file))
  const id = await mountBSX(a.c, media)
  assert.equal(await mountBSX(b.c, media), id)
  a.t = playback(a.c)
  b.t = playback(b.c)
  b.t.action('ahead', true)
  for (let i = 0; i < 3; i++) {
    a.t.run(0, 0)
    b.t.run(0, 0)
  }
  const snapshot = a.t.action('save')
  sameState(snapshot, b.t.action('save'))
  const saved = exportBSX(a.c, media)
  assert.equal(saved.pack.bytes[0xf1234], 54)
  assert.equal(saved.town.bytes[0], 90)
  await assert.rejects(mountBSX(a.c, media, { pack: { ...saved.pack, id: 'bad' } }))
  sameState(snapshot, a.t.action('save'))
  const movie = JSON.stringify([
    { sha256: id, pal: false, mapper: 19, inputs: '000 000\n000 000\n000 000' },
  ])
  const mask = (sha256) => replay(movie, { sha256, pal: false, mapper: 19 })
  for (const [options, previous] of [
    [{ seed: 1 }, {}],
    [{}, saved],
    [{ packId: '0'.repeat(64) }, {}],
  ]) {
    const changed = await mountBSX(b.c, { ...media, ...options }, previous)
    assert.throws(() => mask(changed))
    const timeline = playback(b.c)
    assert.throws(() => timeline.action('restore', snapshot))
    timeline.run(0, 0)
    if (previous.pack) assert.deepEqual([...wram(b, 32, 2)], [90, 54])
  }
  const timeline = async () => {
    const sha = await mountBSX(b.c, media)
    const t = playback(b.c)
    t.action('movie', mask(sha))
    for (let i = 0; i < 3; i++) t.run(1, 1)
    return Buffer.from(b.c.memory.buffer, b.c.rom_buffer(), b.c.save_state()).slice()
  }
  assert.ok(Buffer.from(snapshot.bytes).equals(await timeline()))
})
