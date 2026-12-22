import { createServer } from 'node:http'
import { createServer as createSecureServer } from 'node:https'
import { readFile } from 'node:fs/promises'
import { extname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const types = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript'],
  ['.css', 'text/css'],
  ['.woff2', 'font/woff2'],
  ['.wasm', 'application/wasm'],
  ['.txt', 'text/plain'],
  ['.svg', 'image/svg+xml'],
])

// Serve only flat player assets. Isolation enables shared
// buffers without changing the ordinary static hosting requirements.
export async function serve(root, port = 0, isolated = true, lan = null) {
  const host = lan?.host ?? '127.0.0.1'
  const server = lan
    ? createSecureServer({ key: await readFile(lan.key), cert: await readFile(lan.cert) })
    : createServer()
  server.on('request', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    const path = req.url.split('?')[0]
    const file = path === '/' ? 'index.html' : path.slice(1)
    const type = types.get(extname(file))
    if (isolated) {
      res.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
      res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp')
    }
    if (type && /^[a-z0-9][a-z0-9._-]*$/i.test(file)) {
      try {
        const bytes = await readFile(resolve(root, file))
        res.writeHead(200, { 'Content-Type': type })
        res.end(bytes)
        return
      } catch {}
    }
    res.writeHead(404)
    res.end()
  })
  await new Promise((ok, fail) => server.once('error', fail).listen(port, host, ok))
  return { server, url: (lan ? 'https://' : 'http://') + host + ':' + server.address().port + '/' }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { RIPPLE_HOST: host, RIPPLE_KEY: key, RIPPLE_CERT: cert } = process.env
  if (host && (!key || !cert)) throw Error('LAN playback requires RIPPLE_KEY and RIPPLE_CERT')
  const { url } = await serve(
    process.env.RIPPLE_SITE || 'build/site',
    Number(process.env.RIPPLE_PORT || 5197),
    true,
    host ? { host, key, cert } : null,
  )
  console.log('RippleSNES with cross-origin isolation at', url)
}
