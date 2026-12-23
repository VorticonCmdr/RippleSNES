import test from 'node:test'
import assert from 'node:assert/strict'
import { files, session, sameState } from './gsu-session.js'
import { boardName } from '../web/loader.js'
import { cartridge } from './cartridge.js'
import { layouts, host, image, wram, probe, control } from './spc7110-rom.js'

for (const file of files) {
  test(file+' SPC7110 admission, G67 rejection, bad headers and swaps',()=>{
    const a = session(file,cartridge(),control,1), b = session(file,cartridge(),probe,1)
    for (const size of layouts) for (const pal of [true,false]) {
      const rom = image(size,pal)
      assert.equal(a.load(rom),0)
      assert.equal(boardName(a.c.cartridge_board()),size===4?'SPC7110 with RTC':'SPC7110')
      assert.equal(b.load(Buffer.concat([Buffer.alloc(512),rom])),10)
      assert.equal(b.c.cartridge_model(),size)
      assert.equal(b.c.battery_size(),8192)
      assert.equal(b.c.is_pal(),+pal)
      b.c.run_frame(0,0)
      const before = b.save()
      for (const [offset,bad] of [[21,0x31],[22,size===4?0xf5:0xf9],[23,14],[24,4],[28,0],[61,0]]) {
        const pos = 0xffc0+offset, old = rom[pos]
        rom[pos]=bad
        assert.equal(b.load(rom),0)
        rom[pos]=old
      }
      assert.equal(b.load(rom.subarray(0,-32768)),0)
      rom.copy(rom,0x7fc0,0xffc0,0x10000)
      rom[0]=0x78
      assert.equal(b.load(rom),0)
      sameState(before,b.save())
      assert.equal(b.load(cartridge()),1)
      a.c.reset()
      a.c.run_frame(0,0)
      b.c.run_frame(0,0)
      sameState(a.save(),b.save())
    }
  })
}
for (const size of layouts) for (const pal of [true,false]) {
  test('SPC7110 windows and SRAM '+size+' MiB data, PAL='+pal,()=>{
    const expected=[]
    const rom=host(size,pal,({rom,write,read,dma})=>{
      const check=(a,v)=>{read(a,expected.length+16);expected.push(v)}
      for (let i=0;i<=size;++i) for (const offset of [0,0x9234,0xfffff])
        rom[(i<<20)+offset]=0x30+i
      check(0x809234,0x30)
      check(0xcfffff,0x30)
      check(0x401234,0x40)
      for (const [i,v] of [0,0,1,2,0].entries()) check(0xbf4830+i,v)
      check(0xefffff,0x31)
      write(0x804834,2)
      for(let i=0;i<3;i++) {
        const page=3-i, value=0x31+(page%size)
        write(0x4831+i,0xf8|page)
        check(0x804831+i,page)
        check(0xd00000+(i<<20),value)
        check(0xdfffff+(i<<20),value)
        check(0x109234+(i<<20),value)
        check(0x909234+(i<<20),value)
      }
      write(0x4831,4)
      check(0xd00000,0)
      write(0x4834,3)
      check(0xd00000,0x31)
      write(0x4834,255)
      check(0x4834,7)
      check(0xd00000,0x30)
      write(0x6000,0xff)
      check(0x6000,0)
      write(0x4830,255)
      check(0x4830,0x87)
      check(0x806000,0)
      write(0xbf6000,0x57)
      write(0x307fff,0xab)
      write(0x4830,0)
      write(0x6000,0)
      check(0x6000,0)
      write(0x4830,128)
      check(0x006000,0x57)
      check(0x807fff,0xab)
      dma(0xe09234,1,16+expected.length,0)
      expected.push(0x31+(2%size))
    })
    const runs=files.map(f=>session(f,rom,probe,10))
    for (const p of runs) {
      for(const reset of [p.c.reset,p.c.power_on]){
        reset()
        p.t.run(0,0)
        assert.deepEqual([...wram(p,16,expected.length)],expected)
      }
      p.c.reset()
      assert.equal(new Uint8Array(p.c.memory.buffer,p.c.battery_buffer(),1)[0],0x57)
      p.c.power_on()
      p.t.run(0,0)
    }
    sameState(...runs.map(p=>p.save()))
    runs[1].restore(runs[0].save())
    sameState(...runs.map(p=>p.save()))
  })
}
