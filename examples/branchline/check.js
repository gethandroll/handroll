// Whether a saved game is one. A record can be written by hand, by an agent or by an older phone, and a game read from a
// broken one would stop the app or run for ever. So every part is looked at before any of it is used.
import { D, MOST_TOWNS, W } from './land.js';
import { GIFTS, LINES, MOST_CARS, SEATS } from './rules.js';

const number = (v, least, most) => typeof v === 'number' && v >= least && v <= most;
const whole = (v, least, most) => Number.isInteger(v) && v >= least && v <= most;
const list = (v, most, each) => Array.isArray(v) && v.length <= most && v.every(each);
const flag = (v) => typeof v === 'boolean';
const LONG = 1e7; // steps, about four days of play

/** The state in a text, or null when it is not a whole game. */
export function readState(text) {
  let s;
  try {
    s = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof s !== 'object' || s === null) return null;
  const kind = (v) => whole(v, 0, 5);
  const town = (v) => whole(v, 0, s.towns.length - 1);
  const stops = (line) => (line.loop ? line.towns.length : 2 * line.towns.length - 2);
  /** A stretch: pairs of numbers inside the country, each close to the one before. */
  const leg = (pts) =>
    list(pts, 600, (v) => number(v, -D, D)) &&
    pts.length >= 4 &&
    pts.length % 2 === 0 &&
    pts.every((v, i) => (i % 2 ? Math.abs(v) <= D / 2 : Math.abs(v) <= W / 2) && (i < 2 || Math.abs(v - pts[i - 2]) <= 2));
  const line = (l) =>
    l === null ||
    (typeof l === 'object' &&
      list(l.towns, MOST_TOWNS, town) &&
      l.towns.length >= 2 &&
      new Set(l.towns).size === l.towns.length &&
      flag(l.loop) &&
      (!l.loop || l.towns.length > 2) &&
      list(l.legs, MOST_TOWNS, leg) &&
      l.legs.length === l.towns.length - (l.loop ? 0 : 1) &&
      whole(l.carried, 0, 1e9));
  const train = (t) => {
    const on = s.lines[t?.line];
    return (
      Boolean(on) &&
      whole(t.id, 1, 1e6) &&
      whole(t.ring, 0, on.loop ? 1 : 0) &&
      number(t.s, 0, 5000) &&
      number(t.v, 0, 10) &&
      whole(t.cars, 1, MOST_CARS) &&
      list(t.load, t.cars * SEATS, kind) &&
      whole(t.wait, -1, LONG) &&
      whole(t.stop, 0, stops(on) - 1) &&
      list(t.clear, 400, (h) => whole(h, 0, 400)) &&
      whole(t.still, 0, LONG) &&
      number(t.sick, 0, LONG)
    );
  };
  const place = (t, i) =>
    typeof t === 'object' && t !== null && t.site === i && list(t.people, 2000, kind) && number(t.served, 0, 1e9) && number(t.fill, 0, 2) && number(t.next, -10, LONG) && number(t.sulk, 0, LONG) && flag(t.hall) && number(t.born, 0, LONG);
  const wish = (w) => w === null || (whole(w?.want, 1, 1e6) && number(w.got, 0, 1e9) && ['arch', 'cars'].includes(w.gift) && (w.pair ? list(w.pair, 2, town) && w.pair.length === 2 : kind(w.kind)));
  const good =
    whole(s.number, 1, 999999) &&
    flag(s.calm) &&
    flag(s.hard) &&
    whole(s.t, 0, LONG) &&
    whole(s.chance, -2147483648, 2147483647) &&
    list(s.towns, MOST_TOWNS, place) &&
    s.towns.length >= 3 &&
    list(s.lines, LINES.length, line) &&
    s.lines.length === LINES.length &&
    list(s.trains, 40, train) &&
    whole(s.made, 0, 1e6) &&
    whole(s.spare?.engines, 0, 1e6) &&
    whole(s.spare.cars, 0, 1e6) &&
    whole(s.owned?.lines, 1, LINES.length) &&
    whole(s.owned.arches, 0, 1e6) &&
    ['plough', 'banks', 'broom'].every((g) => flag(s.owned[g])) &&
    list(s.flyovers, 200, (f) => list(f, 2, (v) => number(v, -D, D)) && f.length === 2) &&
    list(s.trees, 10, (t) => Boolean(s.lines[t?.line]?.legs[t.leg]) && whole(t.k, 0, 2000) && number(t.until, 0, LONG)) &&
    (s.rush === null || (town(s.rush?.town) && kind(s.rush.kind) && number(s.rush.at, 0, LONG) && whole(s.rush.many, 0, 1000))) &&
    wish(s.wish) &&
    (s.gift === null || (list(s.gift?.cards, 6, (c) => Object.hasOwn(GIFTS, c)) && s.gift.cards.length > 0)) &&
    list(s.strikes, 3, (k) => town(k?.town) && kind(k.kind) && typeof k.why === 'string' && number(k.t, 0, LONG)) &&
    whole(s.carried, 0, 1e9) &&
    list(s.history, 6000, (n) => number(n, 0, 1e9)) &&
    s.history.length > 0 &&
    (s.over === null || (town(s.over?.town) && number(s.over.t, 0, LONG)));
  return good ? s : null;
}

const seen = new Map(); // a text is looked at once: a list asks for the same ones again and again
export function sound(text) {
  if (!seen.has(text)) {
    if (seen.size > 200) seen.clear();
    seen.set(text, readState(text) !== null);
  }
  return seen.get(text);
}
