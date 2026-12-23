import test from 'node:test'
import assert from 'node:assert/strict'
import { compare } from './spc7110-trace.js'

test('completed product, quotient, remainder and status against ares',()=>{
  const scripts=[0,1].map(sign=>io=>{
    io(46,254+sign)
    for (const x of [0,1,0x8000,0xffff,0x87654321,0xffffffff])
      for (const y of [0,1,3,32768,65535])
        for (const reg of [38,36]) {
          for (let n=0;n<4;n++) io(32+n,x>>>(8*n)&255)
          io(reg,y&255)
          io(reg+1,y>>8)
          io(255)
          for (let i=40;i<48;i++) io(i)
        }
  })
  assert.equal(compare(scripts,'b4fdeb74a3a6acfcd142e1541bcd0d296aa31305344832264ddc50f88aaca671'),960)
})
