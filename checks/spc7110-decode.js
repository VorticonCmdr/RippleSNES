import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { files, session } from './gsu-session.js'
import { image, probe } from './spc7110-rom.js'
import { data, reference } from './spc7110-trace.js'

test('all depths, seek, stride, fragmented pulls, restart and short input',()=>{
  const cores=files.map(f=>session(f,image(),probe,10).c)
  const hash=createHash('sha256')
  for (const mode of [0,1,2]) {
    for (const [skip,step,fill,n] of [[0,1,null,32769],[37,3,null,1001],
      [3,0,null,65],[0,1,255,519],[0,1,0,519]]) {
      const rom=fill===null ? Buffer.from(data) : Buffer.alloc(1<<20,fill)
      rom.set([mode,0,0,4])
      const ops=[132,0,139,3,135,step,133,skip,134,0,255,0]
      let expected=process.env.SPC_REFERENCE ?
        reference(rom,Buffer.concat([Buffer.from(ops),Buffer.alloc(2*n)])) : null
      for (const c of cores) {
        const size=rom.length-4
        const src=Buffer.from(c.memory.buffer,c.rom_buffer(),size+65536)
        src.set(rom.subarray(4))
        for (const chunks of [[n],[1,6,9,15,2,69]]) {
          assert.equal(c.spc_start(size,mode,skip,step),1)
          const out=Buffer.alloc(n)
          for(let offset=0,i=0;offset<n;i++) {
            const count=Math.min(chunks[i%chunks.length],n-offset)
            const next=c.spc_pull(count)
            assert.ok(next>0 && next<=size)
            src.copy(out,offset,size,size+count)
            offset+=count
          }
          expected??=out
          assert.ok(out.equals(expected),'depth '+mode+' at '+out.findIndex((b,i)=>b!==expected[i]))
        }
      }
      hash.update(expected)
    }
  }
  for(const c of cores) {
    assert.equal(c.spc_start(1024,3,0,1),0)
    assert.equal(c.spc_pull(1),-1)
    for (const length of [0,1,2,7,32]) {
      c.spc_start(length,2,0,1)
      assert.equal(c.spc_pull(65536),-1)
      assert.equal(c.spc_pull(1),-1)
    }
  }
  assert.equal(hash.digest('hex'),'8cda0555f5e6c14bad9ddc30de8b449e0a716f77cc2d2e5ea51869f0f400a0fd')
})
