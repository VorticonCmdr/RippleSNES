import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { files, session, sameState } from './gsu-session.js'
import { host, probe, wram } from './spc7110-rom.js'

export function rtcIO({code,read,write},script) {
  function pause() { code.push(...Array(9).fill(0xea)) }
  function send(v) { write(0x4841,v); pause() }
  function seek(mode,i) {
    write(0x4840,0)
    write(0x4840,1)
    send(mode)
    send(i)
  }
  return {
    set(i,values) { seek(3,i); for (const v of values) send(v) },
    get(i,offset,count=1) {
      seek(12,i)
      for (let j=0;j<count;j++) { read(0x4841,offset+j); pause() }
    },
  }
}

const start=[9,5,9,5,3,2,8,2,2,0,4,2,3,2,0,4]
const clock=c=>Buffer.from(c.memory.buffer,c.rtc_buffer(),16)
for (const f of files) {
  test(f+' Epson serial protocol and ready delay',()=>{
    const rom=host(4,false,io=>{
      const serial=rtcIO(io)
      serial.set(0,start)
      serial.get(0,0,16)
      io.write(0x4840,0)
      io.write(0x4840,1)
      io.write(0x4841,12)
      io.read(0x4842,16)
      io.read(0x4842,17)
    })
    const p=session(f,rom,probe,10)
    p.c.run_frame(0,0)
    const actual=wram(p,0,18)
    assert.deepEqual([...actual],[...start,0,128])
    if (process.env.SPC_REFERENCE) {
      const ops=[]
      function seek(mode) { ops.push(128,0,128,1,129,mode,64,8,129,0,64,8) }
      seek(3)
      for(const v of start) ops.push(129,v,64,8)
      seek(12)
      for (let i=0;i<16;i++) ops.push(1,0,64,8)
      ops.push(128,0,128,1,129,12,64,4,2,0,64,4,2,0)
      assert.deepEqual(actual,execFileSync('build/g69/rtc',[],{input:Buffer.from(ops)}))
    }
  })
  test(f+' fixed time, leap day, year rollover, stop and resume, reset and replacement',()=>{
    const idle=(size,pal)=>host(size,pal,()=>{})
    const p=session(f,idle(1,false),probe,10), c=p.c
    assert.equal(c.rtc_buffer(),0)
    assert.equal(c.rtc_load(1),0)
    function load(reg,elapsed=0) {
      clock(c).set(reg)
      assert.equal(c.rtc_load(elapsed),1)
    }
    for (const pal of [true,false]) {
      assert.equal(p.load(idle(4,pal)),10)
      assert.deepEqual([...clock(c)],[0,0,0,0,0,0,1,0,1,0,0,0,6,2,0,4])
      load(start)
      p.t.run(0,0)
      const before=p.save()
      const run=()=>{ for(let i=0;i<(pal?51:61);i++) c.run_frame(0,0) }
      run()
      const leap=[0,0,0,0,0,0,9,2,2,0,4,2,4,2,0,4]
      assert.deepEqual([...clock(c)],leap)
      const after=p.save()
      p.restore(before)
      run()
      sameState(after,p.save())
      c.reset()
      assert.deepEqual([...clock(c)],leap)
      load([...start.slice(0,15),6],86400)
      run()
      assert.equal(clock(c)[0],9)
      load(start,86401)
      assert.deepEqual([...clock(c).slice(0,12)],[0,0,0,0,0,0,1,0,3,0,4,2])
      load([...start.slice(0,6),1,3,2,1,9,9,5,2,0,4],1)
      assert.deepEqual([...clock(c)],[0,0,0,0,0,0,1,0,1,0,0,0,6,2,0,4])
    }
    assert.equal(p.load(idle(2,false)),10)
    assert.equal(c.rtc_buffer(),0)
  })
}
