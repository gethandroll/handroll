// A road, from a line of text to a point every metre. A road is written as a rally co-driver would read it out:
//
//   s60       straight on for 60 metres
//   r25:90    right, on a circle of 25 metres, through 90 degrees; l13:170 is left
//   g-6       from here on it falls 6 metres in 100; g4 climbs
//   j2:26     a crest 2 metres high and 26 long: taken fast, the car flies
//   w5        from here on, 5 metres from the middle to each side
//   tar, dirt, snow     what the road is made of from here on
//   rails, open         what stands at the edge; openl and openr leave one side open to the drop
import { PI, clamp, cos, sin } from './exact.js';

export const SURFACES = ['tar', 'dirt', 'snow'];
/** Past the road's edge lies this much loose shoulder, then the rail or the drop. */
export const SHOULDER = 1.7;
/** The car starts this far along, rolling, and the road runs on this far past the finish. */
export const START = 24;
export const RUNOUT = 110;

/** The mean of a window of `size` metres round each point: turns a kink into the curve a wheel can follow. */
function eased(values, size) {
  const n = values.length;
  const half = Math.floor(size / 2);
  const sum = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) sum[i + 1] = sum[i] + values[i];
  return Float64Array.from({ length: n }, (_, i) => {
    const from = Math.max(0, i - half);
    const to = Math.min(n, i + half + 1);
    return (sum[to] - sum[from]) / (to - from);
  });
}

/**
 * @param {string} text The road, as above.
 * @returns the road, a point a metre: `x`, `z` and `y` of its middle, `a` the way it heads, `k` how sharply it bends (1 / radius,
 *   right is more than 0), `half` its half width, `on` its surface, `left` and `right` 1 where there is a rail.
 */
export function layRoad(text) {
  const k = [], grade = [], half = [], on = [], left = [], right = [], crests = [];
  let g = 0, w = 5, surface = 0, l = 1, r = 1;
  const add = (metres, bend) => {
    for (let i = 0; i < metres; i++) {
      k.push(bend);
      grade.push(g / 100);
      half.push(w);
      on.push(surface);
      left.push(l);
      right.push(r);
    }
  };
  const parts = text.trim().split(/\s+/);
  // The start and the run-out are laid like the road beside them.
  const first = parts.findIndex((part) => /^[slrj]\d/.test(part));
  for (const part of [...parts.slice(0, first), `s${START}`, ...parts.slice(first), `s${RUNOUT}`]) {
    const [, word, a, b] = /^([a-z]+)(-?[\d.]+)?(?::([\d.]+))?$/.exec(part) ?? [];
    const one = Number(a), two = Number(b);
    if (word === 's') add(Math.round(one), 0);
    else if (word === 'l' || word === 'r') add(Math.round((one * two * PI) / 180), ((word === 'r' ? 1 : -1) * two * PI) / 180 / Math.round((one * two * PI) / 180));
    else if (word === 'g') g = one;
    else if (word === 'j') crests.push({ at: k.length, high: one, long: two });
    else if (word === 'w') w = one;
    else if (SURFACES.includes(word)) surface = SURFACES.indexOf(word);
    else if (word === 'rails') l = r = 1;
    else if (word === 'open') l = r = 0;
    else if (word === 'openl' || word === 'openr') {
      l = word === 'openl' ? 0 : 1;
      r = 1 - l;
    }
    else throw new Error(`road: "${part}" is no part of a road`);
  }
  const n = k.length;
  const road = {
    n, on: Uint8Array.from(on), left: Uint8Array.from(left), right: Uint8Array.from(right),
    k: eased(k, 13), half: eased(half, 21), crests,
    x: new Float64Array(n), y: new Float64Array(n), z: new Float64Array(n), a: new Float64Array(n), tx: new Float64Array(n), tz: new Float64Array(n),
    finish: n - RUNOUT,
  };
  const slope = eased(eased(grade, 31), 21);
  let x = 0, z = 0, y = 0, a = 0;
  for (let i = 0; i < n; i++) {
    road.x[i] = x;
    road.z[i] = z;
    road.y[i] = y;
    road.a[i] = a;
    road.tx[i] = sin(a);
    road.tz[i] = -cos(a);
    const mid = a + road.k[i] / 2;
    x += sin(mid);
    z -= cos(mid);
    y += slope[i];
    a += road.k[i];
  }
  for (const { at, high, long } of crests)
    for (let i = 0; i <= long; i++) if (at + i < n) road.y[at + i] += (high * (1 - cos((i / long) * 2 * PI))) / 2;
  road.splits = [1, 2, 3].map((q) => Math.round(START + ((road.finish - START) * q) / 4));
  return road;
}

/** How sharp a bend is to a driver, from its tightest radius: 1 is a hairpin, 5 is hardly there. */
const GRADES = [17, 26, 40, 62, 100];
/** The bends of a road in order: where each begins, its side and grade, and how far round it goes. For the co-driver's notes. */
export function bendsOf(road) {
  const out = [];
  let bend = null;
  for (let i = START; i < road.finish; i++) {
    const k = road.k[i];
    const side = Math.abs(k) < 0.008 ? 0 : k > 0 ? 1 : -1;
    if (bend && side !== bend.side) {
      if (bend.turn > 0.3) out.push(bend);
      bend = null;
    }
    if (side && !bend) bend = { at: i, side, turn: 0, tight: 0, to: i };
    if (bend) {
      bend.turn += Math.abs(k);
      bend.tight = Math.max(bend.tight, Math.abs(k));
      bend.to = i;
    }
  }
  if (bend && bend.turn > 0.3) out.push(bend);
  for (const b of out) {
    const at = GRADES.findIndex((radius) => 1 / b.tight <= radius);
    b.grade = at < 0 ? 5 : at + 1;
    b.hairpin = b.grade === 1 && b.turn > 1.9;
  }
  return out;
}

/** The nearest two pieces of the road come to each other where they are not neighbours, in metres from edge to edge. */
export function closest(road, apart = 60, step = 3) {
  let least = Infinity;
  for (let i = 0; i < road.n; i += step)
    for (let j = i + apart; j < road.n; j += step) {
      const dx = road.x[i] - road.x[j];
      const dz = road.z[i] - road.z[j];
      const gap = Math.sqrt(dx * dx + dz * dz) - road.half[i] - road.half[j] - 2 * SHOULDER;
      if (gap < least) least = gap;
      // Far apart now, so far apart for as many metres to come.
      else if (gap > 30) j += Math.floor((gap - 30) / step) * step;
    }
  return least;
}

/** Where a point lies along a road, near the place `from`: the metre, the part of the next one, and how far right of the middle. */
export function place(road, x, z, from, out) {
  let i = clamp(from, 0, road.n - 2);
  let t = 0, d = 0, metre = 1, way = 0;
  for (let tries = 0; tries < 40; tries++) {
    const dx = x - road.x[i], dz = z - road.z[i];
    d = dx * -road.tz[i] + dz * road.tx[i];
    // On the inside of a bend a metre of the middle is less than a metre.
    metre = Math.max(0.15, 1 - road.k[i] * d);
    t = (dx * road.tx[i] + dz * road.tz[i]) / metre;
    // Between two points of a bend it can lie past the one and before the other: the first look is kept.
    if (t >= 1 && i < road.n - 2 && way >= 0) i += way = 1;
    else if (t < 0 && i > 0 && way <= 0) i += way = -1;
    else break;
  }
  out.i = i;
  out.t = clamp(t, 0, 1);
  out.d = d;
  out.metre = metre;
  return out;
}
