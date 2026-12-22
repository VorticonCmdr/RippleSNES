import { image } from './sa1-rom.js'

// G47 generated ROMs. The private CPU stores a report in I-RAM and
// signals the host, which copies it to the reference adapter's WRAM window.
function report(pal, name, emit) {
  const rom = image(pal, 10, 5)
  const code = [0x78], expected = [], reference = []
  const put = (reg, byte) => code.push(0xa9, byte & 255, 0x8d, reg & 255, reg >> 8)
  const word = (reg, value) => {
    put(reg, value)
    put(reg + 1, value >> 8)
  }
  function read(reg, n, value, other = value) {
    for (let i = 0; i < n; ++i) {
      code.push(0xad, (reg + i) & 255, reg >> 8, 0x8d, expected.length, 0x32)
      expected.push(Number((BigInt(value) >> BigInt(8 * i)) & 255n))
      reference.push(Number((BigInt(other) >> BigInt(8 * i)) & 255n))
    }
  }
  put(0x222a, 255)
  emit({ rom, code, put, word, read })
  if (!expected.length || expected.length > 32) throw Error('Invalid port report')
  put(0x2209, 1)
  code.push(0xcb, 0x80,0xfd)
  const host = [0x78, 0xa9,0x90,0x8d,4,0x22, 0x9c,3,0x22, 0x9c,0,0x22,
    0xad,0,0x23, 0xc9,1, 0xd0,0xf9]
  expected.forEach((_, i) => host.push(0xad,i,0x32, 0x85,16+i))
  host.push(0x80,0xfe)
  rom.set(host)
  rom.set(code, 0x1000)
  return { name, rom, expected, reference }
}

export function mathPrograms(pal) {
  const programs = [
    report(pal, 'signed multiply, divide and accumulate', ({ code, put, word, read }) => {
      function compute(a, b) {
        word(0x2251, a)
        word(0x2253, b)
        code.push(0xea, 0xea)
      }
      put(0x2250, 0)
      compute(-32768, 32767)
      read(0x2306, 5, -32768 * 32767)
      put(0x2250, 1)
      compute(0x53fe, 0x37)
      read(0x2306, 4, 0x00340186)
      compute(-32768, 0x8000)
      read(0x2306, 4, 0xffff)
      put(0x2250, 2)
      for (let i = 0; i < 5; ++i) compute(-32768, -32768)
      read(0x2306, 6, 5 * 2 ** 30)
      compute(1, -3)
      read(0x2306, 6, 5 * 2 ** 30 - 3)
    }),
    report(pal, 'negative remainders and zero divisors', ({ code, put, word, read }) => {
      put(0x2250, 1)
      // Hardware captures vs the pinned reference's floor-division and zero policy.
      for (const [a, b, observed, snes9x] of [
        [0x8000,0x492a,0x36d6ffff,0x1254fffe],
        [0x8000,0x0101,0x0081ff81,0x0080ff80],
        [0x87f8,0xfffb,0x78080000,0x87f3ffff],
        [0x87f8,0,0x78080001,0],
        [0x8000,0,0x80000001,0],
      ]) {
        word(0x2251, a)
        word(0x2253, b)
        code.push(0xea,0xea)
        read(0x2306, 4, observed, snes9x)
      }
    }),
    report(pal, 'signed accumulation overflow', ({ code, put, word, read }) => {
      put(0x2250, 3)
      word(0x2251, 0x8000)
      // Two products per iteration, X wraps from zero for 256 iterations.
      code.push(0xa2,0)
      const loop = code.length
      word(0x2253, 0x8000)
      word(0x2253, 0x8000)
      code.push(0xca,0xd0, (loop - code.length - 3) & 255,0xea)
      read(0x2306, 5, 2 ** 39)
      read(0x230b, 1, 0x80, 0)
    }),
  ]
  for (const automatic of [false, true]) {
    programs.push(report(pal, automatic ? 'automatic bitstream' : 'fixed bitstream',
      ({ rom, code, put, word, read }) => {
        const input = Array.from({ length: 64 }, (_, i) => (0xe3 + i * 29) & 255)
        rom.set(input, 0xfffd)
        const bits = input.reduceRight((n, byte) => n * 256n + BigInt(byte), 0n)
        for (let n = 1; n <= 16; ++n) {
          put(0x2258, automatic ? 0x80 | (n & 15) : 0)
          word(0x2259, 0xfffd)
          put(0x225b, 0xc0)
          if (automatic) code.push(0xad,0x0d,0x23) // high port alone triggers the seek
          else put(0x2258, n)
          read(0x230c, 2, bits >> BigInt(n))
        }
      }))
  }
  return programs
}

export function activeMath(pal) {
  const rom = image(pal)
  // Host WAI keeps its ROM fetches from synchronizing with both trigger writes.
  rom.set([0x78, 0xa9,0x90,0x8d,4,0x22, 0x9c,3,0x22, 0x9c,0,0x22, 0xcb,0x80,0xfd])
  // Repeatedly add 256 and advance the bitstream by three bits.
  rom.set([0xa9,2,0x8d,0x50,0x22, 0xa9,1,0x8d,0x51,0x22, 0xa9,0xc0,0x8d,0x5b,0x22,
    0xa9,1,0x8d,0x54,0x22, 0xa9,3,0x8d,0x58,0x22, 0x80,0xf4], 0x1000)
  return rom
}
