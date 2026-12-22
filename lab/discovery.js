// Offline only. No live instance, player storage or pointing catalog is an input.
import { createHash } from 'node:crypto'
import { replay } from '../web/playback.js'
import { matchProfile, pointing } from '../web/pointing.js'
import { normalizedPixels } from './pixels.js'

const digest = (data) => createHash('sha256').update(data).digest('hex')
const hex = (n) => n.toString(16).padStart(4, '0').toUpperCase()
const directions = [0x40, 0x80, 0x10, 0x20] // P1 left, right, up, down
const settle = 8

function open(module, rom) {
  const c = new WebAssembly.Instance(module).exports
  if (rom.length > c.rom_capacity()) throw Error('Oversized ROM.')
  new Uint8Array(c.memory.buffer, c.rom_buffer(), rom.length).set(rom)
  const mapper = c.load_rom(rom.length)
  if (!mapper || !c.run_point_frame) throw Error('Expected a supported ROM and G22 player.')
  return { c, mapper }
}

function experiment(module, rom, movie, frame, hold) {
  const { c: source, mapper } = open(module, rom)
  const pads = replay(movie, { sha256: digest(rom), mapper, pal: !!source.is_pal() })
  frame ??= pads.length / 2
  if (!Number.isSafeInteger(frame) || frame < 1 || frame > pads.length / 2)
    throw Error('Choose a frame within the pad recording.')
  if (!Number.isSafeInteger(hold) || hold < 4 || hold > 60)
    throw Error('Hold must be between 4 and 60 frames.')
  for (let i = 0; i < frame; i++) source.run_frame(pads[2 * i], pads[2 * i + 1])
  const size = source.save_state()
  if (!size) throw Error('Could not checkpoint the replay.')
  const state = new Uint8Array(source.memory.buffer, source.rom_buffer(), size).slice()
  // Keep the source separate even during speculative writes. Restore the entire
  // console, including cartridge RAM and video history, for every experiment.
  const { c } = open(module, rom)
  const wram = (c) => new Uint8Array(c.memory.buffer, c.wram(), 0x20000)
  function branch({ mask = 0, edit, profile, point } = {}) {
    new Uint8Array(c.memory.buffer, c.rom_buffer(), size).set(state)
    if (!c.load_state(size)) throw Error('Could not restore the replay.')
    edit?.(wram(c))
    const trace = []
    for (let i = 0; i < hold + settle; i++) {
      if (!i && profile) {
        const input = pointing(c, profile)
        input.input(point)
        input.run(0, 0)
      } else c.run_frame(i < hold ? mask : 0, 0)
      if (mask && i < hold) trace.push(wram(c).slice())
    }
    const pixels = normalizedPixels(c, new Uint32Array(512 * 480))
    return { trace, ram: wram(c).slice(), pixels: pixels.slice() }
  }
  return { frame, hold, branch, initial: wram(source) }
}

// Equal-length branches cancel background animation. Pixels removed in all
// four directions locate the original object. Match its colors again at the
// displaced edge, requiring one compact footprint and little unrelated change.
function track(idle, moves) {
  const x = (i) => i % 512
  const y = (i) => Math.floor(i / 512)
  const common = []
  const edges = [512, -1, 480, -1]
  const counts = [0, 0, 0, 0]
  for (let i = 0; i < idle.length; i++) {
    let n = 0
    for (let k = 0; k < 4; k++) {
      if (moves[k].pixels[i] === idle[i]) continue
      n++
      counts[k]++
      const v = k < 2 ? x(i) : y(i)
      edges[k] = k % 2 ? Math.max(edges[k], v) : Math.min(edges[k], v)
    }
    if (n === 4) common.push(i)
  }
  if (common.length < 4 || common.length > 4096)
    throw Error('No isolated cursor. Choose a stationary, visible cursor away from the edges.')
  const box = [
    Math.min(...common.map(x)),
    Math.max(...common.map(x)),
    Math.min(...common.map(y)),
    Math.max(...common.map(y)),
  ]
  if (box[1] - box[0] >= 64 || box[3] - box[2] >= 64)
    throw Error('Ambiguous cursor footprint. Try another frame.')
  const shifts = edges.map((v, k) => v - box[k])
  const targets = shifts.map((distance, k) => {
    const delta = distance * (k < 2 ? 1 : 512)
    const pixels = moves[k].pixels
    const hits = common.filter(
      (i) => pixels[i + delta] === idle[i] && idle[i + delta] !== idle[i],
    )
    if (
      distance * (k % 2 ? 1 : -1) <= 0 ||
      hits.length < common.length * 0.8 ||
      counts[k] > common.length * 2.5
    )
      throw Error(
        'Motion does not isolate a translating cursor. Try another frame or hold length.',
      )
    return [...common, ...hits.map((i) => i + delta)]
  })
  return {
    box,
    shifts,
    matches: (k, pixels) => targets[k].every((i) => moves[k].pixels[i] === pixels[i]),
  }
}

const byte = (ram, i) => ram[i]
const word = (ram, i) => ram[i] + 256 * ram[i + 1]

// A nearby counter can track the D-pad too. Flip just the half-unit bit
// before repeating the positive movement. A fractional byte must propagate
// exactly that difference into the word, including an observable carry.
function fractional(i, trial, base, positive) {
  if (!i || !positive.trace.some((r) => r[i - 1] !== trial.initial[i - 1])) return false
  const difference = trial.initial[i - 1] & 128 ? -128 : 128
  const test = trial.branch({
    mask: directions[base + 1],
    edit(ram) {
      ram[i - 1] ^= 128
    },
  })
  let carry = false
  for (const [f, original] of positive.trace.entries()) {
    const changed = test.trace[f]
    if (word(changed, i - 1) - word(original, i - 1) !== difference) return false
    if (changed[i] !== original[i]) carry = true
  }
  return carry
}

function axis(base, trial, idle, moves, cursor) {
  const { initial, branch } = trial
  const matches = []
  const [a, b] = moves.slice(base, base + 2)
  const other = 2 - base
  for (let i = 0; i < initial.length; i++) {
    // When a carry is observed use the complete little-endian word. Otherwise
    // suggest the narrowest field justified by the samples.
    for (const wide of [false, true]) {
      if (wide && (i + 1 === initial.length || a.ram[i + 1] === b.ram[i + 1])) continue
      const value = wide ? word : byte
      const start = value(initial, i)
      const low = value(a.ram, i),
        high = value(b.ram, i)
      if (
        low >= start ||
        high <= start ||
        value(idle.ram, i) !== start ||
        value(moves[other].ram, i) !== start ||
        value(moves[other + 1].ram, i) !== start
      )
        continue
      const scale = cursor.shifts[base] / (low - start)
      if (
        !Number.isInteger(scale) ||
        scale < 1 ||
        scale * (high - start) !== cursor.shifts[base + 1]
      )
        continue
      const center = Math.round((cursor.box[base] + cursor.box[base + 1]) / 2)
      const offset = center - start * scale
      if (Math.abs(offset) > 512) continue
      matches.push({
        address: i,
        end: wide ? i + 2 : i + 1,
        type: wide ? 'uint16' : 'uint8',
        scale,
        offset,
        values: [low, start, high],
      })
      if (matches.length > 16) throw Error('Ambiguous movement. Too many matching WRAM fields.')
    }
  }
  // Reject copies (including sprite shadows) by moving only this field in
  // each direction, with the pad released throughout the branch.
  const active = matches.filter(({ address, end }) =>
    [base, base + 1].every((k) => {
      const result = branch({
        edit: (ram) => ram.set(moves[k].ram.subarray(address, end), address),
      })
      return cursor.matches(k, result.pixels)
    }),
  )
  const name = base ? 'Y' : 'X'
  if (active.length > 1)
    throw Error('Ambiguous ' + name + ' coordinates. Multiple fields move the cursor.')
  if (!active.length) throw Error('No independent ' + name + ' coordinate. Try another frame.')
  const candidate = active[0]
  if (candidate.type === 'uint8' && fractional(candidate.address, trial, base, b)) {
    candidate.address--
    candidate.type = 'fixed8.8'
  }
  return { ...candidate, tested: matches.length }
}

function verify(profile, sha256, trial, axes, cursor) {
  if (!profile) throw Error('Missing candidate in draft.')
  const p = matchProfile({ version: 1, profiles: [profile] }, sha256)
  if (!p) throw Error('Profile digest does not match the ROM payload.')
  const { display } = p
  for (const [j, key] of ['x', 'y'].entries()) {
    const a = axes[j],
      tag = key.toUpperCase()
    const center = display['offset' + tag] + a.values[1] * a.scale
    if (
      p[key].offset !== a.address ||
      profile[key].type !== a.type ||
      display['scale' + tag] !== a.scale ||
      center < cursor.box[2 * j] ||
      center > cursor.box[2 * j + 1]
    )
      throw Error('Profile disagrees with observed ' + tag + ' motion.')
  }
  for (let k = 0; k < 4; k++) {
    const point = { x: axes[0].values[1], y: axes[1].values[1] }
    point[k < 2 ? 'x' : 'y'] = axes[k >> 1].values[(k % 2) * 2]
    const result = trial.branch({ profile: p, point })
    if (!cursor.matches(k, result.pixels))
      throw Error('Profile did not reproduce all four movements.')
  }
}

export function discover({ module, rom, movie, frame, hold = 16, profile }) {
  const trial = experiment(module, rom, movie, frame, hold)
  const idle = trial.branch()
  const moves = directions.map((mask) => trial.branch({ mask }))
  const cursor = track(idle.pixels, moves)
  const axes = [0, 2].map((base) => axis(base, trial, idle, moves, cursor))
  const [x, y] = axes
  if (x.address < y.end && y.address < x.end) throw Error('Overlapping coordinates.')
  const sha256 = digest(rom.subarray(rom.length % 32768))
  if (profile !== undefined) verify(profile, sha256, trial, axes, cursor)
  const field = (a) => ({ address: hex(a.address), type: a.type, max: null })
  // Deliberately incomplete. Never invent a trigger, mode guard or click.
  return {
    status: 'unverified',
    candidate: {
      name: null,
      mode: null,
      sha256,
      trigger: null,
      guard: null,
      x: field(x),
      y: field(y),
      display: { offsetX: x.offset, offsetY: y.offset, scaleX: x.scale, scaleY: y.scale },
      button: null,
      clickFrames: null,
    },
    evidence: {
      frame: trial.frame,
      hold,
      settle,
      box: cursor.box,
      shifts: cursor.shifts,
      x: x.values,
      y: y.values,
      fieldsTested: [x.tested, y.tested],
      profileMovementChecked: profile !== undefined,
    },
  }
}
