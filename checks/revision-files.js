import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { sha } from '../lab/suite.js'

export const mice = JSON.parse(readFileSync('profiles/mice.json')).profiles

// Private regression inputs may be renamed or have a 512-byte copier header.
export function localFiles(folder) {
  const files = new Map()
  for (const name of readdirSync(folder).filter((n) => /\.(sfc|smc)$/i.test(n))) {
    const path = join(folder, name)
    const rom = readFileSync(path)
    const prefix = rom.length % 32768
    if (prefix === 0 || prefix === 512) files.set(sha(rom.subarray(prefix)), path)
  }
  return files
}
