// Run a host-only test with SA-1 reset held throughout. Initialize the
// tested RAM bytes explicitly because power-on fill differs by emulator.
import assert from 'node:assert/strict'
import { buildAdapter, referencePorts } from './flight-snes9x.js'
import { files, session } from './gsu-session.js'
import { image, probe } from './sa1-rom.js'

buildAdapter()
for (const pal of [false, true]) {
  const rom = image(pal, 12, 5)
  const code = [0x78]
  const addr = (a) => [a & 255, (a >> 8) & 255, a >> 16]
  const write = (a, v) => code.push(0xa9, v, 0x8f, ...addr(a))
  const expected = []
  function read(a, value) {
    code.push(0xaf, ...addr(a), 0x85, 16 + expected.length)
    expected.push(value)
  }
  for (let i = 0; i < 4; ++i) {
    rom[0x100000 * i + 0x1234] = i + 1
    read(0xc01234 + 0x100000 * i, i + 1)
    read([0x009234, 0x209234, 0x809234, 0xa09234][i], i + 1)
  }
  // Check both the initial map and the effect of writing the documented
  // defaults. Snes9x initializes its LoROM mirrors differently at startup.
  write(0x2222, 2)
  write(0x2223, 3)
  read(0x809234, 3)
  read(0xa09234, 4)
  // Keep the executing bank 00 in place.
  write(0x802222, 0x81)
  read(0x809234, 2)
  read(0xe01234, 2)
  write(0x2229, 0xff)
  write(0x3000, 0x71)
  write(0x8037ff, 0x72)
  read(0xbf3000, 0x71)
  read(0x37ff, 0x72)
  write(0x2226, 0x80)
  for (let page = 0; page < 4; ++page) {
    write(0x2224, page)
    write(0x806000, 0x40 + page)
    write(0x401fff + page * 8192, 0x60 + page)
    read(0x7fff, 0x60 + page)
  }
  for (let page = 0; page < 4; ++page) read(0x400000 + page * 8192, 0x40 + page)
  code.push(0x80, 0xfe)
  rom.set(code)
  const ref = referencePorts(rom, pal).subarray(0, expected.length)
  const referenceExpected = expected.slice()
  referenceExpected[5] = 1
  referenceExpected[7] = 2
  assert.deepEqual([...ref], referenceExpected)
  for (const file of files) {
    const { c, t } = session(file, rom, probe, 7)
    for (let i = 0; i < 4; ++i) t.run(0, 0)
    assert.equal(c.is_pal(), Number(pal))
    const report = Buffer.from(c.memory.buffer, c.wram() + 16, ref.length)
    assert.deepEqual([...report], expected)
    const differences = Array.from(ref.keys()).filter((i) => ref[i] !== report[i])
    assert.deepEqual(differences, [5, 7])
  }
  console.log('PASS Snes9x and both Wasm builds', pal ? 'PAL' : 'NTSC', ref.length - 2, 'matching reads, 2 known reset-map differences')
}
