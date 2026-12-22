// The main thread limits how far it runs ahead using consumed stereo frames.
// A reset discards the old generation, including messages already in flight.
class ConsoleOutput extends AudioWorkletProcessor {
  constructor() {
    super()
    this.queue = []
    this.port.onmessage = ({ data }) => {
      if ('paused' in data) {
        this.paused = data.paused
      } else if (data.reset) {
        this.generation = data.reset
        this.queue.length = 0
        this.offset = this.consumed = this.underruns = this.peak = 0
        this.started = false
      } else {
        this.queue.push(data)
        // Let the Wasm engine warm up before the audio clock starts.
        if (this.queue.length >= 4) this.started = true
      }
    }
  }
  process(_, outputs) {
    const [left, right] = outputs[0]
    if (!this.started || this.paused) return true
    let i = 0
    while (i < left.length && this.queue.length) {
      const { samples } = this.queue[0]
      while (i < left.length && this.offset < samples.length) {
        left[i] = samples[this.offset++] / 32768
        right[i] = samples[this.offset++] / 32768
        this.peak = Math.max(this.peak, Math.abs(left[i]), Math.abs(right[i]))
        i++
      }
      if (this.offset === samples.length) {
        this.queue.shift()
        this.offset = 0
      }
    }
    if (this.started && i < left.length) this.underruns++
    this.consumed += i
    this.port.postMessage({
      generation: this.generation,
      consumed: this.consumed,
      underruns: this.underruns,
      peak: this.peak,
    })
    return true
  }
}
registerProcessor('console-output', ConsoleOutput)
