// A line while the thumb still draws it: which towns it has taken in, and the track it would lay. Nothing in the game
// changes until it is let go.
import { busyCells, layLeg } from './lay.js';
import { backwards } from './pilot.js';

/**
 * `from` says what the thumb took hold of: `{ town }` starts a new line there, `{ end }` (0 or 1) pulls an end of line `line`,
 * and `{ leg }` pulls its track between two towns.
 */
export function makeDraft(game, line, from) {
  const { state, land } = game;
  const old = state.lines[line];
  const all = state.towns.map((_, t) => game.place(t));
  // The working end is always the last. A line pulled by its first end is turned round for the while.
  const turned = from.end === 0;
  const towns = old ? [...old.towns] : [from.town];
  const legs = old ? [...old.legs] : [];
  if (turned) {
    towns.reverse();
    legs.reverse();
    for (const [i, pts] of legs.entries()) legs[i] = backwards(pts);
  }
  const start = [...legs];
  const bending = from.leg !== undefined;
  const others = busyCells(state.lines.flatMap((l, i) => (l && i !== line ? l.legs : [])));
  const spent = (list) => list.reduce((n, pts) => n + arches(pts), 0);
  const counted = new Map();
  const arches = (pts) => counted.get(pts) ?? 0;
  for (const leg of game.net.lines[line]?.legs ?? []) counted.set(turned ? legs[legs.length - 1 - leg.leg] : legs[leg.leg], leg.way.spans.length);
  // What the line has already spent comes back to it when it is laid again.
  const purse = game.freeArches() + spent(legs);

  let loop = Boolean(old?.loop);
  let stroke = [];
  let live = null; // the stretch from the last town to the thumb
  let moved = false;
  let stuck = null; // the town that could not be reached, and what it would take
  let via = null; // while bending: the two stretches in place of the old one, or the one, and the town between

  const numbers = new Map();
  let marked = { key: null, busy: others };
  const lay = (a, b, points, skip = -1) => {
    const mine = legs.filter((_, i) => i !== skip);
    // The line's own track is marked anew only when a stretch of it has changed.
    const key = mine.map((pts) => numbers.get(pts) ?? (numbers.set(pts, numbers.size), numbers.size - 1)).join();
    if (key !== marked.key) marked = { key, busy: busyCells(mine, others) };
    const got = layLeg(land, a, b, points, { busy: marked.busy, towns: all, free: purse - spent(mine) });
    if (got) counted.set(got.pts, got.arches);
    return got;
  };
  /** The thumb wanders; the track keeps the way it went and not its shaking. */
  const trail = () => {
    const out = [];
    for (let i = 0; i < stroke.length; i += 2) if (!out.length || Math.hypot(stroke[i] - out.at(-2), stroke[i + 1] - out.at(-1)) > 0.8) out.push(stroke[i], stroke[i + 1]);
    return out;
  };

  function take(town) {
    const last = towns.at(-1);
    if (town === last && !loop) {
      stroke = [];
      return false;
    }
    if (loop) {
      // Going back from where the ring closed opens it again.
      if (town === last || town === towns.at(-2)) {
        loop = false;
        legs.pop();
        stroke = [];
        return true;
      }
      return false;
    }
    if (town === towns.at(-2)) {
      towns.pop();
      legs.pop();
      stroke = [];
      return true;
    }
    const closes = town === towns[0] && towns.length > 2;
    if (towns.includes(town) && !closes) return false;
    const got = lay(all[last], all[town], trail());
    if (!got || got.short) {
      stuck = { town, need: got?.arches ?? 0, have: purse - spent(legs), wide: got?.wide ?? !got };
      return false;
    }
    legs.push(got.pts);
    if (closes) loop = true;
    else towns.push(town);
    stroke = [];
    stuck = null;
    return true;
  }

  return {
    line,
    get towns() {
      return towns;
    },
    get stuck() {
      return stuck;
    },
    get moved() {
      return moved;
    },
    get loop() {
      return loop;
    },
    /** The town a bent track would take in. */
    get between() {
      return via?.town ?? null;
    },

    /** The thumb is at a place in the country, and on a town when `town` is a number. True when a town was taken in or let go. */
    move(at, town = null) {
      if (bending) {
        const i = from.leg;
        const [a, b] = [towns[i], towns[(i + 1) % towns.length]];
        const into = town !== null && !towns.includes(town) ? town : null;
        const was = via?.town ?? null;
        stuck = null;
        moved = true;
        if (into !== null) {
          if (was === into) return false;
          const first = lay(all[a], all[into], [], i);
          const second = lay(all[into], all[b], [], i);
          const free = purse - spent(legs.filter((_, k) => k !== i));
          if (!first || !second || first.short || second.short || first.arches + second.arches > free) {
            stuck = { town: into, need: (first?.arches ?? 0) + (second?.arches ?? 0), have: free };
            via = null;
            return false;
          }
          via = { town: into, legs: [first.pts, second.pts] };
          return true;
        }
        const got = lay(all[a], all[b], [at.x, at.z], i);
        if (got && !got.short) via = { town: null, legs: [got.pts] };
        else stuck = { town: b, need: got?.arches ?? 0, have: purse - spent(legs.filter((_, k) => k !== i)), wide: got?.wide };
        return was !== null;
      }
      if (stroke.length < 2 || Math.hypot(at.x - stroke.at(-2), at.z - stroke.at(-1)) > 0.35) stroke.push(at.x, at.z);
      moved = true;
      if (town !== null) {
        const changed = take(town);
        live = null;
        if (changed || stuck?.town === town) return changed;
      } else if (stuck) stuck = null;
      const last = all[towns.at(-1)];
      live = !loop && Math.hypot(at.x - last.x, at.z - last.z) > 1.4 ? lay(last, at, trail()) : null;
      return false;
    },

    /** Every stretch to show: `{ pts, live, bad }`. */
    sketch() {
      if (bending) return legs.flatMap((pts, i) => (i === from.leg && via ? via.legs.map((p) => ({ pts: p, live: true })) : [{ pts }]));
      const out = legs.map((pts) => ({ pts }));
      if (live) out.push({ pts: live.pts, live: true, bad: live.short });
      return out;
    },
    /** How many arches it would take from the store beyond those the line has, and how many there are. */
    cost() {
      const list = bending && via ? legs.flatMap((pts, i) => (i === from.leg ? via.legs : [pts])) : legs;
      return { arches: spent(list), left: purse - spent(list), next: live ? live.arches : 0, short: Boolean(live?.short) };
    },

    /** What to lay: a line for `setLine`, null to take the line up, or undefined when nothing has changed. */
    result() {
      if (bending) {
        if (!via) return undefined;
        const i = from.leg;
        return { towns: via.town === null ? towns : towns.toSpliced(i + 1, 0, via.town), legs: legs.toSpliced(i, 1, ...via.legs), loop };
      }
      if (old && legs.length === start.length && legs.every((pts, i) => pts === start[i])) return undefined;
      if (towns.length < 2) return old ? null : undefined;
      return turned && !loop ? { towns: towns.toReversed(), legs: legs.toReversed().map(backwards), loop } : { towns: [...towns], legs: [...legs], loop };
    },
  };
}
