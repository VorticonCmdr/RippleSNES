import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { holdout, matrix } from '../lab/matrix.js'
import { trainingRoms } from '../lab/train.js'
import { cartridge } from './cartridge.js'
import { padText, parsePads, sha, select, suite } from '../lab/suite.js'

test('both 12-bit masks survive LF or CRLF and reject malformed rows', () => {
  const masks = [
    [4095, 0],
    [1, 2048],
    [256, 42],
  ]
  assert.deepEqual(parsePads(padText(masks).replaceAll('\n', '\r\n')), masks)
  for (const s of ['', '000 0100', '000  200', '000 xyz', '000 001\n\n'])
    assert.throws(() => parsePads(s))
})

test('replays resolve relative to their manifest and bind to the exact input', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'ripple-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const manifest = join(dir, 'saved.ripple.json')
  const rom = cartridge()
  writeFileSync(join(dir, 'local.sfc'), rom)
  writeFileSync(join(dir, 'input.txt'), '00f 003\n')
  const base = { id: 'local', rom: 'local.sfc', mapper: 1, pal: false, sha256: sha(rom) }
  const get = (fields) => {
    writeFileSync(manifest, JSON.stringify([{ ...base, ...fields }]))
    return select(manifest, 'local')[0].frames
  }
  assert.deepEqual(get({ pads: 'input.txt' }), [[15, 3]])
  assert.deepEqual(get({ inputs: 'fff 000' }), [[4095, 0]])
  assert.throws(() => get({ pads: 'input.txt', inputs: '000 000' }))
  assert.throws(() => get({ id: 'pads', inputs: '000 000' }))
  assert.throws(() => get({ sha256: 'bad', inputs: '000 000' }), /digest mismatch/)
})

test('G2 holds out training inputs even with a copier header', () => {
  const hashes = trainingRoms().map((rom) => sha(rom))
  const headered = Buffer.concat([Buffer.alloc(512), cartridge()])
  assert.throws(() => holdout([{ id: 'renamed', rom: headered }], hashes), /training/)
  assert.throws(() => holdout(select(null, 'pads'), hashes), /training/)
  holdout(select(null, 'lo-tiles-ntsc,hi-modes-pal,noise'), hashes)
  assert.throws(() => holdout([], []), /Missing/)
  assert.equal(new Set(hashes).size, 2)
  assert.deepEqual(matrix({}).variants, ['stock', 'mode1', 'events', 'both'])
  assert.throws(() => matrix({ variants: 'os' }), /requires/)
})

test('G3 adds distinct bus workloads without changing the G1 and G2 suites', () => {
  const cases = suite(null, { g3: true })
  assert.deepEqual(
    cases.map(({ id }) => id),
    [...select(null).map(({ id }) => id), 'bus-copy', 'dma-stream'],
  )
  const [copy, stream] = cases.slice(-2)
  assert.notEqual(sha(copy.rom), sha(stream.rom))
  assert.equal(copy.frames.length, 1000)
  assert.equal(stream.frames.length, 1000)
  assert.throws(() => matrix({ g2: true, g3: true }), /one matrix/)
})

test('G5 adds a separate composition program and preserves all G4 inputs', () => {
  const cases = suite(null, { g5: true })
  const mix = cases.find(({ id }) => id === 'layer-mix')
  const inputs = (items) => items.map(({ id, rom }) => [id, sha(rom)])
  assert.deepEqual(inputs(cases.filter((item) => item !== mix)), inputs(suite(null, { g4: true })))
  assert.equal(mix.frames.length, 1000)
  assert.notEqual(sha(mix.rom), sha(cases[0].rom))
  assert.throws(() => matrix({ g4: true, g5: true }), /one matrix/)
})

test('G6 retains G5 inputs and adds a distinct raster switching program', () => {
  const cases = suite(null, { g6: true })
  const inputs = (items) => items.map(({ id, rom }) => [id, sha(rom)])
  const prior = suite(null, { g5: true })
  assert.deepEqual(inputs(cases.filter(({ id }) => id !== 'raster-mix')), inputs(prior))
  assert.equal(new Set(cases.map(({ rom }) => sha(rom))).size, cases.length)
  assert.throws(() => matrix({ g2: true, g6: true }), /one matrix/)
})

test('G7 adds a distinct echo-only sound program and preserves all G6 inputs', () => {
  const cases = suite(null, { g7: true })
  const inputs = (items) => items.map(({ id, rom }) => [id, sha(rom)])
  const prior = suite(null, { g6: true })
  assert.deepEqual(inputs(cases.filter(({ id }) => id !== 'echo')), inputs(prior))
  assert.equal(new Set(cases.map(({ rom }) => sha(rom))).size, cases.length)
  assert.throws(() => matrix({ g6: true, g7: true }), /one matrix/)
})

test('G8 adds a looping BRR instrument and preserves all G7 inputs', () => {
  const cases = suite(null, { g8: true })
  const inputs = (items) => items.map(({ id, rom }) => [id, sha(rom)])
  const prior = suite(null, { g7: true })
  assert.deepEqual(inputs(cases.filter(({ id }) => id !== 'brr')), inputs(prior))
  assert.equal(new Set(cases.map(({ rom }) => sha(rom))).size, cases.length)
  assert.throws(() => matrix({ g7: true, g8: true }), /one matrix/)
})

test('G9 appends two distinct interpreter programs to the G8 corpus', () => {
  const cases = suite(null, { g9: true })
  const inputs = (items) => items.map(({ id, rom }) => [id, sha(rom)])
  assert.deepEqual(inputs(cases.slice(0, -2)), inputs(suite(null, { g8: true })))
  assert.deepEqual(cases.slice(-2).map(({ id }) => id), ['cpu-loop', 'ram-code'])
  assert.equal(new Set(cases.map(({ rom }) => sha(rom))).size, cases.length)
  assert.throws(() => matrix({ g8: true, g9: true }), /one matrix/)
})

test('the SIMD loader requests only supported modules and recovers from missing or invalid builds', async (t) => {
  const { loadCore, supportsSimd } = await import('../web/loader.js')
  const empty = Uint8Array.of(0, 97, 115, 109, 1, 0, 0, 0)
  const seen = []
  let problem
  t.mock.method(globalThis, 'fetch', async (file) => {
    seen.push(file)
    const fault = file === 'player-simd.wasm' && problem
    return new Response(fault === 'invalid' ? new Uint8Array(4) : empty, {
      status: fault === 'missing' ? 404 : 200,
      headers: { 'Content-Type': 'application/wasm' },
    })
  })
  t.mock.method(console, 'warn', () => {})
  assert.equal(supportsSimd(), true)
  await loadCore(false)
  assert.deepEqual(seen.splice(0), ['player.wasm'])
  await loadCore(true)
  assert.deepEqual(seen.splice(0), ['player-simd.wasm'])
  for (problem of ['invalid', 'missing']) {
    await loadCore(true)
    assert.deepEqual(seen.splice(0), ['player-simd.wasm', 'player.wasm'])
  }
  t.mock.method(WebAssembly, 'validate', () => false)
  await loadCore(true)
  assert.deepEqual(seen, ['player.wasm'])
})
