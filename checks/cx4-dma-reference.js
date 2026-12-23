import assert from 'node:assert/strict'
import { buildAdapter, referencePorts } from './flight-snes9x.js'
import { files, session } from './gsu-session.js'
import { probe, transfer, report } from './cx4-rom.js'

buildAdapter()
for (const pal of [true,false]) {
  for (const n of [1,32,257,2048,3072]) {
    const rom = transfer(pal,n)
    const ref = [...referencePorts(rom,pal)]
    assert.deepEqual(ref, Array.from({length:32}, (_,i) => (Math.floor(i*(n-1)/31)*37+19)&255))
    for (const f of files) {
      const p = session(f,rom,probe,8)
      for (let i=0; i<4; ++i) p.c.run_frame(0,0)
      assert.deepEqual(report(p.c,32),ref)
    }
    console.log('PASS', pal ? 'PAL' : 'NTSC', n, 'bytes transferred, 32 matching samples')
  }
}
