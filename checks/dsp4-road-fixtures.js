// Q16 world coordinates, screen bounds, row address and Q15 distance.
export function road(op = 1, height = 20, y = 24, x = 16, pointer = 0x2000, top = 0) {
  const start = [0, y, height, top, 10, 5, 0, x, 128, pointer, 2]
  const extra = op === 13 ? [0] : [0, 0]
  const body =
    op === 7 || op === 16 ? [16384, 14, -4, 20, -8, 1] : [0, -4, 0, 2, 16384, 0, ...extra, 0, 0, 1]
  return [op, ...(op >= 15 ? [0] : []), ...start, ...body]
}
export const end = [[0x8000], 0]
