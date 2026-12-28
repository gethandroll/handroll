// One flight of Westering: how the glider moves, what it picks up and what brings it down. A flight is a plain object of
// numbers, so one closed in the middle is kept as text and goes on exactly as it was. No page, no clock, no Math.random.
import { REACH, WINGS, createChain, lerp, smooth } from './islands.js';

export const HZ = 60;
const DT = 1 / HZ;
/** The pull down, in metres a second each second: a little over the world's, so that a dive has weight. */
const G = 12;
/** What of it a glider gains along a steep path: more still, so that a dive is felt and a swoop is high. */
const FALL = 16;
/** The speed it flies by itself, in metres a second. */
export const TRIM = 28;
/** The seconds of light a flight starts with, and the most it can hold. */
export const LIGHT = 130;
/** How near a glider takes a spark, and goes through a hoop. */
const TAKE = 13;
export const HOOP = 31;
/** Below this speed the sea keeps the glider, and below the other the ground does. */
const HELD = 30;
const STOPS = 18;
/** The seconds of light it takes to run and leap off again. */
export const LEAP = 15;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** The marks a flight can earn. Each gives a sail. */
export const MARKS = ['skim', 'cloud', 'stone', 'vent', 'canyon', 'weave', 'rain', 'fast', 'strings', 'night', 'far5', 'far10'];

/** A new flight over the islands of `number`. `calm` has no end. */
export function newFlight(number, { calm = false } = {}) {
  return {
    number,
    calm,
    t: 0,
    x: 0,
    y: 134,
    s: 0,
    v: 27,
    climb: -0.06, // the angle of its path, up from level, in radians
    head: 0, // the way it heads, to the right of straight on, in radians
    bank: 0,
    load: 1, // how hard the wings carry, 1 in level flight
    far: 0,
    light: LIGHT,
    wings: 'tern',
    lantern: true, // it lifts the glider up once, when it would come down; a hoop gives another
    taken: [], // sparks taken on the islands near by, each `island * 1000 + string * 100 + place`
    whole: 0, // strings taken whole
    sparks: 0,
    skips: 0,
    held: 0, // steps the thumb's last word still counts
    knocks: 0,
    leaps: 0,
    rest: 0, // steps before the ground can knock it again
    skim: 0, // metres flown low over the sea in one go
    whale: 0, // the island before which one last threw it up
    dark: 0, // metres flown since the sun set
    marks: [],
    over: null, // 'sea' or 'land' once it is down
  };
}

/**
 * Flies `flight` one step over `chain`. `stick.x` leans it, from -1 left to 1 right; `stick.y` is 1 for a full dive and -1
 * to hold the nose up; 0 leaves it to the glider, which climbs while it has speed to spare. `on(what, more)` hears what happened.
 */
export function step(flight, chain, stick, on = () => {}) {
  if (flight.over) return;
  const f = flight;
  const wings = WINGS[f.wings];
  const sun = f.light / LIGHT;
  const air = chain.air(f.x, f.y, f.s, sun, AIR);
  f.t++;
  if (!f.calm) {
    if (f.light > 0 && f.light <= DT) on('sunset');
    f.light = Math.max(0, f.light - DT);
  }

  // Leaning turns it, the slower the wider: speed is weight. Let go of, it comes level and heads for the sun again.
  // What it does by itself near hills and hoops it does for a pilot: long untouched, it only glides.
  if (Math.abs(stick.x) > 0.1 || Math.abs(stick.y) > 0.1) f.held = 5 * HZ;
  else if (f.held > 0) f.held--;
  const lean = stick.x * 1.08;
  f.bank += (lean - f.bank) * Math.min(1, DT * 6.5 * wings.turn);
  let turn = ((G * Math.tan(f.bank)) / Math.max(20, f.v)) * wings.turn;
  const MOST = 1.05;
  if (turn * f.head > 0) turn *= Math.max(0, 1 - (f.head / MOST) ** 2);
  // Close before a pair of hoops it heads for the nearer one instead.
  if (Math.abs(stick.x) < 0.04) turn -= (f.head - (f.held > 0 ? hoopward(f, chain) : 0)) * 0.6;
  // Far out to one side the wind brings it back to the chain.
  const out = f.x - chain.middle(f.s);
  const beyond = Math.max(0, Math.abs(out) - REACH) / 60;
  if (beyond > 0) turn -= Math.sign(out) * Math.min(2, beyond) * (f.head * out > -0.2 ? 0.9 : 0);
  f.head = clamp(f.head + turn * DT, -MOST, MOST);

  // Left alone, speed to spare becomes height, and too little speed drops the nose.
  // Level, it falls by the angle that makes up for its drag: with wings that drag less, by a flatter one.
  const thin = 700 / (f.v * f.v) / wings.glide;
  const thick = (f.v * f.v * 4.7e-4) / wings.fast;
  let want = -(thin + thick) / FALL + clamp((f.v - TRIM) * 0.026, -0.4, 0.78);
  if (stick.y > 0) want = lerp(want, -0.98, stick.y);
  else if (stick.y < 0) want += -stick.y * 0.34 * smooth(17, 27, f.v);
  // Close over land it lifts its nose to the slope by itself, unless it is made to dive.
  const ground = chain.ground(f.x, f.s);
  const over = f.y - ground;
  if (ground > 0 && over < 34 && stick.y < 0.5 && f.held > 0) {
    const reach = Math.max(16, f.v * 0.7);
    const slope = Math.atan2(chain.ground(f.x + Math.sin(f.head) * reach, f.s + Math.cos(f.head) * reach) + 7 - f.y, reach);
    want = lerp(want, Math.max(want, Math.min(slope, 0.75)), (1 - over / 34) * 2 > 1 ? 1 : (1 - over / 34) * 2);
  }
  // Wings carry with the square of the speed, so a fast glider pulls up hard and a slow one can hardly.
  // Under 18 metres a second they do not carry it at all, and the nose falls until it has speed again.
  const up = (G * (Math.min(4.6, (f.v / 18) ** 2) - Math.cos(f.climb))) / f.v;
  const rate = clamp((want - f.climb) * 3.4, -Math.max(0.55, 1.5 - f.v * 0.008), up);
  f.climb = clamp(f.climb + rate * DT, -1.05, 0.95);
  const load = clamp((1 + (f.v * rate) / G) / Math.max(0.5, Math.cos(f.bank)), 0, 5);
  f.load += (load - f.load) * 0.18;

  // Low over the sea it rides on the air under its wings.
  const low = ground < 0 && f.y < 13 ? 1 - smooth(5, 13, f.y) : 0;
  const drag = (thin * Math.min(4, 0.82 + 0.18 * f.load * f.load) + thick) * (1 - low * 0.62);
  f.v = clamp(f.v - (FALL * Math.sin(f.climb) + drag) * DT, 12, 95);

  const flat = f.v * Math.cos(f.climb);
  let rise = air.y;
  if (rise > 0) rise *= wings.warm;
  else if (f.wings === 'petrel' && air.rain > 0) rise = Math.abs(rise);
  f.x += (flat * Math.sin(f.head) + air.x * 0.35) * DT;
  const on_ = (flat * Math.cos(f.head) + air.s) * DT;
  f.s += on_;
  f.y += (f.v * Math.sin(f.climb) + rise) * DT;

  // Above the clouds there is nothing to hold it up.
  if (f.y > 400) f.y -= (f.y - 400) * 0.6 * DT;

  if (f.rest > 0) f.rest--;
  touch(f, chain, on);
  gather(f, chain, on);

  f.far = Math.max(f.far, f.s);
  // Marks.
  const mark = (name) => {
    if (f.calm || f.marks.includes(name)) return;
    f.marks.push(name);
    on('mark', name);
  };
  if (ground < 0 && f.y < 9) f.skim += on_;
  else f.skim = 0;
  if (f.skim >= 300) mark('skim');
  if (f.light === 0) f.dark += Math.max(0, on_);
  if (f.dark >= 1000) mark('night');
  if (f.v >= 70) mark('fast');
  if (f.skips >= 3) mark('stone');
  if (f.whole >= 5) mark('strings');
  if (f.far >= 5000) mark('far5');
  if (f.far >= 10000) mark('far10');
  const o = chain.near(f.s);
  for (const island of [o, chain.at(o.i + 1)]) {
    for (const w of island.warm) {
      const inside = (f.x - w.x) ** 2 + (f.s - w.s) ** 2 < w.r * w.r;
      if (inside && !w.whale && f.y > w.top - 55) mark('cloud');
      if (inside && w.vent && f.y > 160) mark('vent');
      if (inside && w.whale && f.y < 70 && f.whale !== island.i) {
        // Whoever comes low over a whale is thrown up by its breath.
        f.whale = island.i;
        f.v = Math.max(f.v, 40);
        f.climb = Math.max(f.climb, 0.62);
        on('whale');
      }
    }
    const w = island.rain;
    if (w && Math.hypot(f.x - w.x, f.s - w.s) < w.r * 0.6) mark('rain');
  }
}
/** The way to the nearer hoop of a pair not far ahead and not far aside, or straight on. */
function hoopward(f, chain) {
  const o = chain.near(f.s);
  for (const { gate } of [o, chain.at(o.i + 1)]) {
    const ahead = gate ? gate.s - f.s : 0;
    if (ahead < 12 || ahead > 280) continue;
    const x = Math.abs(gate.at[0] - f.x) < Math.abs(gate.at[1] - f.x) ? gate.at[0] : gate.at[1];
    if (Math.abs(x - f.x) < 75) return Math.atan2(x - f.x, ahead);
  }
  return 0;
}
const AIR = { x: 0, y: 0, s: 0, warm: 0, rain: 0 };

/** The sea and the ground: each throws a quick glider off at a cost in speed, and keeps a slow one. */
function touch(f, chain, on) {
  const ground = chain.ground(f.x, f.s);
  const sea = ground < 0.4;
  const floor = sea ? 0.8 : ground + 3;
  if (f.y > floor) return;
  if (f.lantern && !f.calm) {
    // The lantern burns up at the last moment, and its warm air is a second chance.
    f.lantern = false;
    f.y = floor + 0.5;
    f.v = Math.max(f.v, 48);
    f.climb = 0.85;
    on('lantern');
    return;
  }
  f.y = floor;
  if (f.calm && f.v < HELD + 8) {
    // A calm flight is given back to the air.
    f.v = 44;
    f.climb = 0.6;
    on('breath');
    return;
  }
  if (sea) {
    if (f.v < HELD) return down(f, 'sea', on);
    const steep = Math.min(1, Math.max(0, -f.climb));
    f.v *= (f.wings === 'petrel' ? 0.93 : 0.8) - steep * 0.22;
    f.climb = Math.max(0.16, Math.abs(f.climb) * 0.45);
    f.y += 0.4;
    f.skips++;
    on('skip', f.v);
    return;
  }
  // Ground: along the slope ahead and away from a face too steep to climb.
  const dx = (chain.ground(f.x + 8, f.s) - chain.ground(f.x - 8, f.s)) / 16;
  const ds = (chain.ground(f.x, f.s + 8) - chain.ground(f.x, f.s - 8)) / 16;
  const ahead = dx * Math.sin(f.head) + ds * Math.cos(f.head);
  if (f.rest === 0) {
    const into = clamp(ahead - Math.tan(f.climb), 0, 2);
    f.v *= 0.94 - into * 0.14;
    f.knocks++;
    f.rest = 24;
    on('knock', into);
    if (f.v < STOPS && !f.calm) {
      // On land the pilot runs and leaps off again, for as long as there is light to run by.
      if (f.light < LEAP) return down(f, 'land', on);
      f.light -= LEAP;
      f.leaps++;
      f.v = 33;
      f.climb = Math.max(0.5, Math.min(0.9, Math.atan(ahead) + 0.35));
      f.y += 2;
      on('leap');
      return;
    }
  }
  f.v = Math.max(f.v, 14);
  f.climb = clamp(Math.max(f.climb, Math.atan(ahead) + 0.12), -0.9, 0.95);
  if (ahead > 0.6) {
    const side = Math.abs(dx) > 0.1 ? -Math.sign(dx) : f.x < chain.middle(f.s) ? -1 : 1;
    f.head = clamp(f.head + side * 0.05, -1.05, 1.05);
  }
}

function down(f, where, on) {
  f.over = where;
  f.far = Math.max(f.far, f.s);
  on('down', where);
}

/** Sparks and hoops. A spark holds the sun up a moment; a whole string gives a push. */
function gather(f, chain, on) {
  const o = chain.near(f.s);
  for (const island of [chain.at(Math.max(0, o.i - 1)), o, chain.at(o.i + 1)]) {
    island.strings.forEach((string, j) => {
      const first = string.sparks[0].s - 40;
      const last = string.sparks.at(-1).s + 40;
      if (f.s < Math.min(first, last) || f.s > Math.max(first, last)) return;
      string.sparks.forEach((p, k) => {
        if (Math.abs(p.s - f.s) > TAKE) return;
        const id = island.i * 1000 + j * 100 + k;
        if (Math.abs(p.x - f.x) > TAKE || Math.abs(chain.sparkY(p) - f.y) > TAKE || f.taken.includes(id)) return;
        f.taken.push(id);
        f.sparks++;
        const base = island.i * 1000 + j * 100;
        const got = f.taken.filter((n) => n >= base && n < base + 100).length;
        if (!f.calm) f.light = Math.min(LIGHT, f.light + 1.8);
        const whole = got === string.sparks.length;
        if (whole) {
          f.whole++;
          f.v = Math.min(90, f.v + 9);
          if (!f.calm) {
            f.light = Math.min(LIGHT, f.light + 6);
            for (const [shape, mark] of [['canyon', 'canyon'], ['weave', 'weave']])
              if (string.shape === shape && !f.marks.includes(mark)) {
                f.marks.push(mark);
                on('mark', mark);
              }
          }
        }
        on('spark', { got, whole, x: p.x, y: chain.sparkY(p), s: p.s });
      });
    });
    const gate = island.gate;
    // Once past a pair, it has been through one or by both.
    if (gate && f.s >= gate.s && f.s - gate.s < 2 && !f.taken.includes(-island.i)) {
      f.taken.push(-island.i);
      const away = gate.at.map((x) => Math.hypot(f.x - x, f.y - gate.y));
      const k = away[0] < away[1] ? 0 : 1;
      if (away[k] < HOOP) {
        f.wings = gate.wings[k];
        f.lantern = true;
        f.v = Math.min(90, f.v + 8);
        on('wings', f.wings);
      } else on('miss', away[k] - HOOP);
    }
  }
  // What lies two islands back is not met again.
  const old = (o.i - 1) * 1000;
  if (f.taken.length > 60) f.taken = f.taken.filter((n) => (n < 0 ? -n >= o.i - 1 : n >= old));
}

const KEYS = Object.entries(newFlight(1));
/** Whether text kept earlier is a flight that can go on: every field there, of its sort, and none past what flying gives. */
export function sound(kept) {
  if (!kept || typeof kept !== 'object' || kept.over) return false;
  for (const [key, first] of KEYS) {
    const value = kept[key];
    if (key === 'over') continue;
    if (Array.isArray(first) ? !Array.isArray(value) : typeof value !== typeof first) return false;
    if (typeof first === 'number' && !Number.isFinite(value)) return false;
  }
  return kept.number >= 1 && Number.isInteger(kept.number) && kept.wings in WINGS && kept.v >= 12 && kept.v <= 95 && Math.abs(kept.head) < 2 && kept.far >= 0;
}

export { createChain };
