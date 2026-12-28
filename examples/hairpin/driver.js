// A driver made of rules, who drives as a person does: hands on the wheel and the brake, nothing else. It proves that the
// road of the day can be driven, and its runs, at four levels of nerve, are the medals.
import { HZ, handOf, newRun, pack, step, steerOf } from './car.js';
import { atan2, chance, clamp, lerp, wrap } from './exact.js';

const EVERY = 3; // metres between the points of a line
const G = 12;
const GRIP = [1.24, 0.86, 0.6];

/** The line through the road: as straight as its width allows. `room` is how much of the width it uses. */
function lineOf(road, room) {
  const n = Math.floor((road.n - 1) / EVERY);
  const d = new Float64Array(n);
  const x = new Float64Array(n), z = new Float64Array(n);
  const put = (i) => {
    const j = i * EVERY;
    x[i] = road.x[j] - road.tz[j] * d[i];
    z[i] = road.z[j] + road.tx[j] * d[i];
  };
  for (let i = 0; i < n; i++) put(i);
  for (const gap of [8, 4, 2, 1])
    for (let round = 0; round < 60; round++)
      for (let i = gap; i < n - gap; i++) {
        const j = i * EVERY;
        const mx = (x[i - gap] + x[i + gap]) / 2 - road.x[j], mz = (z[i - gap] + z[i + gap]) / 2 - road.z[j];
        const most = Math.max(0, road.half[j] * room - 0.9);
        d[i] = clamp(mx * -road.tz[j] + mz * road.tx[j], -most, most);
        put(i);
      }
  return { n, d, x, z };
}

/** How fast each point can be taken, with braking for what comes after. */
function speeds(road, line, nerve, brakes) {
  const { n, x, z } = line;
  const v = new Float64Array(n).fill(60);
  const at = (i) => clamp(i, 0, n - 1);
  for (let i = 0; i < n; i++) {
    const a = at(i - 2), b = at(i + 2);
    const one = atan2(x[i] - x[a], z[i] - z[a]), two = atan2(x[b] - x[i], z[b] - z[i]);
    const bend = Math.abs(wrap(two - one)) / (2 * EVERY);
    v[i] = Math.sqrt((G * GRIP[road.on[i * EVERY]] * nerve) / Math.max(bend, 0.0015));
  }
  // Over a crest the car flies from a certain speed on: a driver goes past it by as much as its nerve.
  for (const { at: from, high, long } of road.crests) {
    const lift = Math.sqrt((G * 1.15) / ((high / 2) * (6.2832 / long) * (6.2832 / long)));
    for (let i = Math.floor(from / EVERY); i * EVERY < from + long && i < n; i++) v[i] = Math.min(v[i], lift * (0.8 + nerve * 0.6));
  }
  for (let i = n - 2; i >= 0; i--) {
    const j = i * EVERY;
    const slow = G * GRIP[road.on[j]] * 0.86 * brakes + G * (road.y[j + EVERY] - road.y[j]) / EVERY;
    v[i] = Math.min(v[i], Math.sqrt(v[i + 1] * v[i + 1] + 2 * Math.max(1, slow) * EVERY));
  }
  return v;
}

/** Two drivers with no human failing, who prove that a road can be driven clean, calmly and in earnest. The first drives on the title. */
export const NERVES = {
  silver: { room: 0.6, nerve: 0.6, brakes: 0.62, top: 32 },
  gold: { room: 0.8, nerve: 0.78, brakes: 0.76, top: 60 },
};
/** A driver for a road: a function that looks at a run and answers with a hand. */
export function driverFor(road, { room, nerve, brakes, top = 60, look = 0.34, near = 5 }) {
  const line = lineOf(road, room);
  const v = speeds(road, line, nerve, brakes);
  let slowing = false;
  return (run) => {
    const here = run.at.i + run.at.t;
    const ahead = Math.min(line.n - 1.01, (here + near + run.speed * look) / EVERY);
    const i = Math.floor(ahead), t = ahead - i;
    const tx = line.x[i] + (line.x[i + 1] - line.x[i]) * t - run.x, tz = line.z[i] + (line.z[i + 1] - line.z[i]) * t - run.z;
    const far = Math.sqrt(tx * tx + tz * tz);
    // From the way the car goes, not the way it points: in a slide the two differ.
    const off = wrap(atan2(tx, -tz) - atan2(run.vx, -run.vz));
    const bend = (2 * off) / Math.max(far, 3);
    const pull = run.speed * run.speed * bend;
    const grip = G * GRIP[run.on];
    const steer = clamp(pull / (grip * 0.95) + (run.speed * bend - run.spin) * 0.22, -1, 1);
    const s = Math.min(line.n - 1.01, (here + run.speed * 0.06) / EVERY);
    const want = Math.min(top, v[Math.floor(s)]);
    const over = run.speed - want;
    slowing = slowing ? over > 0 : over > 0.7;
    return handOf(steer, slowing ? (over > 1.2 ? 1 : 0.5) : 0);
  };
}

/** Drives a road from start to finish: the run, and its hands, or null when it takes longer than `limit` seconds. */
export function drive(road, nerve, limit = 150) {
  const driver = driverFor(road, nerve);
  const run = newRun(road);
  const hands = [];
  while (run.state !== 'done') {
    if (run.tick > limit * HZ) return null;
    if (run.tick % 2 === 0) hands.push(driver(run));
    step(run, hands[hands.length - 1]);
  }
  return { run, hands };
}

// ---------- people ----------
/**
 * Four people at the wheel. Each drives as above but sees the road `late` seconds after it is so, moves a thumb that takes
 * time and wanders by `wobble`, and is a little bolder or shyer at every try, by up to `vary`.
 */
export const PEOPLE = {
  beginner: { room: 0.35, nerve: 0.5, brakes: 0.5, top: 26, look: 0.55, near: 7, late: 0.3, wobble: 0.34, vary: 0.3 },
  casual: { room: 0.5, nerve: 0.6, brakes: 0.62, top: 34, look: 0.45, near: 6, late: 0.2, wobble: 0.18, vary: 0.14 },
  good: { room: 0.7, nerve: 0.7, brakes: 0.72, top: 60, look: 0.42, near: 6, late: 0.16, wobble: 0.1, vary: 0.1 },
  expert: { room: 0.8, nerve: 0.8, brakes: 0.8, top: 60, look: 0.42, near: 7, late: 0.13, wobble: 0.05, vary: 0.05 },
};

/** One try of a person on a road, told apart from the others by `seed`: the run, and its hands. */
export function tryRoad(road, who, seed) {
  const next = chance(seed);
  const mood = () => 1 + (next() - 0.5) * 2 * who.vary;
  const driver = driverFor(road, { ...who, nerve: who.nerve * mood(), brakes: who.brakes * mood() });
  const run = newRun(road);
  const seen = [], hands = [];
  const late = Math.round((who.late * HZ) / 2);
  let thumb = 0, stray = 0, held = 0;
  while (run.state !== 'done' && run.tick < 150 * HZ) {
    if (run.tick % 2 === 0) {
      const { at, speed, vx, vz, x, z, spin, on } = run;
      seen.push({ at: { ...at }, speed, vx, vz, x, z, spin, on });
      const hand = driver(seen.length > late ? seen.shift() : seen[0]);
      stray += (next() - 0.5) * who.wobble - stray * 0.05;
      thumb += clamp(steerOf(hand) + stray - thumb, -0.13, 0.13);
      // A thumb rests where it is until it is well off.
      if (Math.abs(thumb - held) > 0.11) held = thumb;
      hands.push(handOf(held, Math.floor(hand / 21) / 2));
    }
    step(run, hands[hands.length - 1]);
  }
  return { run, hands };
}

/** Many tries of one person, those that reached the finish, quickest first; `clean` leaves out those that touched something. */
export function tries(road, who, many, seed, clean) {
  const all = [];
  for (let i = 0; i < many; i++) {
    const done = tryRoad(road, who, seed + i * 7919);
    if (done.run.state === 'done' && !(clean && (done.run.hits || done.run.falls))) all.push(done);
  }
  return all.sort((a, b) => a.run.ms - b.run.ms);
}

/** What an expert finds out by driving one road over and over: how wide, how fast and how late suits it. The hands get no better. */
export function learn(road, many, seed) {
  const next = chance(seed);
  let best = PEOPLE.expert, quickest = Infinity;
  for (let i = 0; i < many; i++) {
    const wide = i < many / 2 ? 1 : 0.35;
    const near = (value, by) => value + lerp(-by, by, next()) * wide;
    const who = i ? { ...best, room: Math.min(1, near(best.room, 0.15)), nerve: near(best.nerve, 0.14), brakes: near(best.brakes, 0.12), look: near(best.look, 0.14), near: near(best.near, 2.5) } : best;
    // The better of two tries, so that luck does not teach the wrong thing.
    const [done] = tries(road, who, 2, seed + i * 31, true);
    if (!done || done.run.ms >= quickest) continue;
    quickest = done.run.ms;
    best = who;
  }
  return best;
}

/**
 * The medals of a road, each a run that one of these people drove: bronze is the beginner's middling try, silver the casual
 * driver's, gold a good driver's better one, and the ace a middling try of an expert who has learned the road, and not
 * of the quickest of the `experts` who learned it, but of one whom most of them match. So each can be
 * won by hands like those it was made with. Null when they do not come out one well above the other.
 */
export function medalsOf(road, { many, lessons, experts, seed }) {
  const pick = (list, part) => list[Math.floor((list.length - 1) * part)];
  const aces = Array.from({ length: experts }, (_, i) => pick(tries(road, learn(road, lessons, seed + 3 + i * 1009), many, seed + 4 + i, true), 0.5))
    .filter(Boolean)
    .sort((a, b) => a.run.ms - b.run.ms);
  const runs = {
    bronze: pick(tries(road, PEOPLE.beginner, many, seed, false), 0.5),
    silver: pick(tries(road, PEOPLE.casual, many, seed + 1, true), 0.4),
    gold: pick(tries(road, PEOPLE.good, many, seed + 2, true), 0.2),
    ace: pick(aces, 0.75),
  };
  const medals = {};
  let last = Infinity;
  for (const [medal, done] of Object.entries(runs)) {
    if (!done || done.run.ms > last - 300) return null;
    last = done.run.ms;
    medals[medal] = { ms: last, run: pack(done.hands) };
  }
  return medals;
}
