import { cartridge } from './cartridge.js'
import { session } from './gsu-session.js'
import { program, fixture, ld, jp, install } from './st011-rom.js'

// Leave a word half-read until P1 presses B. The chip then publishes its
// high byte in shared RAM and starts a continuous 16-bit counter.
export function scene(pal) {
  const rom = program(pal, ({ read, code }) => {
    read(0x600000, 32)
    code.push(0x4c, 0, 0x80)
  })
  rom.copy(rom, 0x100, 0, 0x100)
  rom.writeUInt16LE(0x8100, 0x7ffc)
  const controller = cartridge().subarray(0, 0x100)
  rom.set(controller, 0)
  const loop = controller.indexOf(Buffer.from([0x8d, 0, 0x21, 0x4c])) + 3
  const back = controller.subarray(loop, loop + 3)
  rom.set(
    [
      0xa5,
      0,
      0xf0,
      16, // wait for B
      0xaf,
      1,
      0,
      0x60,
      0x29,
      16,
      0xf0,
      8, // wait for the pending high byte
      0xaf,
      0,
      0,
      0x60,
      0x8f,
      33,
      0,
      0x7e, // record it once
      ...back,
    ],
    loop,
  )
  const pair = fixture([
    ld(6, 0x1234),
    jp(0xbe, 1),
    0x9f,
    ld(4, 1),
    0x09001f,
    jp(0x100, 4), // INC A in parallel with moving old A to RAM
  ])
  return { rom, pair }
}

export function start(
  file,
  { rom, pair },
  root = 'build/g' + (process.env.RIPPLE_ST011 || 130) + '/probe',
) {
  return session(file, rom, root, 17, (c) => install(c, rom, pair))
}
