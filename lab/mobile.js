// Bundle generated fixtures and release modules only. Open the result on a
// phone, or use index.html#run in a test WebView to start automatically.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { matrix } from './matrix.js'
import { measure } from './measure.js'
import { normalizedPixels } from './pixels.js'
import { select } from './suite.js'
import { supportsSimd } from '../web/loader.js'

const { root, variants, toolchain } = matrix({ g7: true, variants: 'stock,hybrid,auto,full' })
const images = variants.map((name) => [
  name,
  readFileSync(root + '/' + name + '/player.wasm', 'base64'),
])
const hashes = Object.fromEntries(variants.map((name) => [name, toolchain.variants[name].sha256]))
const workloads = select(null, 'layer-mix,video-switch,echo', [], { g7: true }).map(
  ({ id, rom, frames, mapper, pal }) => ({
    id,
    rom: Buffer.from(rom).toString('base64'),
    frames,
    mapper,
    pal,
  }),
)

async function run(images, workloads, hashes) {
  const button = document.querySelector('button')
  const status = document.querySelector('p')
  const table = document.querySelector('tbody')
  const data = document.querySelector('textarea')
  const report = {
    engine: navigator.userAgent,
    hashes,
    warmup: 600,
    span: 100,
    repeats: 2,
    workloads: [],
  }
  button.disabled = true
  table.replaceChildren()
  data.value = ''
  try {
    if (!supportsSimd()) throw Error('This browser does not support Wasm SIMD.')
    console.log('RippleMeta ' + JSON.stringify({ engine: report.engine, hashes }))
    for (const item of workloads) {
      const row = { id: item.id, runs: [] }
      for (let round = 0; round < report.repeats; round++) {
        status.textContent = item.id + ' · pass ' + (round + 1) + ' of 2'
        await new Promise((resolve) => setTimeout(resolve, 50))
        const run = await measure({
          ...item,
          round,
          images: round ? [...images].reverse() : images,
          warmup: report.warmup,
          span: report.span,
        })
        row.runs.push(run)
        console.log('RippleRun ' + JSON.stringify({ id: item.id, round, run }))
      }
      report.workloads.push(row)
      const tr = table.insertRow()
      tr.insertCell().textContent = item.id
      for (const [name] of images) {
        const times = row.runs
          .flat()
          .filter((r) => r.name === name)
          .flatMap((r) => r.times)
        tr.insertCell().textContent = (times.reduce((a, b) => a + b, 0) / times.length).toFixed(3)
      }
    }
    data.value = JSON.stringify(report)
    status.textContent = 'Complete · All sampled outputs matched.'
    console.log('RippleComplete')
  } catch (error) {
    status.textContent = error.message
    console.log('RippleFailure ' + error.message)
  } finally {
    button.disabled = false
  }
}

mkdirSync(root + '/mobile', { recursive: true })
writeFileSync(
  root + '/mobile/index.html',
  `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>RippleSNES · SIMD benchmark</title>
<style>
body{background:#102038;color:#eef6ff;font:16px/1.5 system-ui;margin:6vw auto;padding:0 4vw;max-width:42rem}
h1{font-size:1.55rem}button{background:#7cf2c8;color:#102038;font:inherit;font-weight:bold;border:0;border-radius:8px;padding:.7rem 1rem}
button:disabled{opacity:.55}table{width:100%;margin:1rem 0;border-collapse:collapse;text-align:right;font-size:clamp(.72rem,3vw,1rem);font-variant-numeric:tabular-nums}
td,th{padding:.5rem .15rem;border-bottom:1px solid #33516b}td:first-child,th:first-child{text-align:left}
textarea{width:100%;height:8rem;background:#172d47;color:inherit}p{color:#7cf2c8}
</style>
<h1>RippleSNES · SIMD benchmark</h1>
Keep this page visible for both passes. Times are milliseconds per frame. Lower is faster.
<p>Three generated programs · No ROM needed</p>
<button>Run comparison</button>
<table><thead><tr><th>Program</th>${variants.map((v) => '<th>' + v + '</th>').join('')}</tr></thead><tbody></tbody></table>
<details><summary>Raw timings</summary><textarea readonly aria-label="Raw timing data"></textarea></details>
<script>
${supportsSimd}
${normalizedPixels}
${measure}
${run}
const start = () => run(${JSON.stringify(images)}, ${JSON.stringify(workloads)}, ${JSON.stringify(hashes)})
document.querySelector('button').onclick = start
if (location.hash === '#run') start()
</script></html>`,
)
console.log(root + '/mobile/index.html')
