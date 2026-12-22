import { chromium, firefox, webkit } from 'playwright'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

export function launch(engine, root) {
  if (engine === 'chrome') return chromium.launch({ channel: 'chrome' })
  if (engine === 'webkit') return webkit.launch()
  if (engine !== 'firefox') throw Error('Unknown browser ' + engine)
  const dirs = {
    MOZ_APP_DATA: resolve(root, 'mozilla'),
    MOZ_LOCAL_APP_DATA: resolve(root, 'mozilla-local'),
  }
  for (const path of Object.values(dirs)) mkdirSync(path, { recursive: true })
  return firefox.launch({ env: { ...process.env, ...dirs } })
}
