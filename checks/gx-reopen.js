import { cartridge, route } from './gx-input.js'
import { session, site } from './gsu-session.js'
import { battery } from './dsp3-rom.js'
import assert from 'node:assert/strict'
import { crc32 } from 'node:zlib'
const rom = cartridge(process.argv[2])
const a = session('player-simd.wasm', rom, site, 16)
for (const pad of route(3700)) a.c.run_frame(...pad)
const bytes = Buffer.from(battery(a))
assert.equal(crc32(bytes), 1518670356)
a.c.reset()
assert.deepEqual(bytes, battery(a))
const b = session('player.wasm', rom, site, 16)
b.t.action('battery', bytes)
for (let i = 1; i <= 1750; i++) {
  const pad =
    i >= 1000 && i <= 1005
      ? 8
      : i >= 1255 && i <= 1276
        ? 32
        : i >= 1290 && i <= 1310
          ? 64
          : i >= 1340 && i <= 1342
            ? 256
            : i >= 1430 && i <= 1432
              ? 512
              : 0
  for (const p of [a, b]) p.c.run_frame(pad, 0)
}
assert.ok(a.video().equals(b.video()))
console.log('Slot 1 reopened, map CRC32', crc32(b.video()))
assert.equal(crc32(b.video()), 1955851828)
