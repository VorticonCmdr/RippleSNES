import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import test from 'node:test'
import { files, session, sameState } from './gsu-session.js'
import { program, wram, probe } from './srtc-rom.js'

function stamp(d) {
  const pair = (n) => [n % 10, Math.floor(n / 10)]
  const year = d.getUTCFullYear() - 1000
  return [
    ...pair(d.getUTCSeconds()),
    ...pair(d.getUTCMinutes()),
    ...pair(d.getUTCHours()),
    ...pair(d.getUTCDate()),
    d.getUTCMonth() + 1,
    ...pair(year % 100),
    Math.floor(year / 100),
    d.getUTCDay(),
  ]
}
for (const pal of [false, true])
  test('Sharp midnight and frame timing PAL=' + pal, () => {
    const sessions = files.map((f) =>
      session(
        f,
        program(pal, () => {}),
        probe,
        11,
      ),
    )
    for (const day of [
      '1999-12-31',
      '2000-02-28',
      '2024-02-29',
      '2099-12-31',
      '2100-02-28',
      '2100-04-30',
    ]) {
      const d = new Date(day + 'T23:59:59Z')
      const before = stamp(d),
        after = stamp(new Date(+d + 1000))
      const set = [14, 0, ...before.slice(0, 12), 13]
      if (process.env.SRTC_REFERENCE)
        for (const name of ['ares', 'snes9x']) {
          const ops = [...set, 17, ...Array(15).fill(16)]
          const record = [...execFileSync('build/g78/' + name, { input: Buffer.from(ops) })]
          // Pinned ares leaves weekday untouched on the midnight tick.
          const expected = after.slice()
          if (name === 'ares') {
            expected[12] = before[12]
            // Its tick uses the year relative to 1000 in the century test.
            if (day === '2000-02-28') expected.splice(6, 3, 1, 0, 3)
          }
          assert.deepEqual(record, [15, ...expected, 15], name + day)
        }
      const rom = program(pal, ({ write, code, dma }) => {
        set.forEach((v) => write(0x2801, v))
        const loop = 0x8000 + code.length
        code.push(0xad, 0x12, 0x42, 0x30, 0xfb, 0xad, 0x12, 0x42, 0x10, 0xfb)
        write(0x2801, 13)
        dma(0x2800, 15, 0x10000)
        code.push(0x4c, loop & 255, loop >> 8)
      })
      const edge = pal ? 52 : 62
      for (const p of sessions) {
        assert.equal(p.load(rom), 11)
        for (let f = 1; f <= edge; f++) {
          p.t.run(0, 0)
          if (f > 1)
            assert.deepEqual(
              [...wram(p, 0x10000, 15)],
              [15, ...(f < edge ? before : after), 15],
              day + ' ' + f,
            )
        }
      }
      sameState(sessions[0].save(), sessions[1].save())
    }
  })
