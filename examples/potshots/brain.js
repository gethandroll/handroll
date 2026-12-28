// The opponent: works out a throw as a person would, by eye, then misses it as a person would. The first throw at a pot
// is a guess, wrong by some strength and some angle. The next one at the same pot corrects most of that, and a change of
// wind brings some of it back.
import { G, HOPS, KINDS, VEG, VMAX, WIND, canAct, fork, hop, living, settle, solid, step, throwVeg, thrower } from './sim.js';
import { MID, W } from './garden.js';

/**
 * `guess` is how far off a first throw is, as [part of the strength, degrees], `keep` what is left of that after each
 * correction, `shake` the hand on every throw, `wind` how badly a new wind is read, and `looks` how many throws it tries in its head.
 */
export const LEVELS = {
  easy: { name: 'Nell', about: 'Seven and a half. Throws first, thinks later.', guess: [0.26, 11.5], keep: 0.86, shake: [0.064, 4], wind: 0.05, looks: 1 },
  fair: { name: 'Mr Mulch', about: 'Has watched the wind for forty years.', guess: [0.15, 6.6], keep: 0.72, shake: [0.038, 2.3], wind: 0.025, looks: 3 },
  fierce: { name: 'Dame Edwina', about: 'Best in Show, eleven years running.', guess: [0.075, 3.4], keep: 0.52, shake: [0.021, 1.3], wind: 0.012, looks: 9 },
};

/** What an opponent remembers of its own misses through a match. */
export const newMemory = () => ({ off: {}, last: null });

const bell = (chance) => (chance() + chance() + chance() + chance() - 2) * 1.73;

/** The strength that brings a throw at an angle onto a place, by the parabola; or nothing when no throw does. */
function strength(s, from, to, up, fast) {
  const way = Math.sign(to.x - from.x) || 1;
  const across = Math.abs(to.x - from.x);
  const wind = s.wind * WIND * way;
  const slope = Math.tan((up * Math.PI) / 180);
  const half = (across * slope + (to.y - (from.y - 8))) / (G + wind * slope); // half the square of the time
  if (!(half > 0)) return null;
  const speed = (across - wind * half) / (Math.cos((up * Math.PI) / 180) * Math.sqrt(2 * half));
  const power = speed / (VMAX * fast);
  return power > 0.08 && power <= 1 ? power : null;
}

/** Where a throw first meets anything, looking no further than the flight itself. */
function flight(s, from, kind, angle, power) {
  const v = VMAX * power * (VEG[kind].fast ?? 1);
  let x = from.x;
  let y = from.y - 8;
  let vx = Math.cos((angle * Math.PI) / 180) * v;
  let vy = -Math.sin((angle * Math.PI) / 180) * v;
  for (let i = 0; i < 500; i++) {
    vx += (s.wind * WIND) / 60;
    vy += G / 60;
    if (kind === 'broccoli' && vy > 0) { vy = Math.min(vy, 95); vx += (s.wind * 7 - vx) * 0.045; }
    const n = Math.ceil(Math.hypot(vx, vy) / 240);
    for (let k = 0; k < n; k++) {
      x += vx / 60 / n;
      y += vy / 60 / n;
      if (i > 3 && solid(s, x, y)) return { x, y };
      if (i > 3 && s.pots.some((p) => !p.out && p.id !== s.who && (vy > 0 || p.side !== s.side) && Math.hypot(p.x - x, p.y - y) < p.r + 6)) return { x, y };
    }
    if (x < -60 || x > W + 60) return null;
  }
  return null;
}

const ANGLES = [62, 54, 70, 46, 76, 38, 30, 81];

/** Throws that ought to come down by each foe, the nearest to it first. */
function ideas(s, chance) {
  const me = thrower(s);
  const found = [];
  for (const foe of living(s, 1 - s.side)) {
    for (const up of ANGLES) {
      const power = strength(s, me, foe, up, 1);
      if (!power) continue;
      const angle = foe.x > me.x ? up : 180 - up;
      const at = flight(s, me, 'potato', angle, power);
      const miss = at ? Math.hypot(at.x - foe.x, at.y - foe.y) : 400;
      // The weak are worth finishing, and an easy angle is worth having.
      found.push({ foe: foe.id, angle, power, miss, rank: miss + foe.hp * 0.12 + Math.abs(up - 58) * 0.25 + chance() * 12 });
    }
  }
  return found.sort((a, b) => a.rank - b.rank);
}

/** The same place reached with another vegetable, which may fly differently. */
function suited(s, idea, kind) {
  if (kind === 'broccoli') {
    const foe = s.pots[idea.foe];
    const right = foe.x > thrower(s).x;
    let best = null;
    for (const up of [60, 72]) for (let power = 0.3; power <= 1; power += 0.05) {
      const at = flight(s, thrower(s), kind, right ? up : 180 - up, power);
      const miss = at ? Math.hypot(at.x - foe.x, at.y - foe.y) : 400;
      if (!best || miss < best.miss) best = { ...idea, angle: right ? up : 180 - up, power, miss };
    }
    return best;
  }
  const power = idea.power / (VEG[kind].fast ?? 1);
  return power <= 1 ? { ...idea, power } : null;
}

/** What a throw has to be worth before it is made: the plain ones never waste a turn, and a cabbage at nobody does. */
const COST = { potato: 4, carrot: 0, peas: 0, beetroot: 0, broccoli: 0, chilli: 0, pumpkin: 0, onion: 4, garlic: 6, cabbage: 24 };

const worth = (after, before) => {
  const t = after.log[0] ?? after.now;
  const cries = after.pots.reduce((n, p, i) => n + (p.cry && !before.pots[i].cry ? (p.side === before.side ? -5 : 5) : 0), 0);
  return t.dealt + t.smashed.length * 35 - t.own * 1.3 - (t.lost === undefined ? 0 : 50) + cries;
};

/**
 * Works out a turn. A generator, which yields often, so that the page can think a little each frame and keep drawing.
 * Returns `{ hops, kind, angle, power }`. `chance` gives numbers in [0, 1).
 */
export function* think(s, level, memory, chance = Math.random) {
  const mind = LEVELS[level];
  let here = s;
  let hops = [];
  let list = ideas(here, chance);
  yield;

  // Nothing in reach from here, or, now and then, a better place to stand: look a few hops either way.
  if (!list.length || list[0].miss > 40) {
    for (const way of [Math.sign(MID - thrower(s).x), -Math.sign(MID - thrower(s).x)])
      for (const n of [2, HOPS]) {
        const there = fork(s);
        for (let i = 0; i < n; i++) { hop(there, way); settle(there); }
        yield;
        if (!canAct(there) || there.who !== s.who || thrower(there).hp < thrower(s).hp - 8) continue;
        const seen = ideas(there, chance);
        if (seen.length && (!list.length || seen[0].miss < list[0].miss - 20)) [here, hops, list] = [there, Array(n).fill(way), seen];
      }
  }
  // Boxed in: up and over, and hope.
  if (!list.length) return { hops, kind: 'potato', angle: s.side ? 118 : 62, power: 0.6 + chance() * 0.3 };

  const basket = KINDS.filter((k) => here.ammo[here.side][k] && k !== 'potato');
  const tries = [];
  for (let i = 0; i < mind.looks; i++) {
    const idea = list[Math.min(list.length - 1, i % Math.max(1, Math.ceil(mind.looks / 2)))];
    // One thought in three is of the plain potato: a basket that comes home full is no fun.
    const kind = i % 3 === 0 || !basket.length ? 'potato' : basket[Math.floor(chance() * basket.length)];
    const how = suited(here, idea, kind);
    if (!how) continue;
    const after = fork(here);
    after.events = null;
    if (!throwVeg(after, kind, how.angle, how.power)) continue;
    for (let n = 0; after.phase === 'fly' && !after.log.length; n++) { step(after); if (n % 12 === 11) yield; }
    tries.push({ ...how, kind, worth: worth(after, here) - COST[kind] + bell(chance) * (level === 'easy' ? 14 : 3) });
    yield;
  }
  if (!tries.length) tries.push({ ...list[0], kind: 'potato', worth: 0 });
  tries.sort((a, b) => b.worth - a.worth);
  const chosen = tries[0];

  // What the head knows and what the hand does.
  const off = memory.off[chosen.foe];
  const [byPower, byAngle] = mind.guess;
  if (!off) memory.off[chosen.foe] = { power: bell(chance) * byPower, angle: bell(chance) * byAngle, wind: s.wind };
  else {
    off.power = off.power * mind.keep + bell(chance) * mind.wind * Math.abs(s.wind - off.wind);
    off.angle *= mind.keep;
    off.wind = s.wind;
  }
  const { power, angle } = memory.off[chosen.foe];
  const weep = thrower(s).cry ? 4 : 0;
  return {
    hops,
    kind: chosen.kind,
    foe: chosen.foe,
    angle: chosen.angle + angle + bell(chance) * (mind.shake[1] + weep),
    power: Math.max(0.1, Math.min(1, chosen.power * (1 + power + bell(chance) * mind.shake[0]))),
  };
}

/** Thinks to the end at once, for a test or a measurement. */
export function decide(s, level, memory, chance) {
  const thought = think(s, level, memory, chance);
  for (;;) { const { done, value } = thought.next(); if (done) return value; }
}
