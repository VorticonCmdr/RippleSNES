import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { files } from './gsu-session.js'
import { vectors } from './sdd1-vectors.js'
import { cartridge } from './alpha-input.js'

const args = process.argv.slice(2)
const path = args.find(arg => arg !== '--reference')
const decoders = files.map(file => {
  const wasm = new WebAssembly.Module(readFileSync('build/g62/probe/' + file))
  assert.deepEqual(WebAssembly.Module.imports(wasm), [])
  return new WebAssembly.Instance(wasm).exports
})
function decode(c,input,n,split) {
  const base = c.rom_buffer()
  new Uint8Array(c.memory.buffer,base,input.length).set(input)
  assert.ok(c.sdd1_start(input.length))
  const out = Buffer.alloc(n)
  let pos = 0, used = 0, index = 0
  while (pos < n) {
    const count = split ? Math.min(n-pos, [1,2,13,257,31,16,4095][index++ % 7]) : n
    used = c.sdd1_pull(count)
    assert.ok(used >= 1 && used <= input.length)
    out.set(new Uint8Array(c.memory.buffer,base+input.length,count),pos)
    pos += count
  }
  return {out,used}
}

function check(input,n) {
  const ref = args.includes('--reference') ?
    execFileSync('build/g62/reference',[String(n)],{input}) : decode(decoders[0],input,n,false).out
  assert.equal(ref.length,n)
  for (const c of decoders) {
    const {out,used} = decode(c,input,n,true)
    assert.equal(out.compare(ref),0,'output for mode ' + (input[0] >> 4))
    const whole = decode(c,input,n,false)
    assert.equal(whole.out.compare(ref),0)
    assert.equal(whole.used,used)
    // The final byte is required. Exhaustion stops the probe until restart.
    assert.equal(c.sdd1_start(used-1),1)
    assert.equal(c.sdd1_pull(n),-1)
    assert.equal(c.sdd1_pull(1),-1)
    assert.equal(c.sdd1_start(0),0)
    assert.equal(c.sdd1_start(c.rom_capacity()),0)
  }
  return ref
}
const hash = createHash('sha256')
let bytes = 0
for (const [input,n] of vectors()) {
  hash.update(check(input,n))
  bytes += n
}
// Produced by the pinned G28 ares checkout through sdd1-ares.cpp.
assert.equal(hash.digest('hex'),'938ec939b44e869f7490620f017e046b294c9e819b949fce8ab62c8ccf190f8c')
console.log('PASS 64 streams,', bytes, 'bytes, both Wasm builds, whole and split reads')
if (path) {
  const input = cartridge(path).subarray(0x1a1c01,0x1a1c01+32768)
  const out = check(input,2048)
  assert.equal(createHash('sha256').update(out).digest('hex'),
    '42ff1a8081b352e5675273702211fcb1527eb9de593fe1f56c24c7d01b87d051')
  console.log('PASS first local transfer,', out.length, 'bytes')
}
