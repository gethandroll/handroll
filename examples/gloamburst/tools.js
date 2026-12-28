// What each of the twelve tools does. A tool on a clock has `fire`, which an echo calls again; one that is always there has
// `tend`, called every step, and echoes as a second, weaker self.
import { STEP, add, between, blended, buffer, chance, drop, hit, near, nearest, pop, ready, stat, tell } from './core.js';

const found = buffer();
const crowd = buffer();
const TURN = Math.PI * 2;
const [FLY, SICKLE, ROCKET] = [0, 1, 2];
const DT = STEP;

function shoot(s, slot, tool, sort, x, y, vx, vy, life, power, size, pierce) {
  const { bolts } = s;
  const i = add(bolts, x, y);
  if (i < 0) return -1;
  Object.entries({ px: x, py: y, vx, vy, life, power, size, pierce, sort, slot, blend: blended(tool) ? 1 : 0 }).forEach(([f, v]) => (bolts[f][i] = v));
  return i;
}
/** Hits everything in a circle, once each `every` seconds. */
function sweep(s, x, y, r, power, slot, every, push = 0) {
  for (let k = near(s, x, y, r, found) - 1; k >= 0; k--) if (ready(s, found[k], slot, every)) hit(s, found[k], power, slot, push, s.p.x, s.p.y);
}

/** The way to the nearest creature, or the way you face when there is none. */
function towards(s, r) {
  const at = nearest(s, s.p.x, s.p.y, r);
  return at < 0 ? Math.atan2(s.p.fy, s.p.fx) : Math.atan2(s.c.y[at] - s.p.y, s.c.x[at] - s.p.x);
}

const FIRE = {
  flies(s, slot, tool, k) {
    const count = stat(tool, 'count');
    for (let i = 0; i < count; i++) {
      const a = between(s, 0, TURN);
      shoot(s, slot, tool, FLY, s.p.x, s.p.y - 6, Math.cos(a) * 190, Math.sin(a) * 190, 2.4, stat(tool, 'power') * k, stat(tool, 'size') * s.reach, tool.level > 2 ? 2 : 1);
    }
    tell(s, 'flies', s.p.x, s.p.y, k);
  },
  sickle(s, slot, tool, k) {
    const count = stat(tool, 'count');
    const way = towards(s, 240) + (k < 1 ? Math.PI : 0);
    for (let i = 0; i < count; i++) {
      const a = way + (i - (count - 1) / 2) * 0.5;
      shoot(s, slot, tool, SICKLE, s.p.x, s.p.y, Math.cos(a) * 340, Math.sin(a) * 340, 3, stat(tool, 'power') * k, stat(tool, 'size') * s.reach, 999);
    }
    tell(s, 'sickle', s.p.x, s.p.y, k);
  },
  brambles(s, slot, tool, k) {
    const { patches } = s;
    if (patches.n === patches.cap) drop(patches, 0);
    const i = add(patches, s.p.x + (k < 1 ? between(s, -50, 50) : 0), s.p.y + (k < 1 ? between(s, -50, 50) : 0));
    patches.life[i] = patches.last[i] = stat(tool, 'last');
    patches.size[i] = stat(tool, 'size') * s.reach;
    patches.power[i] = stat(tool, 'power') * k;
    patches.slot[i] = slot;
    patches.blend[i] = blended(tool) ? 1 : 0;
    tell(s, 'grow', s.p.x, s.p.y, k);
  },
  storm(s, slot, tool, k) {
    const { c } = s;
    const power = stat(tool, 'power') * k;
    const leap = 82 * s.reach;
    const size = stat(tool, 'size') * s.reach;
    let ends = [nearest(s, s.p.x, s.p.y, 210 * s.reach)];
    if (ends[0] < 0) return;
    tell(s, 'bolt', s.p.x, s.p.y - 8, c.x[ends[0]], c.y[ends[0]]);
    tell(s, 'storm', s.p.x, s.p.y, k);
    const struck = new Set(ends);
    /** Strikes one, and singes what stands beside it. */
    const strike = (i) => {
      const [x, y] = [c.x[i], c.y[i]];
      hit(s, i, power, slot);
      for (let q = near(s, x, y, size, crowd) - 1; q >= 0; q--) if (crowd[q] !== i) hit(s, crowd[q], power * 0.7, slot);
    };
    strike(ends[0]);
    for (let left = stat(tool, 'jumps'); left > 0 && ends.length; ) {
      const nexts = [];
      for (const from of ends) {
        for (let fork = blended(tool) ? 2 : 1; fork > 0 && left > 0; fork--) {
          const to = nearest(s, c.x[from], c.y[from], leap, (i) => struck.has(i));
          if (to < 0) break;
          struck.add(to);
          tell(s, 'bolt', c.x[from], c.y[from], c.x[to], c.y[to]);
          strike(to);
          nexts.push(to);
          left--;
        }
      }
      ends = nexts;
    }
  },
  bell(s, slot, tool, k) {
    const { rings } = s;
    const i = add(rings, s.p.x, s.p.y);
    if (i < 0) return;
    rings.r[i] = 8;
    rings.size[i] = stat(tool, 'size') * s.reach;
    rings.power[i] = stat(tool, 'power') * k;
    rings.slot[i] = slot;
    rings.blend[i] = blended(tool) ? 1 : 0;
    tell(s, 'bell', s.p.x, s.p.y, k);
  },
  rockets(s, slot, tool, k) {
    const { c, p } = s;
    for (let i = 0; i < stat(tool, 'count'); i++) {
      // Of six creatures taken by chance, the one with the most company.
      let [best, most] = [-1, -1];
      const n = near(s, p.x, p.y, 250, found);
      const some = Array.from({ length: Math.min(6, n) }, () => found[Math.floor(chance(s) * n)]);
      for (const j of some) {
        const company = near(s, c.x[j], c.y[j], 50, found) + (s.great && c.max[j] > 1000 ? 12 : 0);
        if (company > most) [best, most] = [j, company];
      }
      const x = best < 0 ? p.x + between(s, -160, 160) : c.x[best];
      const y = best < 0 ? p.y + between(s, -160, 160) : c.y[best];
      const life = 0.55 + i * 0.12;
      const b = shoot(s, slot, tool, ROCKET, p.x, p.y, (x - p.x) / life, (y - p.y) / life, life, stat(tool, 'power') * k, stat(tool, 'size') * s.reach, 0);
      if (b >= 0) s.bolts.t[b] = life;
    }
    tell(s, 'launch', p.x, p.y, k);
  },
  breath(s, slot, tool, k) {
    const { c, p } = s;
    const size = stat(tool, 'size') * s.reach;
    const all = blended(tool);
    const way = towards(s, size) + (k < 1 ? Math.PI : 0);
    const [fx, fy] = [Math.cos(way), Math.sin(way)];
    for (let j = near(s, p.x, p.y, size, found) - 1; j >= 0; j--) {
      const i = found[j];
      const dx = c.x[i] - p.x;
      const dy = c.y[i] - p.y;
      if (!all && dx * fx + dy * fy < Math.hypot(dx, dy) * 0.7) continue;
      c.chill[i] = Math.max(c.chill[i], 2.2);
      if (all && c.freeze[i] <= -1.2) c.freeze[i] = 0.9;
      hit(s, i, stat(tool, 'power') * k, slot, 60, p.x, p.y);
    }
    tell(s, all ? 'winter' : 'breath', p.x, p.y, way, size);
  },
  drum(s, slot, tool, k) {
    const size = stat(tool, 'size') * s.reach;
    for (let j = near(s, s.p.x, s.p.y, size, found) - 1; j >= 0; j--) hit(s, found[j], stat(tool, 'power') * k, slot, 170, s.p.x, s.p.y);
    tell(s, 'drum', s.p.x, s.p.y, k, size);
  },
};
export const fire = (s, slot, k) => FIRE[s.tools[slot].id](s, slot, s.tools[slot], k);

const TEND = {
  kite(s, slot, tool) {
    const { p, m } = s;
    const t = (tool.kite ??= { x: p.x, y: p.y + 60, px: p.x, py: p.y + 60, vx: 0, vy: 0, tail: [] });
    [t.px, t.py] = [t.x, t.y];
    const length = stat(tool, 'length') * (0.6 + 0.4 * s.reach);
    // The wind turns it round you; the string pulls it when it is taut. What speed it has, it keeps.
    const [dx, dy] = [t.x - p.x, t.y - p.y];
    const far = Math.hypot(dx, dy) || 1;
    const wind = 520 * s.haste;
    t.vx += ((-dy / far) * wind + (dx / far) * 60) * DT;
    t.vy += ((dx / far) * wind + (dy / far) * 60) * DT;
    t.vx *= 0.978;
    t.vy *= 0.978;
    t.x += t.vx * DT;
    t.y += t.vy * DT;
    const [ex, ey] = [t.x - p.x, t.y - p.y];
    const now = Math.hypot(ex, ey) || 1;
    if (now > length) {
      const [nx, ny] = [ex / now, ey / now];
      t.x = p.x + nx * length;
      t.y = p.y + ny * length;
      const out = t.vx * nx + t.vy * ny;
      if (out > 0) {
        t.vx -= out * nx * 1.05;
        t.vy -= out * ny * 1.05;
      }
      // Dragged along, it gains the bearer's own speed.
      t.vx += (p.x - p.px) * 3;
      t.vy += (p.y - p.py) * 3;
    }
    const swing = Math.min(1.7, 0.7 + Math.hypot(t.vx, t.vy) / 420);
    const power = stat(tool, 'power') * swing;
    const size = stat(tool, 'size') * s.reach;
    sweep(s, t.x, t.y, size, power, slot, 0.34, 90);
    if (m.echo) sweep(s, 2 * p.x - t.x, 2 * p.y - t.y, size * 0.8, power * m.echo, slot, 0.34, 60);
    if (blended(tool)) {
      if (s.n % 4 === 0) {
        t.tail.unshift(t.x, t.y);
        t.tail.length = Math.min(t.tail.length, 36);
      }
      for (let k = 4; k < t.tail.length; k += 4) sweep(s, t.tail[k], t.tail[k + 1], size * 0.62, power * 0.7, slot, 0.34, 30);
    }
  },
  carp(s, slot, tool) {
    const { p, m } = s;
    tool.turn = (tool.turn ?? 0) + 2.5 * s.haste * DT;
    const count = stat(tool, 'count');
    const size = stat(tool, 'size') * s.reach;
    const out = 66 * s.reach;
    const ring = (n, r, turn, power) => {
      for (let i = 0; i < n; i++) sweep(s, p.x + Math.cos(turn + (i * TURN) / n) * r, p.y + Math.sin(turn + (i * TURN) / n) * r, size, power, slot, 0.42, 110);
    };
    ring(count, out, tool.turn, stat(tool, 'power'));
    if (blended(tool)) ring(count, out * 1.65, -tool.turn * 0.8, stat(tool, 'power'));
    if (m.echo) ring(Math.ceil(count / 2), out * (blended(tool) ? 2.2 : 1.6), -tool.turn, stat(tool, 'power') * m.echo);
  },
  beam(s, slot, tool) {
    const { c, p, m } = s;
    tool.turn = ((tool.turn ?? 0) + stat(tool, 'turn') * s.haste * DT) % TURN;
    const length = stat(tool, 'length') * s.reach;
    const size = stat(tool, 'size') * s.reach;
    const lines = Array.from({ length: blended(tool) ? 3 : 1 }, (_, i) => [tool.turn + (i * TURN) / 3, 1]);
    if (m.echo) lines.push([tool.turn + (blended(tool) ? Math.PI / 3 : Math.PI), m.echo]);
    for (const [a, k] of lines) {
      const [ux, uy] = [Math.cos(a), Math.sin(a)];
      for (let j = near(s, p.x + (ux * length) / 2, p.y + (uy * length) / 2, length / 2, found) - 1; j >= 0; j--) {
        const i = found[j];
        const along = (c.x[i] - p.x) * ux + (c.y[i] - p.y) * uy;
        const off = Math.abs((c.y[i] - p.y) * ux - (c.x[i] - p.x) * uy);
        if (along < 0 || along > length + 10 || off > size * (0.5 + along / length) + 9) continue;
        if (ready(s, i, slot, 0.16)) hit(s, i, stat(tool, 'power') * k, slot, 20, p.x, p.y);
      }
    }
  },
  fox(s, slot, tool) {
    const { c, p, foxes, m } = s;
    const want = stat(tool, 'count') + (m.echo ? 1 : 0);
    let have = 0;
    for (let i = 0; i < foxes.n; i++) if (foxes.slot[i] === slot) have++;
    for (; have < want; have++) {
      const i = add(foxes, p.x + between(s, -30, 30), p.y + between(s, -30, 30));
      if (i < 0) break;
      foxes.px[i] = foxes.x[i];
      foxes.py[i] = foxes.y[i];
      foxes.slot[i] = slot;
    }
    let nth = 0;
    const size = stat(tool, 'size') * s.reach;
    for (let i = 0; i < foxes.n; i++) {
      if (foxes.slot[i] !== slot) continue;
      nth++;
      const k = m.echo && nth === want ? m.echo : 1;
      foxes.px[i] = foxes.x[i];
      foxes.py[i] = foxes.y[i];
      foxes.t[i] -= DT * s.haste;
      const [hx, hy] = [foxes.x[i] - p.x, foxes.y[i] - p.y];
      const lost = hx * hx + hy * hy > 230 * 230;
      // Each looks for its own: near itself, on its own side of you.
      const at = lost ? -1 : nearest(s, foxes.x[i] * 0.55 + p.x * 0.45, foxes.y[i] * 0.55 + p.y * 0.45, 130, (j) => foxes.t[i] > 0 && c.flash[j] > 0.2);
      const a = nth * 2.4 + s.time;
      const [tx, ty] = at < 0 ? [p.x + Math.cos(a) * 40, p.y + Math.sin(a) * 40] : [c.x[at], c.y[at]];
      const [dx, dy] = [tx - foxes.x[i], ty - foxes.y[i]];
      const far = Math.hypot(dx, dy) || 1;
      const speed = Math.min(lost ? 520 : 330, far * 14);
      foxes.vx[i] += ((dx / far) * speed - foxes.vx[i]) * 0.16;
      foxes.vy[i] += ((dy / far) * speed - foxes.vy[i]) * 0.16;
      foxes.x[i] += foxes.vx[i] * DT;
      foxes.y[i] += foxes.vy[i] * DT;
      if (at < 0 || foxes.t[i] > 0 || far > size + 8) continue;
      foxes.t[i] = 0.3;
      const power = stat(tool, 'power') * k;
      if (blended(tool)) pop(s, c.x[at], c.y[at], size, power, slot, 3);
      else for (let j = near(s, c.x[at], c.y[at], size * 0.6, found) - 1; j >= 0; j--) hit(s, found[j], power, slot, 80, foxes.x[i], foxes.y[i]);
      tell(s, 'bite', c.x[at], c.y[at]);
    }
  },
};

/** One step of every tool. */
export function useTools(s) {
  s.tools.forEach((tool, slot) => {
    if (TEND[tool.id]) return TEND[tool.id](s, slot, tool);
    if (tool.id === 'drum') {
      const every = stat(tool, 'steps');
      const beat = blended(tool) && !s.p.moving ? (every / 0.62) * s.haste * DT : 0;
      tool.cool = (tool.cool ?? 0) + s.p.walked * Math.sqrt(s.haste) + beat;
      if (tool.cool < every) return;
      tool.cool -= every;
    } else {
      tool.cool = (tool.cool ?? 0.3) - DT * s.haste;
      if (tool.cool > 0) return;
      tool.cool += stat(tool, 'every');
    }
    fire(s, slot, 1);
    if (s.m.echo) s.echoes.push({ at: s.time + 0.24, slot });
  });
  while (s.echoes.length && s.echoes[0].at <= s.time) {
    const { slot } = s.echoes.shift();
    fire(s, slot, s.m.echo);
  }
}

/** One step of everything the tools have let loose: what flies, grows, rings and is about to burst. */
export function moveTools(s) {
  const { bolts, patches, rings, pops, p, c } = s;
  for (let i = bolts.n - 1; i >= 0; i--) {
    bolts.px[i] = bolts.x[i];
    bolts.py[i] = bolts.y[i];
    bolts.life[i] -= DT;
    const slot = bolts.slot[i];
    if (bolts.sort[i] === FLY) {
      if ((s.n + i) % 6 === 0) {
        const at = nearest(s, bolts.x[i], bolts.y[i], 170);
        bolts.ox[i] = at < 0 ? 0 : c.x[at] - bolts.x[i];
        bolts.oy[i] = at < 0 ? 0 : c.y[at] - bolts.y[i];
      }
      const far = Math.hypot(bolts.ox[i], bolts.oy[i]);
      if (far) {
        bolts.vx[i] += ((bolts.ox[i] / far) * 270 - bolts.vx[i]) * 0.11;
        bolts.vy[i] += ((bolts.oy[i] / far) * 270 - bolts.vy[i]) * 0.11;
      }
    } else if (bolts.sort[i] === SICKLE) {
      // Slows, turns and is drawn home.
      bolts.t[i] += DT;
      const [dx, dy] = [p.x - bolts.x[i], p.y - bolts.y[i]];
      const far = Math.hypot(dx, dy) || 1;
      if (bolts.t[i] > 0.42) {
        const home = Math.min(430, (bolts.t[i] - 0.42) * 900);
        bolts.vx[i] += ((dx / far) * home - bolts.vx[i]) * 0.12;
        bolts.vy[i] += ((dy / far) * home - bolts.vy[i]) * 0.12;
        if (far < 18) bolts.life[i] = 0;
      }
    }
    bolts.x[i] += bolts.vx[i] * DT;
    bolts.y[i] += bolts.vy[i] * DT;
    if (bolts.sort[i] === ROCKET) {
      if (bolts.life[i] <= 0) {
        const [x, y, size, power] = [bolts.x[i], bolts.y[i], bolts.size[i], bolts.power[i]];
        pop(s, x, y, size, power, slot, 0);
        if (bolts.blend[i]) for (let k = 0; k < 4; k++) pop(s, x + Math.cos(k * 1.57 + 0.6) * size, y + Math.sin(k * 1.57 + 0.6) * size, size * 0.62, power * 0.5, slot, 0, 0.18 + k * 0.05);
      }
    } else if (bolts.life[i] > 0) {
      const sickle = bolts.sort[i] === SICKLE;
      for (let k = near(s, bolts.x[i], bolts.y[i], sickle ? bolts.size[i] : 7, found) - 1; k >= 0 && bolts.life[i] > 0; k--) {
        const j = found[k];
        // Going out and coming back are each a cut; a crowd of sickles still cuts one creature only so often.
        if (sickle ? !ready(s, j, slot, 0.2) : c.dead[j]) continue;
        hit(s, j, bolts.power[i], slot, sickle ? 70 : 40, bolts.x[i] - bolts.vx[i], bolts.y[i] - bolts.vy[i]);
        const felled = c.dead[j];
        if (sickle) {
          if (bolts.blend[i] && felled) {
            bolts.size[i] = Math.min(bolts.size[i] * 1.03, 74);
            bolts.power[i] *= 1.015;
          }
        } else {
          if (bolts.blend[i]) {
            c.burn[j] = Math.max(c.burn[j], bolts.power[i] * 0.8);
            c.burnT[j] = 2;
            c.lit[j] = slot;
          }
          for (let q = near(s, bolts.x[i], bolts.y[i], bolts.size[i], crowd) - 1; q >= 0; q--) if (crowd[q] !== j) hit(s, crowd[q], bolts.power[i], slot, 30, bolts.x[i], bolts.y[i]);
          tell(s, 'puff', bolts.x[i], bolts.y[i], bolts.size[i]);
          if (bolts.blend[i] && felled) bolts.life[i] = Math.min(2.4, bolts.life[i] + 0.35);
          else if (--bolts.pierce[i] <= 0) bolts.life[i] = 0;
          break;
        }
      }
    }
    if (bolts.life[i] <= 0) drop(bolts, i);
  }

  for (let i = patches.n - 1; i >= 0; i--) {
    patches.life[i] -= DT;
    const { size, power, slot } = { size: patches.size[i], power: patches.power[i], slot: patches.slot[i] };
    if ((s.n + i * 7) % 12 === 0)
      for (let k = near(s, patches.x[i], patches.y[i], size, found) - 1; k >= 0; k--) {
        c.snare[found[k]] = 0.5;
        if (ready(s, found[k], slot, 0.38)) hit(s, found[k], power, slot);
      }
    if (patches.life[i] <= 0) {
      if (patches.blend[i]) pop(s, patches.x[i], patches.y[i], size * 1.35, power * 4.2, slot, 2);
      drop(patches, i);
    }
  }

  for (let i = rings.n - 1; i >= 0; i--) {
    rings.x[i] = p.x;
    rings.y[i] = p.y;
    const from = rings.r[i];
    const back = rings.back[i];
    rings.r[i] += (back ? -300 : 330) * DT;
    const [lo, hi] = back ? [rings.r[i], from] : [from, rings.r[i]];
    for (let k = near(s, p.x, p.y, hi, found) - 1; k >= 0; k--) {
      const j = found[k];
      const far = Math.hypot(c.x[j] - p.x, c.y[j] - p.y) + 6;
      if (far < lo - 6 || !ready(s, j, rings.slot[i], 0.2)) continue;
      hit(s, j, rings.power[i], rings.slot[i], back ? -90 : 260, p.x, p.y);
    }
    if (!back && rings.r[i] >= rings.size[i]) {
      if (rings.blend[i]) rings.back[i] = 1;
      else drop(rings, i);
    } else if (back && rings.r[i] < 30) drop(rings, i);
  }

  for (let i = pops.n - 1; i >= 0; i--) {
    if (pops.at[i] > s.time) continue;
    const [x, y, size, power, slot, sort] = [pops.x[i], pops.y[i], pops.size[i], pops.power[i], pops.slot[i], pops.sort[i]];
    drop(pops, i);
    tell(s, 'pop', x, y, size, sort);
    for (let k = near(s, x, y, size, found) - 1; k >= 0; k--) hit(s, found[k], power, slot, sort === 1 ? 0 : 100, x, y);
  }
}
