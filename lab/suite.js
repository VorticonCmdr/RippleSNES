import { readFileSync, statSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { cpuLoop, ramCode } from './cpu.js'
import { copyLoop, dmaStream } from './traffic.js'
import { cartridge } from '../checks/cartridge.js'

export const variants = ['stock', 'mode1', 'events', 'both']
export const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')

// All offsets below are CPU bank 00. The same program can live under any mapper.
export function raster(mapper, pal, cycling, mix = false, dense = false) {
  const rom = cartridge(mapper, pal)
  const base = [0, 0, 0x8000, 0x408000][mapper]
  const put = (address, bytes) => rom.set(bytes, base + address - 0x8000)
  const code = []
  const write = (address, value) => code.push(0xa9, value, 0x8d, address & 255, address >> 8)
  const word = (address, value) => {
    write(address, value & 255)
    write(address + 1, value >> 8)
  }
  put(0xffd6, [2, Math.ceil(Math.log2(rom.length / 1024)), 3]) // battery RAM, 8 KiB
  // Native mode. Exercise M/X = 00, 01, 10 and 11. Leave evidence in WRAM.
  // prettier-ignore
  code.push(0x78,0x18,0xfb,0xc2,0x30,
    0xa2,0x34,0x12,0x86,0x10,
    0xe2,0x10,0xa9,0x78,0x56,0x85,0x12,
    0xc2,0x10,0xe2,0x20,0xa2,0xcd,0xab,0x86,0x14,
    0xe2,0x10,0xa9,0xef,0x85,0x16)
  const sram = mapper === 1 ? [0, 0, 0x70] : [0, 0x60, 0]
  code.push(0xa9, 0x5a, 0x8f, ...sram, 0xaf, ...sram, 0x85, 0x17)

  // Channel 0 copies 256 colors then 256 bytes of nonempty tiles.
  function dma(mode, reg, address, count) {
    write(0x4300, mode)
    write(0x4301, reg)
    word(0x4302, address)
    write(0x4304, 0)
    word(0x4305, count)
    write(0x420b, 1)
  }
  write(0x2100, 0x80)
  write(0x2121, 0)
  put(
    0x9000,
    Array.from({ length: 512 }, (_, i) => (i & 1 ? (i * 27) & 127 : (i * 5 + 31) & 255)),
  )
  dma(0, 0x22, 0x9000, 512)
  write(0x2115, 0x80)
  word(0x2116, 0)
  put(
    0x9200,
    Array.from({ length: 256 }, (_, i) => (i * 31 + 73) & 255),
  )
  dma(1, 0x18, 0x9200, 256)
  for (let i = 0; i < 4; i++) write(0x2107 + i, 0x20)
  write(0x212c, 0x1f)
  write(0x2105, 1)
  for (const reg of [0x211b, 0x211e]) {
    write(reg, 0)
    write(reg, 1)
  }
  if (mix) {
    // Shared tilemap with flips, both priorities and changing palettes.
    const map = []
    for (let i = 0; i < 1024; i++) map.push(i & 7, (i * 13) & 0xfc)
    put(0x9400, map)
    word(0x2116, 0x2000)
    dma(1, 0x18, 0x9400, map.length)
    const objects = []
    if (dense) {
      // Eight opaque 32x32 sprites across each row. Use the second OBJ
      // tile page so background tile and map data stay unchanged.
      write(0x2101, 0x60)
      put(0xb000, Buffer.alloc(2048, 0xff))
      word(0x2116, 0x1000)
      dma(1, 0x18, 0xb000, 2048)
      for (let i = 0; i < 64; i++)
        objects.push((i & 7) * 32, (i >> 3) * 32, 0, 0x31 | ((i & 7) << 1))
      // Park the other 64 at X = −256.
      put(0xa000, objects.concat(Array(256).fill(0), Array(16).fill(0xaa), Array(16).fill(0x55)))
    } else {
      for (let i = 0; i < 128; i++)
        objects.push((i * 31) & 255, (i * 17) & 255, i & 7, (i * 14) & 254)
      put(0xa000, objects.concat(Array(32).fill(0x88)))
    }
    word(0x2102, 0)
    dma(0, 4, 0xa000, 544)
    // Two overlapping windows, distinct logic per layer and subscreen math.
    const windows = [0xab, 0xba, 0xaa, 34, 157, 90, 224, 0xe4, 0x0b]
    windows.forEach((value, i) => write(0x2123 + i, value))
    for (let reg = 0x212d; reg <= 0x212f; reg++) write(reg, 0x1f)
    write(0x2130, 0x12)
    write(0x2131, 0x7f)
  }
  // Direct HDMA writes three visible brightness bands, then terminates.
  put(0x9300, [64, 15, 64, 3, 100, 11, 0])
  word(0x4310, 0)
  word(0x4312, 0x9300)
  write(0x4314, 0)
  write(0x420c, 2)
  write(0x2100, 15)
  word(0x4209, 96)
  write(0x4200, 0xa1) // NMI, V IRQ, automatic controller reads
  code.push(0x58, 0xcb, 0xe6, 0x02, 0x80, 0xfb) // CLI, WAI, INC $02, BRA WAI
  put(0x8000, code)
  put(0xffea, [0, 0x88])
  put(0xffee, [0x40, 0x88])
  // Sample previous pad latch and scroll once per VBlank.
  // prettier-ignore
  put(0x8800,[0x48,0xad,0x10,0x42,0xe6,0x00,
    0xad,0x19,0x42,0x45,0x00,0x8d,0x0d,0x21,0x9c,0x0d,0x21,
    ...(cycling?[0xa5,0x00,0x29,7,0x8d,0x05,0x21]:[]),0x68,0x40])
  put(0x8840, [0x48, 0xad, 0x11, 0x42, 0xe6, 0x01, 0x68, 0x40])
  return rom
}

// HDMA selects a different priority order on every visible line.
// The two channels repeat Mode 1, Mode 1 + BG3 priority, Mode 7,
// Mode 7 + EXTBG while channel 1 still controls brightness.
export function prioritySwitch(bg3 = true, ext = true) {
  const rom = raster(1, false, false, true)
  const nmi = []
  const write = (address, value) => nmi.push(0xa9, value, 0x8d, address & 255, address >> 8)
  function channel(base, reg, address, data) {
    const table = []
    for (let i = 0; i < 224; i++) {
      if (i % 112 === 0) table.push(0x80 | 112)
      table.push(data[i % 4])
    }
    rom.set([...table, 0], address - 0x8000)
    write(base, 0)
    write(base + 1, reg)
    write(base + 2, address & 255)
    write(base + 3, address >> 8)
    write(base + 4, 0)
  }
  channel(0x4320, 5, 0xb000, [1, bg3 ? 9 : 1, 7, 7])
  channel(0x4330, 0x33, 0xb100, [0, 0, 0, ext ? 0x40 : 0])
  write(0x420c, 14)
  // Preserve A and continue into the existing scroll handler.
  rom.set([0x48, ...nmi, 0x68, 0x4c, 0, 0x88], 0xa00)
  rom.set([0, 0x8a], 0x7fea)
  return rom
}

// Stress palette writes during both VBlank and active display. Keep the
// layer-mix tile, sprite, window and brightness data at fixed scroll.
function paletteDma() {
  const rom = raster(1, false, false, true)
  const nmi = [0x48, 0xad, 0x10, 0x42, 0xe6, 0] // PHA, acknowledge NMI, INC frame
  const write = (address, value) => nmi.push(0xa9, value, 0x8d, address & 255, address >> 8)
  // Channel 0 alternates two full palettes at $B000 and $B200.
  for (let i = 0; i < 1024; i++) rom[0x3000 + i] = (i * 43 + (i >> 9) * 113) & 255
  write(0x2121, 0)
  write(0x4300, 0)
  write(0x4301, 0x22)
  write(0x4302, 0)
  nmi.push(0xa5, 0, 0x29, 1, 0x0a, 0x09, 0xb0, 0x8d, 3, 0x43)
  write(0x4304, 0)
  write(0x4305, 0)
  write(0x4306, 2)
  write(0x420b, 1)
  // Channel 2 writes one word per line, wrapping CGADD through zero.
  const table = []
  for (let i = 0; i < 224; i++) {
    if (i % 112 === 0) table.push(0x80 | 112)
    table.push((i * 7) & 255, (i * 13) & 255)
  }
  rom.set([...table, 0], 0x3400)
  write(0x2121, 0xc0)
  write(0x4320, 2)
  write(0x4321, 0x22)
  write(0x4322, 0)
  write(0x4323, 0xb4)
  write(0x4324, 0)
  write(0x420c, 6)
  rom.set([...nmi, 0x68, 0x40], 0xa00)
  rom.set([0, 0x8a], 0x7fea)
  return rom
}

// Alternate full fields, overscan and mixed-width rows. Start the new
// display mode in VBlank and switch again on the line 96 IRQ.
export function videoSwitch(mixed = false) {
  const rom = raster(1, false, false, mixed)
  // prettier-ignore
  rom.set([
    0x48,0xad,0x10,0x42,0xe6,0,          // PHA, acknowledge NMI, INC frame
    0xe2,0x10,0xa5,0,0x29,15,0xaa,       // X = frame & 15
    0xbd,0,0x89,0x8d,5,0x21,             // BGMODE
    0xbd,0x10,0x89,0x8d,0x33,0x21,       // SETINI
    ...(mixed ? [
      0xbd,0x30,0x89,0x8d,6,0x21,        // MOSAIC
      0xbd,0x40,0x89,0x8d,0x30,0x21,     // direct color and subscreen
      0xbd,0x50,0x89,0x8d,0x1a,0x21,     // Mode 7 flips and outside-map handling
    ] : []),
    0xa5,0,0x8d,0x0d,0x21,0x9c,0x0d,0x21,// scroll
    0x68,0x40,
  ],0x800)
  // prettier-ignore
  rom.set([
    0x48,0xad,0x11,0x42,0xe2,0x10,0xa5,0,0x29,15,0xaa,
    0xbd,0x20,0x89,0x8d,5,0x21,0x68,0x40,
  ],0x840)
  // prettier-ignore
  rom.set([
    1,1,5,6,5,1,1,1,1,1,1,1,5,6,1,1, // mode at start
    0,0,0,0,0,0,8,0,4,0,1,1,5,5,0,0, // pseudo-hires, overscan and interlace flags
    1,1,5,6,1,6,1,1,1,1,1,1,5,6,1,1, // mode after IRQ
  ],0x900)
  if (mixed) {
    // Change mode on IRQ 96. Exercise both priority orders, large tiles,
    // hires fields and independent EXTBG mosaic grids over sixteen frames.
    // prettier-ignore
    rom.set([
      0,0xf9,2,3,4,5,6,7,0xf0,1,0x32,0x13,0x34,0x35,0x16,7,
      0,8,0,0,0,1,3,0x40,0,7,0,8,0,0,0,0x40,
      7,6,5,4,3,2,1,0,0x17,0x16,0x35,0x34,0x33,0x32,0xf9,0xf0,
      0,0x1f,0x32,0,0x41,0x20,0x11,0x21,0x7f,0x3f,0x13,0,0,0x31,0x12,0x52,
      2,3,2,3,3,2,2,3,0x12,0x12,2,2,3,2,2,2,
      0,0,0,0,0,0,0,1,0xc3,0,0,0,0,0,0,0x82,
    ],0x900)
  }
  return rom
}

// Upload a tiny original SPC700 noise instrument through the IPL port handshake.
export function sound(echo = false, uploadDelay = 0) {
  const spc = []
  for (const [reg, value] of [
    [0x6c, 0x3c],
    [0x0c, 85],
    [0x1c, 75],
    [0, 96],
    [1, 64],
    [5, 0],
    [7, 96],
    [0x3d, 1],
    // Mute the direct path so nonzero PCM proves echo RAM and FIR are live.
    ...(echo
      ? [
          [0x0c, 0],
          [0x1c, 0],
          [0x2c, 96],
          [0x3c, 88],
          [0x0d, 32],
          [0x4d, 1],
          [0x6d, 0x40],
          [0x7d, 1],
          ...[72, -58, 52, -47, 42, -31, 16, 64].map((v, i) => [15 + 16 * i, v & 255]),
          [0x6c, 0x1c],
        ]
      : []),
    [0x4c, 1],
  ]) {
    spc.push(0x8f, reg, 0xf2, 0x8f, value, 0xf3) // MOV dp,#imm
  }
  spc.push(0x2f, 0xfe) // BRA forever
  return upload(spc, false, uploadDelay)
}

// Three voices share a looping four-block sample. Vary pitch, signed
// volume, filter and shift. Relay each read-to-clear timer over a port.
function instrument() {
  const spc = []
  const write = (address, value) => spc.push(0x8f, value & 255, address)
  const dsp = (address, value) => {
    write(0xf2, address)
    write(0xf3, value)
  }
  dsp(0x6c, 0x20)
  dsp(0x0c, 116)
  dsp(0x1c, 112)
  dsp(0x5d, 2)
  for (const voice of [0, 1, 2]) {
    const base = voice << 4
    dsp(base, 108 - 73 * voice)
    dsp(base + 1, 87 * voice - 71)
    dsp(base + 2, 0x73)
    dsp(base + 3, 10 + 16 * voice)
    dsp(base + 4, 0xd0 / 4)
    dsp(base + 5, 0)
    dsp(base + 7, 120)
    write(0xfa + voice, 1 + 2 * voice)
  }
  dsp(0x4c, 7)
  write(0xf1, 7)
  for (const i of [0, 1, 2]) write(0xf4 + i, 0) // clear IPL replies
  write(0xf7, 0x5a)
  for (const i of [0, 1, 2]) spc.push(0xe4, 0xfd + i, 0xc4, 0xf4 + i)
  spc.push(0x2f, 0xf2)
  if (spc.length > 0xd0) throw Error('SPC code overlaps directory')
  while (spc.length < 0xd0) spc.push(0)
  spc.push(0xd4, 2, 0xd4, 2)
  for (const header of [0xc0, 0x94, 0xa8, 0x8f])
    spc.push(header, 0x78, 0x87, 0xa5, 0x4c, 0x39, 0x0f, 0xba, 0x61)
  return upload(spc, true)
}

function upload(spc, timers = false, uploadDelay = 0) {
  const rom = cartridge()
  const code = [0x78]
  const port = (index, v) => code.push(0xa9, v, 0x8d, 0x40 + index, 0x21)
  const wait = (value) => code.push(0xad, 0x40, 0x21, 0xc9, value, 0xd0, 0xf9)
  wait(0xaa)
  port(2, 0)
  port(3, 2)
  port(1, 1)
  port(0, 0xcc)
  wait(0xcc)
  spc.forEach((v, i) => {
    port(1, v)
    for (let n = 0; n < uploadDelay; n++) code.push(0xea) // CPU NOP before byte index
    port(0, i)
    wait(i)
  })
  port(2, 0)
  port(3, 2)
  port(1, 0)
  port(0, spc.length + 1)
  if (timers) {
    code.push(0xad, 0x43, 0x21, 0xc9, 0x5a, 0xd0, 0xf9)
    // OR each port into a separate WRAM byte to witness timer activity.
    for (const i of [0, 1, 2]) code.push(0xad, 0x40 + i, 0x21, 0x05, i, 0x85, i)
    code.push(0x80, 0xe9)
  } else code.push(0x80, 0xfe)
  rom.set(code)
  return rom
}

export function padText(frames) {
  return frames
    .map((pair) => pair.map((v) => v.toString(16).padStart(3, '0')).join(' ') + '\n')
    .join('')
}

export function parsePads(text) {
  return text
    .replace(/\r?\n$/, '')
    .split(/\r?\n/)
    .map((line, i) => {
      if (!/^[a-f0-9]{3} [a-f0-9]{3}$/i.test(line))
        throw Error('Invalid pad masks on line ' + (i + 1))
      return line.split(' ').map((value) => parseInt(value, 16))
    })
}

export function suite(manifest, { g3, g4, g5, g6, g7, g8, g9, g16, g17, g18 } = {}) {
  g17 ||= g18
  g16 ||= g17
  g9 ||= g16
  g8 ||= g9
  const cases = []
  const frames = Array.from({ length: 1000 }, (_, i) => [(i * 23) & 4095, (i * 17 + 1) & 4095])
  for (const mapper of [1, 2, 3])
    for (const pal of [false, true]) {
      const cycling = pal
      const id = ['', 'lo', 'hi', 'exhi'][mapper] + (pal ? '-modes-pal' : '-tiles-ntsc')
      cases.push({
        id,
        mapper,
        pal,
        rom: raster(mapper, pal, cycling),
        frames,
        kind: 'raster',
        check: 24,
      })
    }
  cases.push({ id: 'noise', mapper: 1, pal: false, rom: sound(), frames, kind: 'sound', check: 24 })
  cases.push({
    id: 'pads',
    mapper: 1,
    pal: false,
    rom: cartridge(),
    frames,
    kind: 'pads',
    check: 24,
  })
  if (g4 || g5 || g6 || g7 || g8)
    cases.push({
      id: 'video-switch',
      mapper: 1,
      pal: false,
      rom: videoSwitch(),
      frames,
      kind: 'video',
      check: 48,
    })
  if (g5 || g6 || g7 || g8)
    cases.push({
      id: 'layer-mix',
      mapper: 1,
      pal: false,
      rom: raster(1, false, false, true),
      frames,
      kind: 'mix',
      check: 24,
    })
  if (g6 || g7 || g8)
    cases.push({
      id: 'raster-mix',
      mapper: 1,
      pal: false,
      rom: videoSwitch(true),
      frames,
      kind: 'scan',
      check: 48,
    })
  if (g8)
    cases.push({
      id: 'brr',
      mapper: 1,
      pal: false,
      rom: instrument(),
      frames,
      kind: 'sound',
      check: 48,
    })
  if (g7 || g8)
    cases.push({
      id: 'echo',
      mapper: 1,
      pal: false,
      rom: sound(true),
      frames,
      kind: 'sound',
      check: 48,
    })
  if (g3 || g4 || g5 || g6 || g7 || g8) {
    for (const [id, rom] of [
      ['bus-copy', copyLoop()],
      ['dma-stream', dmaStream()],
    ])
      cases.push({ id, mapper: 1, pal: false, rom, frames, kind: id, check: 24 })
  }
  if (g18)
    cases.push({
      id: 'priority-switch',
      mapper: 1,
      pal: false,
      rom: prioritySwitch(),
      frames,
      kind: 'mix',
      check: 48,
    })
  if (g17)
    cases.push({
      id: 'palette-dma',
      mapper: 1,
      pal: false,
      rom: paletteDma(),
      frames,
      kind: 'mix',
      check: 48,
    })
  if (g16)
    cases.push({
      id: 'dense-sprites',
      mapper: 1,
      pal: false,
      rom: raster(1, false, false, true, true),
      frames,
      kind: 'mix',
      check: 48,
    })
  if (g9) {
    for (const [id, rom] of [
      ['cpu-loop', cpuLoop()],
      ['ram-code', ramCode()],
    ])
      cases.push({ id, mapper: 1, pal: false, rom, frames, kind: id, check: 48 })
  }
  if (manifest)
    for (const entry of JSON.parse(readFileSync(manifest, 'utf8'))) {
      const { id, mapper, pal } = entry
      if (
        !/^[a-z][a-z0-9-]{0,62}$/.test(id) ||
        typeof id !== 'string' ||
        cases.some((c) => c.id === id) ||
        ![1, 2, 3].includes(mapper) ||
        typeof pal !== 'boolean'
      )
        throw Error('Invalid or duplicate replay ID, mapper or region')
      const path = resolve(dirname(manifest), entry.rom)
      const size = statSync(path).size
      if (size < 32768 || size > 0x800000 + 512 || ![0, 512].includes(size % 32768))
        throw Error(id + ' invalid ROM length')
      const rom = readFileSync(path)
      if (sha(rom) !== entry.sha256) throw Error(id + ' cartridge digest mismatch')
      if ((typeof entry.inputs === 'string') === (typeof entry.pads === 'string'))
        throw Error('Provide either inputs or a pads path')
      const frames = parsePads(
        entry.inputs ?? readFileSync(resolve(dirname(manifest), entry.pads), 'utf8'),
      )
      cases.push({ id, mapper, pal, rom, frames, kind: 'private', check: frames.length })
    }
  return cases
}

export function select(manifest, ids, defaults, options) {
  const all = suite(manifest, options)
  if (!ids && !defaults) return all
  return (ids ? ids.split(',') : defaults).map((id) => {
    const row = all.find((c) => c.id === id)
    if (!row) throw Error('Unknown workload ' + id)
    return row
  })
}
