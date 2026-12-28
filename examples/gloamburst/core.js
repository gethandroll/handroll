// What the tools, the great creatures and the night itself share: the state of a run, chance, who is near, a hit, a kill
// and a hurt. No screen, clock or Math.random here: the same seed and the same steps give the same run.
import { BLEND, CHARMS, KINDS, LANTERNS, NIGHTS, TOOLS } from './data.js';

export const STEP = 1 / 60;
/** The most creatures alive at once. */
export const CAP = 1700;
/** The slots a hit is counted under: the tools' own (up to five), then the lantern's light, then what charms do. */
export const LIGHT = 5;
export const CHARM = 6;
const SLOTS = 7;
/** The side of a square of the grid that finds who is near, and how many squares it has a side before it repeats. */
const CELL = 40;
const SIDE = 48;
const WIDEST = 35;

/**
 * Many small things of one sort, as arrays of numbers: `n` are in use, the rest are room. `wide` gives a field more than
 * one number for each.
 */
export function pool(cap, floats, bytes = [], wide = {}) {
  const p = { n: 0, cap };
  for (const f of floats) p[f] = new Float32Array(cap);
  for (const f of bytes) p[f] = new Uint8Array(cap);
  for (const [f, of] of Object.entries(wide)) p[f] = new Int32Array(cap * of);
  return p;
}
/** Takes one out of a pool, the last taking its place. */
export function drop(p, i) {
  const last = --p.n;
  if (i === last) return;
  for (const f in p) {
    const a = p[f];
    if (!ArrayBuffer.isView(a)) continue;
    const of = a.length / p.cap;
    for (let k = 0; k < of; k++) a[i * of + k] = a[last * of + k];
  }
}
/** Adds one, all its fields 0, and gives its place, or -1 when the pool is full. */
export function add(p, x, y) {
  if (p.n >= p.cap) return -1;
  const i = p.n++;
  for (const f in p) {
    const a = p[f];
    if (!ArrayBuffer.isView(a)) continue;
    const of = a.length / p.cap;
    for (let k = 0; k < of; k++) a[i * of + k] = 0;
  }
  p.x[i] = x;
  p.y[i] = y;
  return i;
}

/** A number from 0 up to 1, the run's next. */
export function chance(s) {
  s.seed = (s.seed + 0x6d2b79f5) | 0;
  let t = Math.imul(s.seed ^ (s.seed >>> 15), 1 | s.seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const between = (s, a, b) => a + (b - a) * chance(s);

/** Tells the screen and the speaker of something, `how` much of it. Nothing in the rules reads it back. */
export function tell(s, type, x = 0, y = 0, how = 0, more = 0) {
  if (s.events.length < 400) s.events.push({ type, x, y, how, more });
}

/** A run with nothing in it yet but the lantern, what it holds and the night it is. */
export function blank(lantern, night, seed, soft) {
  const s = {
    v: 1,
    lantern,
    night,
    soft,
    first: seed,
    seed: seed | 0,
    n: 0,
    time: 0,
    level: 1,
    spark: 0,
    owed: 0,
    /** Gifts taken up and not yet opened. */
    boons: 0,
    /** What hurt last. */
    by: '',
    choice: null,
    rerolls: 3,
    tools: [],
    charms: {},
    extra: 0,
    p: { x: 0, y: 0, px: 0, py: 0, fx: 0, fy: -1, hp: 100, max: 100, hurt: 0, still: 0, walked: 0, moving: false, haste: 0 },
    c: pool(
      CAP,
      ['x', 'y', 'px', 'py', 'vx', 'vy', 'kx', 'ky', 'hp', 'max', 't', 'ax', 'ay', 'burn', 'burnT', 'chill', 'freeze', 'snare', 'flash', 'seed'],
      ['kind', 'mode', 'crown', 'dead', 'lit'],
      { hit: SLOTS },
    ),
    shots: pool(220, ['x', 'y', 'px', 'py', 'vx', 'vy', 'life', 'bite'], ['by']),
    bolts: pool(260, ['x', 'y', 'px', 'py', 'vx', 'vy', 'life', 'power', 'size', 'pierce', 't', 'ox', 'oy'], ['sort', 'slot', 'blend']),
    patches: pool(60, ['x', 'y', 'life', 'last', 'size', 'power'], ['slot', 'blend']),
    rings: pool(24, ['x', 'y', 'r', 'size', 'power', 'from'], ['slot', 'blend', 'back']),
    foxes: pool(8, ['x', 'y', 'px', 'py', 'vx', 'vy', 't', 'power'], ['slot']),
    sparks: pool(200, ['x', 'y', 'px', 'py', 'worth', 'v', 't'], ['sort', 'pulled']),
    pops: pool(200, ['x', 'y', 'at', 'size', 'power'], ['slot', 'sort']),
    echoes: [],
    zones: [],
    waves: [],
    stones: [],
    great: null,
    next: 0,
    calm: 0,
    /** When the last choice was made, and since when one has been waiting. */
    chose: -9,
    waits: 0,
    /** Where the ground last lost sight of you, and for how long you have not left. */
    stay: { x: 0, y: 0, t: 0 },
    felled: 0,
    greats: 0,
    dealt: Array.from({ length: SLOTS }, () => 0),
    lost: 0,
    blends: [],
    over: '',
    events: [],
  };
  const l = LANTERNS[lantern];
  s.p.max = Math.round(100 * (l.life ?? 1));
  s.p.hp = s.p.max;
  return s;
}

/** What the charms and the lantern come to, worked out again whenever a choice is made. */
export function reckon(s) {
  const of = (id) => (s.charms[id] ? CHARMS[id].v[s.charms[id] - 1] : 0);
  const l = LANTERNS[s.lantern];
  const m = {
    reach: 1 + of('lens'),
    echo: of('shell'),
    burn: of('tinder'),
    frost: of('fern'),
    soles: of('soles'),
    still: of('still'),
    glass: of('glass'),
    string: of('string'),
    jar: of('jar'),
    bloom: of('bloom'),
    coat: of('coat'),
    coin: of('coin'),
    slots: l.tools ?? 4,
    pockets: l.charms ?? 4,
    singe: l.singe ?? 1,
    light: l.light ?? 1,
    speed: 122 * (l.speed ?? 1) * (1 + of('soles')),
    might: (1 + of('glass')) * (1 + 0.05 * s.extra),
  };
  Object.defineProperty(s, 'm', { value: m, enumerable: false, writable: true, configurable: true });
  const max = Math.round(100 * (l.life ?? 1) * (1 - 0.1 * (s.charms.glass ?? 0)));
  if (max !== s.p.max) {
    s.p.hp = Math.max(1, Math.min(max, s.p.hp + Math.max(0, max - s.p.max)));
    s.p.max = max;
  }
}
/** A tool's number at the level it has. */
export const stat = (tool, name) => TOOLS[tool.id].stats[name][tool.level - 1];
export const blended = (tool) => tool.level === BLEND;

// ---- who is near ----

const heads = new Int32Array(SIDE * SIDE).fill(-1);
const nexts = new Int32Array(CAP);
const wrap = (v) => ((Math.floor(v / CELL) % SIDE) + SIDE) % SIDE;
/** The place of the great creature among the creatures in this step, or -1. */
let greatAt = -1;
export const theGreat = () => greatAt;

export function regrid(s) {
  const { c } = s;
  heads.fill(-1);
  greatAt = -1;
  for (let i = 0; i < c.n; i++) {
    if (KINDS[c.kind[i]].move === 'great') {
      greatAt = i;
      continue;
    }
    const cell = wrap(c.y[i]) * SIDE + wrap(c.x[i]);
    nexts[i] = heads[cell];
    heads[cell] = i;
  }
}
export const radius = (c, i) => KINDS[c.kind[i]].r * (c.crown[i] ? 1.8 : 1);

/** Fills `into` with the living creatures that touch a circle, and gives how many. Give each loop an array of its own. */
export function near(s, x, y, r, into) {
  const { c } = s;
  const wide = r + WIDEST;
  const x0 = Math.floor((x - wide) / CELL);
  const y0 = Math.floor((y - wide) / CELL);
  const x1 = Math.min(x0 + SIDE - 1, Math.floor((x + wide) / CELL));
  const y1 = Math.min(y0 + SIDE - 1, Math.floor((y + wide) / CELL));
  let n = 0;
  for (let gy = y0; gy <= y1; gy++) {
    const row = (((gy % SIDE) + SIDE) % SIDE) * SIDE;
    for (let gx = x0; gx <= x1; gx++) {
      for (let i = heads[row + (((gx % SIDE) + SIDE) % SIDE)]; i >= 0; i = nexts[i]) {
        const dx = c.x[i] - x;
        const dy = c.y[i] - y;
        const reach = r + KINDS[c.kind[i]].r * (c.crown[i] ? 1.8 : 1);
        if (!c.dead[i] && dx * dx + dy * dy < reach * reach && n < into.length) into[n++] = i;
      }
    }
  }
  if (greatAt >= 0 && !c.dead[greatAt] && s.great?.here) {
    const reach = r + radius(c, greatAt);
    if ((c.x[greatAt] - x) ** 2 + (c.y[greatAt] - y) ** 2 < reach * reach && n < into.length) into[n++] = greatAt;
  }
  return n;
}
/** How the others round a creature push it, so that a crowd spreads out: the four squares it is nearest to, and few of each. */
export function crowd(s, i, r) {
  const { c } = s;
  const x = c.x[i];
  const y = c.y[i];
  const x0 = Math.floor(x / CELL - 0.5);
  const y0 = Math.floor(y / CELL - 0.5);
  shove.x = shove.y = 0;
  for (let gy = y0; gy <= y0 + 1; gy++)
    for (let gx = x0; gx <= x0 + 1; gx++) {
      let left = 8;
      for (let j = heads[(((gy % SIDE) + SIDE) % SIDE) * SIDE + (((gx % SIDE) + SIDE) % SIDE)]; j >= 0 && left; j = nexts[j], left--) {
        if (j === i) continue;
        const dx = x - c.x[j];
        const dy = y - c.y[j];
        const room = r + KINDS[c.kind[j]].r;
        const d = dx * dx + dy * dy;
        if (d >= room * room || d === 0) continue;
        const far = Math.sqrt(d);
        shove.x += (dx / far) * (1 - far / room);
        shove.y += (dy / far) * (1 - far / room);
      }
    }
  return shove;
}
const shove = { x: 0, y: 0 };
export const buffer = () => new Int32Array(CAP);
const scan = buffer();
/** The nearest living creature within `r` that `skip` does not refuse, or -1. */
export function nearest(s, x, y, r, skip) {
  const { c } = s;
  let best = -1;
  let far = Infinity;
  for (let k = near(s, x, y, r, scan) - 1; k >= 0; k--) {
    const i = scan[k];
    if (skip?.(i)) continue;
    const d = (c.x[i] - x) ** 2 + (c.y[i] - y) ** 2;
    if (d < far) {
      far = d;
      best = i;
    }
  }
  return best;
}

// ---- hits ----

const beside = buffer();
/** Whether this slot may hit this creature again, `every` seconds after the last time; if so, it counts as hit now. */
export function ready(s, i, slot, every) {
  const at = i * SLOTS + slot;
  const last = s.c.hit[at];
  if (last && s.n - last < every * 60) return false;
  s.c.hit[at] = s.n;
  return true;
}

/** Hits a creature. `push` throws it away from `fx`, `fy`. `shared` is a hit passed on, which passes nothing on itself. */
export function hit(s, i, damage, slot, push = 0, fx = 0, fy = 0, shared = false) {
  const { c, m, p } = s;
  if (c.dead[i]) return false;
  const great = i === greatAt;
  let d = damage * m.might;
  if (p.moving) d *= 1 + m.soles;
  if (m.frost && c.chill[i] > 0) d *= 1 + m.frost;
  if (great) d *= s.great.open;
  if (!shared && m.coin && chance(s) < m.coin) {
    d *= 3;
    tell(s, 'coin', c.x[i], c.y[i]);
  }
  s.dealt[slot] += Math.min(d, c.hp[i]);
  c.hp[i] -= d;
  c.flash[i] = 1;
  if (!shared) {
    if (m.burn) {
      // What was left to burn burns on with it.
      c.burn[i] = (c.burn[i] * Math.max(0, c.burnT[i]) + d * m.burn) / 2;
      c.burnT[i] = 2;
      c.lit[i] = slot;
    }
    if (m.frost) c.chill[i] = Math.max(c.chill[i], 1.6);
    if (m.string) {
      let left = 2;
      for (let k = near(s, c.x[i], c.y[i], 46, beside) - 1; k >= 0 && left; k--) {
        const j = beside[k];
        if (j === i) continue;
        left--;
        tell(s, 'thread', c.x[i], c.y[i], c.x[j], c.y[j]);
        hit(s, j, damage * m.string, slot, 0, 0, 0, true);
      }
    }
  }
  if (push && !great) {
    const dx = c.x[i] - fx;
    const dy = c.y[i] - fy;
    const far = Math.hypot(dx, dy) || 1;
    const by = (push * 11) / (radius(c, i) * (c.crown[i] ? 2 : 1));
    c.kx[i] = (dx / far) * by;
    c.ky[i] = (dy / far) * by;
  }
  if (c.hp[i] <= 0) kill(s, i, slot);
  return true;
}

/** Burns a creature: harm that was made greater when it was lit, so nothing makes it greater again. */
export function scorch(s, i, d) {
  const { c } = s;
  const harm = i === greatAt ? d * s.great.open : d;
  s.dealt[c.lit[i]] += Math.min(harm, c.hp[i]);
  c.hp[i] -= harm;
  if (c.hp[i] <= 0) kill(s, i, c.lit[i]);
}

function kill(s, i, slot) {
  const { c, m } = s;
  c.dead[i] = 1;
  if (i === greatAt) {
    s.great.fallen = true;
    return;
  }
  s.felled++;
  const kind = KINDS[c.kind[i]];
  tell(s, 'fell', c.x[i], c.y[i], c.kind[i], c.crown[i]);
  if (c.crown[i]) {
    drip(s, c.x[i], c.y[i], 2, 1);
  } else {
    drip(s, c.x[i], c.y[i], 0, kind.spark);
    // Oil and chimes are rare, and no more lie about than would be fetched.
    const luck = chance(s);
    const lies = (sort, most) => s.sparks.sort.subarray(0, s.sparks.n).filter((it) => it === sort).length >= most;
    // To those whose light is low, it comes sooner.
    if (luck < (s.p.hp < s.p.max * 0.35 ? 0.02 : 0.0032) && !lies(1, s.p.hp < s.p.max * 0.35 ? 1 : 2)) drip(s, c.x[i], c.y[i], 1, 0);
    if (luck > 0.9987 && !lies(3, 1)) drip(s, c.x[i], c.y[i], 3, 0);
  }
  if (m.bloom && slot !== CHARM && chance(s) < m.bloom) pop(s, c.x[i], c.y[i], 46, 10 + c.max[i] * 0.45, CHARM, 1, 0.16);
}

/** Leaves something to gather: 0 a spark, 1 oil, 2 a gift, 3 a chime that calls every spark. */
export function drip(s, x, y, sort, worth) {
  const { sparks } = s;
  if (sort === 0 && sparks.n > sparks.cap - 20) {
    // No room: it goes to a spark that lies there.
    sparks.worth[Math.floor(chance(s) * sparks.n)] += worth;
    return;
  }
  const i = add(sparks, x, y);
  if (i < 0) return;
  tell(s, 'drip', x, y, sort);
  sparks.px[i] = x;
  sparks.py[i] = y;
  sparks.sort[i] = sort;
  sparks.worth[i] = worth;
}

/** A burst a moment from now. `sort` is how it looks: 0 firework, 1 bloom, 2 thorns, 3 a fox's bite. */
export function pop(s, x, y, size, power, slot, sort, wait = 0) {
  const i = add(s.pops, x, y);
  if (i < 0) return;
  s.pops.size[i] = size;
  s.pops.power[i] = power;
  s.pops.slot[i] = slot;
  s.pops.sort[i] = sort;
  s.pops.at[i] = s.time + wait;
}

/** The lantern bearer is hurt by something of this name, unless they were a moment ago. */
export function hurt(s, bite, x, y, by) {
  const { p, m } = s;
  if (p.hurt > 0 || s.over || s.safe) return;
  const d = bite * NIGHTS[s.night].bite * (1 - m.coat) * (s.soft ? 0.6 : 1);
  p.hp -= d;
  s.lost += d;
  p.hurt = 0.48;
  s.by = by;
  tell(s, 'hurt', x, y, d);
  if (m.coat) {
    pop(s, p.x, p.y, 78, 18 + 90 * m.coat + s.level * 1.5, CHARM, 2);
  }
  if (p.hp <= 0) {
    p.hp = 0;
    s.over = 'out';
    tell(s, 'out', p.x, p.y);
  }
}
