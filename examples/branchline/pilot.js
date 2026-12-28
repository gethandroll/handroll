// A player made of rules. It draws the railway behind the title, and the tests play thousands of minutes with it to see how
// long a country lasts. It uses only what a person has: lines from town to town, the shed, the cards and a tap on a tree.
import { stream } from './land.js';
import { busyCells, layLeg } from './lay.js';
import { HZ, MOST_CARS, SEATS, openGame, roomAt, townSize } from './rules.js';

/**
 * `skill` 0 joins each new town to the nearest line and never looks back. 1 also looks where its trains and carriages are
 * needed. 2 also joins a crowded town a second time, and builds flyovers.
 */
export function makePilot(game, skill = 1, seed = 1) {
  const { state, land } = game;
  const r = stream(seed);
  let rest = 0;
  const did = { lines: 0, trains: 0, cars: 0, cards: 0, taps: 0, flyovers: 0 };

  const legsBut = (skip) => state.lines.flatMap((l, i) => (l && i !== skip ? l.legs : []));
  const lay = (a, b, i) => {
    const got = layLeg(land, game.place(a), game.place(b), [], { busy: busyCells(legsBut(i)), towns: state.towns.map((_, t) => game.place(t)), free: game.freeArches() });
    return got && !got.short ? got : null;
  };
  const far = (a, b) => Math.hypot(game.place(a).x - game.place(b).x, game.place(a).z - game.place(b).z);
  const linesAt = (t) => state.lines.flatMap((l, i) => (l?.towns.includes(t) ? [i] : []));
  const trainsOn = (i) => state.trains.filter((t) => t.line === i);
  const kindsOn = (i) => new Set(state.lines[i].towns.map((t) => game.kindOf(t)));

  /** Every way to bring a town in, with what each costs in the eyes of a player. */
  function join(t, second) {
    const ways = [];
    for (const [i, line] of state.lines.entries()) {
      if (!line || line.loop || line.towns.includes(t)) continue;
      const long = line.towns.length;
      const fresh = kindsOn(i).has(game.kindOf(t)) ? 1.5 : 0;
      for (const end of [0, 1]) {
        const at = end ? line.towns.at(-1) : line.towns[0];
        ways.push({ cost: far(at, t) + long * (skill ? 1.1 : 0.3) + fresh, i, end });
      }
      if (skill)
        for (let k = 0; k + 1 < long; k++) ways.push({ cost: far(line.towns[k], t) + far(t, line.towns[k + 1]) - far(line.towns[k], line.towns[k + 1]) + long * 1.1 + fresh + 1, i, k });
    }
    const free = game.freeLine();
    if (free >= 0)
      for (let o = 0; o < state.towns.length; o++) if (o !== t && (linesAt(o).length || !state.lines.some(Boolean))) ways.push({ cost: far(o, t) + (second || skill ? 2.5 : 5) + linesAt(o).length + (game.kindOf(o) === game.kindOf(t) ? 3 : 0), i: free, from: o });
    ways.sort((a, b) => a.cost - b.cost);
    const plans = [];
    const build = (i, line) => plans.push([i, line]);
    for (const way of ways.slice(0, skill > 1 ? 12 : 6)) {
      if (plans.length && skill < 2) break;
      const line = state.lines[way.i];
      if (way.from !== undefined) {
        const got = lay(way.from, t, way.i);
        if (got) build(way.i, { towns: [way.from, t], legs: [got.pts] });
      } else if (way.end !== undefined) {
        const got = lay(way.end ? line.towns.at(-1) : line.towns[0], t, way.i);
        if (got && way.end) build(way.i, { towns: [...line.towns, t], legs: [...line.legs, got.pts] });
        else if (got) build(way.i, { towns: [t, ...line.towns], legs: [backwards(got.pts), ...line.legs] });
      } else {
        const a = lay(line.towns[way.k], t, way.i);
        const b = a && lay(t, line.towns[way.k + 1], way.i);
        if (b && a.arches + b.arches <= game.freeArches()) build(way.i, { towns: line.towns.toSpliced(way.k + 1, 0, t), legs: line.legs.toSpliced(way.k, 1, a.pts, b.pts) });
      }
    }
    if (!plans.length) return false;
    let best = plans[0];
    if (skill > 1) {
      // A careful player weighs each way by how the whole country would travel.
      const marks = plans.map(([i, line]) => judge(i, line));
      const least = Math.min(...marks);
      if (second && least > judge() * 0.95) return false;
      best = plans[marks.findIndex((m) => m <= least * 1.03)];
    }
    game.setLine(...best);
    did.lines++;
    return true;
  }

  /** How badly people would travel with line `i` laid as `line`: the time to each kind of place, and lines over full. */
  function judge(i, line) {
    const trial = openGame(structuredClone(state), land);
    if (line) trial.setLine(i, line);
    let sum = 0;
    for (const [t, town] of state.towns.entries()) for (const [kind, plat] of trial.net.plat.entries()) if (kind !== game.kindOf(t)) sum += Math.min(plat[t], 90) * (1 + 0.2 * townSize(town.served)) * (kind ? 1 : 2);
    for (const [k, l] of trial.state.lines.entries()) {
      if (!l) continue;
      const rings = trial.net.rings.filter((x) => x.line === k);
      const round = rings.reduce((n, x) => n + x.time.reduce((a, b) => a + b, 0), 0) / rings.length;
      const seats = trial.state.trains.filter((x) => x.line === k).reduce((n, x) => n + x.cars * SEATS, 0) + 1;
      const asked = l.towns.reduce((n, t) => n + (0.14 * (1 + 0.15 * townSize(state.towns[t].served))) / trial.state.lines.filter((x) => x?.towns.includes(t)).length, 0);
      sum += Math.max(0, (asked * round) / seats - 0.5) * 900;
    }
    return sum;
  }

  /** Where one more train or carriage would do the most. */
  const need = () => {
    let best = -1;
    let most = -1;
    for (const [i, line] of state.lines.entries()) {
      if (!line) continue;
      const seats = trainsOn(i).reduce((n, t) => n + t.cars, 0);
      const crowd = line.towns.reduce((n, t) => n + state.towns[t].people.length / linesAt(t).length, 0);
      const score = skill ? (crowd + line.towns.length) / (seats + 0.5) : r();
      if (score > most && trainsOn(i).length < game.net.lines[i].most) [best, most] = [i, score];
    }
    return best;
  };

  return {
    did,
    /** One look at the country: at most one thing is done, as a person has one thumb. */
    act() {
      if (state.gift) {
        const { cards } = state.gift;
        const like = ['line', 'cars', 'arches', 'hall', 'plough', 'banks', 'broom'];
        game.take(skill && cards.includes('arches') && game.freeArches() < 2 ? 'arches' : skill ? like.find((c) => cards.includes(c) && !(c === 'arches' && game.freeArches() > 4)) ?? cards[0] : cards[Math.floor(r() * cards.length)]);
        did.cards++;
        return;
      }
      if (rest-- > 0) return;
      rest = skill ? 1 : 3;
      if (state.trees.length) {
        game.clearTree(0);
        did.taps++;
        return;
      }
      const sick = state.trains.find((t) => t.sick > state.t);
      if (sick) {
        game.mend(sick.id);
        did.taps++;
        return;
      }
      const alone = state.towns.findIndex((_, i) => !linesAt(i).length);
      if (alone >= 0 && join(alone)) return;
      if (state.spare.engines) {
        const i = need();
        if (i >= 0 && game.addTrain(i)) {
          did.trains++;
          return;
        }
      }
      if (state.spare.cars) {
        const open = state.lines.map((_, i) => i).filter((i) => trainsOn(i).some((t) => t.cars < MOST_CARS));
        const crowd = (i) => state.lines[i].towns.reduce((n, t) => n + state.towns[t].people.length, 0) / trainsOn(i).reduce((n, t) => n + t.cars, 0);
        const i = skill ? open.sort((a, b) => crowd(b) - crowd(a))[0] : open[Math.floor(r() * open.length)];
        if (i !== undefined && game.addCar(i)) {
          did.cars++;
          return;
        }
      }
      if (skill < 2 || state.t % (5 * HZ)) return;
      const jam = game.net.signals.find((c) => !c.up && state.trains.some((t) => t.why === 'signal' && t.still > 2 * HZ));
      if (jam && game.freeArches() > 1 && game.flyover(jam.id)) {
        did.flyovers++;
        return;
      }
      // A train from a quiet line does more on a crowded one.
      const busy = need();
      const load = (i) => state.lines[i].towns.reduce((n, t) => n + state.towns[t].people.length / roomAt(state.towns[t]), 0) / trainsOn(i).reduce((n, t) => n + t.cars, 0.01);
      const quiet = state.lines.map((_, i) => i).filter((i) => state.lines[i] && trainsOn(i).length > 1).sort((a, b) => load(a) - load(b))[0];
      if (busy >= 0 && quiet !== undefined && quiet !== busy && load(busy) > 2.5 * load(quiet) + 0.2) {
        game.dropTrain(quiet);
        game.addTrain(busy);
        did.trains++;
        return;
      }
      const full = state.towns.findIndex((t, i) => t.people.length > roomAt(t) && linesAt(i).length < 3);
      if (full >= 0) join(full, true);
    },
  };
}

/** A stretch of track, read from its other end. */
export const backwards = (pts) => {
  const out = [];
  for (let i = pts.length - 2; i >= 0; i -= 2) out.push(pts[i], pts[i + 1]);
  return out;
};
