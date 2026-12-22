// Optional local smoke check. Only summary results leave the process.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { boardName } from '../web/loader.js'
import { playback } from '../web/playback.js'

const [mario, later, dsp] = process.argv.slice(2)
if (!mario) throw Error('Usage: node checks/gsu-local.js MARIO [later-Super-FX [DSP-1]]')
const site = process.env.RIPPLE_SITE || 'build/g28/site'
let first
for (const file of ['player.wasm', 'player-simd.wasm']) {
  const wasm = new WebAssembly.Module(readFileSync(site + '/' + file))
  const c = new WebAssembly.Instance(wasm).exports
  function load(path) {
    const bytes = readFileSync(path)
    new Uint8Array(c.memory.buffer, c.rom_buffer(), bytes.length).set(bytes)
    return c.load_rom(bytes.length)
  }
  assert.equal(load(mario), 5)
  const t = playback(c)
  for (let frame = 0; frame < 180; frame++) t.run(0, 0)
  const state = t.action('save').bytes
  if (first) assert.ok(Buffer.from(first).equals(state), 'scalar and SIMD states differ')
  first = state
  for (const [path, name] of [[later, 'Super FX'], [dsp, 'DSP-1']]) {
    if (!path) continue
    assert.equal(load(path), 0)
    assert.equal(boardName(c.cartridge_board()), name)
    assert.ok(Buffer.from(state).equals(t.action('save').bytes), 'rejection changed the state')
    console.log(file, 'rejected unsupported', name)
  }
}
console.log('PASS matching MARIO states at 180 frames')
