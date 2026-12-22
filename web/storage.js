// Browser storage belongs to this origin. Never store ROMs or filenames.
export async function digest(bytes) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return Array.from(hash, (x) => x.toString(16).padStart(2, '0')).join('')
}

export function saveBattery(key, data) {
  let binary = ''
  for (let i = 0; i < data.length; i += 8192)
    binary += String.fromCharCode(...data.subarray(i, i + 8192))
  localStorage.setItem('ripple:srm:' + key, btoa(binary))
}

export function readBattery(key, size) {
  const value = localStorage.getItem('ripple:srm:' + key)
  if (value === null) return
  const bytes = Uint8Array.from(atob(value), (c) => c.charCodeAt(0))
  if (bytes.length !== size) throw Error('Saved battery size mismatch.')
  return bytes
}

// Wait for transaction completion so a quota failure never looks like a save.
async function slot(key, value) {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('RippleSNES', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('states')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
  })
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('states', value ? 'readwrite' : 'readonly')
      const store = tx.objectStore('states')
      const req = value ? store.put(value, key) : store.get(key)
      tx.oncomplete = () => resolve(req.result)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

export async function saveSlot(key, state) {
  await slot(key, { version: 1, key, ...state, checksum: await digest(state.bytes) })
}

export async function readSlot(key) {
  const state = await slot(key)
  if (!state) throw Error('No saved state for this cartridge.')
  if (
    state.version !== 1 ||
    state.key !== key ||
    !(state.bytes instanceof Uint8Array) ||
    state.checksum !== (await digest(state.bytes))
  )
    throw Error('Damaged or incompatible state.')
  return state
}
