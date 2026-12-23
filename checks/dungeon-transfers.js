import assert from 'node:assert/strict'

// Reconstruct commands from bus direction and lengths. A write can
// discard unread results. Do not rely on either core's parser flags.
export function transfers(stream) {
  let pos = 0,
    color = 0,
    reads = 0,
    interrupted = 0
  const ops = {},
    mismatches = {}
  function write() {
    assert.equal(stream[pos++], 1)
    return stream[pos++]
  }
  const input = new Uint8Array(510)
  const output = new Uint8Array(255)
  const nibble = (i) => (input[i >> 1] >> (i & 1 ? 0 : 4)) & 15
  while (pos < stream.length) {
    const op = write()
    ops[op] = (ops[op] || 0) + 1
    if (op === 15) continue
    if (op === 3) {
      color = write() & 15
      continue
    }
    const n = op === 1 ? 32 : op === 9 ? 4 : write()
    const out = op === 13 ? write() : n
    const count = op === 5 ? n * 2 : op === 13 ? Math.ceil(n / 2) : n
    // The final frame can end inside a request. Count the command start.
    if (pos + count * 2 > stream.length) {
      while (pos < stream.length) write()
      break
    }
    for (let i = 0; i < count; i++) input[i] = write()
    if (op === 1) {
      output.fill(0, 0, 32)
      for (let i = 0; i < 64; i++) {
        const pixel = nibble(i)
        for (let p = 0; p < 4; p++)
          if (pixel & (1 << p)) output[(p >> 1) * 16 + (i >> 3) * 2 + (p & 1)] |= 128 >> (i & 7)
      }
    } else if (op === 9) {
      const v = (input[0] + 256 * input[1]) * (input[2] + 256 * input[3])
      for (let i = 0; i < 4; i++) output[i] = v >>> (8 * i)
    } else {
      assert.ok(op === 5 || op === 6 || op === 13)
      const step = n <= out ? 65536 : Math.floor((131072 * n) / (2 * out + 1))
      for (let i = 0; i < out * 2; i++) {
        let v
        if (op === 5) {
          const fg = nibble(2 * n + i)
          v = fg === color ? nibble(i) : fg
        } else if (op === 6) v = nibble(n * 2 - 1 - i)
        else {
          const x = Math.floor((step * i) / 65536)
          v = x < n ? nibble(x) : 0
        }
        if (i & 1) output[i >> 1] |= v
        else output[i >> 1] = v << 4
      }
    }
    for (let i = 0; i < out; i++) {
      if (stream[pos] !== 0) {
        interrupted++
        break
      }
      pos++
      if (stream[pos++] !== output[i]) mismatches[op] = (mismatches[op] || 0) + 1
      reads++
    }
  }
  return { ops, reads, interrupted, mismatches }
}
