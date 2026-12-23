// Test helpers for G32. Use the same timeline as the worker and main player.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { playback } from '../web/playback.js'

export const site = process.env.RIPPLE_SITE || 'build/site'
export const files = ['player.wasm', 'player-simd.wasm']

export function session(file, rom, root = site, mapper = 5, initialize) {
  const wasm = new WebAssembly.Module(readFileSync(root + '/' + file))
  assert.deepEqual(WebAssembly.Module.imports(wasm), [])
  const c = new WebAssembly.Instance(wasm).exports
  function load(bytes) {
    new Uint8Array(c.memory.buffer, c.rom_buffer(), bytes.length).set(bytes)
    return c.load_rom(bytes.length)
  }
  assert.equal(initialize ? initialize(c, rom) : load(rom), mapper)
  const t = playback(c)
  const video = () => Buffer.from(
    c.memory.buffer, c.framebuffer(), 4 * c.frame_width() * c.frame_height(),
  )
  const save = () => t.action('save')
  const restore = (state) => t.action('restore', state)
  return { c, t, load, video, save, restore }
}

// Inspect the version 4/5/6 save, without adding instrumentation to the Wasm.
// The device is last in the LakeSnes section, before player extensions.
export function device({ bytes }) {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length)
  assert.equal(b[12], 5)
  const version = b.readUInt32LE(25)
  assert.ok(version >= 4 && version <= 6)
  const end = b.readUInt32LE(8)
  const pixels = end - (version >= 5 ? 40 : 36), timing = pixels - 45, registers = timing - 568
  return {
    active: !!(b.readUInt16LE(registers + 32) & 0x20),
    cpu: !!b.readBigUInt64LE(timing),
    rom: !!b.readBigUInt64LE(timing + 8),
    ram: !!b.readBigUInt64LE(timing + 16),
    row: !!b[pixels + 3],
    pixel: !!b.readBigUInt64LE(end - 8),
  }
}

export function sameState(a, b) {
  assert.equal(a.position, b.position)
  assert.ok(Buffer.from(a.bytes.buffer, a.bytes.byteOffset, a.bytes.length).equals(b.bytes),
    'state differs at frame ' + a.position)
}
