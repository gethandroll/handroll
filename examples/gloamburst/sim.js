// Gloamburst's rules: a run from its first step to the dawn or the dark. Nothing here knows of a screen, a clock or
// Math.random, so the same seed and the same steps give the same run, a run can be kept and gone on with, and thousands
// can be played with nobody watching.
import { CAP, LIGHT, STEP, add, blank, between, chance, crowd, drip, drop, hit, hurt, near, buffer, radius, reckon, regrid, scorch, tell } from './core.js';
import { BLEND, CHARMS, CHARM_TOP, KIND, KINDS, LANTERNS, MOMENTS, NIGHTS, TOOLS, TOOL_TOP, WAVES } from './data.js';
import { at as standingAt } from './field.js';
import { arrive, spit, stepGreat, zone } from './greats.js';
import { moveTools, useTools } from './tools.js';

export { STEP } from './core.js';

const TURN = Math.PI * 2;
/** How far out creatures come from: past the corner of any screen. */
const OUT = 545;
const found = buffer();

/** What a level costs, in sparks. */
export const cost = (level) => Math.round(3 + level * 2 + level ** 2 * 1.16);

/** A new run. `soft` takes four tenths off every hurt. */
export function newRun({ lantern = 'tin', night = 0, seed = 1, soft = false } = {}) {
  const s = blank(lantern, night, seed, soft);
  reckon(s);
  regrid(s);
  const { tool } = LANTERNS[lantern];
  if (tool) s.tools.push({ id: tool, level: 1 });
  else s.choice = { why: 'start', cards: first(s) };
  // The first few are near already.
  for (let k = 0; k < 12; k++) spawn(s, KIND.snuffer, Math.cos((k * TURN) / 12) * (250 + k * 9), Math.sin((k * TURN) / 12) * (250 + k * 9));
  return s;
}

// ---- choices ----

/** Three tools to begin with. */
const first = (s) => some(s, Object.keys(TOOLS).map((id) => ({ sort: 'tool', id, level: 1, from: 0, weight: 1 })), 3);

/** `many` of these by chance, the heavier the likelier. */
function some(s, from, many) {
  const left = [...from];
  const out = [];
  while (out.length < many && left.length) {
    let roll = chance(s) * left.reduce((sum, card) => sum + card.weight, 0);
    let i = 0;
    while (i < left.length - 1 && (roll -= left[i].weight) > 0) i++;
    const [{ weight: _, ...card }] = left.splice(i, 1);
    out.push(card);
  }
  return out;
}
/**
 * Three cards: a blend first when one is ready, then what you hold and what you could, one of them at least for what you
 * hold. A gift's cards are worth two levels.
 */
function deal(s, worth = 1) {
  const { m, tools, charms } = s;
  const cards = [];
  const blends = [];
  for (const { id, level } of tools) {
    // The first great creature has to fall before anything blends.
    if (level === TOOL_TOP && charms[TOOLS[id].with] && s.greats > 0) blends.push({ sort: 'blend', id, level: BLEND });
    else if (level < TOOL_TOP) cards.push({ sort: 'tool', id, level: level + 1, weight: 1.5 });
  }
  if (tools.length < m.slots) for (const id in TOOLS) if (!tools.some((tool) => tool.id === id)) cards.push({ sort: 'tool', id, level: 1, weight: 0.62 });
  const held = Object.keys(charms).length;
  for (const id in CHARMS) {
    const level = charms[id] ?? 0;
    // The partner of a tool you hold comes a little more often, so that a pair can be hoped for.
    const wanted = tools.some((tool) => TOOLS[tool.id].with === id) ? 1.7 : 1;
    if (level ? level < CHARM_TOP : held < m.pockets) cards.push({ sort: 'charm', id, level: level + 1, weight: (level ? 1.25 : 0.55) * wanted });
  }
  const hand = [...blends.slice(0, 2), ...some(s, cards, 3)].slice(0, 3);
  const mine = ({ sort, id, level }) => sort === 'blend' || level > 1 || (sort === 'charm' && tools.some((tool) => TOOLS[tool.id].with === id));
  if (!hand.some(mine)) hand.splice(2, 1, ...some(s, cards.filter(mine), 1));
  for (const card of hand) {
    card.from = card.level - 1;
    if (card.sort !== 'blend') card.level = Math.min(card.level + worth - 1, card.sort === 'tool' ? TOOL_TOP : CHARM_TOP);
  }
  for (const id of ['oil', 'wick', 'rush']) if (hand.length < 3) hand.push({ sort: 'extra', id, level: 0, from: 0 });
  return hand;
}
/** Whether nothing you hold, or could hold, can get better. */
const full = ({ m, tools, charms }) =>
  tools.length >= m.slots && Object.keys(charms).length >= m.pockets && tools.every(({ id, level }) => level > (charms[TOOLS[id].with] ? TOOL_TOP : TOOL_TOP - 1)) && Object.values(charms).every((level) => level === CHARM_TOP);
/** The next choice that is owed: gifts before levels. With all you hold at its best there is none: a level is damage and light. */
function offer(s) {
  if (full(s)) {
    s.extra += s.owed + s.boons;
    mend(s, 8 * (s.owed + s.boons));
    s.owed = s.boons = 0;
    reckon(s);
    return;
  }
  // Not under a blow about to fall, nor on the heels of the last one: but it does not wait for ever.
  s.waits += STEP;
  const busy = s.time - s.chose < 2.5 || s.zones.some((z) => !z.done) || s.waves.length > 0 || s.great?.mode === 'swoop';
  if (busy && s.waits < 5) return;
  s.waits = 0;
  if (s.boons > 0) s.choice = { why: 'gift', cards: deal(s, 2) };
  else if (s.owed > 0) s.choice = { why: 'level', cards: deal(s) };
}
/** What the cards that are neither tool nor charm do, once all you hold is as good as it gets. */
export const EXTRAS = {
  oil: { name: 'A Drink of Oil', line: 'Mends two fifths of your light.' },
  wick: { name: 'Longer Wick', line: 'All damage up by 5%, for good.' },
  rush: { name: 'Night Wind', line: 'Throws every creature in sight away.' },
};
export function choose(s, k) {
  const card = s.choice?.cards[k];
  if (!card) return false;
  if (card.sort === 'charm') s.charms[card.id] = card.level;
  else if (card.sort === 'extra') {
    if (card.id === 'oil') mend(s, s.p.max * 0.4);
    if (card.id === 'wick') s.extra++;
    if (card.id === 'rush') rush(s);
  } else {
    const tool = s.tools.find((t) => t.id === card.id);
    if (tool) tool.level = card.level;
    else s.tools.push({ id: card.id, level: card.level });
    if (card.sort === 'blend') {
      s.blends.push(card.id);
      // The night falls back from it.
      rush(s);
      s.p.hurt = 1.5;
      tell(s, 'blend', s.p.x, s.p.y);
    }
  }
  if (s.choice.why === 'gift') s.boons--;
  if (s.choice.why === 'level') s.owed--;
  s.choice = null;
  s.chose = s.time;
  // A moment's grace, to find the way again.
  s.p.hurt = Math.max(s.p.hurt, 1);
  reckon(s);
  return true;
}
/** Other cards, three times a run. */
export function reroll(s) {
  if (!s.choice || s.rerolls < 1) return false;
  s.rerolls--;
  s.choice = { ...s.choice, cards: s.choice.why === 'start' ? first(s) : deal(s, s.choice.why === 'gift' ? 2 : 1) };
  return true;
}
/** Throws every creature in sight away. */
function rush(s) {
  for (let i = near(s, s.p.x, s.p.y, 420, found) - 1; i >= 0; i--) hit(s, found[i], 5, LIGHT, 900, s.p.x, s.p.y);
}
function mend(s, by) {
  const had = s.p.hp;
  s.p.hp = Math.min(s.p.max, had + by);
  tell(s, 'mend', s.p.x, s.p.y, s.p.hp - had);
}

// ---- who comes ----

/** How much more a creature has than at dusk, by the second. */
export const toughness = (time) => 1 + (time / 60) * 0.38 + (time / 60) ** 2 * 0.095;

function spawn(s, kind, x, y, crown = 0) {
  const { c } = s;
  const i = add(c, x, y);
  if (i < 0) return -1;
  c.px[i] = x;
  c.py[i] = y;
  c.kind[i] = kind;
  c.crown[i] = crown;
  c.seed[i] = chance(s);
  c.t[i] = c.seed[i] * 2;
  c.hp[i] = c.max[i] = KINDS[kind].hp * toughness(s.time) * NIGHTS[s.night].hp * (crown ? 14 : 1);
  return i;
}
/** A place on the ring round you, more often on the side you walk to. */
function outside(s) {
  const { p } = s;
  let a = between(s, 0, TURN);
  if (p.moving && chance(s) < 0.45) a = Math.atan2(p.fy, p.fx) + between(s, -1, 1);
  const r = OUT + between(s, 0, 50);
  return [p.x + Math.cos(a) * r, p.y + Math.sin(a) * r];
}
function pick(s, kinds) {
  let roll = chance(s) * Object.values(kinds).reduce((a, b) => a + b, 0);
  for (const id in kinds) if ((roll -= kinds[id]) <= 0) return KIND[id];
  return KIND[Object.keys(kinds)[0]];
}
export const waveAt = (time) => WAVES.findLast((wave) => wave.at <= time);

const COMPANY = { velvet: 14, warden: 26, dark: 34 };
function direct(s) {
  const { c, p } = s;
  const wave = waveAt(s.time);
  while (s.next < MOMENTS.length && MOMENTS[s.next].at <= s.time && !s.great) {
    const { what, kind } = MOMENTS[s.next++];
    if (what === 'great') {
      s.tough = NIGHTS[s.night].hp;
      arrive(s, kind);
      regrid(s);
    }
    if (what === 'crown') {
      spawn(s, pick(s, { snuffer: 1, ...(s.time > 250 && { stumpjaw: 1, keyhole: 1 }) }), ...outside(s), 1);
      tell(s, 'crown', p.x, p.y);
    }
    if (what === 'ring') {
      const many = 34 + Math.floor(s.time / 12);
      for (let k = 0; k < many; k++) spawn(s, KIND.snuffer, p.x + Math.cos((k * TURN) / many) * 330, p.y + Math.sin((k * TURN) / many) * 400);
      tell(s, 'crowd', p.x, p.y);
    }
    if (what === 'stream') {
      // A river of wings from one side, through where you are.
      const a = between(s, 0, TURN);
      const many = 40 + Math.floor(s.time / 6);
      for (let k = 0; k < many; k++) {
        const [along, off] = [OUT + (k / many) * 420, between(s, -70, 70)];
        spawn(s, KIND.flitter, p.x + Math.cos(a) * along - Math.sin(a) * off, p.y + Math.sin(a) * along + Math.cos(a) * off);
      }
      tell(s, 'crowd', p.x, p.y);
    }
  }
  if (s.calm > 0 || s.dawn) {
    s.calm -= STEP;
    return;
  }
  const want = s.great ? COMPANY[s.great.id] : wave.want;
  if (c.n >= want || c.n > CAP - 140) return;
  // The emptier the night, the faster it fills.
  s.due = (s.due ?? 0) + Math.min(s.time > 600 ? 420 : 110, 1.5 + (want - c.n) * 0.42) * STEP * (s.great ? 0.35 : 1);
  for (; s.due >= 1; s.due--) spawn(s, pick(s, s.great ? { snuffer: 2, flitter: 1 } : wave.kinds), ...outside(s));
}

// ---- how they come ----

function stepCreatures(s) {
  const { c, p, m } = s;
  const quick = NIGHTS[s.night].speed * (1.03 + s.time / 3000);
  // Before a great creature and at dawn, the small ones run.
  const flee = s.dawn || s.calm > 0 || (s.great && s.great.mode === 'arrive');
  let [touching, worst, wx, wy, by] = [0, 0, 0, 0, 0];
  for (let i = 0; i < c.n; i++) {
    c.px[i] = c.x[i];
    c.py[i] = c.y[i];
    if (c.flash[i] > 0) c.flash[i] -= STEP * 7;
    if (c.dead[i]) continue;
    if (c.burnT[i] > 0) {
      c.burnT[i] -= STEP;
      if ((s.n + i) % 20 === 0) {
        scorch(s, i, c.burn[i] / 3);
        if (c.dead[i]) continue;
      }
    }
    const kind = KINDS[c.kind[i]];
    if (kind.move === 'great') continue;
    if (c.chill[i] > 0) c.chill[i] -= STEP;
    if (c.snare[i] > 0) c.snare[i] -= STEP;
    if (c.freeze[i] > -1.2) c.freeze[i] -= STEP;
    const dx = p.x - c.x[i];
    const dy = p.y - c.y[i];
    const far = Math.sqrt(dx * dx + dy * dy) || 1;
    if ((i + s.n) % 4 === 0) {
      let speed = kind.speed * quick * (0.88 + c.seed[i] * 0.24) * (c.crown[i] ? 0.92 : 1);
      // Numbers of their own, not pairs: made for each of a thousand creatures, pairs would be swept up mid-game.
      let ux = dx / far;
      let uy = dy / far;
      c.t[i] += STEP * 4;
      const t = c.t[i];
      if (flee) {
        ux = -ux;
        uy = -uy;
        speed = 190;
      } else if (kind.move === 'flutter') {
        const sway = Math.sin(t * 4.5 + c.seed[i] * 9) * 0.8;
        const side = ux;
        ux -= uy * sway;
        uy += side * sway;
      } else if (kind.move === 'hop') speed *= t % 0.95 < 0.48 ? 2 : 0.05;
      else if (kind.move === 'charge') {
        if (c.mode[i] === 0 && far < 165 && t > 1.6) {
          c.mode[i] = 1;
          c.t[i] = 0;
          c.ax[i] = ux;
          c.ay[i] = uy;
        } else if (c.mode[i] === 1) {
          speed = 0;
          if (t > 0.75) {
            c.mode[i] = 2;
            c.t[i] = 0;
          }
        } else if (c.mode[i] === 2) {
          ux = c.ax[i];
          uy = c.ay[i];
          speed = 265;
          if (t > 0.95) {
            c.mode[i] = 0;
            c.t[i] = 0;
          }
        }
      } else if (kind.move === 'spit') {
        if (far < 125) {
          ux = -ux;
          uy = -uy;
        } else if (far < 180) speed *= 0.1;
        if (c.mode[i] === 0 && t > 2.8 && far < 270) {
          c.mode[i] = 1;
          c.t[i] = 0;
        } else if (c.mode[i] === 1) {
          speed = 0;
          if (t > 0.6) {
            c.mode[i] = 0;
            c.t[i] = c.seed[i];
            spit(s, c.x[i], c.y[i] - 4);
            tell(s, 'spit', c.x[i], c.y[i]);
          }
        }
      }
      if (c.chill[i] > 0) speed *= c.crown[i] ? 0.8 : 0.64;
      if (c.snare[i] > 0) speed *= 0.62;
      if (c.freeze[i] > 0) speed = 0;
      let vx = ux * speed;
      let vy = uy * speed;
      const r = radius(c, i);
      const push = crowd(s, i, r);
      vx += push.x * 150;
      vy += push.y * 150;
      const it = standingAt(s.first, c.x[i], c.y[i]);
      if (it) {
        const ox = c.x[i] - it.x;
        const oy = c.y[i] - it.y;
        const off = Math.sqrt(ox * ox + oy * oy) || 1;
        const deep = it.r + r - off;
        if (deep > 0) {
          vx += (ox / off) * deep * 16;
          vy += (oy / off) * deep * 16;
        }
      }
      c.vx[i] = vx;
      c.vy[i] = vy;
      // Left behind, it comes round to the front.
      if (far > 660 && !flee) {
        [c.x[i], c.y[i]] = outside(s);
        [c.px[i], c.py[i]] = [c.x[i], c.y[i]];
        continue;
      }
      if (far > 520 && flee && !c.crown[i]) {
        c.dead[i] = 1;
        continue;
      }
    }
    c.x[i] += (c.vx[i] + c.kx[i]) * STEP;
    c.y[i] += (c.vy[i] + c.ky[i]) * STEP;
    c.kx[i] *= 0.9;
    c.ky[i] *= 0.9;
    const reach = radius(c, i) + 7;
    if (far < reach) {
      // It bites, and does not walk through you.
      c.x[i] -= (dx / far) * (reach - far) * 0.3;
      c.y[i] -= (dy / far) * (reach - far) * 0.3;
      if (c.freeze[i] > 0 || flee) continue;
      touching++;
      const bite = kind.bite * (c.crown[i] ? 1.7 : 1) * (1 + s.time / 520);
      if (bite > worst) [worst, wx, wy, by] = [bite, c.x[i], c.y[i], c.kind[i]];
    }
  }
  if (worst) hurt(s, worst * Math.min(1.7, 0.9 + touching * 0.1), wx, wy, KINDS[by].name);

  // The lantern's own light singes what comes close, and a storm lantern's flashes strike all it falls on.
  const singe = 0.5;
  for (let k = near(s, p.x, p.y, 70 * s.reach, found) - 1; k >= 0; k--) {
    const i = found[k];
    if ((s.n + i) % 30 === 0) hit(s, i, (3.4 + s.level * 0.2) * m.singe * singe * 2, LIGHT);
  }
  if (LANTERNS[s.lantern].flash && s.n % 420 === 419) {
    tell(s, 'flash', p.x, p.y);
    for (let k = near(s, p.x, p.y, 185, found) - 1; k >= 0; k--) hit(s, found[k], 12 + s.level * 1.4, LIGHT, 60, p.x, p.y);
  }
}
function stepShots(s) {
  const { shots, p } = s;
  for (let i = shots.n - 1; i >= 0; i--) {
    shots.px[i] = shots.x[i];
    shots.py[i] = shots.y[i];
    shots.x[i] += shots.vx[i] * STEP;
    shots.y[i] += shots.vy[i] * STEP;
    shots.life[i] -= STEP;
    if (Math.hypot(shots.x[i] - p.x, shots.y[i] - p.y) < 13) {
      hurt(s, shots.bite[i], shots.x[i], shots.y[i], KINDS[shots.by[i]].name);
      shots.life[i] = 0;
    }
    if (shots.life[i] <= 0) drop(shots, i);
  }
}

function stepSparks(s) {
  const { sparks, p } = s;
  for (let i = sparks.n - 1; i >= 0; i--) {
    sparks.px[i] = sparks.x[i];
    sparks.py[i] = sparks.y[i];
    sparks.t[i] += STEP;
    const dx = p.x - sparks.x[i];
    const dy = p.y - sparks.y[i];
    const far = Math.sqrt(dx * dx + dy * dy) || 1;
    if (far < 62 && sparks.t[i] > 0.2) sparks.pulled[i] = 1;
    if (sparks.pulled[i]) {
      sparks.v[i] = Math.min(620, sparks.v[i] + 1100 * STEP);
      const by = Math.min(far, sparks.v[i] * STEP);
      sparks.x[i] += (dx / far) * by;
      sparks.y[i] += (dy / far) * by;
    }
    if (far > 900 && sparks.sort[i] !== 2) {
      // Far behind: what it was worth is brought round to where you may come by.
      [sparks.x[i], sparks.y[i]] = [p.x + between(s, -300, 300), p.y + between(s, -300, 300)];
      [sparks.px[i], sparks.py[i]] = [sparks.x[i], sparks.y[i]];
    }
    if (far > 14) continue;
    const { sort, worth } = { sort: sparks.sort[i], worth: sparks.worth[i] };
    drop(sparks, i);
    if (sort === 0) {
      s.spark += worth;
      p.haste = Math.min(1, p.haste + 0.11);
      tell(s, 'spark', p.x, p.y, worth);
    }
    if (sort === 1) mend(s, 30);
    if (sort === 2) {
      s.boons++;
      tell(s, 'gift', p.x, p.y);
    }
    if (sort === 3) {
      tell(s, 'chime', p.x, p.y);
      sparks.pulled.fill(1, 0, sparks.n);
    }
  }
  while (s.spark >= cost(s.level)) {
    s.spark -= cost(s.level);
    s.level++;
    s.owed++;
    tell(s, 'level', p.x, p.y, s.level);
  }
}

/**
 * The dark finds who stays in one place: after five seconds a hand comes up under them, and then more. A step or two aside
 * is enough, so standing is for a moment, not for a night.
 */
function linger(s) {
  const { p, stay } = s;
  if (Math.abs(p.x - stay.x) + Math.abs(p.y - stay.y) > 70 || s.dawn || s.time < 45) {
    Object.assign(stay, { x: p.x, y: p.y, t: 0 });
    return;
  }
  stay.t += STEP;
  if (stay.t < 5) return;
  stay.t -= 2.6;
  zone(s, 'circle', p.x, p.y, 0.95, 10 + s.time / 90, { r: 54, hand: true });
  tell(s, 'found', p.x, p.y);
}

/** The great creature is down: the night holds its breath. */
function fall(s) {
  const { great: g, p } = s;
  tell(s, 'fallen', g.x, g.y, s.greats);
  s.greats++;
  s.great = null;
  s.zones = [];
  s.waves = [];
  s.stones = [];
  s.shots.n = 0;
  if (s.greats === 3) {
    s.dawn = s.time;
    p.hurt = 99;
    tell(s, 'dawn', p.x, p.y);
    return;
  }
  s.calm = 9;
  for (const k of [0, 1]) drip(s, g.x + (k ? 48 : -48), g.y, 2, 1);
  drip(s, g.x, g.y + 20, 1, 0);
  drip(s, g.x, g.y - 20, 1, 0);
  for (let k = 0; k < 18; k++) drip(s, g.x + between(s, -60, 60), g.y + between(s, -60, 60), 0, 3 + s.greats * 2);
}

/**
 * One step of the run, a sixtieth of a second: `ix`, `iy` is where the thumb points, up to 1 long. While there is a choice
 * to make, or the run is over, nothing moves.
 */
export function step(s, ix, iy) {
  if (s.choice || s.over) return;
  const { p, c, m } = s;
  s.n++;
  s.time += STEP;
  direct(s);

  const push = Math.min(1, Math.hypot(ix, iy));
  p.moving = push > 0.05;
  p.px = p.x;
  p.py = p.y;
  if (p.moving) {
    const long = Math.hypot(ix, iy);
    [p.fx, p.fy] = [ix / long, iy / long];
    p.x += p.fx * push * m.speed * STEP;
    p.y += p.fy * push * m.speed * STEP;
  }
  const it = standingAt(s.first, p.x, p.y);
  for (const stone of it ? [it, ...s.stones] : s.stones) {
    const [dx, dy] = [p.x - stone.x, p.y - stone.y];
    const far = Math.sqrt(dx * dx + dy * dy) || 1;
    if (far < stone.r + 8) {
      p.x = stone.x + (dx / far) * (stone.r + 8);
      p.y = stone.y + (dy / far) * (stone.r + 8);
    }
  }
  p.walked = Math.hypot(p.x - p.px, p.y - p.py);
  p.still = Math.max(0, Math.min(1, p.still + (p.moving ? -STEP / 1.8 : STEP / 0.45)));
  p.haste = Math.max(0, p.haste - STEP * 0.2);
  if (p.hurt > 0) p.hurt -= STEP;
  s.haste = 1 + m.still * p.still + m.jar * p.haste;
  s.reach = m.reach;

  linger(s);
  regrid(s);
  useTools(s);
  moveTools(s);
  stepCreatures(s);
  stepGreat(s);
  stepShots(s);
  stepSparks(s);
  if (s.great?.fallen) fall(s);
  for (let i = c.n - 1; i >= 0; i--) if (c.dead[i]) drop(c, i);
  if (s.dawn && s.time > s.dawn + 6) s.over = 'dawn';
  if (!s.over && !s.dawn && s.owed + s.boons > 0) offer(s);
}

// ---- keeping a run ----

const text = (bytes) => {
  let out = '';
  for (let i = 0; i < bytes.length; i += 8192) out += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(out);
};
/** A run as text, to go on with exactly as it was. */
export function pack(s) {
  return JSON.stringify(s, (key, value) => {
    if (key === 'events') return [];
    if (!value || value.cap === undefined) return value;
    const fields = {};
    for (const f in value) {
      const a = value[f];
      if (ArrayBuffer.isView(a)) fields[f] = text(new Uint8Array(a.buffer, 0, (value.n * a.byteLength) / value.cap));
    }
    return { pool: value.n, fields };
  });
}
/** The run in such a text, or null when it is not one this version of the game can go on with. */
export function unpack(kept) {
  try {
    const from = JSON.parse(kept);
    if (from?.v !== 1 || !LANTERNS[from.lantern] || !NIGHTS[from.night]) return null;
    const s = blank(from.lantern, from.night, from.first, from.soft);
    for (const key in from) {
      if (from[key]?.pool === undefined) {
        s[key] = from[key];
        continue;
      }
      s[key].n = from[key].pool;
      for (const [f, bytes] of Object.entries(from[key].fields)) {
        const a = s[key][f];
        new Uint8Array(a.buffer).set(Uint8Array.from(atob(bytes), (ch) => ch.charCodeAt(0)));
      }
    }
    reckon(s);
    regrid(s);
    return s;
  } catch {
    return null;
  }
}

// ---- what lasts ----

/** What the runs played so far have lit, from their records: lanterns, blends found, and the hardest night open. */
export function earned(runs) {
  const any = (is) => runs.some(is);
  const lanterns = ['tin'];
  if (any((r) => r.seconds >= 240)) lanterns.push('paper');
  if (any((r) => r.greats >= 1)) lanterns.push('storm');
  if (any((r) => r.blends?.length > 2)) lanterns.push('coal');
  if (any((r) => r.dawn)) lanterns.push('glass');
  if (any((r) => r.dawn && r.night > 0)) lanterns.push('moon');
  const seen = runs.filter((r) => r.dawn).map((r) => r.night);
  return { lanterns, blends: Object.keys(TOOLS).filter((id) => any((r) => r.blends?.includes(id))), nights: Math.min(NIGHTS.length - 1, Math.max(-1, ...seen) + 1) };
}
/**
 * The nights of one person, `me` (null for the owner), from everybody's records. One made on this device and not yet named is
 * theirs. One with no maker named counts as the owner's: that is how Handroll marks what the owner's side did.
 */
export const own = (records, me) => records.filter((r) => (r.made_here ? me : (r.created_by ?? null)) === me).map((r) => r.data);
/** A finished run, as its record keeps it. */
export const summary = (s) => ({
  seconds: Math.floor(s.time),
  dawn: s.over === 'dawn',
  night: s.night,
  lantern: s.lantern,
  felled: s.felled,
  greats: s.greats,
  level: s.level,
  tools: s.tools.map((tool) => tool.id),
  charms: Object.keys(s.charms),
  blends: s.blends,
  soft: s.soft,
  // Which night it was, to know it again: one is never kept twice.
  seed: s.first >>> 0,
});
/** All that two accounts of what is lit have between them: what was lit once stays lit. */
export const together = (a, b) => ({
  lanterns: Object.keys(LANTERNS).filter((id) => a.lanterns.includes(id) || b?.lanterns?.includes(id)),
  blends: Object.keys(TOOLS).filter((id) => a.blends.includes(id) || b?.blends?.includes(id)),
  nights: Math.max(a.nights, b?.nights ?? 0),
});
