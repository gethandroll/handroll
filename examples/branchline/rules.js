// The railway: people, trains, signals, seasons and the end of a game. It runs in steps, 30 a second, and knows nothing of
// the screen. `state` is plain data and holds all of it, so a country that is closed and opened again goes on as if it had
// never stopped. What can be worked out from `state` and the land (the rings that trains run on, the signals, the ways
// people take) is worked out again, and never saved.
import { FAIR, HARBOUR, KINDS, MOST_TOWNS, makeCountry, stream } from './land.js';
import { crossings, survey } from './lay.js';

export const HZ = 30;
export const SEASON = 75 * HZ;
export const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];
export const LINES = ['Red', 'Yellow', 'Blue', 'Orange', 'Teal', 'Violet', 'Pink'];
export const STRIKES = 3; // towns that may give the railway up before it closes
export const SEATS = 6; // in a carriage
export const MOST_CARS = 4;
export const MOST_TRAINS = 4; // on one line
const SPEED = 4.4; // units a second
const PULL = 3.4; // units a second, each second
const ENGINE = 1.0; // lengths
const CAR = 1.05;
const GAP = 0.7; // between a train and the one ahead
const BEFORE = 1; // where a train waits for a signal, before the crossing
const AFTER = 0.7; // how far past it its tail must be
const DS = 0.2; // between two samples of a ring
const CHANGE = 5; // what changing trains costs a traveller, in seconds
const SIDE = 0.23; // how far each of the two tracks lies from the middle of a line
const LEVELS = [0, 7, 20, 40, 68, 105, 150, 210]; // people served for each size of a town
const GRACE = 6 * HZ; // into a season before its trouble starts

export const trainLength = (cars) => ENGINE + cars * CAR;
export const townSize = (served) => LEVELS.findLastIndex((n) => served >= n) + 1;
export const roomAt = (town) => 6 + townSize(town.served) + (town.hall ? 8 : 0);
export const seasonOf = (state) => Math.floor(state.t / SEASON) % 4;
export const yearOf = (state) => Math.floor(state.t / SEASON / 4) + 1;
const mod = (a, n) => ((a % n) + n) % n;

/** What each gift is. `have` says whether it still makes sense. */
export const GIFTS = {
  line: { name: 'New line', text: 'One more colour to draw with.', have: (s) => s.owned.lines < LINES.length && s.lines.slice(0, s.owned.lines).every(Boolean) },
  arches: { name: 'Two arches', text: 'For bridges, tunnels and flyovers.', have: () => true },
  cars: { name: 'Two carriages', text: `Each seats ${SEATS} more.`, have: () => true },
  hall: { name: 'Grand station', text: 'Room for 8 more to wait.', have: (s) => s.towns.some((t, i) => !t.hall && s.lines.some((l) => l?.towns.includes(i))) },
  plough: { name: 'Snowploughs', text: 'Snow never slows a train again.', have: (s) => !s.owned.plough },
  banks: { name: 'High banks', text: 'Floods never slow a train again.', have: (s) => !s.owned.banks },
  broom: { name: 'Track brushes', text: 'Leaves never slow a train again.', have: (s) => !s.owned.broom },
};

/** A new game on the country of a number. In `calm` nobody loses patience. */
export function newGame(number, calm = false) {
  const state = {
    v: 1,
    number,
    calm,
    t: 0,
    chance: Math.imul(number, 2654435761) | 0,
    towns: [],
    lines: LINES.map(() => null),
    trains: [],
    made: 0, // trains so far, for their ids
    spare: { engines: 3, cars: 0 },
    owned: { lines: 3, arches: 2, plough: false, banks: false, broom: false },
    flyovers: [],
    trees: [],
    rush: null,
    wish: null,
    gift: null,
    strikes: [],
    carried: 0,
    history: [0],
    hard: false,
    over: null,
  };
  const game = openGame(state);
  for (let i = 0; i < 3; i++) game.openTown();
  state.chance = game.chance();
  return game;
}

/** Takes up a game from its state. `land` may be given when the country is made already. */
export function openGame(state, land = makeCountry(state.number)) {
  const r = stream(state.chance);
  const events = [];
  let net;

  const tell = (type, more) => {
    if (events.length < 200) events.push({ type, ...more });
  };
  const draw = (list) => list[Math.floor(r() * list.length)];

  // ---------- the network: worked out again whenever a line changes ----------

  /** The closed way that the trains of a line run round: out on one track and back on the other. */
  function makeRing(line, legs, dir) {
    const raw = [];
    const stops = [];
    const at = legs.map(() => ({})); // for each stretch and direction, where on the ring each of its samples is
    let s = 0;
    const put = (x, y, z, ground) => {
      const p = raw.at(-1);
      if (p) s += Math.hypot(x - p[0], z - p[2]);
      raw.push([x, y, z, ground, s]);
      return s;
    };
    const run = (i, way, back) => {
      const map = new Float32Array(way.n);
      for (let k = 0; k < way.n; k++) {
        const j = back ? way.n - 1 - k : k;
        const a = Math.max(0, j - 1);
        const b = Math.min(way.n - 1, j + 1);
        const sign = back ? -1 : 1;
        const dx = (way.x[b] - way.x[a]) * sign;
        const dz = (way.z[b] - way.z[a]) * sign;
        const len = Math.hypot(dx, dz) || 1;
        map[j] = put(way.x[j] - (dz / len) * SIDE, way.y[j], way.z[j] + (dx / len) * SIDE, way.ground[j]);
      }
      at[i][back ? 'back' : 'out'] = map;
    };
    /** A small loop past the last town, where a train turns round. */
    const turn = () => {
      const [x, y, z] = raw.at(-1);
      const [px, , pz] = raw[Math.max(0, raw.length - 4)];
      const len = Math.hypot(x - px, z - pz) || 1;
      const hx = (x - px) / len;
      const hz = (z - pz) / len;
      const cx = x + hz * SIDE;
      const cz = z - hx * SIDE;
      for (let k = 1; k < 12; k++) {
        const a = (k / 12) * Math.PI;
        const out = Math.sin(a) * 0.85;
        const wide = Math.cos(a) * SIDE + Math.sin(2 * a) * 0.3;
        put(cx + hx * out - hz * wide, y, cz + hz * out + hx * wide, 0);
      }
    };
    const n = legs.length;
    if (line.loop)
      for (let q = 0; q < n; q++) {
        const i = dir ? n - 1 - q : q;
        run(i, legs[i].way, dir === 1);
        stops.push({ s, town: dir ? line.towns[i] : line.towns[(i + 1) % n] });
      }
    else {
      for (let i = 0; i < n; i++) {
        run(i, legs[i].way, false);
        stops.push({ s, town: line.towns[i + 1] });
      }
      turn();
      for (let i = n - 1; i >= 0; i--) {
        run(i, legs[i].way, true);
        stops.push({ s, town: line.towns[i] });
      }
      turn();
    }
    s += Math.hypot(raw[0][0] - raw.at(-1)[0], raw[0][2] - raw.at(-1)[2]);
    const size = Math.max(8, Math.round(s / DS));
    const ring = { len: s, size, x: new Float32Array(size), y: new Float32Array(size), z: new Float32Array(size), ground: new Uint8Array(size), stops, at, hits: [] };
    for (let k = 0, j = 0; k < size; k++) {
      const want = (k * s) / size;
      while (j < raw.length - 1 && raw[j + 1][4] <= want) j++;
      const a = raw[j];
      const b = raw[(j + 1) % raw.length];
      const span = j + 1 < raw.length ? b[4] - a[4] : s - a[4];
      const t = span > 0 ? (want - a[4]) / span : 0;
      ring.x[k] = a[0] + (b[0] - a[0]) * t;
      ring.y[k] = a[1] + (b[1] - a[1]) * t;
      ring.z[k] = a[2] + (b[2] - a[2]) * t;
      ring.ground[k] = t < 0.5 ? a[3] : b[3];
    }
    return ring;
  }

  const surveys = new Map(); // a stretch keeps its points object until it is laid again, so its survey is kept too
  function rebuild() {
    const all = [];
    const lines = state.lines.map((line, i) => {
      if (!line) return null;
      const legs = line.legs.map((pts, k) => {
        if (!surveys.has(pts)) surveys.set(pts, survey(land, pts));
        const leg = { line: i, leg: k, ends: [line.towns[k], line.towns[(k + 1) % line.towns.length]], way: surveys.get(pts) };
        all.push(leg);
        return leg;
      });
      return { legs, rings: [], most: 0 };
    });
    for (const pts of surveys.keys()) if (!state.lines.some((l) => l?.legs.includes(pts))) surveys.delete(pts);
    const signals = crossings(all, state.towns.map((t) => land.towns[t.site]));
    // A flyover stays with its crossing. When the crossing is gone, its arch goes back to the store.
    state.flyovers = state.flyovers.filter(([x, z]) => signals.some((c) => Math.hypot(c.x - x, c.z - z) < 1.3));
    for (const [id, c] of signals.entries()) {
      c.id = id;
      c.up = state.flyovers.some(([x, z]) => Math.hypot(c.x - x, c.z - z) < 1.3);
      c.arms = [all[c.a], all[c.b]].map(({ line, leg }) => ({ line, leg }));
    }
    for (const c of signals)
      if (c.up) {
        // The first of the two climbs over the other.
        const leg = all[c.a];
        const y = leg.way.y.slice();
        for (let k = 0; k < y.length; k++) {
          const t = Math.max(0, 1 - (Math.abs(k - c.ka) * leg.way.gap) / 3.4);
          y[k] += 1.05 * t * t * (3 - 2 * t);
        }
        leg.way = { ...leg.way, y };
      }
    for (const [i, line] of state.lines.entries()) if (line) lines[i].rings = (line.loop ? [0, 1] : [0]).map((dir) => makeRing(line, lines[i].legs, dir));
    for (const [id, c] of signals.entries()) {
      if (c.up) continue;
      for (const [arm, k] of [
        [0, c.ka],
        [1, c.kb],
      ])
        for (const ring of lines[c.arms[arm].line].rings)
          for (const map of Object.values(ring.at[c.arms[arm].leg])) ring.hits.push({ s: map[Math.min(map.length - 1, Math.round(k))], id, arm });
    }
    for (const line of lines)
      if (line) {
        for (const ring of line.rings) ring.hits.sort((a, b) => a.s - b.s);
        line.most = Math.max(1, Math.min(MOST_TRAINS, Math.floor(line.rings[0].len / 7) * line.rings.length));
      }
    let used = state.flyovers.length;
    for (const leg of all) used += leg.way.spans.length;
    net = { lines, signals, used, plat: [], ride: [] };
    plan();
  }

  const ahead = (ring, a, b) => mod(b - a, ring.len);
  const trouble = () => {
    const into = state.t % SEASON;
    const season = seasonOf(state);
    if (into < GRACE || state.t < SEASON) return null;
    if (season === 0 && !state.owned.banks) return 'flood';
    if (season === 2 && !state.owned.broom) return 'leaves';
    if (season === 3 && !state.owned.plough) return 'snow';
    return null;
  };
  /** How fast a train may go over a kind of ground, as a part of full speed. */
  const pace = (ground, now) =>
    (ground & 1 ? (now === 'snow' ? 0.28 : 0.8) : 1) *
    (ground & 2 && now === 'flood' ? (state.hard ? 0.14 : 0.3) : 1) *
    (ground & 4 && now === 'leaves' ? 0.45 : 1) *
    (now === 'snow' && state.hard && !(ground & 25) ? 0.72 : 1);

  // ---------- the ways people take ----------

  /** For each kind of place: how long it takes from each platform, and from each stop aboard each train. */
  function plan() {
    const now = trouble();
    const kinds = KINDS.length;
    net.rings = net.lines.flatMap((line, i) =>
      line
        ? line.rings.map((ring, q) => {
            const running = state.trains.filter((t) => t.line === i && t.ring === q).length;
            const time = ring.stops.map((stop, j) => {
              const to = ring.stops[(j + 1) % ring.stops.length];
              let secs = 1.6;
              const steps = Math.max(1, Math.round(ahead(ring, stop.s, to.s) / DS));
              for (let k = 0; k < steps; k++) secs += DS / SPEED / pace(ring.ground[Math.floor((stop.s / ring.len) * ring.size + k) % ring.size], now);
              return secs;
            });
            const round = time.reduce((a, b) => a + b, 0);
            return { ring, line: i, q, time, wait: running ? round / running / 2 : Infinity };
          })
        : [],
    );
    net.now = now;
    net.plat = [];
    net.ride = [];
    for (let kind = 0; kind < kinds; kind++) {
      const plat = new Float32Array(state.towns.length).fill(Infinity);
      const ride = net.rings.map((r) => new Float32Array(r.time.length).fill(Infinity));
      for (let round = 0, moved = true; moved && round < 60; round++) {
        moved = false;
        for (const [n, { ring, time, wait }] of net.rings.entries()) {
          if (wait === Infinity) continue;
          for (let j = time.length - 1; j >= 0; j--) {
            const next = (j + 1) % time.length;
            const town = ring.stops[next].town;
            const best = time[j] + (land.towns[state.towns[town].site].kind === kind ? 0 : Math.min(plat[town] + CHANGE, ride[n][next]));
            if (best < ride[n][j] - 0.01) {
              ride[n][j] = best;
              moved = true;
            }
            const here = ring.stops[j].town;
            if (wait + ride[n][j] < plat[here] - 0.01) {
              plat[here] = wait + ride[n][j];
              moved = true;
            }
          }
        }
      }
      net.plat.push(plat);
      net.ride.push(ride);
    }
  }
  const ringNo = (train) => net.rings.findIndex((r) => r.line === train.line && r.q === train.ring);
  const kindOf = (town) => land.towns[state.towns[town].site].kind;

  // ---------- trains ----------

  const ringOf = (train) => net.lines[train.line].rings[train.ring];
  /** The stretch of ring that a train keeps to itself at a crossing: from its signal until its tail is past. */
  const holds = (ring, train, hit) => ahead(ring, hit.s - BEFORE, train.s) < BEFORE + AFTER + trainLength(train.cars);

  /** Puts a train on a line where there is room, as near to `near` as can be. False when the line is full. */
  function place(train, near) {
    const line = net.lines[train.line];
    const len = trainLength(train.cars);
    let best = null;
    for (const [q, ring] of line.rings.entries()) {
      const others = state.trains.filter((t) => t !== train && t.line === train.line && t.ring === q);
      for (let k = 0; k < ring.size; k += 2) {
        const s = (k * ring.len) / ring.size;
        if (others.some((t) => ahead(ring, s, t.s) < trainLength(t.cars) + GAP + 0.1 || ahead(ring, t.s, s) < len + GAP + 0.1)) continue;
        // Never on a crossing, whose signal another train may hold.
        if (ring.hits.some((h) => ahead(ring, h.s - BEFORE, s) < BEFORE + AFTER + len)) continue;
        let far = others.length * 3;
        if (near) {
          const n = (k + 2) % ring.size;
          const back = (ring.x[n] - ring.x[k]) * near.hx + (ring.z[n] - ring.z[k]) * near.hz < 0;
          far = Math.hypot(ring.x[k] - near.x, ring.z[k] - near.z) + (back ? 1.5 : 0);
        } else {
          // A train that comes out of the shed starts at a station, as far from the others as it can.
          const toStop = Math.min(...ring.stops.map((stop) => ahead(ring, s, stop.s + len / 2)));
          far += toStop - Math.min(20, ...others.map((t) => Math.min(ahead(ring, s, t.s), ahead(ring, t.s, s))));
        }
        if (!best || far < best.far) best = { q, s, far };
      }
    }
    if (!best) return false;
    Object.assign(train, { ring: best.q, s: best.s, v: 0, wait: -1, clear: [], still: 0, why: null });
    const ring = line.rings[best.q];
    let first = 0;
    for (let j = 1; j < ring.stops.length; j++) if (ahead(ring, best.s, ring.stops[j].s + len / 2) < ahead(ring, best.s, ring.stops[first].s + len / 2)) first = j;
    train.stop = first;
    return true;
  }

  function spot(train) {
    const ring = ringOf(train);
    const k = Math.floor((train.s / ring.len) * ring.size) % ring.size;
    const n = (k + 1) % ring.size;
    const len = Math.hypot(ring.x[n] - ring.x[k], ring.z[n] - ring.z[k]) || 1;
    return { x: ring.x[k], z: ring.z[k], hx: (ring.x[n] - ring.x[k]) / len, hz: (ring.z[n] - ring.z[k]) / len };
  }

  /** Takes a train back to the shed. Those aboard get off at the town nearest to it. */
  function shed(train) {
    const at = spot(train);
    unload(train, at);
    state.trains.splice(state.trains.indexOf(train), 1);
    state.spare.engines++;
    state.spare.cars += train.cars - 1;
  }
  function unload(train, at) {
    let near = 0;
    const far = (i) => Math.hypot(land.towns[state.towns[i].site].x - at.x, land.towns[state.towns[i].site].z - at.z);
    for (let i = 1; i < state.towns.length; i++) if (far(i) < far(near)) near = i;
    for (const kind of train.load) if (kind !== kindOf(near)) state.towns[near].people.push(kind);
    train.load = [];
  }

  function moveTrains() {
    const now = net.now;
    // Who holds each signal, and who has waited longest at one: the oldest asks first.
    const held = net.signals.map(() => [0, 0]);
    const wanted = net.signals.map(() => -1);
    for (const train of state.trains) {
      const ring = ringOf(train);
      // A signal that was given is kept until the tail is past it, from before the train has come to it.
      train.clear = train.clear.filter((h) => holds(ring, train, ring.hits[h]) || ahead(ring, train.s, ring.hits[h].s - BEFORE) < ring.len / 2);
      for (const h of train.clear) held[ring.hits[h].id][ring.hits[h].arm]++;
    }
    const order = [...state.trains].sort((a, b) => b.still - a.still || a.id - b.id);
    for (const train of order) {
      const ring = ringOf(train);
      const len = trainLength(train.cars);
      if (train.wait >= 0) {
        atStation(train, ring);
        continue;
      }
      if (train.sick > state.t) {
        train.v = 0;
        train.still++;
        train.why = 'engine';
        continue;
      }
      const stop = ring.stops[train.stop];
      let room = ahead(ring, train.s, stop.s + len / 2);
      let why = null;
      // The train ahead.
      let free = Infinity;
      for (const other of state.trains)
        if (other !== train && other.line === train.line && other.ring === train.ring) free = Math.min(free, ahead(ring, train.s, other.s) - trainLength(other.cars) - GAP);
      if (free < room) {
        room = Math.max(0, free);
        why = 'queue';
      }
      // A tree across the track.
      for (const tree of state.trees)
        if (tree.line === train.line)
          for (const map of Object.values(ring.at[tree.leg] ?? {})) {
            // One that fell on the train itself is behind its head, a whole ring away, and does not hold it.
            const far = Math.max(0, ahead(ring, train.s, map[Math.min(tree.k, map.length - 1)]) - 0.7);
            if (far < free) free = far;
            if (far < room) {
              room = far;
              why = 'tree';
            }
          }
      // The next signal. A train goes only when it can also leave: every crossing up to where its tail is clear must be
      // free, and so must the track beyond. So a train on a crossing never waits there, and no ring of trains can lock.
      const brake = (train.v * train.v) / (2 * PULL) + 0.6;
      for (let h = 0; h < ring.hits.length; h++) {
        const hit = ring.hits[h];
        if (train.clear.includes(h)) continue;
        let far = ahead(ring, train.s, hit.s - BEFORE);
        if (far > ring.len - 0.05) far = 0; // it stands at the signal, by a hair on the far side
        if (far > room || far > brake || far > ring.len / 2) continue;
        const chain = [h];
        let exit = far + BEFORE + AFTER + len;
        for (let q = 1; q < ring.hits.length; q++) {
          const n = (h + q) % ring.hits.length;
          const to = far + ahead(ring, hit.s, ring.hits[n].s);
          if (to >= exit) break;
          chain.push(n);
          exit = to + BEFORE + AFTER + len;
        }
        const patient = train.why === 'signal' ? train.still : 0;
        const open = chain.every((c) => {
          const { id, arm } = ring.hits[c];
          // A line that crosses itself does not wait for its own tail.
          const own = train.clear.filter((o) => ring.hits[o].id === id && ring.hits[o].arm !== arm).length;
          return train.clear.includes(c) || (held[id][1 - arm] <= own && (wanted[id] < 0 || wanted[id] === arm));
        });
        // Changing a line can leave two trains each on what the other needs. After 20 seconds the oldest is waved through.
        const away = free > Math.min(exit, ring.len / 2);
        if (away && (open || patient > 20 * HZ)) {
          for (const c of chain)
            if (!train.clear.includes(c)) {
              train.clear.push(c);
              held[ring.hits[c].id][ring.hits[c].arm]++;
            }
          continue;
        }
        if (away && patient > 4 * HZ) for (const c of chain) if (wanted[ring.hits[c].id] < 0) wanted[ring.hits[c].id] = ring.hits[c].arm;
        if (far < room) {
          room = far;
          why = away ? 'signal' : 'queue';
        }
      }
      const ground = ring.ground[Math.floor((train.s / ring.len) * ring.size) % ring.size];
      const most = Math.min(SPEED * pace(ground, now), Math.sqrt(2 * PULL * Math.max(0, room)));
      train.v = Math.min(most, train.v + PULL / HZ);
      const go = Math.min(train.v / HZ, Math.max(0, room));
      train.s = mod(train.s + go, ring.len);
      if (go < 0.002 && why) {
        train.still++;
        train.why = why;
      } else {
        train.still = 0;
        train.why = null;
      }
      if (!why && room - go < 0.04) {
        train.wait = 0;
        train.v = 0;
      }
    }
  }

  /** At a platform: one person at a time gets off or on, and the train leaves when there is nobody more. */
  function atStation(train, ring) {
    train.wait++;
    train.still = 0;
    train.why = null;
    if (train.wait < 8 || train.wait % 3) return;
    const stop = ring.stops[train.stop];
    const town = state.towns[stop.town];
    const kind = kindOf(stop.town);
    const n = ringNo(train);
    for (let i = 0; i < train.load.length; i++) {
      const to = train.load[i];
      const home = to === kind;
      if (!home && !(net.plat[to][stop.town] + CHANGE < net.ride[to][n][train.stop] - 0.5)) continue;
      train.load.splice(i, 1);
      if (home) {
        state.carried++;
        state.lines[train.line].carried++;
        serve(stop.town, 1);
        if (state.wish?.kind === kind && !state.wish.pair) state.wish.got++;
        tell('home', { town: stop.town, line: train.line });
      } else town.people.push(to);
      return;
    }
    if (train.load.length < train.cars * SEATS)
      for (let i = 0; i < town.people.length; i++) {
        const to = town.people[i];
        const ride = net.ride[to][n][train.stop];
        if (ride === Infinity || ride > net.plat[to][stop.town] + 3) continue;
        town.people.splice(i, 1);
        train.load.push(to);
        serve(stop.town, 0.5);
        return;
      }
    train.wait = -1;
    train.stop = (train.stop + 1) % ring.stops.length;
  }

  /** A town grows by the people the railway brings and takes. */
  function serve(town, much) {
    const was = townSize(state.towns[town].served);
    state.towns[town].served += much;
    if (townSize(state.towns[town].served) > was) tell('grown', { town, size: was + 1 });
  }

  // ---------- towns and people ----------

  const wait = (town) => {
    const size = townSize(town.served);
    const year = state.t / SEASON / 4;
    return ((HZ * (9 + 2 * Math.min(1, year))) / (1 + 0.14 * (size - 1)) / (1 + 0.05 * year + 0.006 * year * year)) * (0.6 + 0.8 * r());
  };

  function askFor(town) {
    const kinds = [];
    const own = kindOf(town);
    const have = new Set(state.towns.map((_, i) => kindOf(i)));
    for (const kind of have) {
      if (kind === own) continue;
      kinds.push(kind);
      if (kind === 0) kinds.push(kind); // home is where most go
      if (kind === HARBOUR && seasonOf(state) === 1) kinds.push(kind, kind);
      if (kind === FAIR && seasonOf(state) === 1 && state.hard) kinds.push(kind, kind, kind);
    }
    return draw(kinds);
  }

  function openTown() {
    const site = state.towns.length;
    if (site >= land.towns.length) return;
    state.towns.push({ site, people: [], served: 0, fill: 0, next: Math.round(HZ * (5 + r() * 5)), sulk: 0, hall: false, born: state.t });
    tell('town', { town: site });
    if (net) plan();
  }

  function tendTowns() {
    if (state.t === 0) return;
    const more = state.towns.length - 3;
    if (more >= 0 && state.towns.length < Math.min(MOST_TOWNS, land.towns.length) && state.t >= HZ * (28 + more * 40 + more * more * 1.6)) openTown();
    for (const [i, town] of state.towns.entries()) {
      const room = roomAt(town);
      if (town.sulk > 0) {
        town.sulk--;
        if (!town.sulk) tell('back', { town: i });
        continue;
      }
      if (--town.next <= 0) {
        // Word of a railway brings people: a town without one fills at half the pace.
        town.next = Math.round(wait(town) * (state.lines.some((l) => l?.towns.includes(i)) ? 1 : 2));
        // In a calm country a full platform only means that nobody else comes.
        if (!state.calm || town.people.length < room) {
          town.people.push(askFor(i));
          tell('wait', { town: i });
        }
      }
      const extra = town.people.length - room;
      const was = town.fill;
      if (extra > 0 && !state.calm) town.fill += (1 + 0.08 * extra) / (50 * HZ);
      else town.fill = Math.max(0, town.fill - 1 / (16 * HZ));
      if (was === 0 && town.fill > 0) tell('crowd', { town: i });
      if (town.fill >= 1) giveUp(i);
    }
    const rush = state.rush;
    if (rush && state.t >= rush.at) {
      const { people } = state.towns[rush.town];
      for (let k = 0; k < rush.many && (!state.calm || people.length < roomAt(state.towns[rush.town])); k++) people.push(rush.kind);
      tell('rush', { town: rush.town });
      state.rush = null;
    }
    // From the first summer a town has a day out now and then, and says so in good time.
    if (!rush && state.t > SEASON && state.t % (47 * HZ) === 0) {
      const joined = state.towns.map((_, i) => i).filter((i) => !state.towns[i].sulk && state.lines.some((l) => l?.towns.includes(i)));
      if (joined.length > 3) {
        const town = draw(joined);
        state.rush = { town, kind: askFor(town), at: state.t + 15 * HZ, many: 3 + yearOf(state) };
        tell('soon', { town });
      }
    }
  }

  /** Why a town had to wait: the first reason that fits, in the order a player could have mended it. */
  function reason(i) {
    const { people } = state.towns[i];
    const count = {};
    for (const kind of people) count[kind] = (count[kind] ?? 0) + 1;
    const kind = Number(Object.entries(count).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0);
    const lines = state.lines.flatMap((l, k) => (l?.towns.includes(i) ? [k] : []));
    // The lines that take most of them where they want to go, the quickest first: the trouble is there or nowhere.
    const time = new Map();
    for (const [n, { ring, line }] of net.rings.entries())
      for (const [j, stop] of ring.stops.entries()) if (stop.town === i) time.set(line, Math.min(time.get(line) ?? Infinity, net.ride[kind][n][j]));
    const best = Math.min(...time.values());
    const good = lines.filter((k) => time.get(k) < Infinity && time.get(k) < best * 1.6 + 6).sort((a, b) => time.get(a) - time.get(b));
    const line = good[0] ?? lines[0] ?? -1;
    const base = { town: i, kind, many: people.length, asked: count[kind] ?? 0, line };
    if (!lines.length) return { ...base, why: 'unjoined' };
    if (!lines.some((k) => state.trains.some((t) => t.line === k))) return { ...base, why: 'notrain' };
    if (!good.length) return { ...base, why: 'noway' };
    if (state.trees.some((t) => t.line === line)) return { ...base, why: 'tree' };
    const slow = net.now && net.lines[line].legs.reduce((n, leg) => n + leg.way.ground.reduce((m, g) => m + (pace(g, net.now) < 0.6 ? 1 : 0), 0), 0) > 14;
    if (slow) return { ...base, why: net.now };
    if (good.length === 1) return { ...base, why: 'oneline' };
    return { ...base, why: 'busy' };
  }

  function giveUp(i) {
    const town = state.towns[i];
    state.strikes.push({ ...reason(i), t: state.t });
    town.people = [];
    town.fill = 0;
    town.sulk = 40 * HZ;
    tell('gaveup', { town: i });
    if (state.strikes.length >= STRIKES) {
      state.over = { t: state.t, town: i };
      tell('over', { town: i });
    }
  }

  // ---------- the year ----------

  function tendYear() {
    const into = state.t % SEASON;
    if (into === GRACE) plan(); // the season's trouble begins, and people choose other ways
    if (into === 0) {
      plan();
      state.history.push(state.carried);
      wishOver();
      // From the third year every other season or so is a hard one, and its card says how.
      state.hard = yearOf(state) > 2 && r() < 0.55;
      state.gift = { cards: cards() };
      state.spare.engines++;
      state.gift.arch = game.freeArches() < 3;
      if (state.gift.arch) state.owned.arches++;
      state.trees = [];
      tell('season', { season: seasonOf(state) });
    }
    const year = yearOf(state);
    const season = seasonOf(state);
    // A storm in autumn, and from the second year in any season but winter, brings a tree down on a line in the woods.
    const often = season === 2 ? (state.hard ? 13 : 24) : year > 1 && season < 2 ? 40 : 0;
    if (often && state.trees.length < (state.hard ? 2 : 1) && into > GRACE && into % (often * HZ) === 0) fell();
    if (year > 1 && into === 33 * HZ && state.trains.length > 4) {
      const running = state.trains.filter((t) => t.wait < 0 && !t.clear.length);
      if (running.length) {
        const train = draw(running);
        train.sick = state.t + (year > 2 ? 60 : 30) * HZ;
        tell('sick', { train: train.id });
      }
    }
    for (const tree of state.trees) if (state.t > tree.until) clearTree(tree);
    if (state.wish && state.wish.got >= state.wish.want) {
      const { gift } = state.wish;
      grant(gift);
      tell('granted', { gift });
      state.wish = null;
    }
  }

  function fell() {
    const spots = [];
    for (const line of net.lines)
      for (const leg of line?.legs ?? []) {
        const { way } = leg;
        for (let k = 10; k < way.n - 10; k += 3)
          if (way.ground[k] & 4 && !net.signals.some((c) => Math.hypot(c.x - way.x[k], c.z - way.z[k]) < 2.4)) spots.push({ line: leg.line, leg: leg.leg, k });
      }
    if (!spots.length) return;
    state.trees.push({ ...draw(spots), until: state.t + 40 * HZ });
    tell('tree', {});
  }
  function clearTree(tree) {
    state.trees.splice(state.trees.indexOf(tree), 1);
    tell('cleared', {});
  }

  function cards() {
    const first = state.t === SEASON;
    const next = (seasonOf(state) + 1) % 4;
    // What helps against the season after this one is offered in time to choose it.
    const guard = { 0: 'banks', 2: 'broom', 3: 'plough' }[next];
    const pool = ['line', 'arches', 'cars', 'hall', 'cars', 'line'];
    const hand = first && GIFTS.line.have(state) ? ['line'] : guard && r() < 0.6 && GIFTS[guard].have(state) ? [guard] : [];
    // With the store nearly empty there is always a way to cross the next river.
    if (game.freeArches() < 2) hand.push('arches');
    for (let tries = 0; hand.length < 3 && tries < 60; tries++) {
      const card = draw(pool);
      if (!hand.includes(card) && GIFTS[card].have(state)) hand.push(card);
    }
    return hand;
  }

  /** The town a grand station would go to: the one with the most waiting for its room. */
  const hallFor = () => {
    let best = -1;
    const load = (i) => state.towns[i].people.length / roomAt(state.towns[i]) + state.towns[i].served / 500 + state.towns[i].fill;
    for (let i = 0; i < state.towns.length; i++) if (!state.towns[i].hall && state.lines.some((l) => l?.towns.includes(i)) && (best < 0 || load(i) > load(best))) best = i;
    return best;
  };

  function grant(card) {
    if (card === 'line') state.owned.lines++;
    else if (card === 'arches') state.owned.arches += 2;
    else if (card === 'arch') state.owned.arches++;
    else if (card === 'cars') state.spare.cars += 2;
    else if (card === 'hall') {
      const town = hallFor();
      if (town >= 0) state.towns[town].hall = true;
    } else state.owned[card] = true;
  }

  function wishOver() {
    if (state.wish) tell('unmet', {});
    state.wish = null;
  }
  /** What one town asks for this season. Meeting it brings an arch or a carriage; missing it costs nothing. */
  function makeWish() {
    const have = [...new Set(state.towns.map((_, i) => kindOf(i)))].filter((k) => k > 0);
    const gift = draw(['arch', 'cars']);
    if (r() < 0.4) {
      const pairs = [];
      for (let a = 0; a < state.towns.length; a++)
        for (let b = a + 1; b < state.towns.length; b++) {
          const [p, q] = [land.towns[state.towns[a].site], land.towns[state.towns[b].site]];
          const far = Math.hypot(p.x - q.x, p.z - q.z);
          if (far > 7 && far < 17 && !state.lines.some((l) => l?.towns.includes(a) && l.towns.includes(b))) pairs.push([a, b]);
        }
      if (pairs.length) {
        state.wish = { pair: draw(pairs), want: 1, got: 0, gift };
        return;
      }
    }
    const pace = (state.carried - (state.history.at(-2) ?? 0)) / have.length;
    state.wish = { kind: draw(have), want: Math.max(5, Math.round(pace * 0.9 + 3)), got: 0, gift };
  }

  // ---------- what the player does ----------

  const game = {
    state,
    land,
    events,
    get net() {
      return net;
    },
    openTown,
    lent: -1, // the line that gave the newest line its train, or -1
    lentCars: 1,
    chance: () => r.state,
    kindOf,
    trouble,
    pace,
    hallFor,
    reason,
    place: (i) => land.towns[state.towns[i].site],

    step() {
      if (state.over || state.gift) return false;
      state.t++;
      tendTowns();
      if (!state.over) {
        tendYear();
        moveTrains();
      }
      state.chance = r.state;
      return true;
    },

    freeArches: () => state.owned.arches - net.used,
    freeLine: () => state.lines.findIndex((line, i) => !line && i < state.owned.lines),

    /**
     * Makes line `i` into `{ towns, loop, legs }`, or takes it up when given null. The trains on it stay as near to where
     * they were as the new track lets them. Returns what `setLine` needs to put it back.
     */
    setLine(i, line) {
      const before = state.lines[i];
      const mine = state.trains.filter((t) => t.line === i);
      const where = mine.map(spot);
      // Every train's hold on a signal is found again from where it stands, since signals come and go with the track.
      state.lines[i] = line && { towns: [...line.towns], loop: Boolean(line.loop), legs: line.legs, carried: line.carried ?? before?.carried ?? 0 };
      state.trees = state.trees.filter((tree) => tree.line !== i);
      if (!line) {
        // The network of the old line is still there for the shed to read.
        for (const train of mine) shed(train);
        rebuild();
      } else {
        for (const [k, train] of mine.entries()) {
          train.at = where[k];
          train.s = -1000 * (k + 1);
        }
        rebuild();
        const kept = [];
        for (const train of mine) {
          const at = train.at;
          delete train.at;
          const rest = state.trains.filter((t) => t.line === i && t !== train && !kept.includes(t));
          // Trains not yet placed do not take up room.
          for (const t of rest) t.line = -1;
          const done = kept.length < net.lines[i].most && place(train, at);
          for (const t of rest) t.line = i;
          if (done) kept.push(train);
          else {
            unload(train, at);
            state.trains.splice(state.trains.indexOf(train), 1);
            state.spare.engines++;
            state.spare.cars += train.cars - 1;
          }
        }
        if (!mine.length) {
          // A new line wants a train. With none in the shed, the line with the most lends one.
          game.lent = -1;
          if (!state.spare.engines) {
            const busiest = state.lines.map((_, k) => state.trains.filter((t) => t.line === k).length);
            const lender = busiest.indexOf(Math.max(...busiest));
            if (busiest[lender] > 1) {
              const train = state.trains.find((t) => t.line === lender);
              game.lentCars = train.cars;
              shed(train);
              game.lent = lender;
            }
          }
          game.addTrain(i);
        }
      }
      for (const train of state.trains) {
        const ring = ringOf(train);
        train.clear = ring.hits.flatMap((hit, h) => (holds(ring, train, hit) ? [h] : []));
      }
      plan();
      if (state.wish?.pair && state.lines.some((l) => l && state.wish.pair.every((t) => l.towns.includes(t)))) state.wish.got = 1;
      return before;
    },

    /** Sends an engine with one carriage from the shed to a line. */
    addTrain(i) {
      if (!state.spare.engines || !net.lines[i] || state.trains.filter((t) => t.line === i).length >= net.lines[i].most) return false;
      const train = { id: ++state.made, line: i, ring: 0, s: 0, v: 0, cars: 1, load: [], wait: -1, stop: 0, clear: [], still: 0, why: null, sick: 0 };
      if (!place(train)) return false;
      state.trains.push(train);
      state.spare.engines--;
      plan();
      return true;
    },
    dropTrain(i) {
      const train = state.trains.findLast((t) => t.line === i);
      if (!train) return false;
      shed(train);
      plan();
      return true;
    },
    /** Adds a carriage to the shortest train of a line. */
    addCar(i) {
      const train = state.trains.filter((t) => t.line === i && t.cars < MOST_CARS).sort((a, b) => a.cars - b.cars)[0];
      if (!train || !state.spare.cars) return false;
      const near = spot(train);
      train.cars++;
      if (!place(train, near)) {
        train.cars--;
        return false;
      }
      state.spare.cars--;
      return true;
    },
    dropCar(i) {
      const train = state.trains.filter((t) => t.line === i && t.cars > 1).sort((a, b) => b.cars - a.cars)[0];
      if (!train) return false;
      train.cars--;
      state.spare.cars++;
      while (train.load.length > train.cars * SEATS) state.towns[ringOf(train).stops[train.stop].town].people.push(train.load.pop());
      return true;
    },

    /** Builds one track over the other at a crossing, or takes the flyover down again. */
    flyover(id) {
      const c = net.signals[id];
      if (!c) return false;
      if (c.up) state.flyovers = state.flyovers.filter(([x, z]) => Math.hypot(c.x - x, c.z - z) >= 1.3);
      else if (game.freeArches() > 0) state.flyovers.push([Math.round(c.x * 100) / 100, Math.round(c.z * 100) / 100]);
      else return false;
      rebuild();
      for (const train of state.trains) {
        const ring = ringOf(train);
        train.clear = ring.hits.flatMap((hit, h) => (holds(ring, train, hit) ? [h] : []));
      }
      return true;
    },

    clearTree(n) {
      if (state.trees[n]) clearTree(state.trees[n]);
    },
    mend(id) {
      const train = state.trains.find((t) => t.id === id);
      if (!train || train.sick <= state.t) return false;
      train.sick = 0;
      tell('mended', {});
      return true;
    },

    /** Takes one of the season's cards. An engine comes with every season, and an arch when few are left. */
    take(card) {
      if (!state.gift?.cards.includes(card)) return false;
      grant(card);
      state.gift = null;
      plan(); // what guards the track against this season makes other ways worth taking
      if (state.t >= SEASON) makeWish();
      state.chance = r.state;
      return true;
    },

    /** Where a train and each of its carriages are: [x, y, z, heading] for the point `back` behind its head. */
    pose(train, back, lead, out) {
      const ring = ringOf(train);
      const u = (mod(train.s + lead - back, ring.len) / ring.len) * ring.size;
      const k = Math.floor(u) % ring.size;
      const n = (k + 1) % ring.size;
      const t = u - Math.floor(u);
      out[0] = ring.x[k] + (ring.x[n] - ring.x[k]) * t;
      out[1] = ring.y[k] + (ring.y[n] - ring.y[k]) * t;
      out[2] = ring.z[k] + (ring.z[n] - ring.z[k]) * t;
      out[3] = ring.ground[k];
      return out;
    },
  };
  rebuild();
  // A hold on a signal that this network does not have means nothing: a record can be written by hand.
  for (const train of state.trains) train.clear = train.clear.filter((h) => h < ringOf(train).hits.length);
  return game;
}
