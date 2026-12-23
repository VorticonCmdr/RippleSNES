import test from 'node:test'
import assert from 'node:assert/strict'
import { vectors } from './dsp2-vectors.js'
import { data, probe, program, wram } from './dsp2-rom.js'
import { files, session } from './gsu-session.js'
import { replay } from './flight-snes9x.js'

const product = (a,b) => {
  const dst = Buffer.alloc(4)
  dst.writeUInt32LE(a*b)
  return [[9, a&255, a>>8, b&255, b>>8],dst]
}
test('16-bit products including high bits and parser recovery', async () => {
  const edges = [0,1,2,3,255,256,32767,32768,32769,65534,65535]
  const cases = edges.flatMap(a=>edges.map(b=>product(a,b)))
  let seed = 1987
  const next = () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0) >>> 16
  for (let i=0;i<1024;i++) cases.push(product(next(), next()))
  for (const op of [7,8,15]) {
    const row = product(2,3)
    row[0].unshift(op)
    cases.push(row)
  }
  await vectors(cases)
})

function scaled(n,m) {
  const pixels = Array.from({length:n}, (_,i) => (i%15+1).toString(16)).join('')
  const step = n<=m ? 65536 : Math.floor(131072*n/(2*m+1))
  const dst = Array.from({length:m*2}, (_,i) => pixels[Math.floor(step*i/65536)] || '0')
  return [[13,n,m,...Buffer.from(pixels+(n%2?'0':''),'hex')],Buffer.from(dst.join(''),'hex')]
}

test('scale fixed-point positions, extremes, odd counts and restart', async () => {
  for (const [n,m] of [[3,1],[4,2],[5,3],[7,10],[127,1],[254,127],[255,255],[255,1]]) {
    await vectors([scaled(n,m), product(65535,65535)])
  }
  const cases = []
  for (const n of [1,2,3,4,5,11,16,63,255])
    for (const m of [1,2,5,15,127,255]) cases.push(scaled(n,m),product(n,m))
  await vectors(cases,false)
})

test('out-of-range samples never expose an earlier payload', async () => {
  const rom = program(false, ({write,read}) => {
    for (const v of [6,4,0xff,0xff,0xff,0xff]) write(data,v)
    for (let i=0;i<4;i++) read(data,16)
    for (const v of [13,4,2,0x12,0x34]) write(data,v)
    read(data,0x10000)
    read(data,0x10001)
  })
  for (const f of files) {
    const p=session(f,rom,probe,12)
    p.t.run(0,0)
    assert.deepEqual([...wram(p,0x10000,2)],[0x12,0x40])
  }
  if (process.env.DSP2_REFERENCE)
    await replay(rom,new Uint16Array(2),(f,v,a,t)=>{
      if(f===2) assert.deepEqual([...t.subarray(-1040,-1038)],[0x12,0x4f])
    },'dungeon')
})
