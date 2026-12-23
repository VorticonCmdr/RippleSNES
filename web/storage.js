// Browser storage belongs to this origin. Never store ROMs or filenames.
export async function digest(bytes) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return Array.from(hash, (x) => x.toString(16).padStart(2, '0')).join('')
}

// Keep the clock and SRAM in one atomic localStorage write. The exported
// .srm stays a plain SRAM image. Sharp uses 13 fields and Epson retains 16.
export function saveBattery(key, data, clock) {
  if (clock) {
    const count = clock.digits.length
    if (count !== 13 && count !== 16) throw Error('Invalid clock format.')
    const bytes = new Uint8Array(data.length + count + 8)
    bytes.set(data)
    bytes.set(clock.digits, data.length)
    new DataView(bytes.buffer).setFloat64(data.length + count, clock.at, true)
    data = bytes
  }
  let binary = ''
  for (let i = 0; i < data.length; i += 8192)
    binary += String.fromCharCode(...data.subarray(i, i + 8192))
  localStorage.setItem('ripple:srm:' + key, btoa(binary))
}

export function readBattery(key, size, clock) {
  const value = localStorage.getItem('ripple:srm:' + key)
  if (value === null) return
  const bytes = Uint8Array.from(atob(value), (c) => c.charCodeAt(0))
  const count = clock?.sharp ? 13 : 16
  if (clock && bytes.length === size + count + 8) {
    const at = new DataView(bytes.buffer).getFloat64(size + count, true)
    const digits = bytes.slice(size, size + count)
    if (!Number.isSafeInteger(at) || at < 0 || digits.some((v, i) => v > (clock.sharp ? (i === 12 ? 6 : 12) : 15)))
      throw Error('Invalid saved clock.')
    Object.assign(clock, { at, digits })
    return bytes.slice(0, size)
  }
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

// Host time enters the timeline only when opening a cartridge.
export function batteryClock(saved, now = Date.now()) {
  if (saved?.digits) return {
    digits: saved.digits,
    elapsed: Math.max(0, Math.min(0xffffffff, Math.floor((now - saved.at) / 1000))),
  }
  const d = new Date(now)
  const pair = (v) => [v % 10, Math.floor(v / 10)]
  if (saved?.sharp) return { elapsed: 0, digits: Uint8Array.from([
    ...pair(d.getSeconds()), ...pair(d.getMinutes()), ...pair(d.getHours()),
    ...pair(d.getDate()), d.getMonth() + 1, ...pair(d.getFullYear() % 100),
    Math.floor(d.getFullYear() / 100) - 10, d.getDay(),
  ]) }
  return { elapsed: 0, digits: Uint8Array.from([
    ...pair(d.getSeconds()), ...pair(d.getMinutes()), ...pair(d.getHours()),
    ...pair(d.getDate()), ...pair(d.getMonth() + 1), ...pair(d.getFullYear() % 100),
    d.getDay(), 2, 0, 4,
  ]) }
}
