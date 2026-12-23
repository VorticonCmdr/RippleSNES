import { cartridge } from './cartridge.js'

const root = process.env.RIPPLE_SDD1 || 'build/g61'
export const control = root + '/g60'
export const probe = process.env.RIPPLE_SDD1_PLAYER ? process.env.RIPPLE_SITE || 'build/site' : root + '/probe'

export function image(pal = false, large = false) {
  const rom = cartridge(1, pal, 0, large ? 0x600000 : 0x400000)
  rom.set([0x32, large ? 0x45 : 0x43, large ? 13 : 12, large ? 3 : 0, pal ? 2 : 1, 0x33], 0x7fd5)
  return rom
}

// Generated 65C816 program. The lower 8 KiB are also the WRAM mirror.
export function host(pal, large, main) {
  const rom = image(pal, large), code = [0x78]
  const addr = a => [a & 255, a >> 8 & 255, a >> 16]
  const write = (a,v) => code.push(0xa9,v,0x8f,...addr(a))
  const read = (a,i) => code.push(0xaf,...addr(a),0x85,i)
  function channel(i, source, size, mode = 8, port = 0x80) {
    const fields = [mode, port, ...addr(source), size & 255, size >> 8]
    fields.forEach((v,j) => write(0x4300 + 16*i + j, v))
  }
  function dest(i) {
    addr(i).forEach((v,j) => write(0x2181+j,v))
  }
  main({ rom, code, write, read, channel, dest })
  if (code.length > 0x4000) throw Error('Generated program overlaps data')
  rom.set([...code, 0x80, 0xfe])
  return rom
}

export function mapProgram(pal, large) {
  const expected = []
  const rom = host(pal, large, ({rom, write, read, channel, dest}) => {
    function check(a, value) {
      read(a, 16 + expected.length)
      expected.push(value)
    }
    for (let i=0; i<(large ? 6 : 4); ++i) rom[(i<<20)+0x1234] = 0x20+i
    for (let i=0; i<4; ++i) {
      check(0x804804+i,i)
      check(0xc01234+(i<<20),0x20+i)
      write(0xbf4804+i,0x70 | (3-i))
      check(0x4804+i,3-i)
      check(0xc01234+(i<<20),0x23-i)
    }
    check(0x209234,0x21)
    write(0x4805,0xff)
    check(0x4805,0x8f)
    check(0x209234,0x20)
    check(0xa09234,0x21)
    write(0x804807,0x80)
    check(0xa09234,0x20)
    check(0xd01234,0xd0) // absent socket, open bus from the long address
    check(0x401234,0x40)
    for (const i of [2,3,8,15]) {
      rom[0x4800+i] = 0x70+i
      write(0x4800+i,0xff)
      check(0x814800+i,0x70+i)
    }
    write(0x804800,0xa5)
    write(0x4801,0x5a)
    check(0x4800,0xa5)
    check(0x3f4801,0x5a)
    write(0x6000,0x61)
    write(0x73ffff,0xc3)
    check(0x806000,large ? 0x61 : 0x80)
    check(0x702000,large ? 0x61 : 0x70)
    check(0xbf7fff,large ? 0xc3 : 0xbf)
    check(0x740000,0x74)
    if (large) for (let i=4; i<8; ++i) {
      write(0x4806,i)
      check(0xe01234,0x24+(i&1))
    }
    dest(16 + expected.length)
    channel(2, 0xc01234, 1, 0)
    write(0x420b,4)
    expected.push(0x23)
  })
  return {rom, expected}
}

export function storageRom(pal, large) {
  const rom = host(pal,large,({code,dest,write,channel})=>{
    write(0x6000,0x5a)
    write(0x7fff,0xa5)
    dest(0x10000)
    channel(1,0xc80000,17)
    write(0x4800,2)
    write(0x4801,2)
    write(0x420b,2)
    code.push(0x4c,0,0x80)
  })
  rom.copy(rom,0x100,0,0x100)
  rom.set([0,0x81],0x7ffc)
  rom.set(cartridge().subarray(0,0x100))
  return rom
}
