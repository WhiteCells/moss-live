// AudioWorklet runs at the audio device's rate (often 44.1 or 48 kHz).
// Integrate across input blocks with integer timing so a 20 ms packet always
// contains exactly 320 samples, even when the ratio is not an integer.
class Microphone extends AudioWorkletProcessor {
  constructor() {
    super();
    this.remaining = sampleRate;
    this.sum = 0;
    this.packet = new DataView(new ArrayBuffer(640));
    this.offset = 0;
  }

  process(inputs) {
    const channel = inputs[0]?.[0];
    if (!channel) return true;
    for (const sample of channel) {
      let weight = 16000;
      while (weight > 0) {
        const used = Math.min(this.remaining, weight);
        this.sum += sample * used;
        this.remaining -= used;
        weight -= used;
        if (this.remaining > 0) continue;

        const value = Math.max(-1, Math.min(1, this.sum / sampleRate));
        this.packet.setInt16(
          this.offset,
          Math.round(value * (value < 0 ? 32768 : 32767)),
          true,
        );
        this.offset += 2;
        this.remaining = sampleRate;
        this.sum = 0;
        if (this.offset === 640) {
          this.port.postMessage(this.packet.buffer, [this.packet.buffer]);
          this.packet = new DataView(new ArrayBuffer(640));
          this.offset = 0;
        }
      }
    }
    return true;
  }
}

registerProcessor('microphone', Microphone);
