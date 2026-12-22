// Cost of enabling effects on the same generated Mode 1 scene, with no
// emulator changes. The resulting images intentionally differ.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { select, sha } from './suite.js'
import { playback } from '../web/playback.js'
import { launch } from './engine.js'

const root = 'build/render'
const wasm = readFileSync(root + '/release/player.wasm')
const [{ rom, frames }] = select(null, 'layer-mix', [], { g9: true })
const scenes = {}
for (const [name, masks, operand, blend, main = 31] of [
  ['backdrop', false, 0, 0, 0],
  ['tiles', false, 0, 0, 15],
  ['main', false, 0, 0],
  ['masks', true, 0, 0],
  ['fixed', false, 0, 0x7f],
  ['sub', false, 2, 0x7f],
  ['subMasks', true, 2, 0x7f],
  ['original', true, 0x12, 0x7f],
]) {
  const copy = Buffer.from(rom)
  // Change only the immediate operands of the generator's LDA/STA pairs.
  function set(reg, before, value) {
    const code = copy.subarray(0, 0x800)
    const bytes = Buffer.from([0xa9, before, 0x8d, reg, 0x21])
    const offset = code.indexOf(bytes)
    assert.ok(offset >= 0 && code.lastIndexOf(bytes) === offset)
    copy[offset + 1] = value
  }
  set(0x2c, 31, main)
  set(0x2e, 31, masks ? 31 : 0)
  set(0x2f, 31, masks ? 31 : 0)
  set(0x30, 0x12, operand)
  set(0x31, 0x7f, blend)
  scenes[name] = copy.toString('base64')
}
assert.equal(scenes.original, rom.toString('base64'))

async function run({ bytes, scenes, frames, warmup, span, round }) {
  const decode = (s) => Uint8Array.from(atob(s), (x) => x.charCodeAt(0))
  const module = await WebAssembly.compile(decode(bytes))
  const order = Object.keys(scenes)
  if (round % 2) order.reverse()
  const players = order.map((name) => {
    const c = new WebAssembly.Instance(module).exports
    const rom = decode(scenes[name])
    new Uint8Array(c.memory.buffer, c.rom_buffer(), rom.length).set(rom)
    if (c.load_rom(rom.length) !== 1 || c.is_pal()) throw Error('Expected NTSC LoROM')
    return { name, c, play: window.playback(c), times: [] }
  })
  // Four measured blocks. Two opposite starts per direction balance all eight positions.
  const shift = [0, 4, 2, 6][Math.floor(round / 2)]
  for (let offset = 0; offset < shift; offset++) players.push(players.shift())
  for (let start = 0; start < frames.length; start += span) {
    for (const { play, times } of players) {
      const begin = performance.now()
      for (let f = start; f < start + span; f++) {
        play.run(frames[f][0], frames[f][1])
        play.changed()
      }
      const elapsed = performance.now() - begin
      if (start >= warmup) times.push(elapsed / span)
    }
    players.push(players.shift())
  }
  return Object.fromEntries(
    players.map(({ name, c, times }) => {
      const pixels = new Uint32Array(
        c.memory.buffer,
        c.framebuffer(),
        c.frame_width() * c.frame_height(),
      )
      const hash = pixels.reduce((a, b) => Math.imul(a ^ b, 16777619), 2166136261) >>> 0
      return [name, { times, hash }]
    }),
  )
}

const browser = await launch('chrome', root)
const report = {
  chrome: browser.version(),
  cpu: cpus()[0].model,
  release: sha(wasm),
  warmup: 600,
  span: 100,
  runs: [],
}
try {
  for (let round = 0; round < 8; round++) {
    const page = await browser.newPage()
    await page.addScriptTag({ content: 'window.playback = ' + playback.toString() })
    const data = await page.evaluate(run, {
      bytes: wasm.toString('base64'),
      scenes,
      frames,
      warmup: report.warmup,
      span: report.span,
      round,
    })
    await page.close()
    for (const [name, v] of Object.entries(data)) {
      if (round) assert.equal(v.hash, report.runs[0][name].hash)
      assert.equal(v.times.length, 4)
    }
    report.runs.push(data)
  }
  for (const name of Object.keys(scenes)) {
    const times = report.runs.flatMap((r) => r[name].times)
    console.log(
      name,
      report.runs[0][name].hash,
      (times.reduce((a, b) => a + b) / times.length).toFixed(5),
    )
  }
  writeFileSync(root + '/features.json', JSON.stringify(report, null, 2) + '\n')
} finally {
  await browser.close()
}
