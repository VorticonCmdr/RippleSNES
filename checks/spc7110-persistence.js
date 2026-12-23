import test from 'node:test'
import assert from 'node:assert/strict'
import { session, files, sameState } from './gsu-session.js'
import { layouts, probe, storageRom } from './spc7110-rom.js'
import { batteryClock, readBattery, saveBattery } from '../web/storage.js'

for (const size of layouts) test('cross-build SPC7110 state and rollback '+size,()=>{
  const rom=storageRom(size===2,size)
  const [a,b]=files.map(f=>session(f,rom,probe,10))
  a.t.run(0,0)
  const save=a.save(), bytes=Buffer.from(save.bytes), end=bytes.readUInt32LE(8)
  const base=end-(size===4 ? 249 : 209)
  assert.equal(bytes.readUInt32LE(25),0x4b00+size)
  assert.equal(bytes[base+148],1) // one byte into a tile
  if (size===4) assert.equal(bytes[base+226],2) // selected for reading
  b.restore(save)
  sameState(save,b.save())
  b.t.action('ahead',true)
  for (let i=0;i<64;i++) {
    assert.deepEqual(a.t.run(i&1,0),b.t.run(i&1,0))
    sameState(a.save(),b.save())
  }
  a.t.action('rewind')
  while (a.save().position>1) a.t.action('rewind')
  sameState(save,a.save())
  b.restore(a.save())
  const corrupt=[[25-base,0],[-9,0],[-1,1],[0,16],[1,8],[8,128],[22+7,2],
    [36,1],[47,128],[55,4],[56,1],[57,4],[62,1],[70,53],[145,3],[146,0],
    [148,32],[181,0],[201,0]]
  if (size===4) corrupt.push([209,16],[225,4],[226,5],[228,16],[229,2],[237,100],[245,1])
  for (const [i,v] of corrupt) {
    const bad={...save,bytes:save.bytes.slice()}
    assert.notEqual(bad.bytes[base+i],v,'field '+i)
    bad.bytes[base+i]=v
    assert.throws(()=>b.restore(bad),/Incompatible/,'field '+i)
    sameState(save,b.save())
  }
  // Place the boundary 12 clocks before a multiply completes. The native
  // harness also captures this state on the real register write path.
  const pending=Buffer.from(save.bytes)
  const due=pending.readBigUInt64LE(74)+12n
  pending.writeBigUInt64LE(due,base-9)
  pending.writeBigUInt64LE(due,base+36)
  pending[base+29]=129
  pending[base+30]=42
  for(const p of [a,b]) {
    p.restore({...save,bytes:pending})
    p.t.run(0,0)
    assert.equal(p.save().bytes[base+22],42)
  }
  sameState(a.save(),b.save())
  assert.equal(b.load(storageRom(false,size===1 ? 2 : 1)),10)
  assert.throws(()=>b.restore(save),/Invalid|Incompatible/)
})

test('offline seconds enter once, isolated movie starts with fixed time',()=>{
  const storage=new Map()
  globalThis.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)}
  try {
    const p=session(files[0],storageRom(false,4),probe,10)
    const ram=new Uint8Array(8192).fill(17)
    const at=new Date(2024,1,28,23,59,59).getTime()
    saveBattery('a',ram,{...batteryClock(null,at),at})
    const meta={}
    assert.deepEqual(readBattery('a',8192,meta),ram)
    assert.equal(readBattery('b',8192,{}),undefined)
    assert.equal(batteryClock(meta,at-1000).elapsed,0)
    p.t.action('battery',ram)
    p.t.action('calendar',batteryClock(meta,at+1000))
    assert.deepEqual([...p.t.changed().rtc.slice(0,8)],[0,0,0,0,0,0,9,2])
    assert.equal(p.t.changed(),undefined)
    for (let i=0;i<61;i++) p.t.run(0,0)
    assert.equal(p.t.changed().rtc[0],1)
    const digits=()=>[...new Uint8Array(p.c.memory.buffer,p.c.rtc_buffer(),16)]
    assert.deepEqual(digits().slice(0,8),[1,0,0,0,0,0,9,2])
    p.t.run(0,0)
    const before=p.save()
    assert.throws(()=>p.t.action('calendar',batteryClock(meta,at+1000)))
    p.restore(before)
    sameState(before,p.save())
    p.t.action('movie',new Uint32Array(2))
    assert.deepEqual(digits().slice(0,8),[0,0,0,0,0,0,1,0])
    assert.equal(p.t.changed(),undefined)
    assert.throws(()=>p.t.action('calendar',batteryClock(meta,at)))
  } finally { delete globalThis.localStorage }
})
