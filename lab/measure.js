// Runs on a blank page. No web server or file URLs for private inputs.
export async function measure({
  images, rom, frames, warmup, span, round, mapper, pal, profile, splitCompile,
}) {
  const decode = (s) => Uint8Array.from(atob(s), (x) => x.charCodeAt(0))
  const cart = decode(rom)
  const players = []
  const now = () => performance.now()
  for (const [name, b64] of images) {
    const bytes = decode(b64)
    const begin = now()
    const imports = { lab: { now } }
    let compiled = begin, c
    if (splitCompile) {
      const module = await WebAssembly.compile(bytes)
      compiled = now()
      c = (await WebAssembly.instantiate(module, imports)).exports
    } else c = (await WebAssembly.instantiate(bytes, imports)).instance.exports
    const ready = now()
    new Uint8Array(c.memory.buffer, c.rom_buffer(), cart.length).set(cart)
    if (c.load_rom(cart.length) !== mapper || !!c.is_pal() !== pal)
      throw Error('Mapper or region mismatch')
    const loaded = now()
    const memory = c.memory.buffer
    const ram = new Uint8Array(memory, c.wram(), 131072)
    const scratch = c.frame_width && new Uint32Array(512 * 480)
    const pcm = new Uint32Array(memory, c.audio_buffer(), 960)
    players.push({
      name,
      c,
      ram,
      scratch,
      pcm,
      stats: {
        name,
        ...(splitCompile && { compile: compiled - begin }),
        instantiate: ready - compiled,
        load: loaded - ready,
        memory: memory.byteLength,
        times: [],
      },
    })
  }
  const order = [...players]
  let startCounters
  const counters = (c) => [c.elapsed(0), c.elapsed(1), c.elapsed(2)]
  for (let i = 0; i < round % order.length; i++) order.push(order.shift())
  for (let start = 0; start + span <= frames.length; start += span) {
    for (const p of order) {
      const c = p.c
      if (profile && start === warmup) startCounters = counters(c)
      let count = 0
      const t = now()
      for (let j = start; j < start + span; j++) count = c.run_frame(frames[j][0], frames[j][1])
      const ms = now() - t
      if (start >= warmup) p.stats.times.push(ms / span)
      p.count = count
      p.pixels = window.normalizedPixels(c, p.scratch)
    }
    const a = players.find((p) => p.name === 'stock') ?? players[0]
    for (const b of players) {
      if (b === a) continue
      if (!a.count || b.count !== a.count) throw Error('PCM count mismatch')
      for (const field of ['ram', 'pixels', 'pcm']) {
        const n = field === 'pcm' ? a.count : a[field].length
        for (let i = 0; i < n; i++)
          if (a[field][i] !== b[field][i])
            throw Error(b.name + ' ' + field + ' mismatch at block ending ' + (start + span))
      }
    }
    order.push(order.shift())
  }
  if (splitCompile)
    for (const p of players) p.stats.endMemory = p.c.memory.buffer.byteLength
  if (profile) {
    const p = players[0]
    const n = p.stats.times.length
    const [ppu, apu, frame] = counters(p.c).map((v, i) => (v - startCounters[i]) / (n * span))
    const total = p.stats.times.reduce((a, b) => a + b) / n
    p.stats.breakdown = { ppu, apu, cpuBusClockDma: frame - ppu - apu, output: total - frame }
  }
  return players.map((p) => p.stats)
}
