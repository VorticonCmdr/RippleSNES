// One producer and one consumer. Cursors count stereo frames, modulo 2^32.
// Only publish after copying both channels. A fresh ring starts each generation.
const capacity = 8192
const mask = capacity - 1
export function audioRing(buffer = new SharedArrayBuffer(8 + capacity * 4)) {
  const cursors = new Int32Array(buffer, 0, 2)
  const pcm = new Int16Array(buffer, 8)
  const available = () => (Atomics.load(cursors, 0) - Atomics.load(cursors, 1)) >>> 0
  return {
    buffer,
    available,
    write(samples) {
      const n = samples.length / 2
      if (!Number.isInteger(n) || n > capacity - available()) return false
      const start = Atomics.load(cursors, 0)
      const offset = (start & mask) * 2
      const first = Math.min(samples.length, pcm.length - offset)
      pcm.set(samples.subarray(0, first), offset)
      if (first < samples.length) pcm.set(samples.subarray(first))
      Atomics.store(cursors, 0, start + n)
      return true
    },
    read(left, right) {
      const n = Math.min(left.length, available())
      const start = Atomics.load(cursors, 1)
      for (let i = 0; i < n; i++) {
        const pos = ((start + i) & mask) * 2
        left[i] = pcm[pos] / 32768
        right[i] = pcm[pos + 1] / 32768
      }
      Atomics.store(cursors, 1, start + n)
      return n
    },
  }
}
