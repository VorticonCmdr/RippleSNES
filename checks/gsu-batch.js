// G33 vs G34 after every frame. Run after building the paired modules.
// Supplying two paths adds the optional local routes, with no files written.
import assert from 'node:assert/strict'
import { files, session, sameState } from './gsu-session.js'
import { concurrent, variant } from './gsu-compat-rom.js'
import * as flight from './flight-input.js'
import * as doom from './doom-input.js'

const dsp = process.env.RIPPLE_DSP1_INTEGRATION === '1' ? 'build/g40'
  : process.env.RIPPLE_DSP1_PROJECTION === '1' ? 'build/g39'
  : process.env.RIPPLE_DSP1_TRANSFORMS === '1' ? 'build/g38'
  : process.env.RIPPLE_DSP1_MATH === '1' ? 'build/g37'
  : process.env.RIPPLE_DSP1_PROTOCOL === '1' ? 'build/g36' : null
const roots = process.env.RIPPLE_DSP1_PLAYER === '1' ? ['build/g41/g34', 'build/site']
  : dsp ? [dsp + '/g34', dsp + '/probe']
  : ['build/g34/g33', 'build/g34/site']

function compare(name, rom, pads, file) {
  const [a, b] = roots.map((root) => session(file, rom, root))
  const ram = ({ c }) => Buffer.from(c.memory.buffer, c.wram(), 131072)
  const pcm = (p) => Buffer.from(p.buffer, p.byteOffset, p.byteLength)
  for (const [index, pad] of pads.entries()) {
    const x = a.t.run(pad, 0)
    const y = b.t.run(pad, 0)
    const frame = index + 1
    assert.ok(x.length && pcm(x).equals(pcm(y)), 'PCM at ' + frame)
    assert.ok(a.video().equals(b.video()), 'video at ' + frame)
    assert.ok(ram(a).equals(ram(b)), 'WRAM at ' + frame)
    if (frame % 100 === 0 || frame === pads.length) sameState(a.save(), b.save())
  }
  console.log('PASS', name, file, pads.length, 'frames')
}
for (const pal of [false, true]) {
  const pads = Uint16Array.from({ length: 40 }, (_, i) => i)
  for (const file of files) {
    for (const size of [10, 11]) {
      const rom = variant(concurrent(pal, size), { ram: 6 })
      compare('GSU-' + (size - 9) + (pal ? ' PAL' : ' NTSC'), rom, pads, file)
    }
    compare(pal ? 'MARIO PAL' : 'MARIO NTSC', concurrent(pal), pads, file)
  }
}
if (process.argv.length > 2) {
  compare('Doom', doom.cartridge(process.argv[3]), doom.route(), files[1])
  compare('Star Fox', flight.cartridge(process.argv[2]), flight.route(), files[1])
}
