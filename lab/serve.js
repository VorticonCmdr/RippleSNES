import { createServer } from 'node:http'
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

// Serve only flat player assets on loopback. Isolation enables shared
// buffers without changing the ordinary static hosting requirements.
export async function serve(root, port = 0, isolated = true) {
  const server = createServer(async (req, res) => {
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
  await new Promise((ok, fail) => server.once('error', fail).listen(port, '127.0.0.1', ok))
  return { server, url: 'http://127.0.0.1:' + server.address().port + '/' }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { url } = await serve('build/site', Number(process.env.RIPPLE_PORT || 5197))
  console.log('RippleSNES with cross-origin isolation at', url)
}
