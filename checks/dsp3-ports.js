import { spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { program, probe, data, status, wram } from './dsp3-rom.js'
import { session, files } from './gsu-session.js'

export function oracle(input) {
  const r = spawnSync('build/g116/dsp3-reference', [], {
    input: Buffer.from(input),
    maxBuffer: 128 << 20,
    timeout: 15000,
  })
  assert.equal(r.status, 0, String(r.stderr))
  return r.stdout
}
// Generate ordinary 65C816 port accesses and replay the same operations
// on the isolated reference. Never send malformed fixtures to the oracle.
export function ports(script, { pal = false, reference = true } = {}) {
  const traffic = [],
    expected = []
  const rom = program(pal, (h) => {
    const send = (...args) => {
      for (const v of args) {
        h.write(data, v)
        traffic.push(1, v & 255)
      }
    }
    const word = (...args) => {
      for (const v of args) send(v, v >> 8)
    }
    function receive(tag, v) {
      h.read(tag ? status : data, 0x10000 + expected.length)
      traffic.push(tag, 0)
      expected.push(v)
    }
    const sr = (v) => receive(2, v)
    const byte = (v) => receive(0, v)
    const get = (...args) => {
      for (const v of args) {
        byte(v & 255)
        byte((v >> 8) & 255)
      }
    }
    function block(n) {
      h.dma(data, n, 0x10000 + expected.length, 8)
      for (let i = 0; i < n; i++) {
        traffic.push(0, 0)
        expected.push(undefined)
      }
    }
    script({ send, word, get, sr, byte, block, h })
    h.write(0x7e0010, 91)
  })
  const ref = reference && process.env.DSP3_REFERENCE ? oracle(traffic) : null
  let result
  for (const file of files) {
    const p = session(file, rom, probe, 16)
    for (let i = 0; i < 32 && !wram(p, 16, 1)[0]; i++) p.c.run_frame(0, 0)
    assert.equal(wram(p, 16, 1)[0], 91)
    const out = Buffer.from(wram(p, 0x10000, expected.length))
    for (const [i, v] of expected.entries()) {
      if (v !== undefined) assert.equal(out[i], v, 'read ' + i)
      if (ref) assert.equal(out[i], ref[i], 'reference read ' + i)
    }
    if (result) assert.deepEqual(result, out)
    result = out
  }
  return result
}
