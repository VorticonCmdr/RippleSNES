import { readFileSync } from 'node:fs'
import { sha, variants as hardware } from './suite.js'

// The native reference and first timed variant always come from the same
// matrix. A failed or partial rebuild must not silently reuse stale results.
export function matrix({ variants: subset, ...options }) {
  const stages = ['g2', 'g3', 'g4', 'g5', 'g6', 'g7', 'g8', 'g9'].filter((stage) => options[stage])
  if (stages.length > 1) throw Error('Choose one matrix')
  if (!stages.length) {
    if (subset) throw Error('--variants requires a matrix flag (--g2 through --g9)')
    return { root: 'build/lab', variants: hardware }
  }
  const root = 'build/' + stages[0]
  const toolchain = JSON.parse(readFileSync(root + '/matrix.json'))
  const variants = subset ? subset.split(',') : Object.keys(toolchain.variants)
  if (variants[0] !== 'stock' || variants.length < 2 || new Set(variants).size !== variants.length)
    throw Error('Start --variants with stock and include distinct candidates')
  for (const name of variants) {
    if (!Object.hasOwn(toolchain.variants, name)) throw Error('Unknown variant ' + name)
    const v = toolchain.variants[name]
    if (
      sha(readFileSync(root + '/' + name + '/player.wasm')) !== v.sha256 ||
      sha(readFileSync(root + '/' + name + '/probe.wasm')) !== v.probeSha256
    )
      throw Error('Stale matrix. Rebuild the selected matrix.')
  }
  return { root, variants, toolchain, stage: stages[0] }
}

// Digest the payload without any copier prefix. Renaming a file or adding a
// 512-byte header must not move training data into the PGO timing suite.
export function holdout(workloads, training) {
  if (!training?.length) throw Error('Missing PGO training digests. Rebuild G2.')
  for (const { id, rom } of workloads) {
    if (training.includes(sha(rom.subarray(rom.length % 32768))))
      throw Error(id + ' was used for PGO training. Select a held-out workload.')
  }
}
