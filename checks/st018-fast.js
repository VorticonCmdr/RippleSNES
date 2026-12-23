import test from 'node:test'
import assert from 'node:assert/strict'
import { files, sameState } from './gsu-session.js'
import { scene, start } from './st018-scene.js'
import { echo } from './st018-rom.js'
for (const pal of [true, false])
  for (const file of files)
    test(file + ' ST018 G143/G144 PAL=' + pal, () => {
      for (const s of [echo(pal), scene(pal)]) {
        const [a, b] = [143, 144].map((v) => start(file, s, 'build/g' + v + '/probe'))
        for (let i = 0; i < 16; i++) {
          const pad = +(i === 5)
          assert.deepEqual(a.t.run(pad, 0), b.t.run(pad, 0))
          assert.ok(a.video().equals(b.video()))
          sameState(a.save(), b.save())
          if (i === 2 || i === 10) b.restore(a.save())
        }
      }
    })
