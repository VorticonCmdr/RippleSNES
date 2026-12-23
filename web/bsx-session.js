// Probe-only offline session, usable on the main thread or in a module worker.
import { prepareBSX, mountBSX, exportBSX } from './bsx.js'
import { playback, replay } from './playback.js'

export async function selection(files, prepare = prepareBSX) {
  if (!files?.bios || (files.slot === 'pack' && !files.pack))
    throw Error('BS-X selection cancelled.')
  async function read(file) {
    if (!file) return
    if (![1048576, 1049088].includes(file.size)) throw Error('Unexpected BS-X file size.')
    return new Uint8Array(await file.arrayBuffer())
  }
  return prepare({ ...files, bios: await read(files.bios), pack: await read(files.pack) })
}

export function storage(name = 'ripple-bsx-probe') {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1)
    req.onupgradeneeded = () => req.result.createObjectStore('media')
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      const db = req.result
      function transaction(mode, work) {
        return new Promise((done, fail) => {
          const tx = db.transaction('media', mode)
          tx.onabort = () => fail(tx.error || Error('BS-X storage aborted.'))
          const store = tx.objectStore('media')
          let result
          try {
            result = work(store)
          } catch (error) {
            tx.abort()
            fail(error)
            return
          }
          tx.oncomplete = () => done(result?.())
        })
      }
      resolve({
        load(media) {
          return transaction('readonly', (store) => {
            const town = store.get('town/' + media.baseId)
            const pack = media.flash.length ? store.get('pack/' + media.packId) : null
            return () => ({ town: town.result, pack: pack?.result })
          })
        },
        save({ town, pack }) {
          return transaction('readwrite', (store) => {
            store.put(town, 'town/' + town.id)
            if (pack) store.put(pack, 'pack/' + pack.id)
          })
        },
        close() {
          db.close()
        },
      })
    }
  })
}

// Construct a replacement session off to the side. Only confirmed state at
// a frame boundary may reach the database. Playback never writes saves.
export async function openBSX(module, media, store, movie) {
  const saved = await store.load(media)
  const c = new WebAssembly.Instance(module).exports
  const sha256 = await mountBSX(c, media, saved)
  const identity = { mapper: 19, pal: false, sha256 }
  const timeline = playback(c)
  const initial = movie === undefined ? null : exportBSX(c, media)
  const masks = initial ? replay(movie, identity) : null
  if (masks) timeline.action('movie', masks)
  function snapshot() {
    if (masks) throw Error('Replay cannot overwrite BS-X saves.')
    return exportBSX(c, media)
  }
  return {
    identity,
    run: (p1 = 0, p2 = 0) => timeline.run(p1, p2),
    action(type, value) {
      if (!['save', 'restore', 'rewind', 'ahead', 'restart', 'step', 'speed'].includes(type))
        throw Error('Unsupported BS-X action.')
      if (masks && type === 'restart') {
        new Uint8Array(c.memory.buffer, c.battery_buffer(), 32768).set(initial.town.bytes)
        if (initial.pack) {
          new Uint8Array(c.memory.buffer, c.bsx_flash(), 1048576).set(initial.pack.bytes)
          new Uint8Array(c.memory.buffer, c.bsx_info(), 68).set(initial.pack.info)
        }
      }
      return timeline.action(type, value)
    },
    exportSave: snapshot,
    save: () => store.save(snapshot()),
  }
}
