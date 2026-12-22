// Startup is reversible until the visible canvas is handed to the worker.
export function client(onFrame, onFailure) {
  const thread = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })
  const pending = new Map()
  let serial = 0
  function send(type, args = {}, transfer = []) {
    thread.postMessage({ type, ...args }, transfer)
  }
  function stop(err) {
    thread.terminate()
    for (const { reject } of pending.values()) reject(err)
    pending.clear()
  }
  thread.onerror = (event) => {
    event.preventDefault()
    const err = Error(event.message || 'Console worker unavailable.')
    stop(err)
    onFailure(err)
  }
  thread.onmessage = ({ data }) => {
    if (data.id) {
      const request = pending.get(data.id)
      pending.delete(data.id)
      if (data.error) request.reject(Error(data.error))
      else request.resolve(data.result)
    } else if (data.error) onFailure(Error(data.error))
    else onFrame(data)
  }
  return {
    send,
    stop,
    call(type, args = {}, transfer = []) {
      return new Promise((resolve, reject) => {
        const id = ++serial
        pending.set(id, { resolve, reject })
        send(type, { ...args, id }, transfer)
      })
    },
  }
}
