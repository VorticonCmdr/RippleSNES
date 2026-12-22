import { createHash } from 'node:crypto'

// Fixed probes chosen across the route. Frame numbers are one-based.
export const checkpoints = new Map([
  [300, 'intro'], [460, 'flyby'], [950, 'title'], [1300, 'controls'],
  [1800, 'game'], [2300, 'map'], [3250, 'briefing'], [4100, 'hangar'],
  [4550, 'tunnel'], [5150, 'base'], [5600, 'takeoff'], [5770, 'steer'],
  [5950, 'flight'], [6220, 'after bomb'],
])

// RippleSNES outputs RGBA8888. Snes9x expands G to six bits in RGB565.
// Compare the five significant bits of each channel, ignoring alpha.
export function picture(rgba) {
  const pixels = new Uint16Array(rgba.length)
  for (let i = 0; i < pixels.length; ++i) {
    const p = rgba[i]
    pixels[i] = ((p & 248) << 8) | ((p >> 5) & 0x7c0) | ((p >> 19) & 31)
  }
  return pixels
}

export function differences(test, reference) {
  let count = 0
  for (let i = 0; i < test.length; ++i) if ((test[i] ^ reference[i]) & 0xffdf) count++
  return count
}

export function timeline() {
  const starts = [], audio = [], launch = []
  let launchEnd = 0
  let visible = false, firstSound = 0, pairs = 0
  function add(lit, pcm, getPicture) {
    const frame = audio.length + 1
    if (lit && !visible) starts.push(frame)
    // The fifth nonblack segment runs from the first hangar geometry
    // through the fade out of the launch tunnel. Collapse repeated frames.
    if (starts.length === 5) {
      if (lit) {
        const pixels = getPicture()
        for (let i = 0; i < pixels.length; ++i) pixels[i] &= 0xffdf
        const hash = createHash('sha256').update(pixels).digest('hex')
        if (hash !== launch.at(-1)) launch.push(hash)
      } else if (visible) launchEnd = frame
    }
    visible = lit
    let l = 0, r = 0
    for (let i = 0; i < pcm.length; i += 2) {
      l += pcm[i] ** 2
      r += pcm[i + 1] ** 2
    }
    const n = pcm.length / 2
    if (!firstSound && n && (l + r) / (2 * n) > 100 ** 2) firstSound = frame
    pairs += n
    audio.push({ l, r, n })
  }
  // Aggregate in frame windows rather than comparing sample indices
  // across different output rates. Weight by actual sample count.
  function level(frame, radius = 30) {
    let l = 0, r = 0, n = 0
    for (const row of audio.slice(Math.max(0, frame - 1 - radius), frame + radius)) {
      l += row.l
      r += row.r
      n += row.n
    }
    const db = (energy) => energy && n ? +(10 * Math.log10(energy / n / 32768 ** 2)).toFixed(1) : null
    return [db(l), db(r)]
  }
  const summary = () => ({ frames: audio.length, starts, firstSound, pairs })
  function sequence() {
    return { pictures: launch.length, duration: launchEnd - starts[4] }
  }
  const matches = (other) => launch.filter((h, i) => other.launch[i] === h).length
  return { add, level, summary, sequence, launch, matches }
}

export function compare(test, reference) {
  const probes = Array.from(test, ([frame, image]) => ({ frame, image, best: Infinity }))
  function add(index, pixels) {
    for (const p of probes) {
      const offset = index - p.frame
      if (Math.abs(offset) > 120) continue
      const diff = differences(p.image, pixels)
      if (!offset) p.same = diff
      if (diff < p.best || (diff === p.best && Math.abs(offset) < Math.abs(p.offset))) {
        p.best = diff
        p.offset = offset
      }
    }
  }
  const results = (ripple) => probes.map(({ frame, same, best, offset }) => ({
    scene: checkpoints.get(frame), frame, same, best, offset,
    rippleDb: ripple.level(frame), referenceDb: reference.level(frame),
  }))
  return { add, results }
}
