import { normalizedPixels } from './pixels.js'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { padText, parsePads, select, sha } from './suite.js'
import { matrix } from './matrix.js'

const { values } = parseArgs({
  options: {
    g2: { type: 'boolean' },
    g3: { type: 'boolean' },
    g4: { type: 'boolean' },
    g5: { type: 'boolean' },
    g6: { type: 'boolean' },
    g7: { type: 'boolean' },
    g8: { type: 'boolean' },
    g9: { type: 'boolean' },
    variants: { type: 'string' },
    manifest: { type: 'string' },
    cases: { type: 'string' },
    pads: { type: 'string' },
    limit: { type: 'string' },
    'self-test': { type: 'boolean' },
  },
})
const { root, variants, toolchain } = matrix(values)
const faultTarget = variants.at(-1)
const modules = Object.fromEntries(
  variants.map((v) => [v, new WebAssembly.Module(readFileSync(root + '/' + v + '/probe.wasm'))]),
)
const releases = toolchain
  ? Object.fromEntries(
      variants.map((v) => [
        v,
        new WebAssembly.Module(readFileSync(root + '/' + v + '/player.wasm')),
      ]),
    )
  : null
// 69 bytes of scalar fields precede WRAM in pinned snes_handleState.
const wramOffset = 69
const wramSize = 131072
const rgbaLength = 512 * 480 * 4
const traceFields = [
  'size',
  'mapper',
  'pal',
  'fraction',
  'pc',
  'a',
  'x',
  'y',
  'cyclesLo',
  'cyclesHi',
  'h',
  'v',
  'mode',
  'waiting',
  'sram',
  'hdma',
]
const words = (buf) =>
  Object.fromEntries(traceFields.map((name, i) => [name, buf.readUInt32LE(4 * i)]))

// Length-delimited binary pipe. Only one native frame needs to be buffered.
function payload(rom, frames) {
  const size = Buffer.alloc(4)
  size.writeUInt32LE(rom.length)
  const pads = Buffer.alloc(4 * frames.length)
  frames.forEach(([a, b], i) => pads.writeUInt32LE(a | (b << 16), i * 4))
  return Buffer.concat([size, rom, pads])
}

async function* reference(rom, frames) {
  const child = spawn(root + '/stock/reference', [], { stdio: ['pipe', 'pipe', 'inherit'] })
  const done = once(child, 'close')
  child.stdin.on('error', (err) => {
    if (err.code !== 'EPIPE') throw err
  })
  child.stdin.end(payload(rom, frames))
  try {
    let pos = 0,
      limit = 68
    const buf = Buffer.alloc(2 * 1024 * 1024)
    for await (const chunk of child.stdout) {
      let offset = 0
      while (offset < chunk.length) {
        const n = Math.min(chunk.length - offset, limit - pos)
        chunk.copy(buf, pos, offset, offset + n)
        pos += n
        offset += n
        if (pos !== limit) continue
        const count = buf.readUInt32LE(0)
        const end = 68 + buf.readUInt32LE(4)
        if (pos === 68) {
          limit = end + rgbaLength + 4 * count
          assert.ok(count > 0 && count <= 960 && limit <= buf.length)
        } else {
          const state = buf.subarray(68, end)
          const rgba = buf.subarray(end, end + rgbaLength)
          const pcm = buf.subarray(end + rgbaLength, limit)
          yield {
            count,
            header: buf.subarray(4, 68),
            state,
            rgba,
            pcm,
            releaseRam: state.subarray(wramOffset, wramOffset + wramSize),
            releasePixels: rgba,
            releasePcm: pcm,
          }
          pos = 0
          limit = 68
        }
      }
    }
    assert.equal(pos, 0)
    assert.equal((await done)[0], 0, 'native reference failed')
  } finally {
    if (child.exitCode === null) child.kill()
    await done
  }
}

function boot(name, { rom, mapper, pal }, source = modules) {
  const c = new WebAssembly.Instance(source[name]).exports
  new Uint8Array(c.memory.buffer, c.rom_buffer(), rom.length).set(rom)
  assert.equal(c.load_rom(rom.length), mapper)
  assert.equal(!!c.is_pal(), pal)
  return c
}

function pixels(core) {
  const scratch = core.frame_width && new Uint32Array(512 * 480)
  return () => {
    const data = normalizedPixels(core, scratch)
    return Buffer.from(data.buffer, data.byteOffset, data.byteLength)
  }
}

function player(name, item) {
  const c = boot(name, item)
  // LTO, profile use and Binaryen can change the code they emit when probes
  // are linked in. Also compare the exact timed module on its public ABI.
  const release = releases && boot(name, item, releases)
  const frame = pixels(c)
  const releaseFrame = release && pixels(release)
  let index = 0
  return (pads) => {
    const count = c.run_frame(...pads)
    const ptr = c.snapshot()
    const view = (addr, n) => Buffer.from(c.memory.buffer, addr, n)
    const header = view(ptr, 64)
    const result = {
      count,
      header,
      state: view(c.snapshot_data(), header.readUInt32LE(0)),
      rgba: frame(),
      pcm: view(c.audio_buffer(), count * 4),
    }
    if (release) {
      result.releaseCount = release.run_frame(...pads)
      const mem = release.memory.buffer
      result.releaseRam = Buffer.from(mem, release.wram(), wramSize)
      result.releasePixels = releaseFrame()
      result.releasePcm = Buffer.from(mem, release.audio_buffer(), result.releaseCount * 4)
    }
    if (item.kind === 'video' && c.frame_width) {
      const expected = [0, 1, 7, 9, 14, 15].includes(index % 16) ? 256 : 512
      assert.equal(c.frame_width(), expected, name + ' probe frame ' + (index + 1))
      assert.equal(release.frame_width(), expected, name + ' release frame ' + (index + 1))
      index++
    }
    return result
  }
}
const fields = ['header', 'state', 'rgba', 'pcm']
if (releases) fields.push('releaseRam', 'releasePixels', 'releasePcm')

function difference(a, b) {
  if (a.count !== b.count) return { field: 'count', expected: a.count, actual: b.count }
  if (releases && a.count !== b.releaseCount)
    return { field: 'releaseCount', expected: a.count, actual: b.releaseCount }
  for (const field of fields) {
    const x = a[field],
      y = b[field]
    if (x.equals(y)) continue
    let offset = 0
    while (offset < x.length && x[offset] === y[offset]) offset++
    return { field, offset, expected: x[offset], actual: y[offset] }
  }
}

// Confirm that the reference really produces distinct subpixels and fields.
// A solid image would let incorrect fallback and field selection go unnoticed.
function videoEvidence(rgba, phase) {
  // Serialized state before the image can leave the pipe payload unaligned.
  const pixels = new Uint32Array(Uint8Array.from(rgba).buffer)
  const line = (y) => pixels.subarray(y * 512, (y + 1) * 512)
  const blank = (y) => line(y).every((v) => v === 0xff000000)
  const wide = (y) => line(y).some((v, x, row) => v !== row[x ^ 1])
  assert.ok(blank(0) && blank(1))
  if (![8, 12, 13].includes(phase)) assert.ok(blank(15) && blank(464) && blank(479))
  if (phase === 8) assert.ok(!blank(2) && !blank(479))
  if (phase === 4) assert.ok(wide(64) && !wide(320))
  if (phase === 5) assert.ok(!wide(64) && wide(320))
  if ([2, 3, 6].includes(phase)) assert.ok(wide(64) && wide(320))
  if ([10, 11, 12, 13].includes(phase))
    assert.ok(line(64).some((v, x) => v !== pixels[65 * 512 + x]))
}

function evidence(item, ref, modes, i) {
  const h = words(ref.header)
  assert.equal(h.mapper, item.mapper)
  assert.equal(!!h.pal, item.pal)
  const ram = ref.releaseRam
  if (item.kind === 'pads')
    assert.deepEqual(
      [...ram.subarray(0, 2)],
      item.frames[i].map((m) => m & 1),
    )
  if (item.kind === 'sound' && item.id === 'brr' && i + 1 === item.check)
    assert.deepEqual([...ram.subarray(0, 3)], [1, 1, 1], 'SPC timer port activity')
  if (item.kind === 'cpu-loop' && i >= 2)
    assert.deepEqual([...ram.subarray(0x40, 0x45)], [0, 1, 0x5a, 0xcd, 0xab])
  if (item.kind === 'ram-code' && i >= 2) {
    assert.equal(ram[0x14], 1, 'alternating INC/DEC')
    assert.equal(ram[0x15], 255, 'wrapped immediate')
    assert.equal(ram[0x19], i & 255, 'NMI count')
    assert.deepEqual([...ram.subarray(0x20, 0x23)], [0x34, 0x12, 0x67])
  }
  if (item.kind === 'bus-copy' && i + 1 === item.check) {
    assert.equal(h.sram, 8192)
    assert.equal(ram[0], 17)
    assert.equal(ram[0x12001], 48)
    assert.ok(ram[0x14000] > 0, 'completed a FastROM loop')
  }
  if (item.kind === 'dma-stream' && i === 0) assert.ok(ram[0] > 0, 'completed a VRAM transfer')
  if (item.kind === 'video') videoEvidence(ref.rgba, i % 16)
  if (item.kind === 'mix' && i >= 2) {
    assert.equal(h.mode, 1)
    assert.equal(h.hdma, 0x9306)
    const colors = new Set()
    for (let y = 16; y < 464; y += 16)
      for (let x = 0; x < 512; x += 2) colors.add(ref.rgba.readUInt32LE((y * 512 + x) * 4))
    assert.ok(colors.size > 32, 'layered tile and sprite colors')
  }
  modes.add(h.mode)
  if (item.kind !== 'raster' || i < 2) return
  assert.equal(ram.subarray(16, 24).toString('hex'), '34127856cdabef5a', 'M/X and SRAM readback')
  assert.equal(h.sram, 8192)
  assert.equal(ref.state[ref.state.length - 4098 - h.sram], 0x5a, 'SRAM write')
  assert.deepEqual([...ram.subarray(0, 3)], [i, i + 1, i * 2 + 1], 'NMI, IRQ and WAI resumes')
  assert.equal(h.waiting, 1)
  assert.equal(h.hdma, 0x9306, 'HDMA terminator')
  if (h.mode === 1) {
    const row = (line) => ref.rgba.subarray((16 + line * 2) * 2048, (17 + line * 2) * 2048)
    const peak = (line) => Math.max(...row(line).filter((_, j) => j % 4 !== 3))
    assert.ok(peak(32) > peak(160) && peak(160) > peak(96), 'HDMA brightness bands')
    assert.ok(
      new Set(Array.from({ length: 512 }, (_, index) => row(32).readUInt32LE(index * 4))).size > 1,
      'DMA tile and palette pattern',
    )
  }
}

async function replay(item, frames, names, verify, inject = false) {
  const players = names.map((name) => [name, player(name, item)])
  const modes = new Set()
  let i = 0,
    audible = false
  const trail = []
  for await (const ref of reference(item.rom, frames)) {
    const pads = frames[i]
    trail.push({ frame: i + 1, ...words(ref.header) })
    if (trail.length > 4) trail.shift()
    if (verify) evidence(item, ref, modes, i)
    if (!audible) audible = ref.pcm.some((x) => x !== 0)
    for (const [name, step] of players) {
      const actual = step(pads)
      if (inject && name === faultTarget && pads[1] & 1)
        actual[releases ? 'releasePixels' : 'rgba'][11] ^= 1
      const diff = difference(ref, actual)
      if (diff) return { name, frame: i + 1, ...diff, trail, actualState: words(actual.header) }
    }
    i++
  }
  assert.equal(i, frames.length)
  if (verify) {
    if (item.kind === 'raster') assert.equal(modes.size, item.pal ? 8 : 1)
    if (item.kind === 'scan') assert.equal(modes.size, 8, 'all raster modes')
    if (item.kind === 'sound') assert.ok(audible, 'silent SPC program')
  }
  return null
}

// Compare compact per-step observations only after reducing a failure.
// Preserve a short window, including the last few steps for pixel-only faults.
function stepTrace(item, frames, name, inject = false) {
  const native = spawnSync(root + '/stock/reference', [String(frames.length)], {
    input: payload(item.rom, frames),
    maxBuffer: 6 * 1024 * 1024,
  })
  assert.equal(native.status, 0, native.error?.message)
  const c = boot(name, item)
  for (const pair of frames.slice(0, -1)) c.run_frame(...pair)
  const [a, b] = frames.at(-1)
  const n = c.trace_frame(a, inject ? b ^ 1 : b)
  const fields = [
    'before',
    'after',
    'cyclesLo',
    'spA',
    'yx',
    'bus',
    'vh',
    'brightnessMode',
    'events',
    'dma',
    'apu',
    'flags',
  ]
  const stride = fields.length * 4
  const actual = Buffer.from(c.memory.buffer, c.trace_data(), n * stride)
  const expected = native.stdout
  let i = 0
  while (i < Math.min(expected.length, actual.length) && expected[i] === actual[i]) i++
  const at = Math.floor(i / stride)
  const window = (buf) =>
    Array.from({ length: Math.min(buf.length / stride, at + 3) - Math.max(0, at - 3) }, (_, j) => {
      const step = Math.max(0, at - 3) + j
      return {
        step: step + 1,
        ...Object.fromEntries(
          fields.map((key, k) => [key, buf.readUInt32LE(stride * step + 4 * k)]),
        ),
      }
    })
  return {
    firstMismatch: expected.equals(actual) ? null : at + 1,
    truncated: n === 100000 || expected.length === 100000 * stride,
    reference: window(expected),
    candidate: window(actual),
  }
}

// Stop at the first divergent frame. Remove groups of inputs while keeping
// frame positions fixed. Bound reruns for long private recordings.
async function minimize(item, frames, failure, inject) {
  let pads = frames.slice(0, failure.frame)
  let attempts = 0
  for (let width = pads.length; width; width = Math.floor(width / 2)) {
    for (let i = 0; i < pads.length && attempts < 24; i += width) {
      if (!pads.slice(i, i + width).some(([a, b]) => a || b)) continue
      const next = pads.map((pair, j) => (j >= i && j < i + width ? [0, 0] : pair))
      attempts++
      const f = await replay(item, next, [failure.name], false, inject)
      if (
        f &&
        f.frame === failure.frame &&
        f.field === failure.field &&
        f.offset === failure.offset
      ) {
        pads = next
        failure = f
      }
    }
  }
  const dir = root + '/failures/' + item.id
  mkdirSync(dir, { recursive: true })
  writeFileSync(dir + '/pads.txt', padText(pads))
  const steps = stepTrace(item, pads, failure.name)
  writeFileSync(
    dir + '/trace.json',
    JSON.stringify({ id: item.id, sha256: sha(item.rom), attempts, ...failure, steps }, null, 2),
  )
  return { dir, pads }
}

const cases = select(values.manifest, values.cases, undefined, values)
if (values.pads && cases.length !== 1) throw Error('--pads requires a single case')
if (values.limit && (!Number.isSafeInteger(+values.limit) || +values.limit < 1))
  throw Error('Invalid limit')
for (const item of cases) {
  const frames = values.pads
    ? parsePads(readFileSync(values.pads, 'utf8'))
    : item.frames.slice(0, Math.min(item.check, Number(values.limit || Infinity)))
  const f = await replay(item, frames, variants, !values.pads && frames.length === item.check)
  if (f) {
    const { dir } = await minimize(item, frames, f, false)
    throw Error(
      item.id +
        ' ' +
        f.name +
        ' frame ' +
        f.frame +
        ' ' +
        f.field +
        ' byte ' +
        f.offset +
        ' see ' +
        dir,
    )
  }
  console.log('PASS', item.id, frames.length, 'frames ×', variants.length)
}
if (values['self-test']) {
  const item = select(null, 'pads')[0]
  item.id = 'injected'
  const frames = [
    [16, 0],
    [32, 0],
    [256, 0],
    [0, 1],
    [0, 0],
  ]
  const failure = await replay(item, frames, variants, false, true)
  assert.equal(failure.field, releases ? 'releasePixels' : 'rgba')
  assert.equal(failure.frame, 4)
  assert.equal(failure.offset, 11)
  const { pads } = await minimize(item, frames, failure, true)
  assert.deepEqual(pads, [
    [0, 0],
    [0, 0],
    [0, 0],
    [0, 1],
  ])
  assert.equal(stepTrace(item, pads, faultTarget).firstMismatch, null)
  assert.ok(stepTrace(item, pads, faultTarget, true).firstMismatch > 0)
  console.log('PASS deliberate pixel mismatch, reduced to frame 4 with one nonzero input')
}
