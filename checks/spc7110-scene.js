import { sound } from '../lab/suite.js'
import { host } from './spc7110-rom.js'
import { randomStream } from './sdd1-vectors.js'

// Original 65C816 display test. The controller scrolls a field of decoded
// tiles. On the clock board the seconds digit moves it vertically as well.
export function scene(size,stress='') {
  return host(size,false,({rom,code,read,write,dma})=>{
    const report=0x10400
    const base=0x100000
    rom.set(randomStream(7110,65536),base)
    rom.set([2,0,0,4],base)
    for (let i=0;i<1024;i++) rom.writeUInt16LE(i%32,0x1000+i*2)
    if (stress==='audio') {
      const upload=sound(true)
      code.push(...upload.subarray(0,upload.indexOf(Buffer.from([0x80,0xfe]))))
    }
    write(0x2100,128)
    write(0x2105,1)
    write(0x2107,0x10)
    write(0x210b,0)
    write(0x212c,1)
    write(0x2121,0)
    for (let i=0;i<16;i++) {
      write(0x2122,(i*2)|((i&7)<<5))
      write(0x2122,124-i*6)
    }
    write(0x2115,128)
    write(0x2116,0x1000,2)
    dma(0xc01000,2048,0,1,0x18)
    function request() {
      write(0x4801,0,3)
      write(0x4804,0)
      write(0x4809,1024,2)
      write(0x4805,0,2)
    }
    request()
    for (let i=1;i<=11;i++) read(0x4800+i,report+i)
    dma(0x4800,1024,0x10000)
    read(0x4809,report+12)
    read(0x480a,report+13)
    write(0x2116,0,2)
    dma(0x7f0000,1024,0,1,0x18)
    function send(v) { write(0x4841,v); code.push(...Array(9).fill(0xea)) }
    function select(mode) {
      write(0x4840,0)
      write(0x4840,1)
      send(mode)
      send(0)
    }
    if (size===4) {
      select(3)
      for (const v of [0,0,0,0,2,1,8,2,2,0,4,2,3]) send(v)
    }
    write(0x7f0400,0x71)
    write(0x7f040e,0,2)
    write(0x4830,128)
    write(0x4016,1)
    write(0x2100,15)
    const loop=0x8000+code.length
    code.push(0xad,0x12,0x42,0x30,0xfb,0xad,0x12,0x42,0x10,0xfb)
    code.push(0xad,0x16,0x40,0x29,1,0x8f,14,4,127,0x8d,0,0x60,
      0x0a,0x0a,0x8d,13,33)
    write(0x210d,0)
    if (size===4) {
      select(12)
      read(0x4841,report+15)
      code.push(0x8d,14,33)
      write(0x210e,0)
    }
    if (stress==='load') { request(); dma(0x4800,1024,0x10000) }
    if (stress==='decode') { request(); dma(0x500000,8192,0x12000) }
    if (stress==='ports') { write(0x4811,4,3); dma(0x4810,8192,0x12000) }
    if (stress==='rom') dma(0xd00000,8192,0x12000,0)
    if (stress==='dma') dma(0xc01000,8192,0x12000,0)
    code.push(0x4c,loop&255,loop>>8)
  })
}
