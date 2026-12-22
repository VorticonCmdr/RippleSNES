// Optional migration check. Build G31 and the G32/G25 pair first.
import assert from 'node:assert/strict'
import test from 'node:test'
import { cartridge } from './cartridge.js'
import { concurrent } from './gsu-compat-rom.js'
import { files, session, sameState, device } from './gsu-session.js'

const variants = process.argv.includes('--variants')
const target = variants ? 'G33' : 'G32'
for (const pal of [false, true]) {
  for (const [generation, mapper, root, rom] of [
    ['G25', 1, 'build/g32/g25', cartridge(1, pal)],
    ['G31', 5, 'build/g31/site', concurrent(pal)],
    ...(variants ? [['G32', 5, 'build/g32/site', concurrent(pal)]] : []),
  ]) {
    test(generation + ' to ' + target + ' ' + (pal ? 'PAL' : 'NTSC') + ' state interchange', () => {
      for (const [index, file] of files.entries()) {
        const previous = session(file, rom, root, mapper)
        const current = session(files[1 - index], rom, variants ? 'build/site' : 'build/g32/site', mapper)
        previous.t.run(1, 0)
        const saved = previous.save()
        if (mapper === 5) assert.ok(device(saved).pixel)
        current.restore(saved)
        sameState(current.save(), saved)
        for (let i = 0; i < 35; i++) {
          assert.deepEqual(current.t.run(i, i * 5), previous.t.run(i, i * 5))
          assert.ok(current.video().equals(previous.video()))
        }
        sameState(current.save(), previous.save())
      }
    })
  }
}
