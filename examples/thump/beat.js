// A beat, with no sound and no page: what it holds, how it is read from a record that anyone may have written, how two
// phones' changes become one, and when each step falls.
//
// In here a beat has always sixteen pads, each with 64 steps, whatever its record left out. `sound` is null for an empty
// pad, `kit:<name>` for one of the app's own sounds, or the id of a `sound` record.
import { KIT } from './kit.js';

export const PADS = 16;
export const STEPS = 64;
const REST = '.'.repeat(STEPS);
const EMPTY = { sound: null, start: 0, end: null, pitch: 0, volume: 80, back: false, mute: false, steps: REST };

const whole = (v, low, high, other) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(low, Math.min(high, Math.round(v))) : other);
/** Steps as written, made 64 long: `x` a hit, `o` a soft one, anything else a rest. */
const stepsOf = (v) => (typeof v === 'string' ? v : '').toLowerCase().replace(/[^xo]/g, '.').slice(0, STEPS).padEnd(STEPS, '.');

/** A beat from a record's data, whatever is missing in it, out of range or there twice. */
export function read(data) {
  const pads = Array.from({ length: PADS }, () => ({ ...EMPTY }));
  for (const p of Array.isArray(data?.pads) ? data.pads : []) {
    if (!Number.isInteger(p?.pad) || p.pad < 1 || p.pad > PADS) continue;
    const start = whole(p.start, 0, 60_000, 0);
    const end = whole(p.end, 0, 60_000, null);
    pads[p.pad - 1] = {
      sound: typeof p.sound === 'string' && p.sound ? p.sound : null,
      start,
      end: end !== null && end > start ? end : null,
      pitch: whole(p.pitch, -24, 24, 0),
      volume: whole(p.volume, 0, 100, 80),
      back: p.back === true,
      mute: p.mute === true,
      steps: stepsOf(p.steps),
    };
  }
  return {
    title: (typeof data?.title === 'string' && data.title.trim().slice(0, 60)) || 'Untitled',
    bpm: whole(data?.bpm, 50, 200, 96),
    swing: whole(data?.swing, 0, 50, 0),
    bars: [1, 2, 4].includes(data?.bars) ? data.bars : 2,
    pads,
  };
}

/** A beat as its record keeps it: only what differs from an empty pad. */
export const write = ({ title, bpm, swing, bars, pads }) => ({
  title,
  bpm,
  swing,
  bars,
  pads: pads.flatMap((p, i) => {
    const said = Object.fromEntries(Object.entries(p).filter(([key, v]) => v !== EMPTY[key]));
    if (said.steps) said.steps = said.steps.replace(/\.+$/, '');
    return Object.keys(said).length ? [{ pad: i + 1, ...said }] : [];
  }),
});
export const same = (a, b) => a === b || (!!a && !!b && JSON.stringify(write(a)) === JSON.stringify(write(b)));

/**
 * One beat out of two that both began as `base`: what only one phone changed is taken from it, down to the single step.
 * Where both changed the same thing, `mine` stays. A pad that got another sound takes its start, end and name from the
 * phone that chose it, since they belong to that sound.
 */
export function merge(base, mine, theirs) {
  const pick = (b, m, t) => (m === b ? t : m);
  const out = { pads: [] };
  for (const key of ['title', 'bpm', 'swing', 'bars']) out[key] = pick(base[key], mine[key], theirs[key]);
  for (let i = 0; i < PADS; i++) {
    const [b, m, t] = [base.pads[i], mine.pads[i], theirs.pads[i]];
    const pad = {};
    for (const key of ['pitch', 'volume', 'back', 'mute']) pad[key] = pick(b[key], m[key], t[key]);
    pad.sound = pick(b.sound, m.sound, t.sound);
    const cut = m.sound !== t.sound ? (pad.sound === m.sound ? m : t) : { start: pick(b.start, m.start, t.start), end: pick(b.end, m.end, t.end) };
    pad.start = cut.start;
    pad.end = cut.end !== null && cut.end <= cut.start ? null : cut.end;
    pad.steps = Array.from({ length: STEPS }, (_, s) => pick(b.steps[s], m.steps[s], t.steps[s])).join('');
    out.pads.push({ ...EMPTY, ...pad });
  }
  return out;
}

/** The beat with one pad changed. A new sound starts as itself: not turned, not cut, not moved. */
export const withPad = (beat, i, change) => ({ ...beat, pads: beat.pads.map((p, k) => (k === i ? { ...p, ...change } : p)) });
export const withSound = (beat, i, sound, cut = {}) => withPad(beat, i, { sound, start: 0, end: null, pitch: 0, volume: 80, back: false, mute: false, ...cut });
export const withStep = (beat, i, step, mark) => {
  const { steps } = beat.pads[i];
  return withPad(beat, i, { steps: steps.slice(0, step) + mark + steps.slice(step + 1) });
};
/** A longer loop goes on as the shorter one did, instead of falling silent halfway. */
export function withBars(beat, bars) {
  const was = beat.bars * 16;
  if (bars * 16 <= was) return { ...beat, bars };
  return { ...beat, bars, pads: beat.pads.map((p) => (/[xo]/.test(p.steps.slice(was)) ? p : { ...p, steps: p.steps.slice(0, was).repeat(STEPS / was) })) };
}

// ---- beats to start from ----

/** Where the app's own sounds sit. The bottom row, under the thumb, is empty: it is for what the person records. */
const PLACES = KIT.slice(0, 12);
const beatOf = (title, bpm, swing, bars, hits) =>
  read({ title, bpm, swing, bars, pads: PLACES.map((name, i) => ({ pad: i + 1, sound: `kit:${name}`, ...(typeof hits[name] === 'string' ? { steps: hits[name] } : hits[name]) })) });

export const STARTS = {
  strut: () =>
    beatOf('Strut', 94, 28, 2, {
      kick: 'x......x..x.....x..x...x..x.....',
      snare: '....x.......x..o....x.......x...',
      hat: 'x.o.x.o.x.o.x...x.o.x.o.x.o.x...',
      open: '..............x...............x.',
      rim: '.......o.........o.....o........',
      bass: 'x......x..x.........x.....x.....',
      stab: '......x...............x.........',
      voice: { steps: '............................x...', volume: 62 },
    }),
  stomp: () =>
    beatOf('Stomp', 122, 0, 2, {
      kick: 'x...x...x...x...x...x...x...x.x.',
      clap: '....x.......x.......x.......x...',
      hat: 'o.o.o.o.o.o.o.o.o.o.o.o.o.o.o.oo',
      open: '..x...x...x...x...x...x...x...x.',
      cowbell: '................x..x..x...x.....',
      bass: '..x...x...x...x...x...x...x..xx.',
      stab: 'x..x..x.........x..x............',
    }),
  slouch: () =>
    beatOf('Slouch', 74, 38, 2, {
      kick: 'x.....x...x.....x..x......x.....',
      snare: '....x.......x.......x.......x..o',
      shaker: 'o.x.o.x.o.x.o.x.o.x.o.x.o.x.o.x.',
      rim: '..........o..o............o.....',
      bass: { steps: 'x.....x.........x..x......x.....', pitch: -2 },
      bell: { steps: '....x.....x.............x.......', volume: 50, pitch: -5 },
    }),
  nothing: () => beatOf('New beat', 96, 0, 2, {}),
};

// ---- time ----

/** Seconds from one step to the next: a step is a quarter of a beat. */
export const stepLength = (bpm) => 15 / bpm;

/**
 * When steps fall, in seconds of the audio's own clock. Each is worked out from one fixed moment, never from the step
 * before it, so nothing adds up to a drift. Swing moves every second step later. Steps below 0 are the count-in.
 */
export class Clock {
  constructor({ bpm, swing }, at, lead = 0) {
    Object.assign(this, { bpm, swing, from: 0 - lead, at, next: 0 - lead });
  }
  timeOf(step) {
    const length = stepLength(this.bpm);
    return this.at + (step - this.from) * length + (step & 1 ? (this.swing / 100) * length : 0);
  }
  /** The steps that fall before `time` and were not given yet. */
  until(time) {
    const due = [];
    while (this.timeOf(this.next) < time) due.push({ step: this.next, time: this.timeOf(this.next++) });
    return due;
  }
  /** Another tempo, from the next step that was not given yet: that one keeps its place. */
  set({ bpm, swing }) {
    if (bpm !== this.bpm) {
      this.at += (this.next - this.from) * stepLength(this.bpm);
      this.from = this.next;
    }
    Object.assign(this, { bpm, swing });
  }
  /** The step nearest to `time`, and the one last begun at it. */
  near(time) {
    const about = Math.floor((time - this.at) / stepLength(this.bpm)) + this.from;
    const off = (step) => Math.abs(this.timeOf(step) - time);
    return [about - 1, about, about + 1, about + 2].reduce((best, step) => (off(step) < off(best) ? step : best));
  }
  last(time) {
    let step = Math.floor((time - this.at) / stepLength(this.bpm)) + this.from;
    while (this.timeOf(step) > time) step--;
    return step;
  }
}

/** The place in the loop of a step counted from the start. */
export const placeOf = (step, bars) => ((step % (bars * 16)) + bars * 16) % (bars * 16);

/** The tempo of at least two taps on a button, in milliseconds; null while there are too few. */
export function tapped(times) {
  if (times.length < 2) return null;
  return Math.max(50, Math.min(200, Math.round((60_000 * (times.length - 1)) / (times[times.length - 1] - times[0]))));
}
