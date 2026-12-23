import { setaProbe } from './seta.js'
const parts = [
  ['st011.program.rom', 49152, '375eca92592621e83881f3a9d7fd5ea3e5b306dc'],
  ['st011.data.rom', 4096, '798ab84110ca93a6e73a540f4146d21f8d9e1442'],
]

export const {
  validate: st011Firmware,
  open: openSt011,
  movie: checkSt011Movie,
} = setaProbe('ST011', 17, parts)
