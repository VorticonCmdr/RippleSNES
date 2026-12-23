import test from 'node:test'
import assert from 'node:assert/strict'
import { files, session, sameState } from './gsu-session.js'
import { probe, host, transfer, report } from './cx4-rom.js'

export const irqRom = (pal) => host(pal, ({write,read,wait,code}) => {
  write(0x7f51,0)
  write(0x7f4f,0)
  code.push(0xcb) // WAI with IRQ masked, wake on STOP without vectoring
  read(0x7f5e,16)
  write(0x7f5e,0)
  read(0x7f53,17)
  code.push(0xad,0x12,0x42,0x10,0xfb)
  write(0x7f51,1)
  write(0x7f4f,0)
  wait()
  read(0x7f5e,18)
  write(0x7f51,0)
  write(0x7f4f,0)
  wait()
  read(0x7f5e,19)
  write(0x7f51,1)
  read(0x7f5e,20)
}, [[0xfc00]])

for (const pal of [false,true]) {
  test((pal ? 'PAL' : 'NTSC') + ' suspended DMA restores at its byte and wait state', () => {
    const [a,b] = files.map(f => session(f,transfer(pal,3072,true),probe,8))
    a.t.run(0,0)
    const mid = a.save()
    assert.equal(new Uint8Array(a.c.memory.buffer,a.c.wram(),3)[1],0x41)
    const data = Buffer.from(mid.bytes)
    const start = data.readUInt32LE(8)-3171
    const ram = data.subarray(start,start+3072)
    assert.equal(ram[0],19)
    assert.ok(ram.subarray(32).every(v=>v===0))
    b.restore(mid)
    sameState(mid,b.save())
    for (const p of [a,b]) {
      p.t.run(0,0)
      const final = Buffer.from(p.save().bytes)
      for (let i=0; i<3072; ++i) assert.equal(final[start+i],(i*37+19)&255)
    }
    sameState(a.save(),b.save())
    a.t.action('rewind')
    sameState(mid,a.save())
  })

  test((pal ? 'PAL' : 'NTSC') + ' WAI wakes at STOP and the IRQ line survives a flag clear', () => {
    const [a,b] = files.map(f => session(f,irqRom(pal),probe,8))
    a.t.run(0,0)
    assert.deepEqual(report(a.c,2),[2,0])
    const mid = a.save()
    const bytes = Buffer.from(mid.bytes)
    // Device payload + cart IRQ line. Only the pending status bit was cleared.
    assert.equal(bytes[bytes.readUInt32LE(8)-3171-71-1034-20-17-1],1)
    b.restore(mid)
    sameState(mid,b.save())
    for (const p of [a,b]) {
      p.t.run(0,0)
      assert.deepEqual(report(p.c,5),[2,0,0,2,0])
    }
    sameState(a.save(),b.save())
  })
}
