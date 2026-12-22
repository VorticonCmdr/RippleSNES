import { test } from 'node:test'
import assert from 'node:assert/strict'
import { audioRing } from '../web/ring.js'
import { policy, reservoir } from '../web/scheduling.js'
import { touchState } from '../web/touch.js'

test('the ring preserves stereo order through physical and uint32 wrap', () => {
  const producer = audioRing()
  const consumer = audioRing(producer.buffer)
  const cursors = new Int32Array(producer.buffer, 0, 2)
  cursors.fill(-7)
  const samples = Int16Array.from({ length: 16384 }, (_, i) => i * 1789 - 32768)
  assert.ok(producer.write(samples))
  assert.equal(consumer.available(), 8192)
  assert.equal(producer.write(Int16Array.of(1, 2)), false)
  const left = new Float32Array(113),
    right = new Float32Array(113)
  let index = 0
  while (consumer.available()) {
    const n = consumer.read(left, right)
    for (let j = 0; j < n; j++) {
      assert.equal(left[j], samples[index++] / 32768)
      assert.equal(right[j], samples[index++] / 32768)
    }
  }
  assert.equal(index, samples.length)
  assert.equal(consumer.read(left, right), 0)
  assert.equal(producer.write(Int16Array.of(1)), false)
  assert.ok(producer.write(samples))
})

test('adaptive buffer grows after starvation and decays only on consumed audio', () => {
  const adaptive = reservoir(true)
  assert.equal(adaptive.target, 2048)
  for (let i = 1; i <= 8; i++) adaptive.observe(48000 * i, 0)
  assert.equal(adaptive.target, 1024)
  adaptive.observe(384000, 1)
  assert.equal(adaptive.target, 1792)
  adaptive.observe(384000, 1)
  assert.equal(adaptive.target, 1792)
  for (let i = 2; i < 10; i++) adaptive.observe(384000, i)
  assert.equal(adaptive.target, 4800)
  adaptive.observe(432000, 9)
  assert.equal(adaptive.target, 4544)
  const fixed = reservoir(false)
  fixed.observe(48000, 0)
  assert.equal(fixed.target, 4800)
})

test('feature selection falls back independently on ordinary hosts', () => {
  const env = { Worker: class {}, SharedArrayBuffer }
  assert.equal(policy('late', env).shared, false)
  env.crossOriginIsolated = true
  assert.equal(policy('adaptive', env).shared, true)
  assert.equal(policy('late', env).offscreen, false)
  assert.equal(policy('worker', env).shared, false)
  assert.equal(policy('poll', env).poll, true)
  assert.equal(policy('late-copy', env).offscreen, false)
  assert.equal(policy('main', env).worker, false)
  assert.equal(policy('unknown', env).worker, false)
  assert.equal(policy('late', {}).worker, false)
})

test('minimum touch duration follows emulated frames and resets on cancellation', () => {
  const pad = touchState()
  pad.update({ type: 'down', id: 5, p: 1, mask: 16 })
  assert.equal(pad.frame(0), 0)
  assert.equal(pad.frame(1), 16)
  pad.update({ type: 'move', id: 5, mask: 32 })
  pad.update({ type: 'pointerup', id: 5 })
  assert.deepEqual(
    Array.from({ length: 4 }, () => pad.frame(1)),
    [32, 32, 32, 0],
  )
  pad.update({ type: 'down', id: 1, p: 0, mask: 1 })
  pad.update({ type: 'pointercancel', id: 1 })
  assert.equal(pad.frame(0), 0)
  pad.update({ type: 'tap', p: 1, mask: 8 })
  pad.update({ type: 'reset' })
  assert.equal(pad.frame(1), 0)
})

test('worklet handles priming, pause, starvation, replacement and both transports', async () => {
  let Processor
  const replies = []
  globalThis.AudioWorkletProcessor = class {
    port = { postMessage: (data) => replies.push(data) }
  }
  globalThis.registerProcessor = (_, implementation) => {
    Processor = implementation
  }
  try {
    await import('../web/audio.js')
    const audio = new Processor()
    const send = (data) => audio.port.onmessage({ data })
    const pull = () => {
      const pair = [new Float32Array(2), new Float32Array(2)]
      assert.ok(audio.process(null, [pair]))
      return pair.map((channel) => Array.from(channel))
    }
    send({ reset: 1, prime: 2 })
    send({ samples: Int16Array.of(-32768, 16384) })
    assert.deepEqual(pull(), [
      [0, 0],
      [0, 0],
    ])
    send({ samples: Int16Array.of(8192, -8192, 1, 2) })
    send({ paused: true })
    pull()
    assert.equal(replies.length, 0)
    send({ paused: false })
    assert.deepEqual(pull(), [
      [-1, 0.25],
      [0.5, -0.25],
    ])
    const ring = audioRing()
    send({ reset: 2, prime: 1, buffer: ring.buffer })
    pull()
    assert.equal(replies.length, 1)
    ring.write(Int16Array.of(-16384, 0))
    assert.deepEqual(pull(), [
      [-0.5, 0],
      [0, 0],
    ])
    assert.deepEqual(replies.at(-1), { generation: 2, consumed: 1, peak: 0.5, underruns: 1 })
    send({ reset: 3, prime: 2 })
    send({ samples: Int16Array.of(0, 0, 0, 0) })
    pull()
    assert.deepEqual(replies.at(-1), { generation: 3, consumed: 2, peak: 0, underruns: 0 })
    const stats = new Int32Array(new SharedArrayBuffer(8))
    send({ reset: 4, prime: 1, stats, buffer: ring.buffer })
    ring.write(Int16Array.of(8192, -32768))
    assert.deepEqual(pull(), [
      [0.25, 0],
      [-1, 0],
    ])
    assert.deepEqual([...stats], [1, 32768])
    assert.equal(replies.length, 3)
    const acknowledgments = []
    const workerPort = { postMessage: (data) => acknowledgments.push(data) }
    send({ connect: workerPort })
    workerPort.onmessage({ data: { reset: 5, prime: 1 } })
    assert.deepEqual(acknowledgments, [{ connected: true }, { ready: 5 }])
    workerPort.onmessageerror()
    assert.deepEqual(acknowledgments.at(-1), { unsupported: true })
  } finally {
    delete globalThis.AudioWorkletProcessor
    delete globalThis.registerProcessor
  }
})
