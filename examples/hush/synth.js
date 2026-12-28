// The tools the sounds are made with. Plain arithmetic on arrays, with no page and no browser, and the same numbers from
// the same seed. A stretch of sound is [left, right], two Float32Arrays at RATE.
//
// Everything here goes round: a filter runs over a stretch twice and keeps the second lap, and a drop that falls at the
// very end rings on at the start. So a stretch has no first and no last sample, and a loop of it has no join to hide.

export const RATE = 32000;
const TAU = 2 * Math.PI;

/** Chance from a seed, 0 to 1. */
export function chance(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const between = (rand, low, high) => low + (high - low) * rand();
/** Between two pitches, as likely in one octave as in another. */
export const pitch = (rand, low, high) => low * (high / low) ** rand();

export const quiet = (seconds) => [new Float32Array(Math.round(seconds * RATE)), new Float32Array(Math.round(seconds * RATE))];

/** Hiss. `wide` 0 is the same in both ears, 1 has nothing in common. */
export function hiss(rand, seconds, wide = 0.7) {
  const [left, right] = quiet(seconds);
  const own = Math.sqrt(wide);
  const both = Math.sqrt(1 - wide);
  for (let i = 0; i < left.length; i++) {
    const middle = (rand() * 2 - 1) * both;
    left[i] = middle + (rand() * 2 - 1) * own;
    right[i] = middle + (rand() * 2 - 1) * own;
  }
  return [left, right];
}

/** The numbers of a second-order filter (the Audio EQ Cookbook's). `gain` is in decibels, for `peak`, `low` and `high`. */
function numbers([kind, hz, q = 0.707, gain = 0]) {
  const w = (TAU * hz) / RATE;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / (2 * q);
  const A = 10 ** (gain / 40);
  const root = 2 * Math.sqrt(A) * alpha;
  const [b0, b1, b2, a0, a1, a2] = {
    under: () => [(1 - cos) / 2, 1 - cos, (1 - cos) / 2, 1 + alpha, -2 * cos, 1 - alpha],
    over: () => [(1 + cos) / 2, -1 - cos, (1 + cos) / 2, 1 + alpha, -2 * cos, 1 - alpha],
    band: () => [alpha, 0, -alpha, 1 + alpha, -2 * cos, 1 - alpha],
    peak: () => [1 + alpha * A, -2 * cos, 1 - alpha * A, 1 + alpha / A, -2 * cos, 1 - alpha / A],
    low: () => [A * (A + 1 - (A - 1) * cos + root), 2 * A * (A - 1 - (A + 1) * cos), A * (A + 1 - (A - 1) * cos - root), A + 1 + (A - 1) * cos + root, -2 * (A - 1 + (A + 1) * cos), A + 1 + (A - 1) * cos - root],
    high: () => [A * (A + 1 + (A - 1) * cos + root), -2 * A * (A - 1 + (A + 1) * cos), A * (A + 1 + (A - 1) * cos - root), A + 1 - (A - 1) * cos + root, 2 * (A - 1 - (A + 1) * cos), A + 1 - (A - 1) * cos - root],
  }[kind]();
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
}

/** Filters a stretch in place, one after another: `['under', 800]`, `['peak', 300, 4, 9]`. `once`: it does not go round. */
export function shape(sound, filters, once = false) {
  for (const filter of filters) {
    const [b0, b1, b2, a1, a2] = numbers(filter);
    for (const x of sound) {
      let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
      // The last seconds are enough of a first lap: no filter here rings for longer.
      for (let k = once ? 0 : -Math.min(x.length, 2 * RATE); k < x.length; k++) {
        const x0 = x[k < 0 ? k + x.length : k];
        const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
        x2 = x1; x1 = x0; y2 = y1; y1 = y0;
        if (k >= 0) x[k] = y0;
      }
    }
  }
  return sound;
}

/** Hiss that falls three decibels an octave (Paul Kellet's filter). */
export function pink(rand, seconds, wide) {
  const sound = hiss(rand, seconds, wide);
  const poles = [0.99886, 0.99332, 0.969, 0.8665, 0.55, -0.7616];
  const gains = [0.0555179, 0.0750759, 0.153852, 0.3104856, 0.5329522, -0.016898];
  for (const x of sound) {
    const b = new Float64Array(6);
    let late = 0;
    for (let i = -2 * RATE; i < x.length; i++) {
      const white = x[i < 0 ? i + x.length : i];
      let y = white * 0.5362 + late;
      for (let k = 0; k < 6; k++) y += b[k] = poles[k] * b[k] + white * gains[k];
      late = white * 0.115926;
      if (i >= 0) x[i] = y * 0.11;
    }
  }
  return sound;
}

/** Six decibels an octave taken off, from 20 Hz up. */
export function fallen(sound) {
  const a = (TAU * 20) / RATE;
  for (const x of sound) {
    let y = 0;
    for (let i = -2 * RATE; i < x.length; i++) {
      y += a * (x[i < 0 ? i + x.length : i] - y);
      if (i >= 0) x[i] = y;
    }
  }
  return sound;
}

export function add(sound, other, gain = 1) {
  sound.forEach((x, side) => { const y = other[side]; for (let i = 0; i < x.length; i++) x[i] += y[i % y.length] * gain; });
  return sound;
}
export function scaled(sound, gain) {
  for (const x of sound) for (let i = 0; i < x.length; i++) x[i] *= gain;
  return sound;
}
/** Adds a steady tone that turns a whole number of times in the stretch, as loud in each ear as `gains` says. */
export function drone(sound, turns, gains, apart = 0) {
  sound.forEach((out, side) => {
    const step = (TAU * turns) / out.length;
    const c = Math.cos(step), s = Math.sin(step);
    let x = Math.cos(side * apart), y = Math.sin(side * apart);
    for (let i = 0; i < out.length; i++) {
      out[i] += y * gains[side];
      [x, y] = [x * c - y * s, x * s + y * c];
    }
  });
}
/** Every sample times `level(seconds, side)`, which is asked 200 times a second. */
export function swell(sound, level) {
  const step = RATE / 200;
  sound.forEach((x, side) => {
    let next = level(0, side);
    for (let i = 0; i < x.length; i += step) {
      const from = next;
      next = level((i + step) / RATE, side);
      for (let k = 0; k < step && i + k < x.length; k++) x[i + k] *= from + ((next - from) * k) / step;
    }
  });
  return sound;
}

/** The two ears' shares of a sound at `pan`, -1 to 1. */
const ears = (pan) => [Math.cos(((pan + 1) * Math.PI) / 4), Math.sin(((pan + 1) * Math.PI) / 4)];

/**
 * A struck thing: a tone that dies away in `fade` seconds. `slide` is how far its pitch moves by then, in parts of itself:
 * a bubble's rises as it closes. It goes round the end of the stretch.
 */
export function ring(sound, at, { hz, fade, gain, pan = 0, slide = 0, attack = 0.0006 }) {
  const [left, right] = sound;
  const [l, r] = ears(pan);
  const n = left.length;
  const length = Math.min(n, Math.ceil(fade * 5 * RATE));
  const rise = Math.max(1, attack * RATE);
  const die = Math.exp(-1 / (fade * RATE));
  const tail = length * 0.1;
  const step = (TAU * hz) / RATE;
  const bend = (step * slide) / (fade * RATE);
  // The tone is a point going round a circle, turned a little each sample: far quicker than a sine each time.
  let c = Math.cos(step), s = Math.sin(step), x = gain, y = 0;
  for (let k = 0, i = Math.floor(at * RATE) % n; k < length; k++) {
    // The last tenth goes to nothing, or it would stop with a tick.
    const edge = k < rise ? k / rise : length - k < tail ? (length - k) / tail : 1;
    left[i] += y * edge * l;
    right[i] += y * edge * r;
    const next = (x * c - y * s) * die;
    y = (x * s + y * c) * die;
    x = next;
    if (bend && k % 16 === 0) {
      c = Math.cos(step + bend * k);
      s = Math.sin(step + bend * k);
    }
    if (++i === n) i = 0;
  }
}

/** A puff of hiss that dies away, through a one-pole filter either side: a tick, a crackle, a leaf. */
export function puff(sound, rand, at, { low = 200, high = 8000, fade, gain, pan = 0, attack = 0.0004 }) {
  const [left, right] = sound;
  const [l, r] = ears(pan);
  const n = left.length;
  const length = Math.min(n, Math.ceil(fade * 5 * RATE));
  const rise = Math.max(1, attack * RATE);
  const die = Math.exp(-1 / (fade * RATE));
  const a = 1 - Math.exp((-TAU * high) / RATE);
  const b = 1 - Math.exp((-TAU * low) / RATE);
  let level = gain, top = 0, bottom = 0;
  const tail = length * 0.1;
  for (let k = 0, i = Math.floor(at * RATE) % n; k < length; k++) {
    top += a * (rand() * 2 - 1 - top);
    bottom += b * (top - bottom);
    const y = (top - bottom) * level * (k < rise ? k / rise : length - k < tail ? (length - k) / tail : 1);
    left[i] += y * l;
    right[i] += y * r;
    level *= die;
    if (++i === n) i = 0;
  }
}

/** Calls `fall(at)` at chance moments, `rate` a second, over a stretch. */
export function scatter(rand, seconds, rate, fall) {
  for (let i = Math.round(seconds * rate); i > 0; i--) fall(rand() * seconds);
}

/**
 * How near a thing fell, as loudness: many far, few near, and none so near that it stands out of the rest.
 * `1` is the nearest.
 */
export const nearness = (rand, nearest = 1, farthest = 9) => nearest / Math.sqrt(nearest ** 2 + rand() * (farthest ** 2 - nearest ** 2));

/** A line that wanders round 0, about -1 to 1, and comes back to where it began after `seconds`. `slowest` is its longest wave. */
export function wander(rand, seconds, slowest = 10) {
  // Longer and shorter waves that are not each other's multiples, or a gust would come back like a tide.
  const waves = Array.from({ length: 9 }, (_, i) => {
    const times = 1 + i * 0.55 + rand() * 0.5;
    return { turns: Math.max(1, Math.round((seconds / slowest) * times)), phase: rand() * TAU, size: times ** -0.6 };
  });
  const all = Math.sqrt(waves.reduce((sum, w) => sum + (w.size * w.size) / 2, 0)) * 1.7;
  return (t) => waves.reduce((sum, w) => sum + w.size * Math.sin((TAU * w.turns * t) / seconds + w.phase), 0) / all;
}

/** The sound in a hard-walled place: later and later copies of itself, duller each time. It goes round. */
export function hall(sound, seconds, wet) {
  const taps = [0.0297, 0.0371, 0.0411, 0.0437];
  const [left, right] = sound;
  const n = left.length;
  const out = quiet(n / RATE);
  taps.forEach((tap, k) => {
    const delay = Math.round(tap * RATE * 1.7);
    const back = 10 ** ((-3 * tap * 1.7) / seconds);
    const line = new Float32Array(delay);
    const into = out[k % 2];
    let p = 0, dull = 0;
    for (let i = -Math.min(n, 3 * RATE); i < n; i++) {
      const j = i < 0 ? i + n : i;
      const y = line[p];
      dull += 0.45 * (y - dull);
      line[p] = (left[j] + right[j]) * 0.5 + dull * back;
      if (++p === delay) p = 0;
      if (i >= 0) into[j] += y;
    }
  });
  return add(sound, out, wet);
}

/** Loudness as an ear weighs it, in decibels below full (the K-weighting of ITU-R BS.1770, without its gates). */
export function loudness(sound) {
  const copy = shape(sound.map((x) => x.slice()), [['high', 1500, 0.707, 4], ['over', 38, 0.5]], true);
  let sum = 0;
  for (const x of copy) for (let i = 0; i < x.length; i++) sum += x[i] * x[i];
  return -0.691 + 10 * Math.log10(sum / copy[0].length + 1e-12);
}
