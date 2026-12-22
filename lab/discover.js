import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { discover } from './discovery.js'

const help = `Usage: npm run g23:discover -- --rom GAME.sfc --movie recorded.ripple.json
   or: npm run g23:discover -- --manifest LOCAL.json --id RECORDING
  --frame N    Probe after frame N (default: end of recording)
  --hold N     Hold each P1 direction for 4–60 frames (default: 16)
  --simd       Use the SIMD player
  --out FILE   Create a new, unverified JSON draft (default: stdout)
  --check FILE Test a completed draft's movement in four directions`

function main() {
  const string = { type: 'string' }
  const { values: args } = parseArgs({
    options: {
      rom: string,
      movie: string,
      manifest: string,
      id: string,
      frame: string,
      hold: string,
      out: string,
      check: string,
      simd: { type: 'boolean' },
      help: { type: 'boolean' },
    },
  })
  if (args.help) return console.log(help)
  let rom, movie
  if (args.manifest && args.id && !args.movie && !args.rom) {
    // Only trusted local manifests can name files. Never follow the ROM name
    // or a pads path supplied inside a downloaded browser recording.
    const entries = JSON.parse(readFileSync(args.manifest)).filter((row) => row.id === args.id)
    if (entries.length !== 1) throw Error('Expected one matching recording ID.')
    const [row] = entries
    const path = (name) => resolve(dirname(args.manifest), name)
    if ((typeof row.inputs === 'string') === (typeof row.pads === 'string'))
      throw Error('Provide either inputs or a pads path.')
    rom = readFileSync(path(row.rom))
    movie = JSON.stringify([
      { ...row, inputs: row.inputs ?? readFileSync(path(row.pads), 'utf8') },
    ])
  } else if (args.movie && args.rom && !args.manifest && !args.id) {
    rom = readFileSync(args.rom)
    movie = readFileSync(args.movie, 'utf8')
  } else throw Error(help)
  if (args.check && args.out)
    throw Error('Check a completed draft separately from exporting one.')
  const site = process.env.RIPPLE_SITE || 'build/site'
  const wasm = resolve(site, args.simd ? 'player-simd.wasm' : 'player.wasm')
  const result = discover({
    module: new WebAssembly.Module(readFileSync(wasm)),
    rom,
    movie,
    frame: args.frame === undefined ? undefined : Number(args.frame),
    hold: args.hold === undefined ? undefined : Number(args.hold),
    profile: args.check ? (JSON.parse(readFileSync(args.check)).candidate ?? null) : undefined,
  })
  if (args.check) {
    console.log(
      'Four movements reproduced at frame ' +
        result.evidence.frame +
        '. Verify clicks, bounds, transitions and unsupported modes before publication.',
    )
    return
  }
  const json = JSON.stringify(result, null, 2)
  if (args.out) {
    writeFileSync(args.out, json + '\n', { flag: 'wx', mode: 0o600 })
    console.log('Created unverified draft ' + args.out)
  } else console.log(json)
}
try {
  main()
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
