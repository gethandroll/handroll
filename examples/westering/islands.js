// The islands of Westering and the air over them, made from one number: the same number gives the same islands on every
// phone. No page, no clock and no Math.random, so tests fly it in Node. The screen draws from what is here, so what is
// seen is what lifts, sinks and stops the glider.
//
// Space, in metres: x to the right, y up, s forward, towards the sun. The flight starts at s = 0 off the cliff of the
// first island. Islands never share an s, so a place lies over one island at most.

/** The side of a square of an island's grid. The ground is flat triangles between its corners, here and on the screen. */
export const CELL = 10;
/** How far to each side of the chain the wind lets a glider go. */
export const REACH = 430;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (lo, hi, v) => {
  const t = clamp((v - lo) / (hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
};

/** One number from a few, well mixed. */
export function mix(...parts) {
  let h = 0x9e3779b9;
  for (const p of parts) {
    h = Math.imul(h ^ (p | 0), 0x85ebca6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
  }
  return h >>> 0;
}

/** A stream of numbers in [0, 1). */
export function stream(seed) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.in = (lo, hi) => lo + (hi - lo) * next();
  next.pick = (list) => list[Math.floor(next() * list.length)];
  next.side = () => (next() < 0.5 ? -1 : 1);
  return next;
}

/** The largest number islands are made from. */
export const NUMBERS = 999_999;
/** The number of a day, YYYY-MM-DD: everybody who flies that day has the same. */
export function numberOf(day) {
  let h = 7;
  for (let i = 0; i < day.length; i++) h = mix(h, day.charCodeAt(i));
  return 1 + (h % NUMBERS);
}

// ---- the ground ----

function lattice(seed, i, j) {
  let h = Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1) ^ seed;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}
/** Smooth hills between 0 and 1, about one unit across. */
function noise(seed, x, y) {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const u = x - i;
  const v = y - j;
  const a = u * u * (3 - 2 * u);
  const b = v * v * (3 - 2 * v);
  const top = lattice(seed, i, j) * (1 - a) + lattice(seed, i + 1, j) * a;
  const low = lattice(seed, i, j + 1) * (1 - a) + lattice(seed, i + 1, j + 1) * a;
  return top * (1 - b) + low * b;
}
const rough = (seed, x, y) => noise(seed, x, y) * 0.6 + noise(seed + 1, x * 2.1, y * 2.1) * 0.28 + noise(seed + 2, x * 4.3, y * 4.3) * 0.12;

/**
 * The kinds of island. `size` is half its width, `high` its top. `rise` gives a height from the place on it, `u` across and
 * `v` along, both from -1 to 1 at the shore, `d` from its middle, and `f` a roughness from 0 to 1 there.
 */
export const KINDS = {
  // A long green spine. Wind meets one flank of it and is turned up; behind it the air falls.
  ridge: {
    size: [300, 380],
    high: [110, 170],
    rise: (u, v, d, f, { a, high }) => {
      const across = u * Math.cos(a) - v * Math.sin(a);
      const bend = Math.sin((u * Math.sin(a) + v * Math.cos(a)) * 3) * 0.12;
      return high * Math.exp(-(((across + bend) / 0.3) ** 2)) * (1 - d * d) * (0.72 + f * 0.56);
    },
  },
  // A cone with a mouth that breathes hot air, day and night.
  volcano: {
    size: [300, 360],
    high: [170, 230],
    rise: (u, v, d, f, { high }) => {
      const cone = high * (1 - d) ** 1.35 * (0.85 + f * 0.3);
      const rim = high * 0.62;
      return cone > rim ? rim - (cone - rim) * 1.1 : cone;
    },
  },
  // A ring of sand and palms round a lagoon.
  atoll: {
    size: [300, 380],
    high: [12, 20],
    rise: (u, v, d, f, { high }) => high * 2.6 * Math.exp(-(((d - 0.66) / 0.13) ** 2)) * (f + 0.18) - 5,
  },
  // Pillars of rock standing in the sea, to fly between.
  stacks: {
    size: [300, 360],
    high: [90, 150],
    rise: (u, v, d, f, { pillars, size }) => {
      // They stand on a reef that deepens outwards.
      let h = -8 - 16 * smooth(0.3, 0.9, d + (f - 0.5) * 0.5);
      for (const p of pillars) {
        const r = Math.hypot(u * size - p.x, v * size - p.s) / p.r;
        h = Math.max(h, p.h * (1 - smooth(0.62, 1.12, r + (f - 0.5) * 0.35)) + h * smooth(0.8, 1.6, r));
      }
      return h;
    },
  },
  // White houses on a hill of steps, warm all day.
  town: {
    size: [280, 340],
    high: [60, 95],
    rise: (u, v, d, f, { high }) => {
      const h = high * (1 - d * d) * (0.55 + f * 0.8);
      const step = 11;
      const k = Math.floor(h / step);
      return (k + smooth(0.45, 1, h / step - k)) * step;
    },
  },
  // Red cliffs with a flat top, cut through by a canyon the wind runs down.
  mesa: {
    size: [330, 400],
    high: [95, 130],
    rise: (u, v, d, f, { high, a }) => {
      const wall = high * (0.55 * smooth(0.86, 0.72, d + (f - 0.5) * 0.3) + 0.45 * smooth(0.66, 0.56, d + (f - 0.5) * 0.3));
      const cut = Math.abs(u - Math.sin(v * 2.4 + a * 9) * 0.13);
      const floor = 5 + 4 * f;
      return lerp(Math.min(wall, floor), wall, smooth(0.1, 0.2, cut)) + (d < 0.95 ? 3 * f : 0);
    },
  },
  // Low hills of flowers in stripes.
  fields: {
    size: [300, 380],
    high: [30, 52],
    rise: (u, v, d, f, { high }) => high * (1 - d * d) * (0.35 + f * 1.15),
  },
  // One great mountain with snow. The way past it is round it, or over in what its face gives.
  peaks: {
    size: [330, 400],
    high: [210, 270],
    rise: (u, v, d, f, { high, seed }) => {
      const crag = 1 - Math.abs(noise(seed + 9, u * 2.6, v * 2.6) * 2 - 1);
      return high * (1 - d) ** 1.15 * (0.5 + crag * 0.62 + (f - 0.5) * 0.3);
    },
  },
  // Dunes that hold the heat.
  dunes: {
    size: [300, 380],
    high: [34, 56],
    rise: (u, v, d, f, { high, a }) => {
      const wave = (u * Math.cos(a) + v * Math.sin(a)) * 5 + noise(77, u * 2, v * 2) * 2.4;
      const k = wave - Math.floor(wave);
      return high * (1 - d * d) * (0.3 + 0.7 * (k < 0.72 ? k / 0.72 : (1 - k) / 0.28)) * (0.6 + f * 0.7);
    },
  },
  // Round wooded hills.
  woods: {
    size: [290, 360],
    high: [80, 125],
    rise: (u, v, d, f, { high, seed }) => high * (1 - d * d) * (0.25 + noise(seed + 5, u * 2.2, v * 2.2) * 0.9 + (f - 0.5) * 0.2),
  },
  // Where the flight starts: a green shoulder that ends in a cliff.
  start: {
    size: [280, 280],
    high: [128, 128],
    rise: (u, v, d, f, { high }) => high * (1 - smooth(0.42, 0.98, Math.hypot(u, v + 0.25))) * (0.9 + f * 0.16) * smooth(0.5, 0.36, v) - 26 * smooth(0.4, 0.62, v),
  },
};
/** How far an island comes into the chain, at the earliest: the first are gentle. */
const FROM = { fields: 1, town: 1, dunes: 1, ridge: 1, atoll: 1, woods: 1, mesa: 2, volcano: 3, stacks: 3, peaks: 4 };

/** Fills some rows of an island's grid. The screen has it done a little in each frame; whoever needs a height has all of it done. */
export function grow(island, rows = Infinity) {
  const { n, size, seed, grid, rise } = island;
  for (let end = Math.min(n, island.grown + rows); island.grown < end; island.grown++) {
    const j = island.grown;
    const v = (j * CELL) / size - 1;
    for (let i = 0; i < n; i++) {
      const u = (i * CELL) / size - 1;
      const f = rough(seed, u * 3.1 + 40, v * 3.1 + 40);
      // The shore wanders: the distance from the middle is counted longer in some directions than others.
      const d = Math.hypot(u, v) * (0.9 + (noise(seed + 3, u * 1.9 + 9, v * 1.9 + 9) - 0.5) * 0.42) + 0.04;
      const land = d < 1 ? rise(u, v, d, f, island) : 0;
      // The bottom falls away from the shore, and the edge of the grid is deep.
      const edge = Math.max(Math.abs(u), Math.abs(v));
      grid[j * n + i] = d < 1 ? lerp(land, -30, smooth(0.86, 1, edge)) : lerp(Math.max(-30, (1 - d) * 70), -30, smooth(0.86, 1, edge));
    }
  }
  return island.grown >= n;
}

// ---- the chain ----

/** What a pair of wings does. `glide` divides the drag of slow flight, `fast` that of quick flight; `turn` and `warm` multiply. */
export const WINGS = {
  tern: { glide: 1, fast: 1, turn: 1, warm: 1 },
  heron: { glide: 1.8, fast: 1.15, turn: 0.72, warm: 1 },
  swift: { glide: 0.95, fast: 1.75, turn: 1.3, warm: 1 },
  kite: { glide: 1, fast: 1, turn: 1.1, warm: 1.6 },
  petrel: { glide: 1.1, fast: 1.1, turn: 1.1, warm: 1 },
};
const FOUND = ['heron', 'swift', 'kite', 'petrel'];

const WEATHERS = ['clear', 'breezy', 'showers', 'windy'];

/**
 * The chain a number makes. Islands are made as they are asked for, each from the number and its place in the chain, so a
 * flight taken up again half way has the same ones.
 */
export function createChain(number) {
  const day = stream(mix(number, 1));
  const weather = day.pick(WEATHERS);
  const speed = { clear: day.in(3, 5), breezy: day.in(5, 7.5), showers: day.in(5, 8), windy: day.in(8, 11) }[weather];
  // The wind blows on from behind, or across from one side, never into the glider's face.
  const from = day.side() * day.in(0.15, 1.2);
  const wind = { x: Math.sin(from) * speed, s: Math.cos(from) * speed, speed };
  const look = Math.floor(day() * 6);
  /** @type {any[]} */
  const islands = [];

  function make(i) {
    const r = stream(mix(number, 100 + i));
    const before = islands[i - 1];
    let kind = 'start';
    if (i > 0) {
      const last = islands.slice(-4).map((o) => o.kind);
      kind = r.pick(Object.keys(FROM).filter((k) => FROM[k] <= i && !last.includes(k)));
    }
    const { size: sizes, high, rise } = KINDS[kind];
    const size = Math.round(r.in(...sizes) / CELL) * CELL;
    // The sea between two islands widens, from a hop to a crossing.
    const gap = i === 0 ? 0 : 110 + 840 * Math.min(1, (i - 1) / 14) ** 0.78 + r.in(0, 130);
    const s = i === 0 ? -110 : before.s + before.size + gap + size;
    const x = i === 0 ? 0 : Math.round(clamp(before.x * 0.4 + r.in(-190, 190), -230, 230));
    const n = (2 * size) / CELL + 1;
    const island = {
      i,
      kind,
      x,
      s,
      size,
      gap,
      seed: mix(number, 7, i) >>> 1,
      high: r.in(...high),
      a: r.in(-0.6, 0.6) + (kind === 'dunes' ? 1.2 : 0),
      n,
      grid: new Float32Array(n * n),
      grown: 0,
      rise,
      pillars: [],
      warm: [],
      rain: null,
      gate: null,
      strings: [],
    };
    if (kind === 'stacks') {
      // Pillars far enough apart that a glider fits between any two, with none in the way of every line.
      for (let tries = 0; island.pillars.length < 8 && tries < 200; tries++) {
        const p = { x: r.in(-0.62, 0.62) * size, s: r.in(-0.6, 0.6) * size, r: r.in(34, 52), h: r.in(0.55, 1) * island.high };
        if (island.pillars.every((q) => Math.hypot(p.x - q.x, p.s - q.s) > p.r + q.r + 62)) island.pillars.push(p);
      }
    }
    islands.push(island);
    warmth(island, r);
    if (i > 1 && (weather === 'showers' ? r() < 0.55 : weather === 'windy' ? r() < 0.25 : r() < 0.08)) {
      const side = r.side();
      const wide = r.in(100, 150);
      // Off to one side of the crossing, so that there is always a dry way round.
      island.rain = { x: (before.x + x) / 2 + side * r.in(130, 210), s: s - size - gap / 2 - r.in(0, 60), r: wide };
    }
    // Two hoops side by side, with other wings in each.
    if (i === 2 || (i > 2 && i % 3 === 2)) {
      const two = [...FOUND].sort((a, b) => (mix(number, i, FOUND.indexOf(a)) < mix(number, i, FOUND.indexOf(b)) ? -1 : 1)).slice(0, 2);
      const middle = lerp(before.x, x, 0.4);
      island.gate = { s: s - size - Math.max(70, gap * 0.35), y: r.in(48, 66), at: [middle - 48, middle + 48], wings: two };
    }
    strings(island, before, r);
    return island;
  }

  /** The columns of rising air: over the ground that warms best, each under its cloud. */
  function warmth(island, r) {
    const { kind, x, s, size, warm } = island;
    const add = (dx, ds, wide, up, more = {}) => warm.push({ x: x + dx, s: s + ds, r: wide, up, top: r.in(250, 360), ...more });
    if (kind === 'start') add(r.in(-20, 20), 420, 70, 13);
    else if (kind === 'volcano') {
      add(0, 0, 74, 20, { top: 430, vent: true });
      add(r.side() * size * 0.75, -size * 0.35, 72, 16);
    } else if (kind === 'peaks') add(r.side() * size * 0.72, -size * r.in(0.3, 0.7), 78, 18);
    else {
      const strong = { town: 13, dunes: 14, fields: 11, mesa: 12, woods: 10, atoll: 10, ridge: 10, stacks: 11 }[kind];
      const count = { fields: 3, dunes: 2, town: 2, mesa: 2, atoll: 1, woods: 2, ridge: 1, stacks: 1 }[kind];
      let side = r.side();
      for (let k = 0; k < count; k++, side = -side) {
        add(side * size * r.in(0.36, 0.58), size * (count === 1 ? r.in(-0.25, 0.25) : lerp(-0.6, 0.6, k / (count - 1)) + r.in(-0.1, 0.1)), r.in(66, 92), strong * r.in(1.6, 1.95));
      }
    }
    // Half way over a wide crossing a cloud of its own stands on the sea.
    if (island.gap > 330) add(r.side() * r.in(70, 150), -size - island.gap * r.in(0.42, 0.58), r.in(64, 78), r.in(14, 17), { sea: true });
    // And low over most crossings a whale blows: a narrow, strong breath for whoever comes in with nothing left.
    if (island.i > 1) add(r.side() * r.in(20, 90), -size - island.gap * r.in(0.3, 0.7), 46, 22, { top: 120, whale: true });
  }

  /** Sparks in strings, each along a line worth flying. Every one hangs clear of the ground. */
  function strings(island, before, r) {
    const { kind, x, s, size, gap, warm } = island;
    const put = (shape, count, at) => {
      const sparks = [];
      for (let k = 0; k < count; k++) {
        const t = count === 1 ? 0 : k / (count - 1);
        const p = at(t);
        sparks.push({ x: p[0], y: p[1], s: p[2], over: p[3] ?? 0 });
      }
      island.strings.push({ shape, sparks });
    };
    if (kind === 'start') {
      // The first swoop of every flight: down off the cliff and up again, begun late enough to be told how first.
      put('swoop', 9, (t) => [Math.sin(t * 3) * 8, 50 + 26 * (2 * t - 1) ** 2, 180 + t * 230]);
      return;
    }
    // Over the sea before it.
    const near = s - size;
    const from = near - gap;
    const lane = r.in(-70, 70);
    const side = (t) => lerp(before.x, x, t) + lane;
    if (gap > 260 && r() < 0.5) put('skim', 8, (t) => [side(0.35 + t * 0.4) + Math.sin(t * 5) * 22, 7, from + gap * 0.35 + t * 190]);
    else {
      const deep = r.in(9, 24);
      const tall = r.in(55, 90);
      put('swoop', 8, (t) => [side(t * 0.8), deep + (tall - deep) * (2 * t - 1) ** 2, from + gap * 0.12 + t * Math.min(gap * 0.8, 260)]);
    }
    // A wide crossing has a second string, low over its far half.
    if (gap > 300) put('skim', 6, (t) => [side(0.7 + t * 0.2) + Math.sin(t * 4) * 16, 9 + t * 14, near - gap * 0.28 + t * 120]);
    // Over the island.
    const w = warm[0];
    if (kind === 'mesa') put('canyon', 9, (t) => {
      const v = lerp(-0.8, 0.8, t);
      return [x + Math.sin(v * 2.4 + island.a * 9) * 0.13 * size, 34, s + v * size, 14];
    });
    else if (kind === 'stacks') put('weave', 9, (t) => {
      // Between the pillars: pushed out from every one it would touch.
      let px = Math.sin(t * 7) * 60;
      const ps = lerp(-0.75, 0.75, t) * size;
      for (let k = 0; k < 6; k++)
        for (const p of island.pillars) {
          const d = Math.hypot(px - p.x, ps - p.s);
          if (d < p.r + 30) px += (px < p.x ? -1 : 1) * (p.r + 31 - d);
        }
      return [x + px, 42, s + ps, 14];
    });
    else if (kind === 'ridge' || kind === 'peaks') {
      // Along the side the wind climbs.
      const flank = wind.x > 0 ? -1 : 1;
      put('flank', 8, (t) => [x + flank * size * (kind === 'peaks' ? 0.46 : 0.26) + Math.sin(t * 4) * 18, 0, s + lerp(-0.55, 0.55, t) * size, 24]);
    } else put('climb', 7, (t) => [w.x + (t - 0.5) * 20, 62 + t * 70, w.s + (t - 0.5) * 1.5 * w.r, 16]);
    if (r() < 0.6 && warm[1] && !warm[1].sea && !warm[1].whale) {
      const q = warm[1];
      put('climb', 6, (t) => [q.x + (0.5 - t) * 24, 66 + t * 60, q.s + (t - 0.5) * 1.5 * q.r, 16]);
    }
  }

  /** The island at a place in the chain, made with all before it if need be. */
  function at(i) {
    while (islands.length <= i) make(islands.length);
    return islands[i];
  }
  /** The island whose stretch of the chain, sea before it included, holds `s`. */
  let last = 0;
  function near(s) {
    while (last > 0 && s < at(last - 1).s + at(last - 1).size) last--;
    while (s >= at(last).s + at(last).size) last++;
    return islands[last];
  }

  /** The height of the ground, below 0 under the sea. */
  function ground(x, s) {
    const o = near(s);
    const u = (x - o.x + o.size) / CELL;
    const v = (s - o.s + o.size) / CELL;
    if (u < 0 || v < 0 || u >= o.n - 1 || v >= o.n - 1) return -30;
    if (o.grown < o.n) grow(o);
    const i = Math.floor(u);
    const j = Math.floor(v);
    const a = u - i;
    const b = v - j;
    const k = j * o.n + i;
    const g = o.grid;
    // The two triangles of a square meet along the line from (i + 1, j) to (i, j + 1).
    return a + b <= 1
      ? g[k] + (g[k + 1] - g[k]) * a + (g[k + o.n] - g[k]) * b
      : g[k + o.n + 1] + (g[k + o.n] - g[k + o.n + 1]) * (1 - a) + (g[k + 1] - g[k + o.n + 1]) * (1 - b);
  }

  /**
   * The air at a place, written into `out`: `x`, `y` and `s` metres a second. `sun` is how much of the light is left, from 1
   * to 0: with it goes the warmth that makes air rise, but not a volcano's.
   */
  function air(x, y, s, sun, out) {
    const o = near(s);
    const lift = 0.2 + 0.8 * smooth(0, 0.45, sun);
    const strong = 0.7 + 0.3 * smooth(0, 200, y);
    out.x = wind.x * strong;
    out.s = wind.s * strong;
    out.y = 0;
    out.warm = 0;
    out.rain = 0;
    for (const island of [o, at(o.i + 1)]) {
      for (const w of island.warm) {
        const d2 = ((x - w.x) ** 2 + (s - w.s) ** 2) / (w.r * w.r);
        if (d2 >= 1) continue;
        const up = w.up * (w.vent || w.whale ? 1 : lift) * (1 - d2) * (1 - smooth(w.top - 45, w.top, y)) * (w.whale ? 1 : 0.45 + 0.55 * smooth(0, 45, y));
        out.y += up;
        out.warm += up;
      }
      const w = island.rain;
      if (w) {
        const d = Math.hypot(x - w.x, s - w.s) / w.r;
        // Air falls with the rain, and is thrown up in a ring round it.
        if (d < 1) {
          const down = 6 * smooth(1, 0.6, d);
          out.y -= down;
          out.rain = down;
        } else if (d < 1.35) out.y += 4.5 * Math.sin(((d - 1) / 0.35) * Math.PI);
      }
    }
    // The wind follows the ground up one side of a hill and down the other, less the higher one is over it.
    const h = ground(x, s);
    if (h > -20 && y < h + 260) {
      const up = (wind.x * (Math.max(0, ground(x + 22, s)) - Math.max(0, ground(x - 22, s))) + wind.s * (Math.max(0, ground(x, s + 22)) - Math.max(0, ground(x, s - 22)))) / 44;
      const slope = clamp(up * 1.25, -4.5, 8) * Math.exp(-Math.max(0, y - Math.max(0, h)) / 75);
      out.y += slope;
      out.warm += Math.max(0, slope);
    }
    // A canyon squeezes the wind along it.
    if (o.kind === 'mesa' && y < o.high * 0.8 && h < 22 && h > 0) out.s += 11;
    return out;
  }

  /** The middle of the chain at `s`. */
  function middle(s) {
    const o = near(s);
    if (o.i === 0) return 0;
    const before = islands[o.i - 1];
    return lerp(before.x, o.x, smooth(before.s, o.s, s));
  }

  /** The height a spark hangs at: clear of the ground under it. */
  function sparkY(p) {
    p.top ??= Math.max(p.y, Math.max(0, ground(p.x, p.s)) + (p.over || 12));
    return p.top;
  }

  return { number, weather, wind, look, at, near, ground, air, middle, sparkY };
}
