import test from 'node:test'
import assert from 'node:assert/strict'
import { files, sameState } from './gsu-session.js'
import { scene, start, battery, device } from './st018-scene.js'
import { wram } from './st018-rom.js'

for (const pal of [false, true])
  test('ST018 system PAL=' + pal, () => {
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
      const chip = device(a.save())
      if (frame === 2) {
        assert.equal(battery(a).readUInt16LE(), 0)
        assert.equal(chip.status, 129)
        assert.equal(chip.ram.readUInt32LE(), 0)
        visible = Buffer.from(a.video())
      }
      if (frame === 5) {
        assert.ok(!a.video().equals(visible))
        assert.deepEqual([...wram(a, 32, 4)], [92, 163, 0, 128])
        assert.equal(battery(a)[0], 92)
        assert.equal(battery(a)[4096], 163)
        assert.equal(chip.status, 128)
        assert.ok(chip.ram.readUInt32LE() > 0)
        assert.equal(chip.ram.readUInt32LE() % 3, 0)
      }
      if (frame === 10) assert.ok(a.video().equals(visible))
    }
  })
