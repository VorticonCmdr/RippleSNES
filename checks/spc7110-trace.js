import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { session, files } from './gsu-session.js'
import { host, wram, probe } from './spc7110-rom.js'
import { randomStream } from './sdd1-vectors.js'

export const data = randomStream(0x7110,1<<20)
export function reference(input,ops) {
  return execFileSync('build/g69/reference',[],{input:Buffer.concat([input,Buffer.from(ops)])})
}

// The same register script executes on the 65C816 and in ares. A fence
// allows pending work to finish on both sides before results are read.
export function compare(scripts,digest) {
  const sums = files.map(()=>createHash('sha256'))
  let total=0
  for(const script of scripts) {
    const ops=[]
    let count=0
    const rom=host(1,false,({rom,write,read,code})=>{
      rom.set(data,1<<20)
      script((i,v)=>{
        if (i===255) {
          code.push(...Array(8).fill(0xea))
          ops.push(255,0)
        } else if (v===undefined) {
          read(0x4800+i,0x10000+count++)
          ops.push(i,0)
        } else {
          write(0x804800+i,v)
          ops.push(128+i,v)
        }
      })
    })
    total+=count
    const expected=process.env.SPC_REFERENCE ? reference(data,ops) : null
    for(const [j,file] of files.entries()) {
      const p=session(file,rom,probe,10)
      for(let f=0;f<3;f++) p.c.run_frame(0,0)
      const actual=wram(p,0x10000,count)
      if (expected) assert.ok(actual.equals(expected),'trace offset '+actual.findIndex((b,i)=>b!==expected[i]))
      sums[j].update(actual)
    }
  }
  for(const h of sums) assert.equal(h.digest('hex'),digest)
  return total
}
