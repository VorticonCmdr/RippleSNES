// Feed the same binary trace pipe as the native scanline driver.
import { readFileSync } from 'node:fs'
import { WASI } from 'node:wasi'
const wasi = new WASI({ version: 'preview1', returnOnExit: true })
const { instance } = await WebAssembly.instantiate(
  readFileSync(process.argv[2]),
  wasi.getImportObject(),
)
process.exitCode = wasi.start(instance)
