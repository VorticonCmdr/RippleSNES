// Independent encoder. A negative symbol forces a full replacement.
export function encode(values, lengths, tokens) {
  let bits = ''
  function push(value, n) {
    if (value < 0 || value >= 2 ** n) throw Error('field overflow')
    bits += value.toString(2).padStart(n, '0')
  }
  let previous = 0
  for (const value of values) {
    const diff = value - previous
    if (diff === 1) push(1, 2)
    else if (diff === 2 || diff === 3) push(diff + 2, 3)
    else if (diff >= 4 && diff <= 19) push(diff + 44, 6)
    else push(Math.abs(value), 11)
    previous = Math.abs(value)
  }
  const width = Math.log2(lengths.length)
  push(width - 2, 1)
  for (const n of lengths) push(n - 1, 3)
  const header = bits.length
  const results = []
  for (const [index, distance, long = false] of tokens) {
    let slot = 0,
      k = index
    while (k >= 2 ** lengths[slot]) k -= 2 ** lengths[slot++]
    push(slot, width)
    push(k, lengths[slot])
    const v = Math.abs(values[index])
    if (v >= 256) {
      results.push([bits.length, v + 0x7f02])
      push(+long, 1)
      push(distance, long ? 12 : 8)
      results.push([bits.length, distance])
    } else results.push([bits.length, v])
  }
  const input = bits
    .padEnd(Math.ceil(bits.length / 16) * 16, '0')
    .match(/.{16}/g)
    .map((s) => parseInt(s, 2))
  return { header, input, results, size: values.length, count: tokens.length }
}
export const narrow = [1, 1, 1, 1]
export const wide = [1, 1, 1, 1, 1, 1, 1, 1]
