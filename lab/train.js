// Fixed synthetic training corpus. None of the timed ROMs participate.
import { pathToFileURL } from 'node:url'
import { cartridge } from '../checks/cartridge.js'

// PAL HiROM. Fill tile data, poll for VBlank and scroll a Mode 3 layer.
// This takes a different interrupt and rendering path from the raster tests.
function scroll() {
  const rom = cartridge(2, true)
  // prettier-ignore
  rom.set([
    0x78,0x18,0xfb,0xc2,0x10,                // SEI, CLC, XCE, REP #$10
    0xa2,0,0,0x8e,0x16,0x21,                // index and VMADD = 0
    0xa9,0x80,0x8d,0x15,0x21,                // increment on high
    0x8e,0x18,0x21,0xe8,0xe0,0,8,0xd0,0xf7, // fill 2048 VRAM words
    0xa9,3,0x8d,5,0x21,                      // Mode 3
    0xa9,0x20,0x8d,7,0x21,                   // BG1 tilemap
    0xa9,1,0x8d,0x2c,0x21,                   // TM
    0xa9,15,0x8d,0,0x21,                     // unblank
    0xad,0x12,0x42,0x30,0xfb,                // wait for visible
    0xad,0x12,0x42,0x10,0xfb,                // wait for VBlank
    0xe8,0x8a,0x8d,0x0d,0x21,0x9c,0x0d,0x21,
    0x85,0,0x80,0xea,
  ],0x8000)
  return rom
}
export const trainingRoms = () => [cartridge(), scroll()]

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  for (const rom of trainingRoms()) {
    const size = Buffer.alloc(4)
    size.writeUInt32LE(rom.length)
    process.stdout.write(size)
    process.stdout.write(rom)
  }
