class VoiceCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frames = new Float32Array(4096);
    this.length = 0;
    this.port.onmessage = ({data}) => {
      if (data === "flush") {
        if (this.length) this.port.postMessage(this.frames.slice(0, this.length));
        this.length = 0;
        this.port.postMessage("flushed");
      }
    };
  }

  process(inputs) {
    const input = inputs[0]?.[0];
    if (!input) return true;
    let position = 0;
    while (position < input.length) {
      const count = Math.min(input.length - position, this.frames.length - this.length);
      this.frames.set(input.subarray(position, position + count), this.length);
      this.length += count;
      position += count;
      if (this.length === this.frames.length) {
        this.port.postMessage(this.frames);
        this.length = 0;
      }
    }
    return true;
  }
}
registerProcessor("voice-capture", VoiceCapture);
