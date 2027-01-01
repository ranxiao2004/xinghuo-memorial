const TARGET_RATE = 16000
const CHUNK_BYTES = 3200

class SpeechPcmProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.covered = 0
    this.sum = 0
    this.stopped = false
    this.resetChunk()
    this.port.onmessage = ({ data }) => {
      if (data !== 'finish' || this.stopped) return
      this.stopped = true
      if (this.covered) this.writeSample(this.sum / this.covered)
      this.flush()
      this.port.postMessage('finished')
    }
  }

  resetChunk() {
    this.chunk = new ArrayBuffer(CHUNK_BYTES)
    this.view = new DataView(this.chunk)
    this.offset = 0
  }

  writeSample(value) {
    const sample = Math.max(-1, Math.min(1, value))
    this.view.setInt16(this.offset, sample * (sample < 0 ? 32768 : 32767), true)
    this.offset += 2
    if (this.offset === CHUNK_BYTES) this.flush()
  }

  flush() {
    if (!this.offset) return
    const bytes = this.offset === CHUNK_BYTES ? this.chunk : this.chunk.slice(0, this.offset)
    this.port.postMessage(bytes, [bytes])
    this.resetChunk()
  }

  process(inputs) {
    if (this.stopped) return false
    const mono = inputs[0]?.[0]
    if (!mono) return true

    // 跨音频帧保留重采样进度，对每个输出采样区间做加权平均。
    for (const sample of mono) {
      let remaining = TARGET_RATE
      while (remaining > 0) {
        const weight = Math.min(remaining, sampleRate - this.covered)
        this.sum += sample * weight
        this.covered += weight
        remaining -= weight
        if (this.covered === sampleRate) {
          this.writeSample(this.sum / sampleRate)
          this.sum = 0
          this.covered = 0
        }
      }
    }
    return true
  }
}

registerProcessor('speech-pcm', SpeechPcmProcessor)
