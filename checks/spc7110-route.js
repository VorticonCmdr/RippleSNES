import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { files, session } from './gsu-session.js'
import { scene } from './spc7110-scene.js'
import { layouts, probe, wram } from './spc7110-rom.js'
import { replay } from './flight-snes9x.js'
import { differences, picture } from './flight-metrics.js'

test('generated NTSC scene, controller and two calendar events',async()=>{
  const digest=createHash('sha256')
  const pads=Uint16Array.from({length:130},(_,i)=>+(i>=20 && i<40))
  for(const size of layouts) {
    const rom=scene(size)
    const players=files.map(f=>session(f,rom,probe,10))
    let previous
    const changes=[]
    function frame(f,pixels,pcm,trace) {
      if (pcm) assert.ok(pcm.length && !pcm.some(Boolean))
      for (const p of players) {
        const audio=p.t.run(pads[f-1],0)
        assert.ok(audio.length && !audio.some(Boolean))
        const data=wram(p,0x10000,1040)
        const video=picture(new Uint32Array(p.c.memory.buffer,p.c.framebuffer()+8192,256*224))
        const where='layout '+size+' frame '+f
        trace??=data
        pixels??=video
        assert.ok(data.equals(trace),where+' first report byte '+data.findIndex((b,i)=>b!==trace[i]))
        assert.equal(differences(video,pixels),0,where)
        assert.equal(data[1038],pads[f-1])
        assert.equal(data[1039],size===4 ? +(f>=62)+ +(f>=122) : 0)
      }
      const normalized=Uint16Array.from(pixels,v=>v&0xffdf)
      if (!previous || differences(previous,normalized)) changes.push(f)
      previous=normalized
      digest.update(trace).update(normalized)
    }
    if (process.env.SPC_REFERENCE) await replay(rom,pads,frame,'spc')
    else for (let f=1;f<=pads.length;f++) frame(f)
    assert.deepEqual(changes,size===4 ? [1,2,21,41,62,122] : [1,2,21,41])
  }
  assert.equal(digest.digest('hex'),'ea31df363ddcb7fbd4877cfe789a1500fa863d5a83859e2ffbae09acd37858ab')
})
