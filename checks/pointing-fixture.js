import { readFileSync } from 'node:fs'
import { sha } from '../lab/suite.js'
import { cartridge } from './cartridge.js'

export const site = process.env.RIPPLE_SITE || 'build/site'
export const catalog = JSON.parse(readFileSync('profiles/catalog.json'))
export const fixture = {
  name: 'Controller fixture',
  mode: 'Test',
  sha256: sha(cartridge()),
  trigger: { pc: '00:8019', directPage: 0 },
  guard: { address: '0020', equals: '0000' },
  x: { address: '0040', type: 'uint8', max: 225 },
  y: { address: '1FFFE', type: 'uint16', max: 400 },
  display: { offsetX: 0, offsetY: 0, scaleX: 2, scaleY: 1 },
  button: 'B',
  clickFrames: 4,
}
export function load(rom, file = 'player.wasm') {
  const wasm = new WebAssembly.Module(readFileSync(site + '/' + file))
  const core = new WebAssembly.Instance(wasm).exports
  new Uint8Array(core.memory.buffer, core.rom_buffer(), rom.length).set(rom)
  if (!core.load_rom(rom.length)) throw Error('Rejected test file')
  return core
}
