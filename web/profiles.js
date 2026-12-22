import { compileProfile, validateCatalog } from './pointing.js'

const limit = 256 * 1024
export function exportProfile(record) {
  compileProfile(record)
  return JSON.stringify({ version: 1, profiles: [record] }, null, 2) + '\n'
}

export function importProfile(text, digest) {
  if (text.length > limit) throw Error('Profile file exceeds 256 KiB.')
  let catalog
  try {
    catalog = JSON.parse(text)
  } catch {
    throw Error('Choose a pointing profile JSON file.')
  }
  // JSON.parse keeps the last value of a repeated key. Count member
  // separators outside strings before and after the validated round trip.
  const fields = (json) => json.replace(/"(?:[^"\\]|\\.)*"/g, '').split(':').length
  const record = validateCatalog(catalog).get(digest)
  if (fields(text) !== fields(JSON.stringify(catalog))) throw Error('Duplicate JSON field.')
  if (!record) throw Error('This file has no profile for the loaded ROM.')
  return record
}

function same(a, b) {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  const keys = Object.keys(a)
  return (
    keys.length === Object.keys(b).length &&
    keys.every((k) => Object.hasOwn(b, k) && same(a[k], b[k]))
  )
}

// Only one override per headerless payload. Never trust a previous browser
// session to have validated storage. A bad entry remains removable.
export function profileStore(digest, bundled, storage = () => localStorage) {
  const key = 'ripple:profile:v1:' + digest
  let builtin,
    local,
    raw = null,
    warning = ''
  try {
    builtin = validateCatalog(JSON.parse(bundled)).get(digest)
  } catch {
    warning = 'Built-in profiles are unavailable.'
  }
  try {
    raw = storage().getItem(key)
    if (raw !== null) local = importProfile(raw, digest)
  } catch {
    warning =
      raw === null ? 'Browser storage is unavailable.' : 'Invalid local profile ignored.'
  }
  return {
    digest,
    builtin,
    get warning() {
      return warning
    },
    get removable() {
      return raw !== null
    },
    get record() {
      return local ?? builtin
    },
    get source() {
      return local ? 'Local' : builtin ? 'Built-in' : 'None'
    },
    get profile() {
      return this.record ? compileProfile(this.record) : null
    },
    same(record) {
      return same(record, this.record)
    },
    async change(next, apply) {
      const data = next ? exportProfile(next) : null
      if (next && next.sha256 !== digest) throw Error('Wrong ROM for this profile.')
      const previous = raw
      function write(value, expected) {
        try {
          const db = storage()
          if (db.getItem(key) !== expected) return false
          if (value === null) db.removeItem(key)
          else db.setItem(key, value)
          return true
        } catch {
          throw Error('Cannot update profiles in browser storage.')
        }
      }
      if (!write(data, previous))
        throw Error('Profile changed elsewhere. Reopen this ROM first.')
      try {
        const active = next ?? builtin
        await apply(active ? compileProfile(active) : null)
      } catch (error) {
        write(previous, data)
        throw error
      }
      raw = data
      local = next
      warning = ''
    },
  }
}

export function profileControls({ ask, picker, task, message, change }) {
  const $ = (id) => document.getElementById(id)
  let store
  function refresh() {
    const { record, warning } = store
    $('profileSource').textContent = store.source
    $('profileName').textContent = record?.name ?? 'No direct pointing profile'
    $('profileMode').textContent = record
      ? record.mode +
        ' · P1 ' +
        record.button +
        ' · ' +
        record.clickFrames +
        (record.clickFrames === 1 ? ' frame' : ' frames')
      : 'Import a profile for this ROM to add direct pointing.'
    $('profileDigest').textContent = store.digest
    $('profileWarning').textContent = warning
    $('profileWarning').hidden = !warning
    $('exportProfile').disabled = !record
    $('removeProfile').hidden = !store.removable
  }
  picker('importProfile', 'profileFile', async (file) => {
    if (!store) return
    if (file.size > limit) throw Error('Profile file exceeds 256 KiB.')
    const next = importProfile(await file.text(), store.digest)
    if (store.same(next)) return message('This profile is already selected.')
    const [action, label] = store.removable
      ? ['Replace the local profile with', 'Replace']
      : store.builtin
        ? ['Override the built-in profile with', 'Override']
        : ['Import', 'Import']
    const question =
      action +
      ' “' +
      next.name +
      '” (' +
      next.mode +
      ') for this ROM? ' +
      'Direct pointing writes game memory when enabled.'
    if (!(await ask(question, label))) return
    await store.change(next, change)
    refresh()
    message('Profile imported. Direct pointing starts off.')
  })
  $('removeProfile').onclick = () =>
    task(async () => {
      if (!store?.removable) return
      const effect = store.builtin
        ? 'The built-in profile will return.'
        : 'Direct pointing will be unavailable.'
      if (!(await ask('Remove the local profile for this ROM? ' + effect, 'Remove'))) return
      await store.change(null, change)
      refresh()
      message(store.builtin ? 'Built-in profile restored.' : 'Local profile removed.')
    })
  $('exportProfile').onclick = () => {
    if (!store?.record) return
    const link = document.createElement('a')
    link.href = URL.createObjectURL(
      new Blob([exportProfile(store.record)], { type: 'application/json' }),
    )
    link.download = 'pointing-' + store.digest.slice(0, 12) + '.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }
  return {
    open(current) {
      store = current
      $('profileIdentity').open = false
      $('profiles').open = false
      $('profiles').hidden = !store
      if (store) refresh()
    },
  }
}
