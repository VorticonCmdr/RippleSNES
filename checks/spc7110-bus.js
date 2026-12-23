import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { files, session } from './gsu-session.js'
import { host, probe, wram } from './spc7110-rom.js'
import { data, reference } from './spc7110-trace.js'

test('interleaved ports, fixed and incrementing DMA, restart and counter wrap',()=>{
  const hash=createHash('sha256')
  for (const mode of [0,1,2,3]) {
    const input=Buffer.from(data)
    input.set([mode,1,0x23,0x45],0x104)
    const ops=[]
    const rom=host(1,false,({rom,write,read,dma})=>{
      rom.set(input,1<<20)
      for(const [i,v] of [[1,0],[2,1],[3,128],[4,1],[5,11],[7,2],[11,255],[9,0],[10,16],[6,0]]) {
        write(0x4800+i,v)
        ops.push(128+i,v)
      }
      ops.push(255,0)
      let n=0
      function sample(a,reg=a&15) {
        read(a,0x10000+n++)
        ops.push(reg,0)
      }
      sample(0x480c)
      sample(0x480c)
      sample(0x804800)
      sample(0x50ffff,0)
      sample(0x588888,8)
      for (const [source,count,flags] of [[0x4800,2019,8],[0x501234,2081,0]]) {
        dma(source,count,0x10000+n,flags)
        n+=count
        ops.push(...Array(2*count).fill(0))
        sample(0x4800)
        sample(0x4809)
        sample(0x480a)
      }
      write(0x4806,0)
      ops.push(134,0,255,0)
      sample(0x4800)
    })
    let expected=process.env.SPC_REFERENCE ? reference(input,ops) : null
    for (const f of files) {
      const p=session(f,rom,probe,10)
      p.c.run_frame(0,0)
      const actual=wram(p,0x10000,4112)
      expected??=actual
      assert.ok(actual.equals(expected),'mode '+mode+' at '+actual.findIndex((b,i)=>b!==expected[i]))
      assert.equal(actual[0],mode===3 ? 0 : 128)
      assert.equal(actual[2],actual.at(-1))
    }
    hash.update(expected)
  }
  assert.equal(hash.digest('hex'),'488a21e85b3f286377819a2d26368d9ca791b9c86b452afe70618bff95675124')
})
