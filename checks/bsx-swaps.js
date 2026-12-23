import test from 'node:test'
import assert from 'node:assert/strict'
import { controls } from './bsx-controls.js'
import { files, sameState } from './gsu-session.js'
import { install, start } from './bsx-rom.js'
import { install as mount11 } from './st011-rom.js'
import { install as mount18 } from './st018-rom.js'
import { scene } from './bsx-scene.js'
for (const file of files)
  test(file + ' BS-X live cartridge changes', () => {
    const media = scene()
    const p = start(file, media)
    p.t.run(0, 0)
    const first = p.save()
    for (const [id, source] of controls) {
      if (id < 17) assert.equal(p.load(source()), id)
      else {
        const { rom, pair } = source.scene(false)
        assert.equal((id === 17 ? mount11 : mount18)(p.c, rom, pair), id)
      }
      assert.equal(p.c.bsx_flash(), 0)
      assert.ok(p.c.run_frame(0, 0) > 0)
      assert.equal(install(p.c, media.rom, media.pack), 19)
      p.c.run_frame(0, 0)
      sameState(first, p.save())
    }
  })
