import { audioRing } from './ring.js'

// The owner sends all resets and audio on one ordered port. The worker
// receives consumption feedback even when the page cannot handle events.
class ConsoleOutput extends AudioWorkletProcessor {
  constructor() {
    super()
    this.queue = []
    this.connect(this.port)
  }
  connect(port) {
    this.owner = port
    port.onmessageerror = () => port.postMessage({ unsupported: true })
    port.onmessage = ({ data }) => {
      if (data.connect) {
        this.connect(data.connect)
        this.owner.postMessage({ connected: true })
      } else if ('paused' in data) {
        this.paused = data.paused
      } else if (data.reset) {
        this.generation = data.reset
        this.ring = data.buffer ? audioRing(data.buffer) : null
        this.prime = data.prime
        this.stats = data.stats
        this.queue.length = 0
        this.offset = this.consumed = this.underruns = this.peak = this.received = 0
        this.started = false
        if (this.owner !== this.port) port.postMessage({ ready: this.generation })
      } else if (data.samples) {
        this.queue.push(data)
        this.received += data.samples.length / 2
        if (this.prime ? this.received >= this.prime : this.queue.length >= 4) this.started = true
      }
    }
  }
  process(_, outputs) {
    const [left, right] = outputs[0]
    if (this.paused) return true
    if (!this.started && this.ring && this.ring.available() >= this.prime) this.started = true
    if (!this.started) return true
    let i = this.ring ? this.ring.read(left, right) : 0
    while (i < left.length && this.queue.length) {
      const { samples } = this.queue[0]
      while (i < left.length && this.offset < samples.length) {
        left[i] = samples[this.offset++] / 32768
        right[i] = samples[this.offset++] / 32768
        i++
      }
      if (this.offset === samples.length) {
        this.queue.shift()
        this.offset = 0
      }
    }
    for (let j = 0; j < i; j++)
      this.peak = Math.max(this.peak, Math.abs(left[j]), Math.abs(right[j]))
    if (i < left.length) this.underruns++
    this.consumed += i
    if (this.stats) {
      Atomics.store(this.stats, 0, this.underruns)
      Atomics.store(this.stats, 1, this.peak * 32768)
      return true
    }
    this.owner.postMessage({
      generation: this.generation,
      consumed: this.consumed,
      underruns: this.underruns,
      peak: this.peak,
    })
    return true
  }
}
registerProcessor('console-output', ConsoleOutput)
