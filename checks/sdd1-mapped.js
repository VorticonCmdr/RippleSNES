// Re-run all independent G62 vectors through the uninstrumented player.
// The read stays fixed while the compressed cursor advances through ROM.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { files, session } from './gsu-session.js'
import { host } from './sdd1-rom.js'
import { vectors, digest } from './sdd1-vectors.js'

for (const file of files) test(file+' all 64 ares streams through fixed DMA',()=>{
  let p
  const hash = createHash('sha256')
  for (const [input,n] of vectors()) {
    const rom = host(false,false,({rom,dest,write,channel})=>{
      rom.set(input,0x112345)
      dest(0x10000)
      write(0x4807,1)
      channel(3,0xf12345,n&65535)
      write(0x4800,8)
      write(0x4801,8)
      write(0x420b,8)
    })
    if (!p) p = session(file,rom,undefined,9)
    else assert.equal(p.load(rom),9)
    for (let i=0;i<(n===65536 ? 3 : 1);i++) p.c.run_frame(0,0)
    hash.update(new Uint8Array(p.c.memory.buffer,p.c.wram()+0x10000,n))
  }
  assert.equal(hash.digest('hex'),digest)
})
