// Cumulative comparison. Unsupported features fall back independently.
export const schedules = [
  'main',
  'worker',
  'offscreen',
  'shared',
  'adaptive',
  'late',
  'late-copy',
  'poll',
]

export function policy(name, env = globalThis) {
  const index = schedules.indexOf(name)
  return {
    worker: index > 0 && typeof env.Worker === 'function',
    offscreen:
      index >= 2 && index <= 5 && !!env.HTMLCanvasElement?.prototype.transferControlToOffscreen,
    shared: index >= 3 && !!env.crossOriginIsolated && typeof env.SharedArrayBuffer === 'function',
    adaptive: index >= 4,
    late: index >= 5,
    poll: name === 'poll',
  }
}

// Target is a low watermark in stereo frames. Fill by whole console frames.
// Adjust against the audio clock so time spent paused cannot cause decay.
export function reservoir(adaptive) {
  let target = adaptive ? 2048 : 4800
  let previous = 0
  let stableSince = 0
  return {
    get target() {
      return target
    },
    observe(consumed, underruns) {
      if (!adaptive) return
      if (underruns > previous) {
        target = Math.min(4800, target + 768)
        stableSince = consumed
        previous = underruns
      } else if (consumed - stableSince >= 48000) {
        target = Math.max(1024, target - 256)
        stableSince = consumed
      }
    },
  }
}
