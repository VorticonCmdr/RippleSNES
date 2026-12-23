// G67. Keep both versions live, swap states and compare complete frames.
import assert from 'node:assert/strict'
import { files, session, sameState } from './gsu-session.js'
import { cartridge, route } from './alpha-input.js'
import { stress } from './sdd1-stress.js'
import { host } from './sdd1-rom.js'

function remap(large) {
  return host(large,large,({code,rom,write,read,channel,dest})=>{
    for (let i=0;i<4;i++) rom[0x1234+(i<<20)] = i+10
    const start = code.length
    // Cycle the low mirror and high window while CPU reads and both
    // normal and fixed DMA share the same logical ROM page.
    for (const page of [0,1,2,3,7,15,128]) {
      write(0x4805,page)
      read(0x209234,0x10+page%16)
      read(0xd01234,0x20+page%16)
      dest(0x10000)
      channel(1,0xd01234,64,0,0x18)
      write(0x420b,2)
      channel(1,0xd01234,257,9,0x18)
      write(0x4800,2)
      write(0x4801,2)
      write(0x420b,2)
    }
    code.push(0x4c,start&255,128+(start>>8))
  })
}

function compare(file, rom, pads, name) {
  const [a,b] = ['g66','site'].map(root=>session(file,rom,'build/g67/'+root,9))
  const ram = p => Buffer.from(p.c.memory.buffer,p.c.wram(),131072)
  for (const [i,pair] of pads.entries()) {
    assert.deepEqual(a.t.run(...pair),b.t.run(...pair))
    assert.ok(a.video().equals(b.video()),'picture at '+(i+1))
    assert.ok(ram(a).equals(ram(b)),'WRAM at '+(i+1))
    const state = a.save()
    sameState(state,b.save())
    if (i<10 || i%100===99) {
      b.c.reset()
      b.restore(state)
      sameState(state,b.save())
      a.restore(b.save())
    }
  }
  console.log('PASS', name,file,pads.length)
}
for (const file of files) {
  for (const large of [false,true]) compare(file,remap(large),Array(40).fill([0,0]),'remap '+large)
  compare(file,stress(),Array(120).fill([0,0]),'decode')
  if (process.argv[2]) compare(file,cartridge(process.argv[2]),route(),'Versus')
}
