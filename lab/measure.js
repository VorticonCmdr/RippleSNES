// Runs on a blank page. No web server or file URLs for private inputs.
export async function measure({
  images,
  rom,
  frames,
  warmup,
  span,
  round,
  mapper,
  pal,
  profile,
  splitCompile,
  original,
  overall,
  comparePlayback,
  frameTimes,
  resets,
}) {
  const decode = (s) => Uint8Array.from(atob(s), (x) => x.charCodeAt(0))
  const cart = decode(rom)
  const players = []
  const now = () => performance.now()
  for (const [name, b64] of images) {
    const bytes = decode(b64)
    const begin = now()
    const imports = { lab: { now } }
    let compiled = begin,
      c
    if (splitCompile) {
      const module = await WebAssembly.compile(bytes)
      compiled = now()
      c = (await WebAssembly.instantiate(module, imports)).exports
    } else c = (await WebAssembly.instantiate(bytes, imports)).instance.exports
    const ready = now()
    const legacy = original && name === 'stock'
    const io = legacy ? c.transfer.value : c.rom_buffer()
    new Uint8Array(c.memory.buffer, io, cart.length).set(cart)
    if (legacy) {
      if (c.init(io, cart.length) !== 0) throw Error('Original LakeSnes init failed')
    } else if (c.load_rom(cart.length) !== mapper || !!c.is_pal() !== pal) {
      throw Error('Mapper or region mismatch')
    }
    const loaded = now()
    const memory = c.memory.buffer
    const scratch = c.frame_width && new Uint32Array(512 * 480)
    let run = c.run_frame
    if (legacy) {
      run = (p1, p2) => {
        c.set_pad(1, p1)
        c.set_pad(2, p2)
        c.run_frame()
        return c.audio_pull(io, 800)
      }
    } else if (comparePlayback || (overall && name === 'rewind')) {
      const timeline = window.playback(c)
      let frame = 0
      run = (p1, p2) => {
        if (resets?.includes(++frame)) timeline.action('restart')
        const samples = timeline.run(p1, p2)
        timeline.changed()
        return samples.length / 2
      }
    }
    players.push({
      name,
      run,
      c,
      legacy,
      scratch,
      io,
      stats: {
        name,
        ...(splitCompile && { compile: compiled - begin }),
        instantiate: ready - compiled,
        load: loaded - ready,
        memory: memory.byteLength,
        times: [],
        ...(frameTimes && { frames: [] }),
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
      const run = p.run
      let count = 0
      const t = now()
      if (frameTimes && start >= warmup) {
        let previous = t
        for (let j = start; j < start + span; j++) {
          count = run(frames[j][0],frames[j][1])
          const finish = now()
          p.stats.frames.push(finish - previous)
          previous = finish
        }
      } else for (let j = start; j < start + span; j++) count = run(frames[j][0], frames[j][1])
      const ms = now() - t
      if (start >= warmup) p.stats.times.push(ms / span)
      p.count = count
      // A first rewind snapshot can grow linear memory and detach earlier views.
      const memory = c.memory.buffer
      if (p.ram?.buffer !== memory) {
        p.ram = new Uint8Array(memory, p.legacy ? c.wram_ptr() : c.wram(), 131072)
        p.pcm = new Uint32Array(memory, p.legacy ? p.io : c.audio_buffer(), p.legacy ? 800 : 960)
        if (p.legacy) p.pixels = new Uint32Array(memory, c.framebuffer_ptr(), 512 * 480)
      }
      if (!p.legacy) p.pixels = window.normalizedPixels(c, p.scratch)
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
  if (comparePlayback) {
    // Serialization clears a derived event cache. Verify only after timing.
    let reference
    for (const { c, name } of players) {
      const n = c.save_state()
      const state = new Uint8Array(c.memory.buffer, c.rom_buffer(), n)
      if (!n || (reference && (reference.length !== n || state.some((v, i) => v !== reference[i]))))
        throw Error(name + ' final state mismatch')
      reference ??= state
    }
  }
  if (splitCompile) for (const p of players) p.stats.endMemory = p.c.memory.buffer.byteLength
  if (profile) {
    const p = players[0]
    const n = p.stats.times.length
    const [ppu, apu, frame] = counters(p.c).map((v, i) => (v - startCounters[i]) / (n * span))
    const total = p.stats.times.reduce((a, b) => a + b) / n
    p.stats.breakdown = { ppu, apu, cpuBusClockDma: frame - ppu - apu, output: total - frame }
  }
  return players.map((p) => p.stats)
}
