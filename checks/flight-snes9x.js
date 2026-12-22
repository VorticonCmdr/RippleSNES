import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { resolve } from 'node:path'
import { endianness } from 'node:os'
import { compare, timeline } from './flight-metrics.js'

export const revision = 'e466fef5b122825090097eb78370638d554fd492'
const lib = resolve('build/g31/snes9x/libretro')
const adapter = resolve('build/g31/flight-reference')

export function buildAdapter() {
  assert.equal(endianness(), 'LE')
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: lib, encoding: 'utf8' }).trim()
  assert.equal(head, revision, 'See docs/g31.md for the pinned Snes9x revision')
  const ext = process.platform === 'darwin' ? 'dylib' : 'so'
  execFileSync(process.env.CC || 'cc', ['-O2', '-I', lib, 'checks/flight-reference.c',
    resolve(lib, 'snes9x_libretro.' + ext), '-o', adapter], { stdio: 'inherit' })
}

// Consume the reference stream one picture at a time. Never write game
// images, audio, states or cartridge bytes to disk or the player directory.
export async function independent(rom, pads, ripple, images) {
  const reference = timeline()
  const match = compare(images, reference)
  const child = spawn(adapter, [String(rom.length)], {
    stdio: ['pipe', 'ignore', 'inherit', 'pipe'],
    env: { ...process.env, DYLD_LIBRARY_PATH: lib, LD_LIBRARY_PATH: lib },
  })
  const exit = once(child, 'close')
  child.stdin.on('error', (err) => { if (err.code !== 'EPIPE') throw err })
  child.stdin.write(rom)
  child.stdin.end(pads)
  let buffer = Buffer.alloc(0), index = 0
  const area = 256 * 224
  for await (const chunk of child.stdio[3]) {
    buffer = Buffer.concat([buffer, chunk])
    while (buffer.length >= 2) {
      const n = buffer.readUInt16LE()
      const size = 2 + area * 2 + n * 4
      if (buffer.length < size) break
      const start = buffer.byteOffset + 2
      const pixels = new Uint16Array(buffer.buffer, start, area)
      const pcm = new Int16Array(buffer.buffer, start + area * 2, n * 2)
      reference.add(pixels.some((p) => p & 0xffdf), pcm, () => pixels)
      match.add(++index, pixels)
      buffer = buffer.subarray(size)
    }
  }
  assert.equal((await exit)[0], 0, 'reference exited unsuccessfully')
  assert.equal(buffer.length, 0)
  assert.equal(index, pads.length)
  const launch = {
    ripple: ripple.sequence(), snes9x: reference.sequence(), matched: ripple.matches(reference),
  }
  return { snes9x: reference.summary(), launch, checkpoints: match.results(ripple) }
}
