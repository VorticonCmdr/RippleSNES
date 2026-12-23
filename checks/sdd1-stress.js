import { host } from './sdd1-rom.js'
import { randomStream } from './sdd1-vectors.js'

// A forced-blank loop sends a fresh stream to VRAM each iteration.
export function stress() {
  return host(false,false,({rom,code,write,channel})=>{
    rom.set(randomStream(1654639,40000),0x80000)
    write(0x2115,128)
    write(0x4800,1)
    const start = code.length
    channel(0,0xc80000,4096,9,0x18)
    write(0x4801,1)
    write(0x420b,1)
    code.push(0x4c,start&255,128+(start>>8))
  })
}
