// What runs on the audio's own thread, where a busy page cannot delay it: the effects held over the whole beat, and the
// ear that takes in the microphone. `Effects` is plain arithmetic, so it runs outside a browser too.
//
// The beat never stops under an effect: it goes on unheard, and letting go fades back to it, so it is still in time.

export const EFFECTS = ['stutter', 'rewind', 'brake', 'dive', 'crush', 'echo'];

export class Effects {
  constructor(rate) {
    this.rate = rate;
    this.size = Math.round(rate * 6);
    this.past = new Float32Array(this.size); // the last six seconds of the beat
    this.echoes = new Float32Array(this.size);
    this.n = 0;
    this.step = rate * 0.15;
    this.held = {};
    this.mix = Object.fromEntries(EFFECTS.map((name) => [name, 0]));
    this.since = {};
    this.low = this.band = 0;
    this.cut = 1;
    this.kept = this.count = 0;
    this.ring = 0; // how long echoes may still sound
  }
  /** `step` is the length of a step of the beat, in seconds. */
  set({ held, step }) {
    if (step) this.step = Math.max(64, Math.min(this.size / 17, step * this.rate));
    for (const name of EFFECTS) {
      if (held && held[name] && !this.held[name]) this.since[name] = { n: this.n, step: this.step };
      if (held) this.held[name] = !!held[name];
    }
  }
  /** The beat `ago` samples back, which may lie between two samples. */
  back(ago) {
    const at = this.n - Math.max(0, Math.min(this.size - 2, ago));
    const i = Math.floor(at);
    const a = this.past[((i % this.size) + this.size) % this.size];
    return a + (at - i) * (this.past[(((i + 1) % this.size) + this.size) % this.size] - a);
  }
  /** The last eighth of the beat again and again, then its last sixteenth, then its half: always on the beat's own grid. */
  stutter() {
    const { n, step } = this.since.stutter;
    const gone = this.n - n;
    const length = Math.round(gone < step * 8 ? step * 2 : gone < step * 12 ? step : step / 2);
    const into = gone % length;
    const seam = Math.min(1, into / 90, (length - into) / 90);
    return this.back(gone + length - into) * seam;
  }
  /** The last bar backwards. */
  rewind() {
    const { n, step } = this.since.rewind;
    const gone = this.n - n;
    const into = gone % (step * 16);
    return this.back(gone + into + 1) * Math.min(1, into / 90);
  }
  /** A record under a hand: slower and lower until it stands. */
  brake() {
    const { n, step } = this.since.brake;
    const gone = this.n - n;
    const stop = step * 6;
    if (gone >= stop) return 0;
    return this.back((gone * gone) / (2 * stop)) * Math.min(1, (stop - gone) / 400);
  }
  process(input, output) {
    const { rate, held, mix } = this;
    const quick = 1 / (rate * 0.006);
    for (let i = 0; i < output.length; i++) {
      const dry = input ? input[i] : 0;
      this.past[this.n % this.size] = dry;
      let x = dry;
      for (const name of EFFECTS) {
        const to = held[name] ? 1 : 0;
        if (mix[name] !== to) mix[name] = to > mix[name] ? Math.min(1, mix[name] + quick) : Math.max(0, mix[name] - quick);
      }
      if (mix.stutter) x += mix.stutter * (this.stutter() - x);
      if (mix.rewind) x += mix.rewind * (this.rewind() - x);
      if (mix.brake) x += mix.brake * (this.brake() - x);
      if (mix.crush) {
        if (this.count++ % Math.round(rate / 5500) === 0) this.kept = Math.round(x * 10) / 10;
        x += mix.crush * (this.kept * 0.85 - x);
      }
      // The filter closes while it is held, and opens again faster.
      if (held.dive || this.cut < 1) {
        this.cut = held.dive ? Math.max(0, this.cut - 1.1 / rate) : Math.min(1, this.cut + 6 / rate);
        const g = Math.tan((Math.PI * Math.min(rate * 0.45, 190 * 95 ** this.cut)) / rate);
        const high = (x - this.low - (g + 0.45) * this.band) / (1 + g * (g + 0.45));
        const mid = g * high + this.band;
        const deep = g * mid + this.low;
        this.band = g * high + mid;
        this.low = g * mid + deep;
        // Wide open it passes the beat as it is.
        const open = Math.max(0, this.cut - 0.9) * 10;
        x = deep * (1 - open) + x * open;
      } else this.low = this.band = 0;
      if (mix.echo || this.ring > 0) {
        const length = Math.round((this.since.echo?.step ?? this.step) * 3);
        const heard = this.echoes[(this.n - length + this.size) % this.size];
        this.echoes[this.n % this.size] = Math.tanh(x * mix.echo * 0.8 + heard * 0.62);
        this.ring = mix.echo ? rate * 5 : this.ring - 1;
        x += heard * 0.8 * Math.min(1, this.ring / (rate * 0.5));
        if (this.ring <= 0) this.echoes.fill(0);
      } else this.echoes[this.n % this.size] = 0;
      output[i] = x;
      this.n++;
    }
  }
}

if (globalThis.registerProcessor) {
  registerProcessor(
    'thump-effects',
    class extends AudioWorkletProcessor {
      constructor() {
        super();
        this.effects = new Effects(sampleRate);
        this.port.onmessage = ({ data }) => this.effects.set(data);
      }
      process([input], [output]) {
        this.effects.process(input[0], output[0]);
        for (let i = 1; i < output.length; i++) output[i].set(output[0]);
        return true;
      }
    },
  );
  /** Sends on what the microphone hears, in pieces of about 20 ms; told to stop, it sends the rest and is done. */
  registerProcessor(
    'thump-ear',
    class extends AudioWorkletProcessor {
      constructor() {
        super();
        this.piece = [];
        this.port.onmessage = () => (this.over = true);
      }
      process([input]) {
        if (input[0]) this.piece.push(...input[0]);
        if (this.piece.length >= 1024 || this.over) {
          this.port.postMessage({ samples: Float32Array.from(this.piece), over: !!this.over });
          this.piece = [];
        }
        return !this.over;
      }
    },
  );
}
