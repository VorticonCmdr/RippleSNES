import { files, session } from './gsu-session.js'
import { probe, stage, wram } from './obc1-rom.js'
import { mouseRom } from './mouse-rom.js'
import test from 'node:test'
import assert from 'node:assert/strict'
for (const file of files)
  for (const pal of [false, true])
    for (const auto of [false, true]) {
      test(file + ' Scope report PAL=' + pal + ' automatic=' + auto, () => {
        const p = session(file, mouseRom(auto, pal), probe, 1)
        const c = p.c
        c.run_frame(0, 0x40000000)
        const reports = [
          [0, 0],
          [128, 128],
          [128, 0],
          [0, 0],
          [64, 64],
          [64, 0],
          [0, 0],
          [208, 208],
          [208, 0],
          [240, 224],
          [240, 224],
          [32, 32],
          [130, 130],
          [2, 2],
          [16, 16],
          [16, 0],
          [0, 0],
        ]
        let previous = 0
        for (const [buttons, expected] of reports) {
          c.run_frame(1, 0x40708000 | buttons)
          assert.equal(c.mouse_ports(), 4)
          assert.deepEqual(
            [...wram(p, 4, 4)],
            [auto || stage >= 96 ? previous : expected, 255, 255, 255],
          )
          assert.equal(wram(p, 9, 1)[0], 1)
          if (!auto || previous) assert.equal(wram(p, 0, 1)[0], 128)
          previous = expected
        }
        c.run_frame(0, 1)
        if (auto) c.run_frame(0, 1)
        assert.equal(c.mouse_ports(), 0)
        assert.deepEqual([...wram(p, 4, 4)], [128, 0, 255, 255])
      })
    }
