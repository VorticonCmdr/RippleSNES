// G60. Compare complete frames and restore arbitrary phases across the two builds.
import assert from 'node:assert/strict'
import { files, session, sameState } from './gsu-session.js'
import { cartridge, route } from './x2-input.js'
import { stress, workloads } from './cx4-stress.js'

function compare(file, rom, pads, name) {
  const [a, b] = ['g59', 'site'].map(root => session(file, rom, 'build/g60/' + root, 8))
  const ram = p => Buffer.from(p.c.memory.buffer, p.c.wram(), 131072)
  let last = 0, batches = 0, partial = 0
  for (let i = 0; i < pads.length; ++i) {
    assert.deepEqual(a.t.run(pads[i], 0), b.t.run(pads[i], 0))
    assert.ok(a.video().equals(b.video()), 'picture at ' + (i + 1))
    assert.ok(ram(a).equals(ram(b)), 'WRAM at ' + (i + 1))
    const state = a.save()
    sameState(state, b.save())
    if (name !== 'x2') {
      const current = ram(a).readUInt16LE(0)
      // The host updates the two bytes separately. A frame may end
      // between the low-byte wrap and the high-byte increment.
      const delta = (current - last) << 16 >> 16
      assert.ok(delta > -256 && delta < 2048)
      if (i >= 600) batches += delta
      last = current
      const bytes = Buffer.from(state.bytes.buffer, state.bytes.byteOffset, state.bytes.length)
      const device = bytes.readUInt32LE(8) - 4313
      if (name === 'cache' ? bytes.readUInt16LE(device + 29) :
          name === 'dma' ? bytes.readUInt16LE(device + 8) : bytes[device + 1141]) ++partial
    }
    if (i < 10 || i % 100 === 99) {
      b.restore(state)
      sameState(state, b.save())
    }
  }
  if (name !== 'x2') assert.ok(partial > 100 && batches > 5000)
  console.log('PASS', name, file, a.c.is_pal() ? 'PAL' : 'NTSC', pads.length, { batches, partial })
}

for (const file of files) {
  for (const pal of [false, true])
    for (const name of workloads) compare(file, stress(name, pal), new Uint16Array(1200), name)
}
if (process.argv[2]) compare(files[1], cartridge(process.argv[2]), route(), 'x2')
