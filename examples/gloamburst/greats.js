// The three great creatures. Each shows what it is about to do, leaves a place where it does no harm, and then an opening,
// when it takes far more from every hit: who reads it is done with it sooner than who only stays alive.
import { STEP, add, between, chance, hurt, tell, theGreat } from './core.js';
import { KIND, KINDS } from './data.js';
import { SQUARE, shaded, standing } from './field.js';

const TURN = Math.PI * 2;
/** The order each does things in, again and again. */
const TURNS = {
  velvet: ['swoop', 'swoop', 'swoop', 'dust', 'rest'],
  warden: ['leap', 'leap', 'leap', 'tip'],
  dark: ['hands', 'stare', 'gaping', 'inhale', 'stare', 'gaping'],
};
/** How much of a hit gets through in each: under 1 it is closed, over 1 it is open. */
const OPEN = { velvet: { rest: 2.4 }, warden: { tip: 1.8 }, dark: { gaping: 1.9 } };
const SHUT = { velvet: 0.65, warden: 0.18, dark: 0.55 };

/** A place about to be struck: `dur` seconds from now, whoever is in it is hurt. */
export function zone(s, shape, x, y, dur, bite, more) {
  const it = { shape, x, y, t: 0, dur, bite, done: false, ...more };
  s.zones.push(it);
  return it;
}
export function within(s, z, x, y) {
  if (z.shape === 'circle') return Math.hypot(x - z.x, y - z.y) < z.r + 5;
  if (z.shape === 'stare') return !shaded(s.stones, z.x, z.y, x, y);
  const [ux, uy] = [Math.cos(z.a), Math.sin(z.a)];
  const along = (x - z.x) * ux + (y - z.y) * uy;
  return along > -10 && along < z.length && Math.abs((y - z.y) * ux - (x - z.x) * uy) < z.w + 5;
}
/** Whether a direction from a wave's middle is one of its gaps. */
export const gap = (wave, a) => wave.gaps.some((g) => Math.abs(Math.atan2(Math.sin(a - g), Math.cos(a - g))) < wave.half);

export function arrive(s, id) {
  const { c, p } = s;
  const i = add(c, p.x, p.y - 420);
  const kind = KIND[id];
  c.kind[i] = kind;
  c.hp[i] = c.max[i] = KINDS[kind].hp * s.tough;
  s.great = { id, x: p.x, y: p.y - 420, tx: p.x, ty: p.y - 190, mode: 'arrive', t: 0, step: -1, open: 0, here: true, a: 0, count: 0, fallen: false };
  tell(s, 'arrive', p.x, p.y, kind);
}

/** The next thing it does. */
function turn(s, g) {
  const { c, p } = s;
  const order = TURNS[g.id];
  g.step = (g.step + 1) % order.length;
  g.mode = order[g.step];
  g.t = 0;
  g.count = 0;
  g.open = OPEN[g.id][g.mode] ?? SHUT[g.id];
  const at = theGreat();
  g.rage = c.hp[at] < c.max[at] * 0.5;
  tell(s, 'turn', g.x, g.y, g.mode === 'rest' || g.mode === 'tip' || g.mode === 'gaping' ? 1 : 0);
  if (g.mode === 'leap') {
    g.here = false;
    [g.ox, g.oy] = [g.x, g.y];
  }
  if (g.mode === 'swoop') {
    // Where you are going, not where you are.
    const far = Math.hypot(p.x - g.x, p.y - g.y);
    const lead = 0.35 * (chance(s) < 0.5 ? 1 : 0);
    g.a = Math.atan2(p.y + (p.y - p.py) * 60 * lead - g.y, p.x + (p.x - p.px) * 60 * lead - g.x);
    g.long = far + 210;
    g.dur = g.rage ? 0.78 : 0.95;
    zone(s, 'lane', g.x, g.y, g.dur + 0.1, 0, { a: g.a, length: g.long, w: 54 });
  }
  if (g.mode === 'stare') {
    [g.tx, g.ty] = [p.x + between(s, -60, 60), p.y - 215];
    const from = between(s, 0, TURN);
    s.stones = [0, 1, 2, 3].map((k) => {
      const a = from + (k * TURN) / 4 + between(s, -0.3, 0.3);
      const out = between(s, 70, 120);
      return { x: p.x + Math.cos(a) * out, y: p.y + Math.sin(a) * out, r: 19, up: 0, own: false };
    });
    const [gx, gy] = [Math.floor(p.x / SQUARE), Math.floor(p.y / SQUARE)];
    for (let y = gy - 2; y <= gy + 2; y++)
      for (let x = gx - 2; x <= gx + 2; x++) {
        const it = standing(s.first, x, y);
        if (it) s.stones.push({ x: it.x, y: it.y, r: it.r, up: 1, own: true });
      }
  }
}

function shoot(s, x, y, a, speed, bite, by) {
  const i = add(s.shots, x, y);
  if (i < 0) return;
  s.shots.px[i] = x;
  s.shots.py[i] = y;
  s.shots.vx[i] = Math.cos(a) * speed;
  s.shots.vy[i] = Math.sin(a) * speed;
  s.shots.life[i] = 4.5;
  s.shots.bite[i] = bite;
  s.shots.by[i] = by;
}
export const spit = (s, x, y) => shoot(s, x, y, Math.atan2(s.p.y - y, s.p.x - x), 115, 9, KIND.spitter);

/** Moves it towards where it wants to be, as quick as `speed`. */
function glide(g, speed) {
  const [dx, dy] = [g.tx - g.x, g.ty - g.y];
  const far = Math.hypot(dx, dy);
  const by = Math.min(far, Math.min(speed, far * 3 + 10) * STEP);
  if (far > 0.1) {
    g.x += (dx / far) * by;
    g.y += (dy / far) * by;
  }
}

const DO = {
  arrive(s, g) {
    glide(g, 300);
    if (g.t > 2.2) turn(s, g);
  },
  swoop(s, g) {
    if (g.t < g.dur) return;
    const flight = 0.5;
    const by = (g.long / flight) * STEP;
    g.x += Math.cos(g.a) * by;
    g.y += Math.sin(g.a) * by;
    if (!g.count) tell(s, 'swoop', g.x, g.y, (g.count = 1));
    if (g.t > g.dur + flight) turn(s, g);
  },
  dust(s, g) {
    const gapped = 5;
    const shots = 24;
    if (g.t > 0.7 + g.count * 0.62 && g.count < (g.rage ? 5 : 3)) {
      const from = between(s, 0, TURN);
      for (let k = 0; k < shots - gapped; k++) shoot(s, g.x, g.y, from + (k * TURN) / shots, 118, 9, KIND.velvet);
      g.count++;
      tell(s, 'dust', g.x, g.y);
    }
    if (g.t > (g.rage ? 4.6 : 3.2)) turn(s, g);
  },
  rest(s, g) {
    if (g.t > 3.6) turn(s, g);
  },
  leap(s, g) {
    const { p } = s;
    const hang = g.rage ? 0.75 : 0.95;
    if (g.t < hang) {
      [g.tx, g.ty] = [p.x, p.y];
      glide(g, 420);
    } else if (!g.count) {
      g.count = 1;
      zone(s, 'circle', g.x, g.y, 0.7, 22, { r: 84 });
    } else if (g.t > hang + 0.7 && g.count === 1) {
      g.count = 2;
      g.here = true;
      tell(s, 'slam', g.x, g.y);
      const wave = (r, turned) => {
        const to = Math.atan2(p.y - g.y, p.x - g.x) + between(s, 0.5, 1.15) * turned;
        s.waves.push({ x: g.x, y: g.y, r, v: 150, size: 430, gaps: [to, to + Math.PI], half: 0.46, bite: 12 });
      };
      wave(60, chance(s) < 0.5 ? 1 : -1);
      if (g.rage) wave(-40, chance(s) < 0.5 ? 1 : -1);
    } else if (g.t > hang + (g.rage ? 2.6 : 2.1)) turn(s, g);
  },
  tip(s, g) {
    if (g.t > 4.6) turn(s, g);
  },
  hands(s, g) {
    const { p } = s;
    [g.tx, g.ty] = [p.x, p.y - 200];
    glide(g, 90);
    const many = g.rage ? 9 : 6;
    const each = g.rage ? 0.3 : 0.38;
    if (g.t > 0.4 + g.count * each && g.count < many) {
      g.count++;
      const lead = g.count % 2 ? 0.75 : 0;
      zone(s, 'circle', p.x + (p.x - p.px) * 60 * lead + between(s, -14, 14), p.y + (p.y - p.py) * 60 * lead + between(s, -14, 14), 0.9, 18, { r: 50, hand: true });
    }
    if (g.t > 0.4 + many * each + 1) turn(s, g);
  },
  stare(s, g) {
    const warn = g.rage ? 2.3 : 2.7;
    glide(g, 380);
    for (const stone of s.stones) stone.up = Math.min(1, stone.up + STEP * 2.6);
    if (g.t > 0.75 && !g.count) {
      g.count = 1;
      [g.tx, g.ty] = [g.x, g.y];
      zone(s, 'stare', g.x, g.y, warn - 0.75, 38, {});
      tell(s, 'stare', g.x, g.y);
    }
    if (g.t > warn + 0.35) turn(s, g);
  },
  gaping(s, g) {
    if (g.t > 1.2) s.stones = s.stones.filter((stone) => !stone.own && (stone.up -= STEP * 1.5) > 0);
    if (g.t > 4) turn(s, g);
  },
  inhale(s, g) {
    const { p } = s;
    if (g.t < 0.9) return;
    const far = Math.hypot(g.x - p.x, g.y - p.y) || 1;
    const pull = (g.rage ? 80 : 66) * STEP;
    if (far > 30) {
      p.x += ((g.x - p.x) / far) * pull;
      p.y += ((g.y - p.y) / far) * pull;
    }
    if (g.t > 0.9 + g.count * 0.2 && g.t < 4.1) {
      g.count++;
      for (const k of [0, 1, 2]) shoot(s, g.x, g.y, g.count * 0.34 + (k * TURN) / 3, 104, 11, KIND.dark);
    }
    if (g.t > 4.8) turn(s, g);
  },
};

/** One step of the great creature, of the places about to be struck, and of the waves that run out from a blow. */
export function stepGreat(s) {
  const { c, p, great: g } = s;
  const i = theGreat();
  if (g && i >= 0 && !g.fallen) {
    g.t += STEP;
    // Left far behind, it comes along: a great creature is not outrun.
    const far = Math.hypot(g.x - p.x, g.y - p.y);
    if (far > 330 && ['dust', 'rest', 'tip', 'inhale', 'gaping'].includes(g.mode) === false && g.mode !== 'swoop') {
      g.x += ((p.x - g.x) / far) * 160 * STEP;
      g.y += ((p.y - g.y) / far) * 160 * STEP;
    }
    DO[g.mode](s, g);
    [c.x[i], c.y[i]] = [g.x, g.y];
    if (g.here && g.mode !== 'arrive' && Math.hypot(g.x - p.x, g.y - p.y) < KINDS[c.kind[i]].r + 6) hurt(s, KINDS[c.kind[i]].bite, g.x, g.y, KINDS[c.kind[i]].name);
  }
  for (const z of s.zones) {
    z.t += STEP;
    if (z.t >= z.dur && !z.done) {
      z.done = true;
      if (z.bite) {
        tell(s, z.shape === 'stare' ? 'stared' : 'struck', z.x, z.y, z.r ?? 0);
        if (within(s, z, p.x, p.y)) hurt(s, z.bite, z.x, z.y, z.hand && !s.great ? 'hand from the dark' : s.great ? KINDS[KIND[s.great.id]].name : '');
      }
    }
  }
  if (s.zones.length) s.zones = s.zones.filter((z) => z.t < z.dur + 0.28);
  for (const wave of s.waves) {
    wave.r += wave.v * STEP;
    const [dx, dy] = [p.x - wave.x, p.y - wave.y];
    if (Math.abs(Math.hypot(dx, dy) - wave.r) < 9 && !gap(wave, Math.atan2(dy, dx))) hurt(s, wave.bite, wave.x, wave.y, KINDS[KIND.warden].name);
  }
  if (s.waves.length) s.waves = s.waves.filter((wave) => wave.r < wave.size);
}
