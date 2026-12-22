// Connect only to an explicitly forwarded, blank Android test WebView.
// Evaluate the same page functions as the desktop harness, entirely in memory.
import { once } from 'node:events'

export async function webview(port) {
  const local = '127.0.0.1:' + Number(port)
  const pages = await (await fetch('http://' + local + '/json/list')).json()
  const target = pages.find(
    (p) => p.title === 'RippleSNES lab' && p.url === 'file:///android_asset/index.html#run',
  )
  if (!target) throw Error('Expected the blank RippleSNES test activity')
  const socket = new WebSocket('ws://' + local + '/devtools/page/' + target.id)
  await once(socket, 'open')
  const pending = new Map()
  let id = 0
  socket.onmessage = ({ data }) => {
    const { id, error, result } = JSON.parse(data)
    if (!pending.has(id)) return
    const { resolve, reject } = pending.get(id)
    pending.delete(id)
    if (error) reject(Error(error.message))
    else resolve(result)
  }
  socket.onclose = () => {
    for (const { reject } of pending.values()) reject(Error('WebView closed'))
  }
  const send = (method, params) =>
    new Promise((resolve, reject) => {
      pending.set(++id, { resolve, reject })
      socket.send(JSON.stringify({ id, method, params }))
    })
  async function evaluate(expression) {
    const { result, exceptionDetails } = await send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    })
    if (exceptionDetails)
      throw Error(exceptionDetails.exception?.description || exceptionDetails.text)
    return result.value
  }
  const agent = await evaluate('navigator.userAgent')
  return {
    version: () => agent,
    close: () => socket.close(),
    newPage: () => ({
      context: () => ({ newCDPSession: () => ({ send }) }),
      addScriptTag: ({ content }) => evaluate(content),
      evaluate: (fn, arg) => evaluate('(' + fn + ')(' + JSON.stringify(arg) + ')'),
      close: () => evaluate('delete window.run'),
    }),
  }
}
