// Optional local smoke check. No title or digest enters the device registry.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { boardName } from '../web/loader.js'
import { cartridge } from './cartridge.js'
import { session, files, sameState } from './gsu-session.js'

const args = process.argv.slice(2)
const versions = new Map([['--protocol', 36], ['--math', 37], ['--transforms', 38], ['--projection', 39]])
const mode = args.find((arg) => versions.has(arg))
const projection = mode === '--projection'
const reference = args.includes('--video')
const [path] = args.filter((arg) => arg !== mode && arg !== '--video')
const protocol = Boolean(mode)
const root = 'build/g' + (versions.get(mode) ?? 35)
if (!path) throw Error('Pass the local Super Mario Kart USA revision 0 cartridge.')
const bytes = readFileSync(path)
const rom = bytes.length === 0x80200 ? bytes.subarray(512) : bytes
assert.equal(rom.length, 0x80000)
assert.deepEqual([...rom.subarray(0xffd5, 0xffdc)], [0x31, 5, 9, 1, 1, 1, 0])
execFileSync('python3', ['checks/dsp1.py', ...(protocol ? [mode] : []), path], {
  stdio: 'inherit',
})
const players = files.map((file) => {
  const control = session(file, cartridge(), root + '/g34', 1)
  assert.equal(control.load(bytes), 0)
  assert.equal(boardName(control.c.cartridge_board()), 'DSP-1')
  const p = session(file, bytes, root + '/probe', 6)
  assert.equal(p.c.is_pal(), 0)
  assert.equal(p.c.cartridge_model(), 3)
  assert.equal(p.c.battery_size(), 2048)
  return p
})
const [a, b] = players
const frames = projection ? 600 : 87
const images = new Map()
const { picture, timeline } = await import('./flight-metrics.js')
const measures = timeline()
for (let frame = 1; frame <= frames; ++frame) {
  const pcm = a.t.run(0, 0)
  assert.deepEqual(pcm, b.t.run(0, 0))
  assert.ok(a.video().equals(b.video()))
  const state = a.save()
  sameState(state, b.save())
  // The DSP-1 latch is last in the LakeSnes section, before player extensions.
  const end = Buffer.from(state.bytes).readUInt32LE(8)
  if (projection) {
    const stage = state.bytes[end - 3]
    assert.ok(stage < 8, 'unexpected DSP halt at frame ' + frame)
    const v = a.video()
    const pixels = new Uint32Array(v.buffer, v.byteOffset + 8 * 256 * 4, 256 * 224)
    measures.add(pixels.some((p) => p & 0xffffff), pcm, () => picture(pixels))
    if (reference && [88, 115, 130, 200, 245, 270, 300, 330, 380, 420, 480, 520, 560, 600].includes(frame))
      images.set(frame, picture(pixels))
  } else if (protocol) {
    // Command, stage, completed input words and byte phase.
    assert.deepEqual(
      [...state.bytes.subarray(end - 4, end)],
      frame === 87 ? [2, 9, 7, 0] : [0, 0, 0, 0],
    )
  } else assert.deepEqual([...state.bytes.subarray(end - 2, end)], frame === 87 ? [2, 1] : [0, 0])
}
console.log('PASS matching scalar/SIMD video, PCM and full state through frame', frames)
if (projection) {
  assert.deepEqual(measures.summary().starts, [5, 230])
  if (reference) {
    const { buildAdapter, independent } = await import('./flight-snes9x.js')
    buildAdapter()
    const result = await independent(rom, new Uint16Array(frames), measures, images)
    console.log('First visible frames', measures.summary().starts, 'Snes9x', result.snes9x.starts)
    console.table(result.checkpoints.map(({ frame, same, best, offset }) => ({ frame, same, best, offset })))
    for (const point of result.checkpoints) {
      if (point.frame >= 270) assert.equal(point.best, 0)
    }
  }
} else console.log(protocol ? 'Projection is unimplemented.' : 'Projection is pending.')
