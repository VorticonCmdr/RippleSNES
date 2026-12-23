import { mkdirSync } from 'node:fs'
import { buildAdapter } from './flight-snes9x.js'

mkdirSync('build/g87', { recursive: true })
buildAdapter('dungeon')
