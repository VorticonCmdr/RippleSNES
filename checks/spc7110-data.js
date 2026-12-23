import test from 'node:test'
import assert from 'node:assert/strict'
import { compare } from './spc7110-trace.js'

test('all 128 data modes, register side effects, wrap and write order',()=>{
  const scripts=Array.from({length:16},(_,group)=>io=>{
    function access(i,v) {
      io(0x10+i,v)
      for(let r=1;r<=8;++r) io(0x10+r)
    }
    for(let n=0;n<8;n++) {
      const mode=8*group+n
      access(8,mode|128)
      access(1,n%2 ? 0xfe : 0)
      access(2,n%2 ? 0xff : 0)
      access(3,n%2 ? 0xff : 0)
      access(6,0xfd)
      access(7,255)
      for(const i of [4,5,5,4]) {
        access(i,i===4 ? 0xfe : 0xff)
        access(0)
        access(10)
      }
      access(0)
    }
  })
  assert.equal(compare(scripts,'d7e3245fbd60059135f62e418afd612efd1bf8ecee64fafdffb0dd6fdc19800b'),20608)
})
