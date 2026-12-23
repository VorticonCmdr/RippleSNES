import test from 'node:test'
import assert from 'node:assert/strict'
import { cartridge } from './cartridge.js'
import { files, session, sameState } from './gsu-session.js'
import { image, mapProgram, probe, control } from './sdd1-rom.js'
import { boardName } from '../web/loader.js'

for (const file of files) {
  test(file + ' S-DD1 admission, copier header, G60 rejection and swaps', () => {
    const a = session(file, cartridge(), control, 1)
    const b = session(file, cartridge(), probe, 1)
    for (const pal of [false,true]) for (const large of [false,true]) {
      const rom = image(pal,large)
      for (const cart of [rom,Buffer.concat([Buffer.alloc(512),rom])]) {
        assert.equal(a.load(cart),0)
        assert.equal(boardName(a.c.cartridge_board()),'S-DD1')
        assert.equal(b.load(cart),9)
        assert.equal(b.c.cartridge_model(),large ? 2 : 1)
        assert.equal(b.c.battery_size(),large ? 8192 : 0)
        assert.equal(b.c.is_pal(),+pal)
        assert.ok(b.c.run_frame(1,0))
        assert.equal(b.load(cartridge()),1)
        assert.equal(b.c.battery_size(),0)
        a.c.reset()
        assert.equal(a.c.run_frame(0,0),b.c.run_frame(0,0))
        assert.ok(a.video().equals(b.video()))
        sameState(a.save(),b.save())
      }
    }
  })
  test(file + ' S-DD1 rejects inconsistent sizes, headers and ambiguous boards atomically', () => {
    const p = session(file,image(),probe,9)
    p.t.run(0,0)
    const before = p.save()
    for (const large of [false,true]) {
      for (const [offset,v] of [[21,0x22],[22,large?0x43:0x45],[23,11],[24,1],[28,0],[61,0]]) {
        const bad = image(false,large)
        bad[0x7fc0+offset] = v
        assert.equal(p.load(bad),0)
      }
      assert.equal(p.load(image(false,large).subarray(0,-32768)),0)
    }
    const tie = image()
    tie.copy(tie,0x8000,0,0x8000)
    tie[0xffd9] = 2
    assert.equal(p.load(tie),0)
    tie[0xffd9] = 1
    tie[0xffdc] ^= 1
    tie[0xffde] ^= 1
    assert.equal(p.load(tie),0)
    sameState(before,p.save())
    tie.copy(tie,0xffc0,0x7fc0,0x8000)
    assert.equal(p.load(tie),9)
  })
}
for (const pal of [false,true]) for (const large of [false,true]) {
  test('S-DD1 bank selection, register masks, mirrors, DMA and reset ' + [pal,large], () => {
    const {rom, expected} = mapProgram(pal,large)
    const [a,b] = files.map(f => session(f,rom,probe,9))
    for (const p of [a,b]) {
      for (const reset of [p.c.reset,p.c.power_on]) {
        reset()
        if (large) assert.equal(new Uint8Array(p.c.memory.buffer,p.c.battery_buffer(),1)[0],0)
        p.t.run(0,0)
        assert.deepEqual([...new Uint8Array(p.c.memory.buffer,p.c.wram()+16,expected.length)],expected)
        if (large) {
          p.c.reset()
          assert.equal(new Uint8Array(p.c.memory.buffer,p.c.battery_buffer(),1)[0],0x61)
          p.c.run_frame(0,0)
        }
      }
    }
    sameState(a.save(),b.save())
    b.restore(a.save())
    sameState(a.save(),b.save())
  })
}
