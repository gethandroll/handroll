// The eighteen sounds. Each is made of:
// - `beds`: stretches that go round without a join. They hold only what is dense and even, so that nothing in them can be
//   recognised when it comes again. Their lengths divide a chapter (mix.js), and are not the same. `part` is 1, or less
//   for beds as good for some seconds and sooner made: what is even is then that part as long.
// - `sway`: how loud each bed is through a chapter, so that a gust or a lull comes at another time in the next one.
// - `bank` and `plan`: the few things one does notice (a wave, a roll of thunder, a pop of the fire): `count` of them,
//   none over `long` seconds, each made on its own when it is first wanted, and where chance puts them in a chapter.
// - `beat`: it keeps time, or hums, so a bed of it is always read from end to end.
// Levels inside a recipe are only against each other: mix.js brings every sound to the same loudness.
import { add, between, chance, drone, fallen, hall, hiss, nearness, pink, pitch, puff, quiet, ring, scaled, scatter, shape, swell, wander } from './synth.js';

const many = (n, make) => Array.from({ length: n }, (_, i) => make(i));
const pan = (rand, wide = 0.9) => (rand() * 2 - 1) * wide;

/** Things placed by chance, some seconds from one to the next, each a different one from the last. Every one ends inside the chapter. */
const strewn = (nearest, farthest, loud) => (rand, seconds, { count, long }) => {
  const found = [];
  let last = -1;
  for (let at = between(rand, 0, farthest); at + long < seconds; at += between(rand, nearest, farthest)) {
    let i = Math.floor(rand() * count);
    if (i === last) i = (i + 1) % count;
    found.push({ i, at, gain: between(rand, ...loud), turned: rand() < 0.5 });
    last = i;
  }
  return found;
};

/** Gusts: 0 is a lull and 1 a strong one. Each chapter starts and ends in the same middling wind. */
const gusts = (rand, seconds, slowest) => {
  const line = wander(rand, seconds, slowest);
  return (t) => Math.min(1, Math.max(0, 0.42 + 0.4 * line(t) * Math.min(1, t / 5, (seconds - t) / 5)));
};

/** Drops of rain on something hard and on something soft: a tick each, brighter the nearer it falls. */
function drops(sound, rand, seconds, rate, { low, high, fade, gain }) {
  scatter(rand, seconds, rate, (at) => {
    const near = nearness(rand, 1, 6);
    const hz = pitch(rand, low, high);
    puff(sound, rand, at, { low: hz * 0.6, high: hz * (0.8 + near), fade: between(rand, ...fade) * (hz > 2500 ? 0.6 : 1), gain: gain * near * between(rand, 0.5, 1), pan: pan(rand) });
  });
}
/** A bubble closing in water: a short tone, lower for a larger one, that rises as it goes. */
function bubbles(sound, rand, seconds, rate, { low, high, gain, turns = 12, slide = 0.12 }) {
  scatter(rand, seconds, rate, (at) => {
    const hz = pitch(rand, low, high);
    ring(sound, at, { hz, fade: (turns / hz) * between(rand, 0.5, 1.3), gain: gain * nearness(rand, 1, 5) * between(rand, 0.5, 1), pan: pan(rand, 0.8), slide: slide * rand(), attack: 0.001 });
  });
}

const steady = (sound) => ({ beds: [sound] });

const WAVE = 13;
/** One wave, from the swell out at sea to the last water running back through the stones. */
function wave(rand, size) {
  const seconds = WAVE;
  const breaks = between(rand, 3.6, 4.6);
  const from = pan(rand, 0.5);
  const drift = (t, side) => 1 + (side ? 1 : -1) * from * Math.cos((t / seconds) * Math.PI) * 0.6;
  const end = (t) => Math.min(1, t / 0.5, (seconds - t) / 1.5);
  // The swell and the fall of the water: low, and gone soon after it breaks.
  const body = shape(pink(rand, seconds, 0.4), [['under', 520], ['over', 60]], true);
  swell(body, (t, side) => end(t) * drift(t, side) * (t < breaks ? (t / breaks) ** 2.4 : Math.exp(-(t - breaks) / 1.7)) * 2.6 * size);
  // Foam: every pitch at once as it breaks, then the high ones go first.
  const water = hiss(rand, seconds, 0.9);
  const crash = shape(water.map((x) => x.slice()), [['band', 1500, 0.35], ['under', 6500]], true);
  const uneven = wander(rand, seconds, 1.2);
  swell(crash, (t, side) => end(t) * drift(t, side) * (t < breaks ? Math.exp((t - breaks) / 0.55) : 0.28 * Math.exp(-(t - breaks) / 0.8) + 0.65 * Math.exp(-(t - breaks) / 2.6)) * (1 + 0.2 * uneven(t)) * 0.5 * size);
  // It runs up the sand.
  const wash = shape(water, [['over', 2600], ['under', 9000]], true);
  const up = breaks + 1.6;
  swell(wash, (t, side) => end(t) * drift(t, 1 - side) * Math.exp(-(((t - up) / (t < up ? 1 : 2.4)) ** 2)) * 0.13 * size);
  // Bubbles bursting and small stones, all the way back down.
  const stones = quiet(seconds);
  scatter(rand, seconds - breaks - 2, 170, (at) => {
    const t = breaks + 1 + at;
    puff(stones, rand, t, { low: 900, high: pitch(rand, 1500, 7000), fade: between(rand, 0.001, 0.005), gain: 0.32 * size * nearness(rand, 1, 5) * Math.exp(-at / 3) * end(t + 0.05), pan: pan(rand) });
  });
  return add(add(add(body, crash), wash), stones);
}

const ROLL = 14;
/** Far thunder: some claps that run into each other, with everything sharp left behind on the way. */
function roll(rand) {
  const seconds = ROLL;
  const last = between(rand, 3, seconds - 6);
  const sound = pink(rand, seconds, 0.5);
  const claps = many(4 + Math.floor(rand() * 4), (i) => ({ at: 0.8 + (i ? rand() ** 1.4 * last : 0), size: between(rand, 0.35, 1) * (i ? 0.8 : 1), rise: between(rand, 0.18, 0.7), fall: between(rand, 0.9, 2.4), side: pan(rand, 0.6) }));
  const mutter = wander(rand, seconds, 0.5);
  swell(sound, (t, side) => {
    let level = 0;
    for (const c of claps) level += c.size * (t < c.at ? Math.exp(-(((t - c.at) / c.rise) ** 2)) : Math.exp(-(t - c.at) / c.fall)) * (1 + (side ? c.side : -c.side) * 0.5);
    return level * (1 + 0.35 * mutter(t)) * Math.min(1, t / 0.3, (seconds - t) / 3);
  });
  return shape(sound, [['under', 650], ['under', 900], ['over', 45], ['peak', 150, 0.8, 5]], true);
}

/** A drip into a pool: the tick as it lands, then the bubble it takes down with it. */
function drip(rand) {
  const sound = quiet(3);
  const hz = pitch(rand, 620, 1900);
  const side = pan(rand, 0.7);
  puff(sound, rand, 0.01, { low: 1500, high: 6000, fade: 0.0015, gain: 0.25, pan: side });
  ring(sound, 0.018, { hz, fade: between(rand, 0.02, 0.05), gain: 0.5, pan: side, slide: between(rand, 0.1, 0.45), attack: 0.002 });
  if (rand() < 0.5) ring(sound, between(rand, 0.07, 0.16), { hz: hz * between(rand, 1.2, 1.7), fade: 0.02, gain: 0.2, pan: side, slide: 0.3, attack: 0.002 });
  return swell(hall(sound, 2.6, 0.5), (t) => Math.min(1, (3 - t) / 1.2));
}

/** A pop of the fire: a snap, and sparks after it. */
function pop(rand) {
  const sound = quiet(0.9);
  const side = pan(rand, 0.6);
  puff(sound, rand, 0.005, { low: 250, high: pitch(rand, 1800, 5000), fade: between(rand, 0.006, 0.02), gain: 0.8, pan: side });
  for (let n = Math.floor(rand() * 7); n > 0; n--) puff(sound, rand, 0.03 + rand() ** 2 * 0.5, { low: 900, high: 7000, fade: 0.002, gain: between(rand, 0.1, 0.4), pan: side });
  return sound;
}

/** One frog says it twice or more: a run of quick pulses, each ringing in its throat. */
function croak(sound, rand, at, { throat, beat, pulses, gain, side }) {
  for (let i = 0; i < pulses; i++) {
    const level = gain * Math.sin((Math.PI * (i + 0.7)) / (pulses + 0.4)) ** 0.7;
    const t = at + (i * (1 + 0.004 * i)) / beat;
    ring(sound, t, { hz: throat * (1 + 0.012 * i), fade: 0.006, gain: level, pan: side, attack: 0.001 });
    ring(sound, t, { hz: throat * 2.35, fade: 0.004, gain: level * 0.4, pan: side, attack: 0.001 });
    ring(sound, t, { hz: throat * 0.5, fade: 0.008, gain: level * 0.3, pan: side, attack: 0.002 });
  }
}

/** A frog nearby. */
function call(rand) {
  const sound = quiet(1.4);
  const frog = { throat: pitch(rand, 480, 900), beat: between(rand, 36, 52), side: pan(rand, 0.6), pulses: 10 + Math.floor(rand() * 6), gain: 0.22 };
  croak(sound, rand, 0.02, frog);
  if (rand() < 0.6) croak(sound, rand, 0.55, { ...frog, gain: 0.16 });
  return sound;
}

/** How long the breath numbered `i` is: some are short, some deep. */
const breathOf = (i) => 2.5 + i * 0.13;
/**
 * A cat breathes in and out, and its throat opens some twenty-five times a second as it does: a thud each, with the
 * rasp of the breath behind it. No two breaths have the same length, pitch or strength.
 */
function breath(rand, i) {
  const long = breathOf(i);
  const cat = quiet(4);
  const body = between(rand, 0.9, 1.12);
  const inward = between(rand, 0.44, 0.5) * long;
  const strength = between(rand, 0.6, 0.9);
  for (const [from, length, beat, gain] of [
    [0.03, inward - 0.12, between(rand, 21.5, 24.5), strength],
    [inward, long - inward - 0.03, between(rand, 24.5, 28), 1],
  ]) {
    for (let t = 0; t < length; t += between(rand, 0.93, 1.07) / (beat * (1.06 - (0.12 * t) / length))) {
      const level = gain * Math.sin((Math.PI * (t + 0.06)) / (length + 0.12)) ** 0.6 * between(rand, 0.65, 1);
      const at = from + t;
      const throat = body * between(rand, 0.95, 1.05);
      ring(cat, at, { hz: 105 * throat, fade: between(rand, 0.008, 0.013), gain: level * 0.6, attack: 0.004 });
      ring(cat, at + 0.002, { hz: 235 * throat, fade: 0.007, gain: level * 0.45, pan: -0.15, attack: 0.002 });
      ring(cat, at + 0.003, { hz: 460 * throat, fade: 0.004, gain: level * between(rand, 0.1, 0.35), pan: 0.15, attack: 0.001 });
      puff(cat, rand, at, { low: 220, high: between(rand, 1000, 2000), fade: between(rand, 0.006, 0.014), gain: level * 0.8, attack: 0.002 });
    }
  }
  const rasp = shape(hiss(rand, 4, 0.4), [['band', 520 * body, 0.8]], true);
  swell(rasp, (t) => (t < long ? 0.05 * Math.abs(Math.sin((Math.PI * t) / inward)) * (t < inward ? strength : 1) : 0));
  return shape(add(cat, rasp), [['over', 60]], true);
}

export const SOUNDS = {
  rain: {
    name: 'Rain',
    make(rand, part) {
      const far = shape(hiss(rand, 30 * part, 0.9), [['band', 1300, 0.2], ['under', 6500, 0.6]]);
      const near = quiet(24 * part);
      drops(near, rand, 24 * part, 520, { low: 900, high: 4800, fade: [0.001, 0.005], gain: 0.9 });
      drops(near, rand, 24 * part, 60, { low: 220, high: 900, fade: [0.004, 0.014], gain: 1.7 });
      bubbles(near, rand, 24 * part, 26, { low: 900, high: 3800, gain: 0.16 });
      return { beds: [near, scaled(far, 0.2)] };
    },
    sway: (rand, seconds) => {
      const g = gusts(rand, seconds, 25);
      return [(t) => 0.8 + 0.45 * g(t), (t) => 0.7 + 0.7 * g(t)];
    },
  },
  roof: {
    name: 'Tin roof',
    make(rand, part) {
      // Every drop strikes the same sheets, so all ring at the sheets' own pitches.
      const sheets = many(9, () => ({ hz: pitch(rand, 210, 1500), pan: pan(rand) }));
      const near = quiet(24 * part);
      scatter(rand, 24 * part, 330, (at) => {
        const gain = nearness(rand, 1, 7);
        const sheet = sheets[Math.floor(rand() * sheets.length)];
        for (const turn of [1, 1.83, 2.71]) ring(near, at, { hz: sheet.hz * turn * between(rand, 0.985, 1.015), fade: 0.016 / turn, gain: (gain * 0.5) / turn, pan: sheet.pan });
        puff(near, rand, at, { low: 500, high: 4500, fade: 0.0016, gain: gain * 0.9, pan: sheet.pan });
      });
      const drum = shape(hiss(rand, 30 * part, 0.6), [['band', 330, 0.5], ['peak', 820, 2, 4], ['under', 3000]]);
      return { beds: [shape(near, [['over', 90]]), scaled(drum, 0.55)] };
    },
    sway: (rand, seconds) => {
      const g = gusts(rand, seconds, 30);
      return [(t) => 0.8 + 0.5 * g(t), (t) => 0.75 + 0.6 * g(t)];
    },
  },
  thunder: {
    name: 'Thunder',
    bank: { count: 6, long: ROLL, make: roll },
    make(rand, part) {
      const sky = shape(pink(rand, 30 * part, 0.7), [['under', 260], ['over', 50]]);
      const rain = shape(hiss(rand, 20 * part, 1), [['band', 900, 0.4], ['under', 2200]]);
      return { beds: [scaled(sky, 0.5), scaled(rain, 0.03)] };
    },
    sway: (rand, seconds) => {
      const g = gusts(rand, seconds, 20);
      return [(t) => 0.4 + 1.2 * g(t), () => 1];
    },
    plan: strewn(13, 24, [0.3, 0.55]),
  },
  waves: {
    name: 'Waves',
    bank: { count: 6, long: WAVE, make: (rand, i) => wave(rand, 0.65 + i * 0.09) },
    make(rand, part) {
      const sea = shape(pink(rand, 30 * part, 0.8), [['under', 700], ['over', 70]]);
      const foam = shape(hiss(rand, 24 * part, 1), [['band', 2400, 0.4]]);
      return { beds: [scaled(sea, 0.42), scaled(foam, 0.03)] };
    },
    sway: (rand, seconds) => {
      const g = gusts(rand, seconds, 18);
      return [(t) => 0.6 + 0.8 * g(t), (t) => 0.5 + g(t)];
    },
    // They come in sets: some small ones, then a few larger. One wave always runs over the end of a chapter into the next.
    plan(rand, seconds) {
      const found = [{ i: 2, at: seconds - 4, gain: 0.8, turned: false }];
      let set = Math.floor(rand() * 5);
      for (let at = 5; at < seconds - 4 - 8; at += between(rand, 7.5, 11.5)) {
        const large = set++ % 6 > 3;
        found.push({ i: Math.floor(rand() * 3) + (large ? 3 : 0), at, gain: between(rand, 0.65, 1), turned: rand() < 0.5 });
      }
      return found;
    },
  },
  stream: {
    name: 'Stream',
    make(rand, part) {
      const near = quiet(24 * part);
      bubbles(near, rand, 24 * part, 95, { low: 420, high: 2600, gain: 0.34, turns: 9, slide: 0.25 });
      // Where the water falls over a stone the bubbles come in bursts.
      for (let n = 0; n < 60 * part; n++) {
        const at = rand() * 24 * part;
        const hz = pitch(rand, 350, 1100);
        for (let k = 3 + Math.floor(rand() * 6), t = 0; k > 0; k--, t += between(rand, 0.02, 0.09))
          ring(near, at + t, { hz: hz * between(rand, 0.8, 1.6), fade: between(rand, 0.008, 0.02), gain: 0.13, pan: pan(rand, 0.6), slide: 0.3, attack: 0.0015 });
      }
      const flow = shape(hiss(rand, 30 * part, 0.8), [['band', 850, 0.5], ['under', 4500]]);
      const line = wander(rand, 30 * part, 3);
      return { beds: [near, swell(scaled(flow, 0.13), (t) => 1 + 0.25 * line(t))] };
    },
    sway: (rand, seconds) => {
      const g = gusts(rand, seconds, 14);
      return [(t) => 0.75 + 0.6 * g(t), (t) => 0.9 + 0.25 * g(t)];
    },
  },
  drips: {
    name: 'Cave drips',
    bank: { count: 12, long: 3, make: drip },
    make(rand, part) {
      const air = shape(pink(rand, 30 * part, 0.9), [['under', 500], ['over', 90], ['peak', 210, 3, 6]]);
      const trickle = quiet(24 * part);
      bubbles(trickle, rand, 24 * part, 9, { low: 700, high: 2400, gain: 0.05, turns: 10, slide: 0.3 });
      return { beds: [hall(trickle, 2.6, 0.8), scaled(air, 0.13)] };
    },
    plan: strewn(0.4, 3.2, [0.18, 0.5]),
  },
  wind: {
    name: 'Wind',
    make(rand, part) {
      const low = shape(pink(rand, 30 * part, 0.6), [['under', 380], ['over', 55]]);
      const middle = shape(pink(rand, 24 * part, 0.8), [['band', 520, 1.1], ['peak', 760, 5, 7]]);
      // It whistles round an edge, and the pitch of that is higher in a stronger gust: two whistles, one over the other.
      const howl = add(shape(hiss(rand, 20 * part, 0.5), [['band', 410, 14]]), shape(hiss(rand, 20 * part, 0.5), [['band', 575, 18]]));
      const high = shape(hiss(rand, 30 * part, 1), [['band', 2300, 0.5], ['under', 6000]]);
      return { beds: [low, middle, howl, scaled(high, 0.35)] };
    },
    sway: (rand, seconds) => {
      const g = gusts(rand, seconds, 11);
      return [(t) => 0.35 + 1.1 * g(t), (t) => 0.12 + 1.5 * g(t) ** 1.6, (t) => 1.5 * g(t) ** 2.6, (t) => 0.7 * g(t) ** 2.4];
    },
  },
  leaves: {
    name: 'Leaves',
    make(rand, part) {
      const rustle = (seconds, rate, low, high) => {
        const sound = quiet(seconds);
        scatter(rand, seconds, rate, (at) => puff(sound, rand, at, { low: low * between(rand, 0.7, 1.4), high: pitch(rand, high * 0.6, high * 1.4), fade: pitch(rand, 0.004, 0.03), gain: nearness(rand, 1, 5), pan: pan(rand), attack: between(rand, 0.001, 0.008) }));
        return sound;
      };
      const air = shape(pink(rand, 30 * part, 0.7), [['band', 420, 0.6]]);
      return { beds: [rustle(20 * part, 420, 1100, 4300), rustle(15 * part, 160, 600, 2600), scaled(air, 0.6)] };
    },
    sway: (rand, seconds) => {
      const g = gusts(rand, seconds, 9);
      return [(t) => 0.1 + 1.6 * g(t) ** 1.7, (t) => 0.25 + 0.9 * g(t), (t) => 0.4 + 0.8 * g(t)];
    },
  },
  fire: {
    name: 'Fire',
    bank: { count: 10, long: 1, make: pop },
    make(rand, part) {
      const flicker = wander(rand, 30 * part, 0.9);
      const roar = swell(shape(pink(rand, 30 * part, 0.6), [['under', 420], ['over', 60]]), (t) => 1 + 0.45 * flicker(t));
      const air = shape(hiss(rand, 20 * part, 0.9), [['band', 1700, 0.5]]);
      const crackle = quiet(24 * part);
      for (let n = 0; n < 75 * part; n++) {
        const at = rand() * 24 * part;
        const side = pan(rand, 0.6);
        const size = nearness(rand, 1, 4);
        for (let k = 1 + Math.floor(rand() ** 2 * 14), t = 0; k > 0; k--, t += -Math.log(1 - rand()) * 0.03)
          puff(crackle, rand, at + t, { low: 700, high: pitch(rand, 2500, 9000), fade: pitch(rand, 0.0008, 0.005), gain: size * between(rand, 0.3, 1) * 0.75, pan: side });
      }
      return { beds: [scaled(roar, 0.55), crackle, scaled(air, 0.022)] };
    },
    sway: (rand, seconds) => {
      const g = gusts(rand, seconds, 12);
      return [(t) => 0.7 + 0.7 * g(t), (t) => 0.5 + 1.1 * g(t), () => 1];
    },
    plan: strewn(0.8, 7, [0.35, 0.9]),
  },
  crickets: {
    name: 'Crickets',
    beat: true,
    make(rand, part) {
      // Each cricket keeps its own time, and the bed holds a whole number of its chirps.
      const near = quiet(24);
      for (const { hz, chirps, gain, side } of [
        { hz: 4150, chirps: 55, gain: 0.2, side: -0.5 },
        { hz: 4420, chirps: 47, gain: 0.13, side: 0.6 },
        { hz: 3900, chirps: 61, gain: 0.08, side: 0.1 },
        { hz: 4650, chirps: 41, gain: 0.05, side: -0.9 },
      ])
        for (let i = 0; i < chirps; i++) {
          const at = ((i + between(rand, -0.05, 0.05) + 1) * 24) / chirps;
          const loud = gain * between(rand, 0.75, 1);
          for (let k = 0; k < 3 + (i % 5 === 0 ? 1 : 0); k++) ring(near, at + k * 0.034, { hz: hz * (1 + 0.004 * k), fade: 0.007, gain: loud * (0.6 + 0.2 * Math.min(2, k)), pan: side, attack: 0.007 });
        }
      // The field behind them: so many that they are one shimmer.
      const field = shape(hiss(rand, 30 * part, 1), [['band', 3500, 9], ['band', 3800, 5]]);
      const pulse = wander(rand, 30 * part, 0.15);
      swell(field, (t, side) => 1 + 0.4 * pulse(t + side * 0.31));
      const night = shape(pink(rand, 20 * part, 0.8), [['under', 600], ['over', 90]]);
      return { beds: [near, scaled(field, 0.045), scaled(night, 0.07)] };
    },
    sway: (rand, seconds) => {
      const g = gusts(rand, seconds, 25);
      return [(t) => 0.75 + 0.5 * g(t), (t) => 0.7 + 0.6 * g(t), () => 1];
    },
  },
  frogs: {
    name: 'Frogs',
    bank: { count: 8, long: 1.4, make: call },
    make(rand, part) {
      const pond = quiet(30);
      for (let n = 0; n < 13; n++) {
        const calls = 7 + Math.floor(rand() * 7);
        const gain = 0.16 * nearness(rand, 1, 4);
        const frog = { throat: pitch(rand, 520, 1250), beat: between(rand, 34, 62), side: pan(rand) };
        const pulses = 6 + Math.floor(rand() * 9);
        for (let i = 0; i < calls; i++) croak(pond, rand, ((i + between(rand, -0.25, 0.25) + 1) * 30) / calls, { ...frog, pulses, gain: gain * between(rand, 0.6, 1) });
      }
      const water = shape(pink(rand, 30 * part, 0.9), [['band', 480, 0.4]]);
      bubbles(water, rand, 30 * part, 3, { low: 400, high: 1100, gain: 0.05 });
      const reeds = shape(hiss(rand, 24 * part, 1), [['band', 3300, 3]]);
      return { beds: [shape(hall(pond, 0.9, 0.35), [['over', 120]]), scaled(water, 0.09), scaled(reeds, 0.012)] };
    },
    sway: (rand, seconds) => {
      const g = gusts(rand, seconds, 15);
      return [(t) => 0.5 + 1.1 * g(t), () => 1, (t) => 0.6 + 0.8 * g(t)];
    },
    plan: strewn(1.5, 9, [0.3, 0.7]),
  },
  purr: {
    name: 'Cat',
    bank: { count: 11, long: 4, make: breath },
    make: (rand, part) => ({ beds: [scaled(shape(pink(rand, 30 * part, 0.5), [['band', 260, 0.7]]), 0.05)] }),
    // One breath after another, with a rest between, and now and then a long one.
    plan(rand, seconds, { count, long }) {
      const found = [];
      for (let at = 0.2, last = -1; at + long < seconds; ) {
        const i = (last + 1 + Math.floor(rand() * (count - 1))) % count;
        found.push({ i, at, gain: between(rand, 0.65, 1), turned: false });
        at += breathOf(i) + (rand() < 0.12 ? between(rand, 0.6, 1.4) : between(rand, 0.02, 0.35));
        last = i;
      }
      return found;
    },
  },
  train: {
    name: 'Night train',
    beat: true,
    make(rand, part) {
      const wheels = quiet(40);
      // The joints in the rails: two axles, a gap, two more, seventeen times in forty seconds. Rounded, as heard from a bunk.
      const beat = 40 / 17;
      for (let joint = 0; joint < 17; joint++)
        for (const [k, gap] of [0, 0.21, 0.92, 1.13].entries()) {
          const at = joint * beat + gap + between(rand, 0, 0.008);
          const gain = (k % 2 ? 0.75 : 1) * between(rand, 0.8, 1);
          const side = k < 2 ? -0.25 : 0.25;
          ring(wheels, at, { hz: 92, fade: 0.05, gain: gain * 0.55, pan: side, attack: 0.004 });
          ring(wheels, at, { hz: 228, fade: 0.025, gain: gain * 0.3, pan: side, attack: 0.003 });
          puff(wheels, rand, at, { low: 150, high: 1300, fade: 0.02, gain: gain * 0.7, pan: side, attack: 0.002 });
        }
      const rumble = shape(pink(rand, 30 * part, 0.6), [['under', 330], ['over', 45], ['peak', 118, 2, 5]]);
      const line = wander(rand, 30 * part, 2);
      const air = shape(hiss(rand, 24 * part, 0.9), [['band', 900, 0.5]]);
      return { beds: [wheels, swell(scaled(rumble, 0.75), (t) => 1 + 0.2 * line(t)), scaled(air, 0.03)] };
    },
    sway: (rand, seconds) => {
      const g = gusts(rand, seconds, 30);
      return [(t) => 0.8 + 0.4 * g(t), (t) => 0.75 + 0.6 * g(t), (t) => 0.7 + 0.7 * g(t)];
    },
  },
  fan: {
    name: 'Fan',
    beat: true,
    make(rand, part) {
      const air = shape(hiss(rand, 24 * part, 0.7), [['band', 620, 0.45], ['under', 3800], ['peak', 240, 2, 4]]);
      // Three blades at eleven turns a second push the air in pulses, and the motor hums under them.
      swell(air, (t, side) => 1 + 0.09 * Math.sin(2 * Math.PI * 33 * t + side) + 0.05 * Math.sin(2 * Math.PI * 11 * t));
      const hum = quiet(30);
      for (const [turns, gain] of [[3598, 0.05], [3600, 0.05], [7200, 0.03], [7197, 0.022], [10800, 0.012]])
        drone(hum, turns, [gain, gain], 0.4);
      return { beds: [scaled(air, 0.4), hum] };
    },
  },
  plane: {
    name: 'Cabin',
    beat: true,
    make(rand, part) {
      const engines = shape(pink(rand, 30 * part, 0.5), [['under', 480], ['over', 40], ['peak', 105, 3, 6]]);
      const vents = shape(hiss(rand, 24 * part, 0.9), [['band', 1500, 0.4], ['under', 5000]]);
      const hum = quiet(20);
      // Two engines never turn quite alike, so their hums beat slowly.
      for (const [turns, gain, lean] of [[1960, 0.05, 0.7], [1967, 0.05, 1.3], [3920, 0.022, 1.2], [3933, 0.022, 0.8]])
        drone(hum, turns, [gain * lean, gain * (2 - lean)]);
      return { beds: [engines, scaled(vents, 0.085), hum] };
    },
    sway: (rand, seconds) => {
      const g = gusts(rand, seconds, 40);
      return [(t) => 0.85 + 0.35 * g(t), () => 1, () => 1];
    },
  },
  white: { name: 'White noise', make: (rand, part) => steady(hiss(rand, 40 * part, 0.8)) },
  pink: { name: 'Pink noise', make: (rand, part) => steady(shape(pink(rand, 40 * part, 0.8), [['over', 20]])) },
  // Six decibels an octave: twice as steep as pink.
  brown: { name: 'Brown noise', make: (rand, part) => steady(shape(fallen(hiss(rand, 40 * part, 0.8)), [['over', 25]])) },
};

const seedOf = (id) => [...id].reduce((seed, letter) => (seed * 31 + letter.charCodeAt(0)) | 0, 7);
/** A sound's beds, and any one of its bank: the same every time. */
export const bedsOf = (id, part = 1) => SOUNDS[id].make(chance(seedOf(id)), part).beds;
export const oneOf = (id, i) => SOUNDS[id].bank.make(chance(seedOf(id) + 101 * (i + 1)), i);
