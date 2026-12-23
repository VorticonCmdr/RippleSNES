import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { session, files } from './gsu-session.js'
import { cartridge } from './cartridge.js'
import { image as sa1 } from './sa1-rom.js'
import { image as spc } from './spc7110-rom.js'
import { image as srtc } from './srtc-rom.js'
import { image as st010 } from './st010-rom.js'
import * as st011 from './st011-scene.js'
import * as st018 from './st018-scene.js'

export const controls = [
  [1, cartridge],
  [7, sa1],
  [10, spc],
  [11, srtc],
  [14, st010],
  [17, st011],
  [18, st018],
]
export const baseline = (id) =>
  id === 18 ? 'build/g144/probe' : id === 17 ? 'build/g134/probe' : 'build/site'
export function control(file, root, [id, source]) {
  return id >= 17
    ? source.start(file, source.scene(false), root)
    : session(file, source(), root, id)
}
const hash = (data) => createHash('sha256').update(data).digest('hex')
function measure(file, root, item) {
  const p = control(file, root, item)
  const frames = []
  for (let i = 0; i < 6; i++) {
    const samples = p.c.run_frame(i & 1, 0)
    frames.push(
      hash(
        Buffer.concat([
          p.video(),
          Buffer.from(p.c.memory.buffer, p.c.audio_buffer(), samples * 4),
          Buffer.from(p.c.memory.buffer, p.c.wram(), 131072),
        ]),
      ),
    )
  }
  return [hash(frames.join('')), hash(p.save().bytes)]
}
if (import.meta.main) {
  const report = {}
  for (const file of files)
    for (const item of controls) {
      const id = item[0],
        root = baseline(id)
      const result = measure(file, root, item)
      if (process.argv[2]) assert.deepEqual(measure(file, process.argv[2], item), result)
      report[file + '-' + id] = {
        module: hash(readFileSync(root + '/' + file)),
        frames: result[0],
        state: result[1],
      }
    }
  console.log(JSON.stringify(report, null, 2))
}
