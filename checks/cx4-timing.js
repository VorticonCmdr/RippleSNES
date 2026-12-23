import test from 'node:test'
import assert from 'node:assert/strict'
import { files, session, sameState } from './gsu-session.js'
import { host, probe, report } from './cx4-rom.js'

export function active(pal) {
  return host(pal, ({write, read, wait}) => {
    write(0x7f48, 0)
    read(0x7f5e, 16)
    wait()
    read(0x7f5e, 17)
    write(0x7f4f, 0)
    read(0x7f5e, 18)
  }, [[0x8401,0xe060,0x0800]])
}

for (const pal of [false, true]) {
  const region = pal ? 'PAL' : 'NTSC'
  test(region + ' timed CX4 bus request, vector substitution and WAIT', () => {
    const rom = host(pal, ({write, read, wait}) => {
      write(0x7f6a, 0xb9)
      write(0x7f81, 0x80)
      write(0x7f82, 2)
      write(0x7f48, 0)
      read(0x7f5e, 16)
      read(0xffea, 17)
      wait()
      read(0xffea, 18)
      write(0x7f4f, 0)
      wait()
      read(0x7f83, 19)
      read(0x7f86, 20)
    }, [[0x6260,0x612e,0x4000,0x1c00,0xe161,0x612e,0x1c00,0xe162,0xfc00]], !pal)
    for (const f of files) {
      const { c } = session(f, rom, probe, 8)
      c.run_frame(0,0)
      assert.deepEqual(report(c,5), [0xc0,0xb9,0,0x60,0x62])
    }
  })
  test(region + ' active CX4 clock restore and prediction', () => {
    const rom = active(pal)
    const [a,b] = files.map(f => session(f, rom, probe, 8))
    a.t.run(0,0)
    assert.deepEqual(report(a.c,3), [0xc0,0,0x40])
    const first = a.save()
    b.restore(first)
    sameState(first,b.save())
    b.t.action('ahead',true)
    for (let i = 0; i < 8; ++i) {
      assert.deepEqual(a.t.run(i,0),b.t.run(i,0))
      sameState(a.save(),b.save())
    }
    a.t.action('rewind')
    sameState(first,a.save())
  })
}
