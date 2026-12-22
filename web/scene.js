// An original low-resolution title screen. All coordinates are in canvas pixels.
export function landscape(canvas) {
  const c = canvas.getContext('2d')
  let seed = 937
  const rand = (n) => Math.floor(((seed = (seed * 16807) % 2147483647) / 2147483647) * n)
  function box(x, y, w, h, color) {
    c.fillStyle = color
    c.fillRect(Math.floor(x), Math.floor(y), w, h)
  }
  function gradient(y, end, colors) {
    const g = c.createLinearGradient(0, y, 0, end)
    colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v))
    box(0, y, 320, end - y, g)
  }
  gradient(0, 168, ['#0d1536', '#182657', '#384079', '#bf7799', '#ffc099'])
  for (let i = 0; i < 130; i++) {
    const x = rand(320),
      y = rand(108)
    box(x, y, 1, 1, '#93b7ea')
    if (i % 12 === 0) {
      box(x - 1, y, 3, 1, '#b1cefc')
      box(x, y - 1, 1, 3, '#e1f1ff')
    }
  }
  for (let y = -22; y <= 22; y++) {
    const r = Math.round(Math.sqrt(22 * 22 - y * y))
    box(257 - r, 111 + y, 2 * r, 1, y < 0 ? '#ffe5b6' : '#ffce99')
  }
  for (let i = 0; i < 36; i++) {
    const x = rand(340) - 20,
      y = 86 + rand(46)
    for (let j = 0; j < 4; j++) box(x + rand(14), y + rand(3), rand(24) + 4, 1, '#f9b9ba55')
  }
  function pine(x, y, height, color) {
    for (let i = 0; i < height; i++) {
      const radius = Math.floor(i * 0.095 + (i % Math.ceil(height / 4)) * 0.45)
      box(x - radius, y - height + i, radius * 2 + 1, 1, color)
    }
  }
  for (let layer = 0; layer < 3; layer++) {
    const color = ['#66528a', '#373865', '#192948'][layer]
    for (let x = 0; x < 320; x++) {
      const y = Math.min(
        167,
        142 +
          10 * layer +
          Math.sin(x * 0.067 + layer) * 6 +
          Math.cos(x * 0.17) * 2 -
          Math.pow(Math.abs(x - 160) / 160, 2) * 45 +
          rand(3),
      )
      box(x, y, 1, 168 - Math.floor(y), color)
      if (layer === 2 && rand(3) === 0) pine(x, y, rand(12) + 4, color)
    }
  }
  gradient(168, 240, ['#ef9b93', '#6265a2', '#264576', '#112441'])
  for (let y = 168; y < 240; y++) {
    for (let j = 0; j < 15; j++)
      box(rand(320), y, 2 + rand(18), 1, rand(2) ? '#152d583d' : '#e5e3ff24')
    const width = 10 + Math.floor((y - 168) * 0.48)
    if (rand(4)) box(257 + rand(width) - width, y, 2 + rand(width), 1, '#ffc794a0')
  }
  for (const side of [0, 1]) {
    for (let x = 0; x < 85; x++) {
      const sx = side ? 319 - x : x,
        y = 174 + Math.floor(x * 0.24) + rand(3)
      if (rand(3) === 0) pine(sx, y, Math.floor((85 - x) * (0.3 + rand(75) / 100)) + 3, '#0c1932')
      box(sx, y - 3, 1, 9 + Math.floor((85 - x) * 0.4) + rand(2), '#0c1932')
      if (x < 52) box(sx, 209 + Math.floor(x * 0.58) + rand(5), 1, 40, '#0a142a')
    }
  }
  const glyphs = {
    R: [30, 17, 17, 30, 20, 18, 17],
    I: [31, 4, 4, 4, 4, 4, 31],
    P: [30, 17, 17, 30, 16, 16, 16],
    L: [16, 16, 16, 16, 16, 16, 31],
    E: [31, 16, 16, 30, 16, 16, 31],
    S: [15, 16, 16, 14, 1, 1, 30],
    N: [17, 25, 25, 21, 19, 19, 17],
  }
  function title(dx, dy, shade) {
    Array.from('RIPPLESNES').forEach((ch, i) =>
      glyphs[ch].forEach((bits, j) => {
        for (let k = 0; k < 5; k++)
          if (bits & (16 >> k))
            box(
              41 + i * 24 + k * 4 + (i >= 6 ? 2 : 0) + dx,
              54 + j * 4 + dy,
              4,
              4,
              shade || (i < 6 ? (j < 4 ? '#ffffff' : '#dae5ff') : j < 4 ? '#a1fff1' : '#62eada'),
            )
      }),
    )
  }
  for (let d = -2; d <= 6; d++) for (let x = -2; x <= 2; x++) title(x, d, '#101735')
  title(0, 4, '#225784')
  title(0, 0)
}
