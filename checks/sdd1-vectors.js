export function randomStream(seed, n) {
  const b = Buffer.alloc(n)
  let x = seed
  for (let i=0; i<n; ++i) {
    x ^= x << 13
    x ^= x >>> 17
    x ^= x << 5
    b[i] = x
  }
  return b
}

export function* vectors() {
  for (let mode=0; mode<16; ++mode) {
    const n = mode % 4 === 3 ? 65536 : 4097
    const input = randomStream(0x61d000 + mode, n * 8 + 16)
    input[0] = mode << 4 | (input[0] & 15)
    yield [input,n]
    for (const byte of [0,255,0x55]) {
      const row = Buffer.alloc(32768,byte)
      row[0] = mode << 4 | (byte & 15)
      yield [row,2049]
    }
  }
}

// Produced by the pinned G28 ares checkout through sdd1-ares.cpp.
export const digest = '938ec939b44e869f7490620f017e046b294c9e819b949fce8ab62c8ccf190f8c'
