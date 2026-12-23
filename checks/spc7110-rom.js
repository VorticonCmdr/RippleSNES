import { cartridge } from './cartridge.js'
import { site } from './gsu-session.js'

export const stage = Number(process.env.RIPPLE_SPC || 68)
const root = 'build/g' + stage
export const probe = stage >= 75 ? site : root + '/probe'
export const control = stage >= 75 ? 'build/g75/g67' : root + '/g67'
export const layouts = [1,2,4] // installed data ROM in MiB

export function image(size=1, pal=false) {
  const rom = cartridge(2,pal,0,(1+size)<<20)
  rom.set([0x3a,size===4?0xf9:0xf5,11+Math.log2(size),3,pal?2:0,0x33],0xffd5)
  return rom
}

// Generated HiROM host with 8-bit registers. Use real CPU and DMA ports.
export function host(size, pal, program, rom = image(size,pal), start = 0x8000) {
  const code = [0x78]
  const addr = a => [a&255,a>>8&255,a>>16&255]
  function write(a,v,n=1) {
    for (let i=0;i<n;++i) code.push(0xa9,v>>>(8*i)&255,0x8f,...addr(a+i))
  }
  function read(a,i) { code.push(0xaf,...addr(a),0x8f,...addr(0x7e0000+i)) }
  function dma(source,count,dest,mode=8,port=0x80) {
    if (port===0x80) write(0x2181,dest,3)
    write(0x4300,mode)
    write(0x4301,port)
    write(0x4302,source,3)
    write(0x4305,count,2)
    write(0x420b,1)
  }
  program({rom,code,addr,write,read,dma})
  if (code.length>0x7f00) throw Error('Host overlaps header')
  rom.set([...code,0x80,0xfe],start)
  return rom
}

export function wram(p,start,n) {
  return Buffer.from(p.c.memory.buffer,p.c.wram()+start,n)
}

export function storageRom(pal,size) {
  const rom=host(size,pal,({write,read,code})=>{
    write(0x4830,128)
    write(0x6000,0x5a)
    write(0x7fff,0xa5)
    write(0x4804,0)
    write(0x4806,0)
    read(0x4800,0x10000)
    if (size===4) {
      write(0x4840,1)
      write(0x4841,12)
      code.push(...Array(9).fill(0xea))
      write(0x4841,0)
    }
    code.push(0x4c,0,0x80)
  })
  rom.copy(rom,0x8100,0x8000,0x8100)
  rom.set([0,0x81],0xfffc)
  rom.set(cartridge().subarray(0,0x100),0x8000)
  return rom
}
