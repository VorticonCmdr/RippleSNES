import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { resolve } from 'node:path'
import { endianness } from 'node:os'
import { compare, timeline } from './flight-metrics.js'

export const revision = 'e466fef5b122825090097eb78370638d554fd492'
const lib = resolve('build/g31/snes9x/libretro')
const frontend = (kart) => resolve(kart === 'gx' ? 'build/g122/gx-reference' : kart === 'gear' ? 'build/g112/gear-reference' : kart === 'st010' ? 'build/g103/st010-reference' : kart === 'dungeon' ? 'build/g87/dungeon-reference' : kart ? 'build/g40/kart-reference' : 'build/g31/flight-reference')

export function buildAdapter(kart = false) {
  assert.equal(endianness(), 'LE')
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: lib, encoding: 'utf8' }).trim()
  assert.equal(head, revision, 'See docs/g31.md for the pinned Snes9x revision')
  const ext = process.platform === 'darwin' ? 'dylib' : 'so'
  const cc = process.env.CC || 'cc'
  const source = ['-O2', '-I', lib, 'checks/flight-reference.c']
  const link = [resolve(lib, 'snes9x_libretro.' + ext), '-o', frontend(kart)]
  if (kart) {
    const gx = kart === 'gx'
    if (gx) mkdirSync('build/g122', { recursive: true })
    const gear = kart === 'gear'
    if (gear) mkdirSync('build/g112', { recursive: true })
    const dungeon = kart === 'dungeon', race = kart === 'st010'
    if (race) mkdirSync('build/g103', { recursive: true })
    const obj = gx ? 'build/g122/frontend.o' : gear ? 'build/g112/frontend.o' : race ? 'build/g103/frontend.o' : dungeon ? 'build/g87/frontend.o' : 'build/g40/frontend.o'
    execFileSync(cc, [...source, gx ? '-DGX' : gear ? '-DGEAR' : race ? '-DRACE' : dungeon ? '-DDUNGEON' : '-DKART', '-c', '-o', obj], { stdio: 'inherit' })
    execFileSync(process.env.CXX || 'c++', ['-std=c++17', '-O2', '-I', resolve(lib, '..'),
      gx ? 'checks/gx-observer.cpp' : gear ? 'checks/gear-observer.cpp' : race ? 'checks/st010-observer.cpp' : dungeon ? 'checks/dungeon-reference.cpp' : 'checks/kart-reference.cpp', obj, ...link], { stdio: 'inherit' })
  } else execFileSync(cc, [...source, ...link], { stdio: 'inherit' })
}

export function referencePorts(rom, pal, large = false) {
  const result = spawnSync(frontend(false), [String(rom.length), pal ? 'pal' : 'ntsc', ...(large ? ['large'] : [])], {
    input: rom, stdio: ['pipe', 'ignore', 'inherit', 'pipe'],
    env: { ...process.env, DYLD_LIBRARY_PATH: lib, LD_LIBRARY_PATH: lib },
  })
  assert.equal(result.status, 0)
  return result.output[3]
}

// Consume the reference stream one picture at a time. Never write game
// images, audio, states or cartridge bytes to disk or the player directory.
export async function replay(rom, pads, onFrame, mode = false) {
  const scope = mode === 'scope'
  const kart = mode === true, traceMode = mode === 'kirby' || mode === 'x2'
  const spc = mode === 'spc'
  const league = mode === 'league'
  const sharp = mode === 'sharp'
  const dungeon = mode === 'dungeon'
  const race = mode === 'st010'
  const gx = mode === 'gx'
  const gear = gx || mode === 'gear'
  const variable = gear || race || mode === 'alpha' || league || sharp || dungeon
  const head = gx ? 32 + 8192 + 131072 : gear ? 32 + 131072 : race ? 32 + 4096 + 131072 : scope ? 560 : sharp || dungeon ? 1072 : spc ? 1040 : variable ? 32 : kart ? 72 * 4 : traceMode ? 16 * 4 : 0
  const library = spc || league || sharp ? resolve('build/g74') : mode === 'alpha' ? resolve('build/g65') : traceMode ? resolve(mode === 'kirby' ? 'build/g50' : 'build/g58') : lib
  const binary = gear ? frontend(mode) : race ? frontend('st010') : dungeon ? frontend('dungeon') : spc || variable || traceMode ? resolve(library, (league || sharp ? 'spc' : mode) + '-reference') : frontend(kart)
  const dual = gear || mode === 'alpha' || mode === 'dual'
  if (dual) pads = Uint16Array.from(pads.flat())
  const child = spawn(binary, [String(rom.length), ...((race || gear) && rom[0x7fd9] === 2 ? ['race-pal'] : scope ? ['scope'] : sharp ? ['sharp'] : league ? ['league'] : dual ? ['dual'] : [])], {
    stdio: ['pipe', 'ignore', 'inherit', 'pipe'],
    env: { ...process.env, DYLD_LIBRARY_PATH: library, LD_LIBRARY_PATH: library },
  })
  const exit = once(child, 'close')
  child.stdin.on('error', (err) => { if (err.code !== 'EPIPE') throw err })
  child.stdin.write(rom)
  child.stdin.end(pads)
  let buffer = Buffer.alloc(0), index = 0
  const area = 256 * 224
  for await (const chunk of child.stdio[3]) {
    buffer = Buffer.concat([buffer, chunk])
    while (buffer.length >= head + 2) {
      const prefix = head + (variable ? buffer.readUInt32LE(0) : 0)
      if (buffer.length < prefix + 2) break
      const n = buffer.readUInt16LE(prefix)
      const size = prefix + 2 + area * 2 + n * 4
      if (buffer.length < size) break
      // A variable packet can leave the next frame at an odd address.
      if ((buffer.byteOffset + prefix) & 1) {
        const aligned = Buffer.alloc(buffer.length + 1)
        const pad = prefix & 1
        buffer.copy(aligned,pad)
        buffer = aligned.subarray(pad,pad+buffer.length)
      }
      const start = buffer.byteOffset + prefix + 2
      const pixels = new Uint16Array(buffer.buffer, start, area)
      const pcm = new Int16Array(buffer.buffer, start + area * 2, n * 2)
      const trace = scope || spc || variable ? buffer.subarray(0,prefix) : prefix ? new Uint32Array(buffer.buffer.slice(buffer.byteOffset, start - 2)) : null
      onFrame(++index, pixels, pcm, trace)
      buffer = buffer.subarray(size)
    }
  }
  assert.equal((await exit)[0], 0, 'reference exited unsuccessfully')
  assert.equal(buffer.length, 0)
  assert.equal(index, pads.length / (scope ? 3 : kart || dual ? 2 : 1))
}

export async function independent(rom, pads, ripple, images) {
  const reference = timeline()
  const match = compare(images, reference)
  await replay(rom, pads, (index, pixels, pcm) => {
    reference.add(pixels.some((p) => p & 0xffdf), pcm, () => pixels)
    match.add(index, pixels)
  })
  const launch = {
    ripple: ripple.sequence(), snes9x: reference.sequence(), matched: ripple.matches(reference),
  }
  return { snes9x: reference.summary(), launch, checkpoints: match.results(ripple) }
}
