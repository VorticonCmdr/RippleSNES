import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { files, session, sameState } from './gsu-session.js'
import { host, probe } from './sdd1-rom.js'
import { randomStream } from './sdd1-vectors.js'

// Generated with build/g62/reference 4097, using the stream below.
const digest = '5e80d90efe59517f9323fdcdd7493ed0362846dec6810f71276500819e8b13dc'
for (const large of [false,true]) for (const address of [0xe0fffe,0xeffffe,0xfffffe]) {
  test('mapped compressed cursor '+address.toString(16)+' large='+large,()=>{
    const rom = host(large,large,({rom,channel,write,dest})=>{
      const page = large ? 4 : 2
      const window = (address>>20)&3
      const start = (page<<20)+(address&0xfffff)
      const input = randomStream(1654639,40000)
      rom.set(input.subarray(0,2),start)
      rom.set(input.subarray(2),address===0xe0fffe ? start+2 : 1<<20)
      write(0x4804+window,page)
      write(0x4804+((window+1)&3),1)
      dest(0x12000)
      channel(1,address,4097)
      write(0x4800,2)
      write(0x4801,2)
      write(0x420b,2)
    })
    const runs = files.map(file=>session(file,rom,probe,9))
    for (const p of runs) {
      p.t.run(0,0)
      const w = new Uint8Array(p.c.memory.buffer,p.c.wram()+0x12000,4097)
      assert.equal(createHash('sha256').update(w).digest('hex'),digest)
    }
    sameState(...runs.map(p=>p.save()))
  })
}

test('ordinary LoROM fixed DMA still matches G60',async()=>{
  const { control } = await import('./sdd1-rom.js')
  const rom = host(false,false,({dest,channel,write})=>{
    dest(0x16000)
    channel(1,0xc89000,4096)
    write(0x420b,2)
  })
  rom.set([0x20,0],0x7fd5)
  rom[0x241000] = 0xa5
  for (const file of files) {
    const [a,b] = [control,probe].map(root=>session(file,rom,root,1))
    for (const p of [a,b]) {
      p.t.run(0,0)
      assert.ok(new Uint8Array(p.c.memory.buffer,p.c.wram()+0x16000,4096).every(x=>x===0xa5))
    }
    sameState(a.save(),b.save())
  }
})
