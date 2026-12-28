// The arithmetic of a sound: finding it in a recording, making it loud enough, keeping it as a file and drawing it.
// Plain arrays of samples in and out, so it runs anywhere. A sound is one channel.

/** What recordings are kept at. 32,000 samples a second hold everything up to 16 kHz, in two thirds of the usual size. */
export const RATE = 32000;
/** The longest recording, in seconds. Sixteen of them are 8.2 MB, and most sounds are under a second: about 50 kB. */
export const LONGEST = 8;

export const peakOf = (x) => {
  let peak = 0;
  for (let i = 0; i < x.length; i++) if (Math.abs(x[i]) > peak) peak = Math.abs(x[i]);
  return peak;
};

/** The highest sample in each `size` samples. */
const envelope = (x, size) => Float32Array.from({ length: Math.ceil(x.length / size) }, (_, i) => peakOf(x.subarray(i * size, (i + 1) * size)));

/** Takes out what is too low to hear, such as a microphone that rests beside zero: left in, a sound clicks as it starts. */
function steady(x, rate) {
  const out = new Float32Array(x.length);
  const keep = 1 - (2 * Math.PI * 25) / rate;
  let was = x[0] ?? 0;
  let y = 0;
  for (let i = 0; i < x.length; i++) {
    y = keep * (y + x[i] - was);
    was = x[i];
    out[i] = y;
  }
  return out;
}

/** The samples at another rate. What the new rate cannot hold is filtered out first, or it would whistle. */
export function resample(x, from, to) {
  if (from === to) return Float32Array.from(x);
  const step = from / to;
  const cut = Math.min(1, to / from) * 0.94;
  const half = Math.ceil(12 / cut);
  // The filter, read from a table: 64 places between two samples are enough for 16 bits.
  const FINE = 64;
  const table = Float32Array.from({ length: half * FINE + 2 }, (_, i) => {
    const t = i / FINE;
    if (t >= half) return 0;
    const w = 0.5 + 0.5 * Math.cos((Math.PI * t) / half);
    return cut * w * (t ? Math.sin(Math.PI * cut * t) / (Math.PI * cut * t) : 1);
  });
  const out = new Float32Array(Math.floor(x.length / step));
  for (let i = 0; i < out.length; i++) {
    const at = i * step;
    const first = Math.max(0, Math.ceil(at - half));
    const last = Math.min(x.length - 1, Math.floor(at + half));
    let sum = 0;
    for (let j = first; j <= last; j++) sum += x[j] * table[Math.round(Math.abs(j - at) * FINE)];
    out[i] = sum;
  }
  return out;
}

/**
 * A recording made into a sound: the silence around it cut, the level brought up, at RATE. A tenth of a second is kept on
 * either side, so that `start` and `end`, in milliseconds, can still be moved out by hand. Null when nothing was heard.
 */
export function take(recorded, rate) {
  const x = steady(recorded, rate);
  const size = Math.round(rate / 200);
  const loud = envelope(x, size);
  // The first few hundredths can hold the microphone's own click as it opens.
  const heard = loud.length > 12 ? loud.subarray(4) : loud;
  const peak = peakOf(heard);
  const floor = [...heard].sort((a, b) => a - b)[Math.floor(heard.length / 10)] ?? 0;
  if (peak < 0.004) return null;
  const over = Math.min(peak * 0.5, Math.max(floor * 3, peak * 0.06));
  const under = Math.min(peak * 0.3, Math.max(floor * 1.6, peak * 0.015));
  const skipped = loud.length - heard.length;
  const first = (heard.findIndex((v) => v >= over) + skipped) * size;
  let last = loud.length;
  while (last * size > first && loud[last - 1] < under) last--;
  // Inside the first loud five milliseconds, the sample where it begins, and two milliseconds before it.
  let attack = first;
  while (attack < first + size && Math.abs(x[attack]) < over) attack++;
  const start = Math.max(0, attack - Math.round(rate * 0.002));
  const end = Math.min(x.length, last * size + Math.round(rate * 0.03));
  const pad = Math.round(rate / 10);
  const from = Math.max(0, start - pad);
  const data = resample(x.subarray(from, Math.min(x.length, end + pad)), rate, RATE);
  const gain = Math.min(40, 0.89 / Math.max(peakOf(data), 1e-6));
  for (let i = 0; i < data.length; i++) data[i] *= gain;
  const ms = (samples) => Math.round((samples / rate) * 1000);
  return { data, start: ms(start - from), end: Math.min(msOf(data), Math.max(ms(end - from), ms(start - from) + 20)) };
}

export const msOf = (data, rate = RATE) => Math.floor((data.length / rate) * 1000);

// ---- files: a WAV of 16 bits ----

export function wavOf(x, rate = RATE) {
  const file = new DataView(new ArrayBuffer(44 + x.length * 2));
  const word = (at, text) => [...text].forEach((c, i) => file.setUint8(at + i, c.charCodeAt(0)));
  word(0, 'RIFF');
  file.setUint32(4, 36 + x.length * 2, true);
  word(8, 'WAVEfmt ');
  file.setUint32(16, 16, true);
  file.setUint16(20, 1, true); // plain samples
  file.setUint16(22, 1, true); // one channel
  file.setUint32(24, rate, true);
  file.setUint32(28, rate * 2, true);
  file.setUint16(32, 2, true);
  file.setUint16(34, 16, true);
  word(36, 'data');
  file.setUint32(40, x.length * 2, true);
  for (let i = 0; i < x.length; i++) file.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, x[i])) * 32767), true);
  return file.buffer;
}

/** The samples of a WAV as `wavOf` writes it, or null for any other file, which the browser may still know how to read. */
export function readWav(buffer) {
  if (buffer.byteLength < 46) return null;
  const file = new DataView(buffer);
  const word = (at) => String.fromCharCode(...new Uint8Array(buffer, at, 4));
  if (word(0) !== 'RIFF' || word(12) !== 'fmt ' || word(36) !== 'data') return null;
  if (file.getUint16(20, true) !== 1 || file.getUint16(22, true) !== 1 || file.getUint16(34, true) !== 16) return null;
  const length = Math.min(file.getUint32(40, true), buffer.byteLength - 44) >> 1;
  return { data: Float32Array.from({ length }, (_, i) => file.getInt16(44 + i * 2, true) / 32767), rate: file.getUint32(24, true) };
}

// ---- its picture ----

/** What a sound looks like: `n` levels from its start to its end, 0 to 1, and how much of it is hiss, 0 to 1. */
export function looks(x, n = 12) {
  const size = Math.max(1, Math.ceil(x.length / n));
  const levels = Array.from({ length: n }, (_, i) => peakOf(x.subarray(i * size, (i + 1) * size)));
  const most = Math.max(...levels, 1e-6);
  let turns = 0;
  for (let i = 1; i < x.length; i++) if (x[i] > 0 !== x[i - 1] > 0) turns++;
  return { levels: levels.map((v) => v / most), hiss: Math.min(1, (turns / Math.max(1, x.length)) * 4) };
}
