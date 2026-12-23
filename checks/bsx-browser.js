import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { launch } from '../lab/engine.js'
import { scene } from './bsx-scene.js'
import { root } from './bsx-rom.js'
import { files } from './gsu-session.js'

const { rom, pack } = scene()
const expected = createHash('sha1').update(rom).digest('hex')
const wasm = files.map((f) => readFileSync(root + '/' + f).toString('base64'))
const worker = `
import {openBSX,storage} from './bsx-session.js'
self.onmessage=async({data:{module,media,name}})=>{
 try{
  const db=await storage(name)
  const p=await openBSX(module,media,db)
  const before=p.exportSave()
  p.run(0,0)
  const snapshot=p.action('save')
  db.close()
  self.postMessage([before.town.bytes[0],before.pack.bytes[0xf1234],snapshot.bytes.length])
 }catch(e){self.postMessage(String(e))}
}`
for (const engine of ['chrome', 'firefox', 'webkit']) {
  const browser = await launch(engine, root)
  try {
    const page = await browser.newPage()
    await page.route('**/*', (route) => {
      const path = new URL(route.request().url()).pathname
      if (path === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' })
      if (!/^\/[a-z0-9-]+\.js$/.test(path)) return route.abort()
      return route.fulfill({
        contentType: 'text/javascript',
        body: path === '/test.js' ? worker : readFileSync('web' + path),
      })
    })
    await page.goto('http://127.0.0.1/')
    const result = await page.evaluate(
      async ({ wasm, raw, expected }) => {
        const { openBSX, selection, storage } = await import('/bsx-session.js')
        const { bsxLoader } = await import('/bsx.js')
        const check = (v, m) => {
          if (!v) throw Error(m)
        }
        async function rejects(work) {
          try {
            await work()
          } catch {
            return
          }
          throw Error('Expected failure')
        }
        const bytes = (s) => Uint8Array.from(atob(s), (x) => x.charCodeAt(0))
        const [base, pack] = raw.map(bytes)
        const bios = new File([base], 'local.bin')
        const prepare = bsxLoader(expected)
        const files = { bios, pack: new File([pack], 'test.bs'), slot: 'pack' }
        const media = await selection(files, prepare)
        const modules = await Promise.all(wasm.map((s) => WebAssembly.compile(bytes(s))))
        const name = 'bsx' + Date.now(),
          db = await storage(name)
        const p = await openBSX(modules[0], media, db)
        p.run()
        const first = p.action('save')
        p.action('ahead', true)
        p.run(1)
        p.action('rewind')
        const b = await openBSX(modules[1], media, db)
        b.action('restore', first)
        const x = p.run(1),
          y = b.run(1)
        check(x.length === y.length && x.every((v, i) => y[i] === v), 'PCM')
        const snapshot = p.action('save')
        const other = b.action('save')
        check(
          snapshot.bytes.every((v, i) => v === other.bytes[i]),
          'state',
        )
        const movie = JSON.stringify([{ ...p.identity, inputs: '000 000\n001 000' }])
        const playing = await openBSX(modules[1], media, db, movie)
        playing.run()
        playing.action('restart')
        playing.run()
        await rejects(() => playing.save())
        await rejects(() => selection(null, prepare))
        await rejects(() => selection({ ...files, pack: null }, prepare))
        await rejects(() => selection(files))
        const failing = await openBSX(modules[1], media, {
          load: db.load,
          save: async () => {
            throw new DOMException('Full', 'QuotaExceededError')
          },
        })
        failing.run()
        await rejects(() => failing.save())
        check(!(await db.load(media)).town, 'unexpected save')
        await p.save()
        await rejects(() => openBSX(modules[0], media, db, movie))
        pack[9999] ^= 1
        const alternate = await selection({ ...files, pack: new File([pack], 'other.bs') }, prepare)
        check(!(await db.load(alternate)).pack, 'cross-pack write')
        const standalone = p.exportSave()
        standalone.pack.bytes.fill(0)
        check(p.exportSave().pack.bytes[0xf1234] === 54, 'export alias')
        const w = new Worker('/test.js', { type: 'module' })
        const message = await new Promise((resolve, reject) => {
          const timeout = setTimeout(() => reject(Error('worker timeout')), 15000)
          w.onmessage = (e) => {
            clearTimeout(timeout)
            resolve(e.data)
          }
          w.onerror = (e) => reject(Error(e.message))
          w.postMessage({ module: modules[1], media, name }, [
            media.base.buffer,
            media.flash.buffer,
          ])
        })
        w.terminate()
        db.close()
        check(media.base.byteLength === 0 && media.flash.byteLength === 0, 'media transfer')
        check(
          JSON.stringify(message) === JSON.stringify([90, 54, first.bytes.length]),
          'worker ' + message,
        )
        return message
      },
      { wasm, raw: [rom, pack].map((b) => b.toString('base64')), expected },
    )
    console.log(engine, browser.version(), result)
  } finally {
    await browser.close()
  }
}
