import test from 'node:test'
import assert from 'node:assert/strict'
import { files, sameState } from './gsu-session.js'
import { scene, start } from './st011-scene.js'
import { wram } from './st011-rom.js'
import { battery } from './st010-rom.js'

for (const pal of [false, true])
  test('ST011 system PAL=' + pal, () => {
    const fixture = scene(pal)
    const [a, b] = files.map((file) => start(file, fixture))
    let visible
    for (let frame = 0; frame < 12; frame++) {
      const pad = frame >= 3 && frame < 7 ? 1 : 0
      const left = a.t.run(pad, 0),
        right = b.t.run(pad, 0)
      assert.ok(left.length)
      assert.deepEqual(left, right)
      assert.ok(a.video().equals(b.video()))
      assert.ok(wram(a, 0, 131072).equals(wram(b, 0, 131072)))
      assert.ok(battery(a).equals(battery(b)))
      sameState(a.save(), b.save())
      assert.equal(wram(a, 32, 1)[0], 52)
      if (frame === 2) {
        assert.equal(battery(a).readUInt16LE(), 0)
        visible = Buffer.from(a.video())
      }
      if (frame === 5) {
        assert.ok(!a.video().equals(visible))
        assert.equal(wram(a, 33, 1)[0], 18)
        assert.equal(battery(a).readUInt16LE(), 0x1234)
        assert.ok(battery(a).readUInt16LE(2) > 0)
      }
      if (frame === 10) assert.ok(a.video().equals(visible))
    }
  })
