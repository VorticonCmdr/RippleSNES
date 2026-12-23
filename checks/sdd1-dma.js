import test from 'node:test'
import assert from 'node:assert/strict'
import { files, session } from './gsu-session.js'
import { host, probe } from './sdd1-rom.js'

export function board(p) {
  const b = Buffer.from(p.save().bytes), end = b.readUInt32LE(8)
  return b.subarray(end - (b.readUInt32LE(25) === 2 ? 55 : 122),end)
}
function check(p, counts) {
  const d = board(p)
  assert.equal(d[54],0)
  if (p.c.sdd1_trace) {
    const trace = new Uint32Array(p.c.memory.buffer,p.c.sdd1_trace(),20)
    assert.deepEqual([...trace.slice(0,8)],counts)
    assert.equal(trace[16],counts.reduce((m,n,i)=>n ? m | (1<<i) : m,0))
  }
  return d
}
const source = 0xc80000
for (const file of files) {
  test(file+' overlapping sources, channel order, completion and rearm',()=>{
    const rom = host(false,false,({rom,dest,write,read,channel})=>{
      rom[0x80000] = 0x37
      dest(0x1000)
      for (let i=0;i<8;i++) channel(i,source,i+1)
      write(0x4800,0xff)
      write(0x4801,0xff)
      read(source,16)
      write(0x420b,0x55)
      read(0x4801,17)
      write(0x420b,0xaa)
      read(0x4801,18)
      channel(5,source,3)
      write(0x420b,32)
      read(0x4355,19)
      write(0x4801,32)
      channel(5,source,3)
      write(0x420b,32)
      read(0x4801,20)
      read(0x4800,21)
    })
    const p = session(file,rom,probe,9)
    p.t.run(0,0)
    assert.deepEqual([...new Uint8Array(p.c.memory.buffer,p.c.wram()+16,6)],[0x37,0xaa,0,0,0,255])
    const d = check(p,[1,2,3,4,5,9,7,8])
    for (let i=0;i<8;i++) {
      assert.equal(d.readUInt32LE(6+i*6),source)
      assert.equal(d.readUInt16LE(10+i*6),0)
    }
    const w = new Uint8Array(p.c.memory.buffer,p.c.wram()+0x1000,42)
    assert.deepEqual([...w.slice(36,39)],[0x37,0x37,0x37])
    assert.deepEqual([...w.slice(39)],[...w.slice(3,6)])
  })
  test(file+' CPU, HDMA, increment, decrement, reverse, low ROM and masks',()=>{
    const rom = host(true,true,({rom,dest,channel,write,read})=>{
      rom.set([1,0x0f,0],0x80000)
      dest(0x1000)
      for (const [i,mode] of [0,16,136,8,8,8,8,8].entries())
        channel(i,i===3 ? 0x108001 : source+(i===1?1:0),2,mode,i===6 ? 0 : 128)
      write(0x4800,0xef)
      write(0x4801,0xdf)
      read(source,16)
      write(0x420b,0xbf)
      write(0x420c,0x40)
    })
    const p = session(file,rom,probe,9)
    for (let i=0;i<3;i++) p.t.run(0,0)
    const d = check(p,[0,0,0,0,0,0,0,2])
    assert.equal(d[1],0x5f)
    for (let i=0;i<7;i++) assert.equal(d.readUInt16LE(10+i*6),2)
    assert.deepEqual([...new Uint8Array(p.c.memory.buffer,p.c.wram()+0x1000,4)],[1,15,15,1])
  })
  test(file+' zero count completes after 65536 reads',()=>{
    const rom = host(false,false,({dest,channel,write})=>{
      dest(0x10000)
      channel(7,source,0)
      write(0x4800,128)
      write(0x4801,128)
      write(0x420b,128)
    })
    const p = session(file,rom,probe,9)
    for (let i=0;i<3;i++) p.t.run(0,0)
    const d = check(p,[0,0,0,0,0,0,0,65536])
    assert.equal(d[1],0)
    assert.equal(d.readUInt16LE(52),0)
  })
}
