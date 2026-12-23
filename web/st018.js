import { setaProbe } from './seta.js'
const parts = [
  ['st018.program.rom', 131072, '388e3721b94cd074d6ba0eca8616523d2118a6c3'],
  ['st018.data.rom', 32768, 'b19c0f8f207d62fdabf4bf71442826063bccc626'],
]

export const {
  validate: st018Firmware,
  open: openSt018,
  movie: checkSt018Movie,
} = setaProbe('ST018', 18, parts)
