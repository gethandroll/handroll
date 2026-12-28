// The car, and a run on a road. No page, no clock, no chance: a run is its road and its inputs, so the inputs are the ghost
// and playing them again checks a time. All sums are those of exact.js.
import { SHOULDER, START, place } from './road.js';
import { atan2, clamp, cos, sin } from './exact.js';

/** Steps a second. The driver's hand is read every other step. */
export const HZ = 120;
const DT = 1 / HZ;
/** Raised whenever a change here changes a time: a run kept under other rules is not raced or compared. */
export const RULES = 3;
const G = 12;

// Per surface: grip, how much of it is left in a slide, how far a tyre slips before it slides (rad), what it costs to roll.
const GRIP = [1.24, 0.86, 0.6];
const KEEP = [0.86, 0.92, 0.94];
const PEAK = [0.13, 0.19, 0.23];
const ROLL = [0.25, 0.7, 0.6];
// How long a blow is felt, per surface: longest where the brakes are weakest, or a rail would stop the car better than they do.
const HURT = [1, 3, 3.8];

const FRONT = 1.25, REAR = 1.35; // metres from the weight to each axle
const TURN = 1.75; // how much the car resists turning
const PUSH = 9.6; // the engine's strongest pull, m/s2
const POWER = 215; // and its power, for each kilogram
const AIR = 0.0021;
export const WIDE = 0.95; // from the middle of the car to its side
const LONG = 1.75; // and to its nose

/** What a tyre holds for how far it slips, both as parts of their most. */
function hold(slip, peak, keep) {
  const q = Math.abs(slip) / peak;
  const f = q < 1 ? q * (1.5 - 0.5 * q * q) : 1 - (1 - keep) * Math.min(1, (q - 1) / 2.5);
  return slip < 0 ? -f : f;
}

export function newRun(road) {
  const i = START - 10;
  return {
    road, tick: 0, hand: 0, state: 'drive',
    x: road.x[i], y: road.y[i], z: road.z[i], a: road.a[i],
    vx: road.tx[i] * 15, vz: road.tz[i] * 15, vy: 0, spin: 0,
    steer: 0, brake: 0, wheel: 0, slip: 0, speed: 15, side: 0, push: 0,
    at: { i, t: 0, d: 0, metre: 1 }, grounded: true, on: 0, loose: false, off: 0, still: 0, rub: 0, falls: 0, hits: 0, air: 0,
    from: 0, splits: [], ms: 0,
    /** What happened in the last step, for the ears and eyes: {hit, land, fall, back, split, finish}. */
    did: {},
  };
}

/** A hand is one number from 0 to 62: how far the wheel is turned (-10 to 10) and the pedals: 0 is the gas, 1 lifts off it, 2 brakes. */
export const handOf = (steer, brake) => clamp(Math.round(steer * 10), -10, 10) + 10 + 21 * clamp(Math.round(brake * 2), 0, 2);
export const steerOf = (hand) => ((hand % 21) - 10) / 10;
export const brakeOf = (hand) => [0, 0.25, 1][Math.floor(hand / 21)];
export const REST = handOf(0, 0);

/** Puts the car back in the middle of the road where it left, rolling: two seconds lost are price enough. */
function putBack(run) {
  const { road } = run;
  const i = Math.max(START - 10, run.from - 4);
  Object.assign(run, { state: 'drive', x: road.x[i], y: road.y[i], z: road.z[i], a: road.a[i], vx: road.tx[i] * 9, vz: road.tz[i] * 9 });
  Object.assign(run, { vy: 0, spin: 0, steer: 0, brake: 0, wheel: 0, slip: 0, grounded: true, off: 0, still: 0, rub: 0, air: 0 });
  run.at.i = i;
  run.at.t = run.at.d = 0;
  run.did.back = true;
}

/** One step of the run. `hand` is read on every other one. */
export function step(run, hand) {
  const { road, at } = run;
  run.did = {};
  if (run.tick % 2 === 0) run.hand = run.state === 'done' ? REST : hand;
  run.tick++;
  if (run.state === 'fall') {
    run.vy -= 26 * DT;
    run.x += run.vx * DT;
    run.y += run.vy * DT;
    run.z += run.vz * DT;
    run.a += run.spin * DT;
    if (++run.off > 1.1 * HZ) putBack(run);
    return;
  }

  // The hands: a thumb jumps and keys are all or nothing, but a wheel takes its time.
  const wanted = steerOf(run.hand);
  const back = wanted * run.steer < 0 || Math.abs(wanted) < Math.abs(run.steer);
  run.steer += clamp(wanted - run.steer, (back ? -12 : -8) * DT, (back ? 12 : 8) * DT);
  run.brake += clamp((run.state === 'done' ? 0.62 : brakeOf(run.hand)) - run.brake, -9 * DT, 9 * DT);

  let fx = sin(run.a), fz = -cos(run.a);
  const along = run.vx * fx + run.vz * fz;
  const across = run.vx * -fz + run.vz * fx;
  const u = Math.max(along, 4);
  const drift = atan2(across, u);
  run.slip = along > 1 ? drift : 0;
  run.speed = Math.sqrt(run.vx * run.vx + run.vz * run.vz);

  const i = at.i;
  const surface = road.on[i];
  run.on = surface;
  run.loose = Math.abs(at.d) > road.half[i];
  const grip = G * GRIP[surface] * (run.loose ? 0.8 : 1);
  const peak = PEAK[surface], keep = KEEP[surface];
  let ahead = 0, sideways = 0, twist = 0;

  if (run.grounded) {
    const { brake } = run;
    // Braking leans the car on its nose: the front bites and the tail goes light, which is how a slide is asked for.
    const lean = brake * 0.17 - (1 - brake) * 0.03;
    const frontMost = grip * (0.49 + lean), rearMost = grip * (0.51 - lean);
    // A blow knocks the wind out of the engine, and bent metal rubs: a rail is never a way to brake.
    const hurt = run.rub > 0;
    run.rub -= DT;
    const drive = (hurt ? 0.3 : 1) * (brake > 0.05 ? 0 : Math.min(PUSH * (surface === 0 ? 1 : 0.86), POWER / Math.max(run.speed, 1)));
    // The wheels follow the way the car slides, as a driver's loosened hands let them, and the thumb asks for a pull to one
    // side on top of that. So a slide is held with the same small moves that steer.
    const arm = (FRONT * run.spin) / u;
    const wheel = clamp(run.steer * peak * 1.05 + drift * 0.94 + arm * 0.8, -0.72, 0.72);
    run.wheel = wheel;
    const front = -hold(drift + arm - wheel, peak, keep) * frontMost;
    // Tyres share their grip between pushing and holding.
    const spent = clamp((drive * 0.55 + brake * grip * 0.42) / rearMost, 0, 0.86);
    const rear = -hold(drift - (REAR * run.spin) / u, peak, keep) * rearMost * Math.sqrt(1 - spent * spent);
    run.push = drive;
    const rub = hurt && run.speed > 8 ? 7 : 0;
    ahead = drive - rub - brake * grip * 0.86 * (along > 0.5 ? 1 : 0) - AIR * along * Math.abs(along) - ROLL[surface] - (run.loose ? 2.2 + along * 0.06 : 0) - front * sin(wheel);
    sideways = front * cos(wheel) + rear;
    twist = (front * cos(wheel) * FRONT - rear * REAR) / TURN - run.spin * 1.5;
    // Past forty degrees the car is on its way round: help it back.
    const over = Math.abs(drift) - 0.62;
    if (over > 0) twist += (drift > 0 ? 1 : -1) * over * 26;
    // Uphill holds back, downhill helps.
    const climb = road.y[i + 1] - road.y[i];
    const facing = fx * road.tx[i] + fz * road.tz[i];
    ahead -= G * climb * facing;
    run.side = sideways;
  } else {
    twist = -run.spin * 0.8;
    run.side = 0;
    run.push = 0;
  }

  run.spin += twist * DT;
  run.a += run.spin * DT;
  run.vx += (ahead * fx - sideways * fz) * DT;
  run.vz += (ahead * fz + sideways * fx) * DT;
  run.x += run.vx * DT;
  run.z += run.vz * DT;

  const was = at.i + at.t;
  place(road, run.x, run.z, at.i, at);

  // The edge: a rail to lean on, at a price, or nothing at all.
  // A car across the road reaches further than one along it: its corners meet the rail, not its middle.
  const askew = Math.abs(fx * -road.tz[at.i] + fz * road.tx[at.i]);
  const limit = road.half[at.i] + SHOULDER - WIDE - askew * (LONG - WIDE);
  if (Math.abs(at.d) > limit) {
    const side = at.d > 0 ? 1 : -1;
    const nx = -road.tz[at.i] * side, nz = road.tx[at.i] * side; // outwards
    if (side > 0 ? road.right[at.i] : road.left[at.i]) {
      const deep = Math.abs(at.d) - limit;
      run.x -= nx * deep;
      run.z -= nz * deep;
      at.d = side * limit;
      const into = run.vx * nx + run.vz * nz;
      if (into > 0) {
        // The rail turns the car along itself and takes speed: a brush a little, a blow a lot.
        run.vx -= nx * into * 1.25;
        run.vz -= nz * into * 1.25;
        const scrub = 1 - clamp(into * 0.08, 0.009, 0.8);
        run.rub = Math.max(run.rub, into > 1.2 ? Math.min(5, (0.7 + into * 0.12) * HURT[surface]) : 0.08);
        run.vx *= scrub;
        run.vz *= scrub;
        const nose = fx * nx + fz * nz;
        if (nose > 0) run.spin += (side > 0 ? -1 : 1) * Math.min(1.6, into * 0.16 + nose * 0.4);
        run.spin *= 0.8;
        if (into > 1.2) {
          run.did.hit = into;
          run.hits++;
        }
      }
    } else if (Math.abs(at.d) > road.half[at.i] + SHOULDER + 0.6) {
      run.state = 'fall';
      run.falls++;
      run.off = 0;
      run.from = at.i;
      run.vy = Math.min(run.vy, 1);
      run.did.fall = true;
      return;
    }
  }

  // Up and down: the car keeps its upward speed over a crest, and flies when the road falls away faster than it does.
  const ground = road.y[at.i] + (road.y[at.i + 1] - road.y[at.i]) * at.t;
  const now = at.i + at.t;
  const rise = ((road.y[at.i + 1] - road.y[at.i]) * (run.vx * road.tx[at.i] + run.vz * road.tz[at.i])) / at.metre;
  run.vy -= G * 1.15 * DT;
  run.y += run.vy * DT;
  if (run.y <= ground) {
    if (!run.grounded && run.air > 0.12 * HZ) run.did.land = rise - run.vy;
    run.y = ground;
    run.vy = rise;
    run.grounded = true;
    run.air = 0;
  } else if (++run.air > 4) run.grounded = false;

  // Turned round or stood still: back on the road without being asked.
  fx = sin(run.a);
  fz = -cos(run.a);
  const lost = run.state === 'drive' && (fx * road.tx[at.i] + fz * road.tz[at.i] < -0.35 || run.speed < 2.2);
  run.still = lost ? run.still + 1 : 0;
  if (run.still > 0.9 * HZ) {
    run.from = at.i;
    run.falls++;
    putBack(run);
  }

  // The clock, read between two steps, so a thousandth is a thousandth.
  const line = run.splits.length < 3 ? road.splits[run.splits.length] : road.finish;
  if (run.state === 'drive' && now >= line) {
    const part = now > was ? clamp((line - was) / (now - was), 0, 1) : 1;
    const ms = Math.round(((run.tick - 1 + part) * 1000) / HZ);
    if (run.splits.length < 3) {
      run.splits.push(ms);
      run.did.split = ms;
    } else {
      run.ms = ms;
      run.state = 'done';
      run.did.finish = ms;
    }
  }
}

// ---------- a run as text ----------
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** No run is longer: a text past it is not driven, since it would only hold the phone up. */
const LONGEST = 24_000;

/** The hands of a run, one every other step, as pairs of letters: a hand, and how many times it was kept. */
export function pack(hands) {
  let out = '';
  for (let i = 0; i < hands.length; ) {
    let n = 1;
    while (n < 64 && hands[i + n] === hands[i]) n++;
    out += LETTERS[hands[i]] + LETTERS[n - 1];
    i += n;
  }
  return out;
}

/** The hands a text holds, or null when it is no run. */
export function unpack(text) {
  if (typeof text !== 'string' || text.length % 2 || text.length > LONGEST || /[^\w-]/.test(text)) return null;
  const hands = [];
  for (let i = 0; i < text.length; i += 2) {
    const hand = LETTERS.indexOf(text[i]);
    if (hand > 62) return null;
    for (let n = LETTERS.indexOf(text[i + 1]); n >= 0; n--) hands.push(hand);
  }
  return hands;
}

/** Drives a run again from its hands, to its end or theirs. */
export function replay(road, hands) {
  const run = newRun(road);
  for (let n = 0; n < hands.length * 2 && run.state !== 'done'; n++) step(run, hands[n >> 1]);
  return run;
}

/** The time a run's text gives on a road, or null when it does not reach the finish. */
export function timeOf(road, text) {
  const hands = unpack(text);
  if (!hands) return null;
  const run = replay(road, hands);
  return run.state === 'done' ? run.ms : null;
}
