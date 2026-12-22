import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync as read, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { discover } from '../lab/discovery.js'
import { sha } from '../lab/suite.js'
import { matchProfile } from '../web/pointing.js'
import { cartridge } from './cartridge.js'
import { cursorRom } from './cursor-rom.js'

const site = process.env.RIPPLE_SITE || 'build/site'
const wasm = (file) => new WebAssembly.Module(read(join(site, file)))
const scalar = wasm('player.wasm')
const simd = wasm('player-simd.wasm')

function input(rom = cursorRom(), pal = false) {
  const movie = JSON.stringify([
    {
      rom: 'unused.sfc',
      mapper: 1,
      pal,
      sha256: sha(rom),
      inputs: '000 000\n'.repeat(12),
    },
  ])
  return { rom, movie, module: scalar }
}
function complete(draft) {
  return {
    ...draft,
    name: 'Test cursor',
    mode: 'Test',
    trigger: { pc: '00:9000', directPage: 0 },
    guard: { address: '0020', equals: '0000' },
    x: { ...draft.x, max: 225 },
    y: { ...draft.y, max: 360 },
    button: 'A',
    clickFrames: 1,
  }
}
test('a shadow is discarded, a 16-bit carry is retained and headerless IDs agree', () => {
  const rom = cursorRom()
  const draft = discover(input(rom))
  assert.equal(draft.status, 'unverified')
  assert.deepEqual(draft.evidence.fieldsTested, [2, 1])
  assert.deepEqual(draft.candidate.x, { address: '1DA39', type: 'uint8', max: null })
  assert.deepEqual(draft.candidate.y, { address: '0C85', type: 'uint16', max: null })
  assert.deepEqual(draft.evidence.y, [234, 250, 266])
  assert.deepEqual(draft.evidence.shifts, [-32, 32, -32, 32])
  assert.deepEqual(discover(input(Buffer.concat([Buffer.alloc(512), rom]))), draft)
  assert.throws(
    () => matchProfile({ version: 1, profiles: [draft.candidate] }, sha(rom)),
    /Invalid/,
  )
  const pal = discover({ ...input(cursorRom({ pal: true }), true), module: simd, hold: 12 })
  assert.deepEqual(pal.evidence.shifts, [-24, 24, -24, 24])
  assert.deepEqual(pal.candidate.y, draft.candidate.y)
})

test('the byte below X carries half-pixel steps into the cursor', () => {
  const draft = discover(input(cursorRom({ fixed: true })))
  assert.deepEqual(draft.candidate.x, { address: '1DA38', type: 'fixed8.8', max: null })
  assert.deepEqual(draft.evidence.x, [70, 94, 118])
})

test('verification runs the actual pointing handler, checks calibration and rejects missed triggers', () => {
  const args = input()
  const profile = complete(discover(args).candidate)
  const checked = discover({ ...args, profile })
  assert.equal(checked.evidence.profileMovementChecked, true)
  assert.equal(checked.status, 'unverified')
  for (const [changes, pattern] of [
    [{ sha256: '0'.repeat(64) }, /digest/],
    [{ trigger: { pc: '80:9000', directPage: 0 } }, /reproduce/],
    [{ guard: { address: '0020', equals: '0001' } }, /reproduce/],
    [{ display: { ...profile.display, offsetY: 0 } }, /disagrees/],
    [{ x: { ...profile.x, max: 100 } }, /reproduce/],
    [{ x: { ...profile.x, address: '2354' } }, /disagrees/],
  ])
    assert.throws(() => discover({ ...args, profile: { ...profile, ...changes } }), pattern)
})

test('ambiguous coordinates, no object, mismatched recordings and bad probe windows fail closed', () => {
  assert.throws(() => discover(input(cursorRom({ ambiguous: true }))), /Ambiguous X/)
  assert.throws(() => discover(input(cartridge())), /isolated cursor/)
  const args = input()
  assert.throws(
    () => discover({ ...args, rom: cursorRom({ ambiguous: true }) }),
    /different ROM/,
  )
  assert.throws(
    () => discover({ ...args, movie: args.movie.replace('000 000', '80000000 000') }),
    /Invalid input/,
  )
  for (const frame of [0, 1.5, 13])
    assert.throws(() => discover({ ...args, frame }), /frame within/)
  for (const hold of [-1, 61]) assert.throws(() => discover({ ...args, hold }), /Hold/)
})

test('success and rejection leave a running instance, caller ROM and subsequent frames untouched', () => {
  const args = input()
  const before = sha(args.rom)
  function play() {
    const c = new WebAssembly.Instance(scalar).exports
    new Uint8Array(c.memory.buffer, c.rom_buffer(), args.rom.length).set(args.rom)
    c.load_rom(args.rom.length)
    for (let i = 0; i < 12; i++) c.run_frame(0x10, 0)
    return c
  }
  const live = play(),
    reference = play()
  const image = (c) => sha(new Uint8Array(c.memory.buffer))
  const original = image(live)
  discover(args)
  assert.throws(() => discover(input(cursorRom({ ambiguous: true }))), /Ambiguous/)
  assert.equal(sha(args.rom), before)
  assert.equal(image(live), original)
  for (const c of [live, reference]) c.run_frame(0x80, 0)
  assert.equal(image(live), image(reference))
})

function cli(...args) {
  return spawnSync(process.execPath, ['lab/discover.js', ...args], { encoding: 'utf8' })
}
test('CLI exports a private draft once, checks edited fields, never writes on ambiguity', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'ripple-discovery-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const rom = join(dir, 'game.sfc'),
    movie = join(dir, 'recording.json'),
    out = join(dir, 'candidate.json')
  const args = ['--rom', rom, '--movie', movie]
  const set = (data) => {
    writeFileSync(rom, data.rom)
    writeFileSync(movie, data.movie)
  }
  set(input(cursorRom({ ambiguous: true })))
  assert.equal(cli(...args, '--out', out).status, 1)
  assert.throws(() => read(out), { code: 'ENOENT' })
  set(input())
  const run = cli(...args, '--out', out)
  assert.equal(run.status, 0, run.stderr)
  const data = read(out, 'utf8')
  assert.ok(!data.includes(dir) && !data.includes('inputs') && !data.includes('unused.sfc'))
  assert.match(cli(...args, '--out', out).stderr, /EEXIST/)
  assert.equal(read(out, 'utf8'), data)
  assert.equal(cli(...args, '--check', out).status, 1)
  const draft = JSON.parse(data)
  draft.candidate = complete(draft.candidate)
  writeFileSync(out, JSON.stringify(draft))
  const result = cli(...args, '--simd', '--check', out)
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /Four movements/)
})

const manifest = process.env.RIPPLE_POINTING_MANIFEST
if (manifest)
  test('blind Level 1 discovery on both modules, followed by separate profile verification', (t) => {
    const args = ['--manifest', manifest, '--id', 'level1-win', '--frame', '1550']
    const scan = cli(...args),
      vector = cli(...args, '--simd')
    assert.equal(scan.status, 0, scan.stderr)
    assert.equal(vector.status, 0, vector.stderr)
    assert.equal(vector.stdout, scan.stdout)
    const { candidate, evidence } = JSON.parse(scan.stdout)
    const repeat = cli(
      '--manifest',
      manifest,
      '--id',
      'level1-win',
      '--frame',
      '1570',
      '--hold',
      '12',
      '--simd',
    )
    assert.equal(repeat.status, 0, repeat.stderr)
    assert.deepEqual(JSON.parse(repeat.stdout).candidate, candidate)
    const menu = cli('--manifest', manifest, '--id', 'level1-win', '--frame', '500')
    assert.equal(menu.status, 1)
    assert.match(menu.stderr, /isolated cursor/)
    const known = JSON.parse(read('profiles/catalog.json')).profiles.find(
      (p) => p.sha256 === candidate.sha256,
    )
    assert.ok(known)
    for (const key of ['x', 'y']) assert.deepEqual(candidate[key], { ...known[key], max: null })
    assert.deepEqual(candidate.display, known.display)
    assert.deepEqual(evidence.fieldsTested, [6, 5])
    const dir = mkdtempSync(join(tmpdir(), 'ripple-level-'))
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    const completed = join(dir, 'complete.json')
    writeFileSync(completed, JSON.stringify({ candidate: known }))
    const check = cli(...args, '--check', completed)
    assert.equal(check.status, 0, check.stderr)
  })
