// A night as one long sound file. A phone keeps playing a file with its screen locked and its pages asleep, as it does a
// podcast, but it may stop what a page makes as it goes. So the whole night is in the file, the timer's fade with it, and
// nothing has to run while someone sleeps.
//
// The mix is made as a few chapters of two minutes. Every bed's length goes into a chapter a whole number of times, so
// each chapter ends exactly where every chapter begins: any of them can follow any other with no join. A night is chapters
// in an order drawn by chance. A Blob made of the same few Blobs again and again takes no more memory than they do.
import { SOUNDS, bedsOf, oneOf } from './sounds.js';
import { RATE, between, chance } from './synth.js';

export const CHAPTER = 120;
export const CHAPTERS = 3;
/** The longest file. Past two thousand million bytes some players count wrong; this is 1,843 million. */
export const LONGEST = 4 * 3600;
/** How long the timer takes to fade the sound, and at most half of the timer. */
export const FADE = 300;
/** Every file begins and ends softly, in seconds. */
export const SOFT = 1;
/** The seconds of a short file, the first answer to a tap. */
export const CLIP = 12;
const BYTES = 4; // two ears, 16 bits each
const STEP = RATE / 200;
const WHOLE = CHAPTER * RATE;

/** What brings each sound to -17 LUFS on its own, in decibels: measured, and held to it by the tests. */
export const LEVELS = { rain: 1.3, roof: -3.9, thunder: 7.2, waves: 1.6, stream: 6.4, drips: 14.5, wind: 1.5, leaves: -0.3, fire: 7, crickets: 17.4, frogs: 18.4, purr: 6.4, train: 2.1, fan: 0.2, plane: -0.8, white: -18.2, pink: -4.9, brown: 18.9 };

/** A slider's 1 to 100 as a gain: even steps to the ear, more or less. */
export const gainOf = (loud) => (loud / 100) ** 1.5;
/** What the whole mix is turned down by, so that many sounds together are little louder than one. */
export const roomFor = (gains) => 1 / Math.sqrt(Math.max(1, gains.reduce((sum, g) => sum + g * g, 0)));

/** A stretch kept as 16-bit numbers, with what they are to be multiplied by. */
function small(sound, id) {
  let top = 1e-9;
  for (const x of sound) for (let i = 0; i < x.length; i++) if (x[i] > top) top = x[i]; else if (-x[i] > top) top = -x[i];
  const sides = sound.map((x) => {
    const y = new Int16Array(x.length);
    for (let i = 0; i < x.length; i++) y[i] = Math.round((x[i] / top) * 32767);
    return y;
  });
  return { sides, gain: (top / 32767) * 10 ** (LEVELS[id] / 20) };
}

const ready = new Map(); // by sound: { beds, brief, bank }
/** The latest sounds stay made: about 7 MB each, and up to 17 with all of its bank. */
const KEPT = 2;
const partsOf = (id) => {
  const parts = ready.get(id) ?? { bank: [] };
  ready.delete(id);
  ready.set(id, parts);
  return parts;
};
/** Makes a sound's beds, or with `brief`, if they are not made, short ones in a quarter of the time. */
export function make(id, brief = false) {
  const parts = partsOf(id);
  if (brief) return parts.beds ?? (parts.brief ??= bedsOf(id, 1 / 4).map((bed) => small(bed, id)));
  parts.beds ??= bedsOf(id).map((bed) => small(bed, id));
  parts.brief = null;
  return parts.beds;
}
/** Lets go of sounds that are neither in the mix nor among the latest. */
export function tidy(ids) {
  for (const id of [...ready.keys()].slice(0, -KEPT)) if (!ids.includes(id)) ready.delete(id);
}

const CROSS = RATE / 2;
/**
 * Where a chapter reads a bed: in pieces of some seconds from anywhere in it, each fading into the next, so that what
 * comes again does so at no regular time. The first and the last read it as it lies, which is what lets chapters follow
 * each other. A sound with a beat is read in one piece, or it would stumble.
 */
function pieces(rand, length, beat) {
  const found = [{ from: 0, shift: 0 }];
  for (let from = 0; !beat && (from += STEP * Math.round((between(rand, 5, 11) * RATE) / STEP)) < WHOLE - 5 * RATE; ) found.push({ from, shift: Math.floor(rand() * length) });
  if (found.length > 1) found.push({ from: WHOLE - 2 * RATE, shift: 0 });
  return found.map((p, i) => ({ ...p, to: found[i + 1] ? found[i + 1].from + CROSS : WHOLE }));
}

/** Adds one sound to `out`, which is the chapter `number` from sample `a` to `b`. */
function lay(out, id, number, gain, a, b, brief) {
  const beds = make(id, brief);
  const parts = partsOf(id);
  const { sway, plan, beat, bank } = SOUNDS[id];
  const rand = chance(number * 7919 + id.charCodeAt(0) * 31 + id.charCodeAt(1));
  const lines = sway?.(rand, CHAPTER) ?? [];
  beds.forEach((bed, k) => {
    const line = lines[k] ?? (() => 1);
    const length = bed.sides[0].length;
    for (const { from, to, shift } of pieces(rand, length, beat)) {
      // Into and out of each other at equal power, for they have nothing in common.
      const level = (i) => line(i / RATE) * bed.gain * gain * Math.sin((Math.PI / 2) * Math.min(1, from ? (i - from) / CROSS : 1, to < WHOLE ? (to - i) / CROSS : 1));
      const start = Math.max(from, a);
      let now = level(start);
      for (let i = start, j = (start + shift) % length; i < Math.min(to, b); ) {
        const next = level(i + STEP);
        const slope = (next - now) / STEP;
        const [left, right] = bed.sides;
        for (const end = i + STEP; i < end; i++) {
          out[0][i - a] += left[j] * now;
          out[1][i - a] += right[j] * now;
          now += slope;
          if (++j === length) j = 0;
        }
        now = next;
      }
    }
  });
  for (const { i, at, gain: own, turned } of plan?.(rand, CHAPTER, bank) ?? []) {
    const first = Math.round(at * RATE);
    // One that runs over the end goes on at the beginning.
    for (const start of [first, first - WHOLE]) {
      if (start >= b || start + bank.long * RATE <= a) continue;
      const { sides, gain: up } = (parts.bank[i] ??= small(oneOf(id, i), id));
      const level = up * own * gain;
      const end = Math.min(b, start + sides[0].length);
      out.forEach((to, side) => {
        const from = sides[turned ? 1 - side : side];
        for (let k = Math.max(a, start); k < end; k++) to[k - a] += from[k - start] * level;
      });
    }
  }
}

/** A chapter of a mix, or its seconds `from` to `to`, before it is 16-bit numbers. `sounds` is `[[id, gain], …]`. */
export function chapter(sounds, number, from = 0, to = CHAPTER, brief = false, out = [new Float32Array((to - from) * RATE), new Float32Array((to - from) * RATE)]) {
  const room = roomFor(sounds.map(([, gain]) => gain));
  for (const [id, gain] of sounds) lay(out, id, number, gain * room, from * RATE, to * RATE, brief);
  return out;
}

/** 16-bit numbers, one ear after the other. Up to 0.7 a sample is as it was, and above it bends and never passes 1. */
export function packed([left, right]) {
  const out = new Int16Array(left.length * 2);
  const bend = (x) => {
    const over = Math.abs(x) - 0.7;
    return over < 0 ? x : Math.sign(x) * (0.7 + 0.29 * Math.tanh(over / 0.29));
  };
  for (let i = 0; i < left.length; i++) {
    out[2 * i] = Math.round(bend(left[i]) * 32767);
    out[2 * i + 1] = Math.round(bend(right[i]) * 32767);
  }
  return out;
}

/** Which chapter a night has at each of its two minutes: the same for the same `night`, so a changed mix goes on where the last one was. */
export function courseOf(night) {
  const rand = chance(night);
  const course = Array.from({ length: LONGEST / CHAPTER + 2 }, () => Math.floor(rand() * CHAPTERS));
  return (i) => course[i % course.length];
}

/** Room to add up in, at most half a minute of it, used again each time: a phone is slow to take back what is let go. */
const desk = [new Float32Array(30 * RATE), new Float32Array(30 * RATE)];
/** The seconds `from` to `to` of a night, whole ones, as 16-bit numbers. */
export function excerpt(sounds, course, from, to, brief) {
  const out = new Int16Array((to - from) * RATE * 2);
  for (let at = from; at < to; ) {
    const i = Math.floor(at / CHAPTER);
    const end = Math.min(to, (i + 1) * CHAPTER);
    const part = desk.map((x) => x.subarray(0, (end - at) * RATE).fill(0));
    out.set(packed(chapter(sounds, course(i), at - i * CHAPTER, end - i * CHAPTER, brief, part)), (at - from) * RATE * 2);
    at = end;
  }
  return out;
}

/** How long the fade of a timer is, both in seconds. */
export const fadeFor = (seconds) => Math.min(FADE, seconds / 2);
/** How loud the fade is, `left` seconds before its end: evenly quieter to the ear, and nothing at the end. */
export const faded = (left, fade) => (left >= fade ? 1 : left <= 0 ? 0 : 10 ** (-2.3 * (1 - left / fade)) * Math.min(1, left / 4));
/** Loudness on the way in or out, `at` seconds from silence. */
const soft = (at) => Math.sin((Math.PI / 2) * Math.min(1, Math.max(0, at / SOFT))) ** 2;

function header(bytes) {
  const view = new DataView(new ArrayBuffer(44));
  const text = (at, word) => [...word].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); view.setUint32(4, 36 + bytes, true); text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 2, true);
  view.setUint32(24, RATE, true); view.setUint32(28, RATE * BYTES, true); view.setUint16(32, BYTES, true); view.setUint16(34, 16, true);
  text(36, 'data'); view.setUint32(40, bytes, true);
  return view;
}
const wav = (parts, frames) => new Blob([header(frames * BYTES), ...parts], { type: 'audio/wav' });
/** A tenth of a second of nothing. */
export const silence = () => wav([new Uint8Array(RATE * 0.1 * BYTES)], RATE * 0.1);

/** Multiplies samples by `level(seconds)`, `from` seconds being the first. */
function led(samples, from, level) {
  const rand = chance(samples.length);
  let now = level(from);
  for (let i = 0; i < samples.length / 2; ) {
    const next = level(from + (i + STEP) / RATE);
    for (let s = 0; s < STEP; s++, i++) {
      // A chance half-step up or down keeps the last, quietest minute smooth.
      const g = now + ((next - now) * s) / STEP;
      samples[2 * i] = Math.round(samples[2 * i] * g + (g < 1 ? (rand() - 0.5) * 0.98 : 0));
      samples[2 * i + 1] = Math.round(samples[2 * i + 1] * g + (g < 1 ? (rand() - 0.5) * 0.98 : 0));
    }
    now = next;
  }
  return samples;
}

/**
 * The file. `chapters` are Blobs by number, and `course` says which comes when. It begins `start` seconds into the night
 * and is silent after `until` seconds, the last `fade` of them ever quieter; without `until` it goes round. No file is
 * longer than `limit`.
 */
export async function file({ chapters, course, start = 0, until = null, fade = 0, limit = LONGEST }) {
  const seconds = Math.min(until ?? limit, limit);
  const level = (t) => soft(t) * soft(seconds - t) * (until === null ? 1 : faded(until - t, fade));
  const parts = [];
  const frames = Math.round(seconds * RATE);
  // Only the ends are made anew, a little at a time. The rest is chapters as they are.
  const plain = Math.min(frames, Math.round((until === null ? seconds - SOFT : Math.min(seconds - SOFT, until - fade)) * RATE));
  for (let at = 0; at < frames; ) {
    const place = at + Math.round(start * RATE);
    const i = Math.floor(place / WHOLE);
    const from = place - i * WHOLE;
    const edge = at < SOFT * RATE ? SOFT * RATE : at < plain ? plain : Math.min(frames, at + 20 * RATE);
    const take = Math.min(Math.min(edge, frames) - at, WHOLE - from);
    const piece = take === WHOLE ? chapters[course(i)] : chapters[course(i)].slice(from * BYTES, (from + take) * BYTES);
    parts.push(at >= SOFT * RATE && at < plain ? piece : new Blob([led(new Int16Array(await piece.arrayBuffer()), at / RATE, level)]));
    at += take;
  }
  return wav(parts, frames);
}

/**
 * A short file, made at once: some seconds of the night, then the same again and again with a breath between, for a
 * phone that is locked before the whole night is there. It does not fade with the timer, but ends with it.
 */
export function shortFile({ samples, until = null, fade = 0, limit = LONGEST }) {
  const seconds = samples.length / 2 / RATE;
  const level = (t) => soft(t) * soft(seconds - t) * (until === null ? 1 : faded(until - t, fade));
  const piece = new Blob([led(samples, 0, level)]);
  const times = until === null ? 600 / seconds : Math.max(1, Math.floor(Math.min(until, limit) / seconds));
  return wav(Array.from({ length: times }, () => piece), times * seconds * RATE);
}
