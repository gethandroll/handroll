// Blue Chalk's physics: one shot, worked out from start to rest before any of it is drawn. No DOM, clock or random number.
//
// Between two contacts a ball on cloth either slides, rolls or flies, and in each its acceleration is constant, so its path
// is an exact parabola. The shot is therefore not stepped: the next contact is found by solving for when two paths meet
// (a quartic, or a quadratic for a cushion), everything is moved to that moment, and the contact is answered. A ball cannot
// pass through another at any speed, and only + - * / and square roots are used, which every device rounds the same way:
// the same shot gives the same result, to the last bit.
//
// Metres, seconds, radians. x is across the table, y along it (the rack is at +y), z up, and a ball's z is its height above
// where it rests. The numbers are from David Alciatore's physical properties of pool and his technical proofs
// (drdavepoolinfo.com), and the table and its pockets from the WPA's equipment specifications.

export const R = 0.028575; // a 2 1/4 inch ball
export const MASS = 0.17;
const G = 9.81;
const MU_SLIDE = 0.2; // ball on cloth, slipping
export const MU_ROLL = 0.01; // ball on cloth, rolling
const SPIN_SLOW = 10; // rad/s a second lost by a ball spinning like a top
const E_BALL = 0.95; // what two balls keep of the speed they meet with
const E_TABLE = 0.5; // the same for a ball dropped on the slate
const E_RAIL = 0.77; // and for the cushion, along the line through its nose: a rolling ball keeps 0.7 to 0.75 of its speed
const MU_RAIL = 0.2;
const NOSE = 0.27; // the cushion's nose stands this much of R above the ball's middle: 63.5% of its height

/** The playing surface between the cushions' noses: the eight-foot table of the world rules, 92 by 46 inches. */
export const LENGTH = 2.3368;
export const WIDTH = 1.1684;
const HX = WIDTH / 2;
const HY = LENGTH / 2;
/** The head string, behind which a break is played from, and the foot spot, where the rack's first ball stands. */
export const HEAD = -LENGTH / 4;
export const FOOT = LENGTH / 4;

const NOSE_COS = Math.sqrt(1 - NOSE * NOSE);
/** How far from a cushion's nose the middle of a ball is when they touch. */
export const REACH = R * NOSE_COS;

export const REST = 0, ROLL = 1, SLIDE = 2, AIR = 3, GONE = 4;

// ---------- the table ----------
// A corner's mouth is 4 5/8 inches between the points of its jaws, a side's 5 1/8. The jaws turn off the cushion's line by
// 38 and 76 degrees (the world rules' 142 and 104). A ball falls once its middle is over the edge of the slate.
const CORNER = 0.1175, SIDE = 0.1302;
const CUSHION = 0.05; // the cushion's depth, from its nose to the wooden rail
const S38 = 0.6156614753256583, C38 = 0.7880107536067219, S76 = 0.9702957262759965, C76 = 0.24192189559966773;
const DIAG = Math.SQRT1_2;
const CUT = CORNER * DIAG; // from the corner of the noses' rectangle to a jaw, along the cushion

/** The six pockets: where the slate is cut, `r` the cut's radius, and `aim`, the middle of the mouth, which a shot is aimed at. */
export const POCKETS = [];
for (const sy of [-1, 0, 1])
  for (const sx of [-1, 1]) {
    if (sy === 0) POCKETS.push({ x: sx * (HX + 0.068), y: 0, r: 0.062, aim: [sx * (HX + 0.004), 0], mouth: SIDE, side: true, in: [-sx, 0] });
    else {
      const mouth = CUT / 2;
      const deep = 0.03 + 0.062;
      POCKETS.push({
        x: sx * (HX - mouth + deep * DIAG), y: sy * (HY - mouth + deep * DIAG), r: 0.062,
        aim: [sx * (HX - mouth + 0.012), sy * (HY - mouth + 0.012)], mouth: CORNER, side: false, in: [-sx * DIAG, -sy * DIAG],
      });
    }
  }

/** The cushions as lines the ball meets: from (ax, ay) to (bx, by), with (nx, ny) pointing off it, onto the table. */
export const RAILS = [];
/** The points of the jaws. */
export const JAWS = [];
/** Each cushion with its two jaws: the outline the screen draws, from its first jaw's back to its second's. */
export const CUSHIONS = [];
{
  const line = (ax, ay, bx, by, main) => {
    const l = Math.sqrt((bx - ax) ** 2 + (by - ay) ** 2);
    const dx = (bx - ax) / l, dy = (by - ay) / l;
    RAILS.push({ ax, ay, bx, by, dx, dy, l, nx: -dy, ny: dx, main });
  };
  // Each goes round the table anticlockwise, so that the table is on its left.
  const cushion = (ax, ay, bx, by, sa, ca, sb, cb) => {
    const l = Math.sqrt((bx - ax) ** 2 + (by - ay) ** 2);
    const dx = (bx - ax) / l, dy = (by - ay) / l;
    const nx = -dy, ny = dx;
    const la = CUSHION / sa, lb = CUSHION / sb;
    // From each point the jaw goes on past the cushion's end and back, so that the pocket narrows to its throat.
    const a2 = [ax + (-nx * sa - dx * ca) * la, ay + (-ny * sa - dy * ca) * la];
    const b2 = [bx + (-nx * sb + dx * cb) * lb, by + (-ny * sb + dy * cb) * lb];
    line(a2[0], a2[1], ax, ay, false);
    line(ax, ay, bx, by, true);
    line(bx, by, b2[0], b2[1], false);
    JAWS.push([ax, ay], [bx, by]);
    CUSHIONS.push([a2, [ax, ay], [bx, by], b2]);
  };
  const s = SIDE / 2;
  cushion(-HX + CUT, -HY, HX - CUT, -HY, S38, C38, S38, C38);
  cushion(HX, -HY + CUT, HX, -s, S38, C38, S76, C76);
  cushion(HX, s, HX, HY - CUT, S76, C76, S38, C38);
  cushion(HX - CUT, HY, -HX + CUT, HY, S38, C38, S38, C38);
  cushion(-HX, HY - CUT, -HX, s, S38, C38, S76, C76);
  cushion(-HX, -s, -HX, -HY + CUT, S76, C76, S38, C38);
}

// ---------- arithmetic ----------
/** e to the minus x, for x of 0 or more, from products alone: Math.exp may differ in its last bit between browsers. */
function fade(x) {
  if (x > 20) return 0;
  const y = x / 1024;
  let e = 1 - y + (y * y) / 2 - (y * y * y) / 6;
  for (let i = 0; i < 10; i++) e *= e;
  return e;
}
/** Friction between two balls that slip past each other at `s` m/s: less the faster they slip. */
export const muBalls = (s) => 0.009951 + 0.108 * fade(1.088 * s);

/** Where a function falling from `fa` at `a` to `fb` at `b` crosses zero, by secants kept inside the bracket. */
function cross(f, a, b, fa, fb) {
  for (let i = 0; i < 80 && b - a > 1e-14; i++) {
    let m = i % 3 === 2 ? (a + b) / 2 : a + ((b - a) * fa) / (fa - fb);
    if (!(m > a && m < b)) m = (a + b) / 2;
    if (m === a || m === b) break;
    const fm = f(m);
    if (fm === 0) return m;
    if (fm > 0 === fa > 0) { a = m; fa = fm; } else { b = m; fb = fm; }
  }
  return fa > 0 ? a : b; // on the side where the two do not yet overlap
}

const cuts = [0, 0, 0, 0, 0, 0];
/**
 * The first moment in [0, T] at which c0 + c1 t + ... + c4 t^4 is at or below zero and falling: two balls touching while
 * they close. Its turning points split the time into stretches where it only rises or only falls, and each falling one
 * holds at most one crossing, so none is missed. Infinity when there is none.
 */
function firstTouch(c0, c1, c2, c3, c4, T) {
  const g = (t) => c0 + t * (c1 + t * (c2 + t * (c3 + t * c4)));
  const d = (t) => c1 + t * (2 * c2 + t * (3 * c3 + t * 4 * c4));
  // The turning points of the slope: 12 c4 t² + 6 c3 t + 2 c2 = 0.
  let n = 0;
  let u0 = T, u1 = T;
  const qa = 12 * c4, qb = 6 * c3, qc = 2 * c2;
  if (qa > 1e-12) {
    const disc = qb * qb - 4 * qa * qc;
    if (disc > 0) {
      const q = Math.sqrt(disc);
      u0 = (-qb - q) / (2 * qa);
      u1 = (-qb + q) / (2 * qa);
    }
  } else if (qb !== 0) u0 = -qc / qb;
  cuts[n++] = 0;
  let from = 0, df = d(0);
  for (const u of [u0, u1, T]) {
    const to = u > from ? (u < T ? u : T) : from;
    if (to <= from) continue;
    const dt = d(to);
    if (df > 0 !== dt > 0) cuts[n++] = cross(df > 0 ? d : (t) => -d(t), from, to, Math.abs(df), -Math.abs(dt));
    from = to;
    df = dt;
  }
  cuts[n++] = T;
  for (let i = 0; i + 1 < n; i++) {
    const a = cuts[i], b = cuts[i + 1];
    if (b <= a) continue;
    if (d((a + b) / 2) >= 0) continue;
    const ga = g(a);
    if (ga <= 0) return a;
    const gb = g(b);
    if (gb < 0) return cross(g, a, b, ga, gb);
  }
  return Infinity;
}

/** The first t in [0, T] at which c0 + c1 t + c2 t² is at or below zero and falling. */
function firstBelow(c0, c1, c2, T) {
  if (c0 <= 0) {
    if (c1 < 0) return 0;
    if (c2 >= 0) return Infinity;
    // Held against it and moving off, but curving back.
    const back = c0 < 0 ? -c1 / (2 * c2) : -c1 / c2;
    return back <= T ? back : Infinity;
  }
  if (Math.abs(c2) < 1e-12) {
    const t = c1 < 0 ? -c0 / c1 : Infinity;
    return t <= T ? t : Infinity;
  }
  const disc = c1 * c1 - 4 * c2 * c0;
  if (disc <= 0) return Infinity;
  const q = Math.sqrt(disc);
  // The smaller root above zero, written so that no two near numbers are subtracted.
  const t = c1 < 0 ? (2 * c0) / (-c1 + q) : c2 < 0 ? (-c1 - q) / (2 * c2) : Infinity;
  return t >= 0 && t <= T ? t : Infinity;
}

// ---------- one ball's motion ----------
/** Where a ball of a track's piece `m` is, `s` seconds into it. Writes into `out`. */
function at(m, s, out) {
  const h = (s * s) / 2;
  out.x = m.x + m.vx * s + m.ax * h;
  out.y = m.y + m.vy * s + m.ay * h;
  out.z = m.state === AIR ? m.z + m.vz * s - G * h : 0;
  out.vx = m.vx + m.ax * s;
  out.vy = m.vy + m.ay * s;
  out.vz = m.state === AIR ? m.vz - G * s : 0;
  if (m.state === ROLL) {
    out.wx = -out.vy / R;
    out.wy = out.vx / R;
  } else {
    out.wx = m.wx + m.bx * s;
    out.wy = m.wy + m.by * s;
  }
  // On the cloth, spin like a top's runs down.
  const lost = m.state === AIR ? 0 : SPIN_SLOW * s;
  out.wz = m.wz > lost ? m.wz - lost : m.wz < -lost ? m.wz + lost : 0;
  out.state = m.state;
  return out;
}

/** The piece of motion a ball starts from its state now: which kind it is, its acceleration and how long it lasts. */
function setOff(b, t) {
  const m = { t, x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz, wx: b.wx, wy: b.wy, wz: b.wz, ax: 0, ay: 0, bx: 0, by: 0, state: REST, ends: Infinity };
  if (b.z > 0 || b.vz > 0) {
    m.state = AIR;
    m.ends = t + (b.vz + Math.sqrt(b.vz * b.vz + 2 * G * b.z)) / G;
    return m;
  }
  m.z = m.vz = 0;
  const ux = b.vx - R * b.wy, uy = b.vy + R * b.wx; // how fast the ball slips on the cloth where it touches it
  const slip = Math.sqrt(ux * ux + uy * uy);
  const speed = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
  if (slip > 1e-4) {
    const a = (MU_SLIDE * G) / slip;
    m.state = SLIDE;
    m.ax = -a * ux;
    m.ay = -a * uy;
    m.bx = (-2.5 / R) * a * uy;
    m.by = (2.5 / R) * a * ux;
    m.ends = t + slip / (3.5 * MU_SLIDE * G);
  } else if (speed > 1e-4) {
    m.state = ROLL;
    m.ax = (-MU_ROLL * G * b.vx) / speed;
    m.ay = (-MU_ROLL * G * b.vy) / speed;
    m.ends = t + speed / (MU_ROLL * G);
  } else m.vx = m.vy = m.wx = m.wy = 0;
  return m;
}

// ---------- contacts ----------
/** Two balls meet: the push along the line between them, and the rub across it that throws the one and spins both. */
function hitBalls(a, b) {
  let nx = b.x - a.x, ny = b.y - a.y, nz = b.z - a.z;
  const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
  nx /= l; ny /= l; nz /= l;
  const rx = a.vx - b.vx, ry = a.vy - b.vy, rz = a.vz - b.vz;
  const near = rx * nx + ry * ny + rz * nz;
  // A push too soft to hear still parts them a little, so that two balls that lean on each other do not meet for ever.
  const push = Math.max(((1 + E_BALL) / 2) * near, (near + 0.002) / 2);
  const wx = R * (a.wx + b.wx), wy = R * (a.wy + b.wy), wz = R * (a.wz + b.wz);
  let sx = rx - near * nx + wy * nz - wz * ny;
  let sy = ry - near * ny + wz * nx - wx * nz;
  let sz = rz - near * nz + wx * ny - wy * nx;
  const slip = Math.sqrt(sx * sx + sy * sy + sz * sz);
  let rub = 0;
  if (slip > 1e-9) {
    sx /= slip; sy /= slip; sz /= slip;
    rub = Math.min(muBalls(slip) * push, slip / 7);
  }
  a.vx -= push * nx + rub * sx; a.vy -= push * ny + rub * sy;
  b.vx += push * nx + rub * sx; b.vy += push * ny + rub * sy;
  // The cloth, or its give, takes up the small lift of the rub: only a ball already off the cloth is moved up or down.
  if (a.z > 0 || b.z > 0) {
    a.vz -= push * nz + rub * sz;
    b.vz += push * nz + rub * sz;
  }
  const k = (-2.5 / R) * rub;
  const tx = k * (ny * sz - nz * sy), ty = k * (nz * sx - nx * sz), tz = k * (nx * sy - ny * sx);
  a.wx += tx; a.wy += ty; a.wz += tz;
  b.wx += tx; b.wy += ty; b.wz += tz;
  settle(a);
  settle(b);
  return near;
}

// Balls that touch are squeezed together all at once, not one pair after another: that is what bursts a rack open rather than
// sending two balls out of its corners. Their contact is Hertz's: the push grows with the power 3/2 of the squeeze, with the
// stiffness of two phenolic spheres (5.8 GPa), and what is lost on the way out leaves E_BALL of the speed.
const TOUCHING = 0.0006; // metres between balls that count as touching
const STIFF = 5.2e8 / MASS;
const TICK = 2e-6;

/** The balls that touch a and b, and those that touch them, and so on: numbers into `now`, with a and b first. */
function clusterOf(now, a, b) {
  const all = [a, b];
  for (let k = 0; k < all.length; k++) {
    const p = now[all[k]];
    for (let j = 0; j < now.length; j++) {
      const q = now[j];
      if (q.state === GONE || q.z > 0 || all.includes(j)) continue;
      const reach = 2 * R + TOUCHING;
      if ((q.x - p.x) ** 2 + (q.y - p.y) ** 2 < reach * reach) all.push(j);
    }
  }
  return all;
}

/**
 * Works out the push between all the balls of a cluster on the cloth, in steps of 2 microseconds until they are apart. It is
 * over in under a millisecond, so the balls stay where they are and take only their new speeds from it.
 * @returns the contacts, in the order they were made: [a, b, the speed the two closed with]
 */
function squeeze(now, all) {
  const balls = all.map((i) => ({ ...now[i] }));
  const pairs = [];
  for (let i = 0; i < balls.length; i++)
    for (let j = i + 1; j < balls.length; j++) {
      if ((balls[i].x - balls[j].x) ** 2 + (balls[i].y - balls[j].y) ** 2 < (2 * R + 0.001) ** 2) pairs.push({ i, j, met: false });
    }
  const contacts = [];
  for (let step = 0; step < 3000; step++) {
    let held = false;
    for (const pair of pairs) {
      const a = balls[pair.i], b = balls[pair.j];
      const x = b.x - a.x, y = b.y - a.y;
      const l = Math.sqrt(x * x + y * y);
      const deep = 2 * R - l;
      if (deep <= 0) continue;
      const nx = x / l, ny = y / l;
      const rx = a.vx - b.vx, ry = a.vy - b.vy;
      const near = rx * nx + ry * ny;
      if (!pair.met) {
        pair.met = true;
        contacts.push([all[pair.i], all[pair.j], near]);
      }
      held = true;
      const push = STIFF * deep * Math.sqrt(deep) * TICK * (near > 0 ? 1 : E_BALL * E_BALL);
      const wx = R * (a.wx + b.wx), wy = R * (a.wy + b.wy), wz = R * (a.wz + b.wz);
      const across = -rx * ny + ry * nx + wz; // the slip along the table: (-ny, nx) is across the push
      const up = wx * ny - wy * nx;
      const slip = Math.sqrt(across * across + up * up);
      const rub = slip > 1e-9 ? Math.min(muBalls(slip) * push, slip / 7) / slip : 0;
      const side = rub * across;
      a.vx -= push * nx - side * ny; a.vy -= push * ny + side * nx;
      b.vx += push * nx - side * ny; b.vy += push * ny + side * nx;
      const k = (2.5 / R) * rub;
      a.wx -= k * ny * up; a.wy += k * nx * up; a.wz -= k * across;
      b.wx -= k * ny * up; b.wy += k * nx * up; b.wz -= k * across;
    }
    if (!held && step > 20) break;
    for (const b of balls) { b.x += b.vx * TICK; b.y += b.vy * TICK; }
  }
  all.forEach((i, k) => {
    const { vx, vy, wx, wy, wz } = balls[k];
    Object.assign(now[i], { vx, vy, wx, wy, wz });
  });
  return contacts;
}

/** A ball pressed down on the slate, or landing on it: it bounces, and its underside rubs on the cloth. */
function settle(b) {
  if (b.z > 1e-9 || b.vz >= 0) return;
  b.z = 0;
  const down = -b.vz;
  const up = E_TABLE * down;
  const ux = b.vx - R * b.wy, uy = b.vy + R * b.wx;
  const slip = Math.sqrt(ux * ux + uy * uy);
  if (slip > 1e-9) {
    const rub = Math.min(MU_SLIDE * (down + up), (2 / 7) * slip) / slip;
    b.vx -= rub * ux; b.vy -= rub * uy;
    b.wx -= (2.5 / R) * rub * uy; b.wy += (2.5 / R) * rub * ux;
  }
  b.vz = up > 0.08 ? up : 0;
}

/** A ball meets a cushion whose nose, above the ball's middle, lies toward (-nx, -ny): the ball is pushed off and down, and rubbed. */
function hitRail(b, nx, ny) {
  const sin = Math.max(-0.95, NOSE - b.z / R);
  const cos = Math.sqrt(1 - sin * sin);
  const cx = -nx * cos, cy = -ny * cos, cz = sin; // from the ball's middle to where they touch
  const near = b.vx * cx + b.vy * cy + b.vz * cz;
  if (near <= 0) {
    // It spins off a jaw without closing on it: turn it away.
    const into = b.vx * nx + b.vy * ny;
    if (into < 0) { b.vx -= into * nx; b.vy -= into * ny; }
    return 0;
  }
  const push = (1 + E_RAIL) * near;
  let sx = b.vx - near * cx + R * (b.wy * cz - b.wz * cy);
  let sy = b.vy - near * cy + R * (b.wz * cx - b.wx * cz);
  let sz = b.vz - near * cz + R * (b.wx * cy - b.wy * cx);
  const slip = Math.sqrt(sx * sx + sy * sy + sz * sz);
  let rub = 0;
  if (slip > 1e-9) {
    sx /= slip; sy /= slip; sz /= slip;
    rub = Math.min(MU_RAIL * push, (2 / 7) * slip);
  }
  b.vx -= push * cx + rub * sx;
  b.vy -= push * cy + rub * sy;
  b.vz = b.z > 0 ? b.vz - push * cz - rub * sz : 0;
  const k = (-2.5 / R) * rub;
  b.wx += k * (cy * sz - cz * sy);
  b.wy += k * (cz * sx - cx * sz);
  b.wz += k * (cx * sy - cy * sx);
  settle(b);
  return near;
}

// ---------- a shot ----------
/**
 * A stroke of the cue.
 * @typedef {object} Shot
 * @property {number} dx The way it is aimed: (dx, dy), of length 1.
 * @property {number} dy
 * @property {number} speed The speed the cue ball leaves with, in m/s.
 * @property {number} [side] Where the tip meets the ball, in parts of its radius: to the right of the middle,
 * @property {number} [top] and above it. Past 0.5 from the middle a tip slips off.
 * @property {number} [lift] The sine of the cue's slope: 0 is level.
 */

/** The cue ball as the tip leaves it. */
export function strike(ball, { dx, dy, speed, side = 0, top = 0, lift = 0 }) {
  const flat = Math.sqrt(1 - lift * lift);
  const k = (2.5 * speed) / R;
  ball.vx = dx * speed * flat;
  ball.vy = dy * speed * flat;
  // (dy, -dx) is to the right of the aim.
  ball.wx = k * (-top * dy + side * lift * dx);
  ball.wy = k * (top * dx + side * lift * dy);
  ball.wz = k * side * flat;
  // A cue held up drives the ball down on the slate, and it bounces: a jump shot.
  ball.vz = E_TABLE * speed * lift > 0.12 ? E_TABLE * speed * lift : 0;
}

/** The farthest past the noses that a ball in the air is still followed. */
const OUT = 0.13;
const MOST_EVENTS = 6000;

/**
 * Plays a shot to its end.
 * @param {({x: number, y: number} | null)[]} balls Where each ball stands, by its number; 0 is the cue ball, null is off the table.
 * @param {Shot} shot
 * @param {{ until?: 'hit' | 'rest', seconds?: number }} [options] `hit` stops soon after the cue ball meets a
 *   ball, or once both have met another, for the aiming line. `seconds` in the result is how far it was worked out.
 * @returns {{ tracks: object[][], events: object[], end: ({x: number, y: number} | null)[], seconds: number }}
 *   `tracks`, each ball's pieces of motion, for `where`; `events`, in order: `{t, type: 'ball', a, b, speed}`,
 *   `{t, type: 'rail', a, speed}`, `{t, type: 'pocket', a, pocket, speed}`, `{t, type: 'off', a}`, `{t, type: 'land', a, speed}`.
 */
export function play(balls, shot, { until = 'rest', seconds = 120 } = {}) {
  const n = balls.length;
  const now = []; // each ball's state at the moment it last changed
  const pieces = []; // and the motion it is in
  const tracks = [];
  const next = []; // the first thing that happens to it: {t, type, with}
  const events = [];
  for (let i = 0; i < n; i++) {
    const p = balls[i];
    const b = { x: p?.x ?? 0, y: p?.y ?? 0, z: 0, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, state: p ? REST : GONE };
    if (i === 0 && p) strike(b, shot);
    now.push(b);
    const m = p ? setOff(b, 0) : { ...b, t: 0, ax: 0, ay: 0, bx: 0, by: 0, ends: Infinity };
    pieces.push(m);
    tracks.push([m]);
    next.push({ t: Infinity, type: '', with: -1 });
  }

  const pa = {}, pb = {};
  /** When balls i and j, as they move from time t, first touch. */
  const meet = (i, j, t) => {
    const mi = pieces[i], mj = pieces[j];
    if (mi.state === REST && mj.state === REST) return Infinity;
    const T = Math.min(mi.ends, mj.ends) - t;
    if (T <= 0) return Infinity;
    at(mi, t - mi.t, pa);
    at(mj, t - mj.t, pb);
    const x = pb.x - pa.x, y = pb.y - pa.y, z = pb.z - pa.z;
    const vx = pb.vx - pa.vx, vy = pb.vy - pa.vy, vz = pb.vz - pa.vz;
    const ax = (mj.ax - mi.ax) / 2, ay = (mj.ay - mi.ay) / 2;
    const az = ((mj.state === AIR ? -G : 0) - (mi.state === AIR ? -G : 0)) / 2;
    const c0 = x * x + y * y + z * z - 4 * R * R;
    // Too far to be reached in the time there is.
    const far = (Math.abs(vx) + Math.abs(vy) + Math.abs(vz)) * T + (Math.abs(ax) + Math.abs(ay) + Math.abs(az)) * T * T + 2 * R;
    if (c0 + 4 * R * R > far * far) return Infinity;
    const when = firstTouch(
      c0, 2 * (x * vx + y * vy + z * vz), vx * vx + vy * vy + vz * vz + 2 * (x * ax + y * ay + z * az),
      2 * (vx * ax + vy * ay + vz * az), ax * ax + ay * ay + az * az, T,
    );
    return t + when;
  };

  /** What happens to ball i first, from time t, by itself or with any other. */
  const look = (i, t) => {
    const m = pieces[i], best = next[i];
    best.t = m.ends;
    best.type = 'change';
    best.with = -1;
    if (m.state === GONE) { best.t = Infinity; return; }
    for (let j = 0; j < n; j++) {
      if (j === i || pieces[j].state === GONE) continue;
      const when = meet(i, j, t);
      if (when < best.t) { best.t = when; best.type = 'ball'; best.with = j; }
    }
    if (m.state === REST) return;
    at(m, t - m.t, pa);
    const { x, y, vx, vy } = pa;
    const ax = m.ax / 2, ay = m.ay / 2;
    const T = Math.min(best.t - t, 60);
    // The box its path stays in.
    const ex = x + vx * T + ax * T * T, ey = y + vy * T + ay * T * T;
    let x0 = Math.min(x, ex), x1 = Math.max(x, ex), y0 = Math.min(y, ey), y1 = Math.max(y, ey);
    if (ax !== 0) { const s = -vx / (2 * ax); if (s > 0 && s < T) { const p = x + vx * s + ax * s * s; x0 = Math.min(x0, p); x1 = Math.max(x1, p); } }
    if (ay !== 0) { const s = -vy / (2 * ay); if (s > 0 && s < T) { const p = y + vy * s + ay * s * s; y0 = Math.min(y0, p); y1 = Math.max(y1, p); } }
    if (x0 > -HX + REACH && x1 < HX - REACH && y0 > -HY + REACH && y1 < HY - REACH) return;
    const flying = m.state === AIR;
    for (let k = 0; k < RAILS.length; k++) {
      const r = RAILS[k];
      const when = firstBelow((x - r.ax) * r.nx + (y - r.ay) * r.ny - REACH, vx * r.nx + vy * r.ny, ax * r.nx + ay * r.ny, best.t - t);
      if (t + when >= best.t) continue;
      const px = x + (vx + ax * when) * when, py = y + (vy + ay * when) * when;
      const along = (px - r.ax) * r.dx + (py - r.ay) * r.dy;
      const deep = (px - r.ax) * r.nx + (py - r.ay) * r.ny;
      // Only the line itself, not where it would go on, and only from the table's side of it.
      if (along < 0 || along > r.l || deep < 0) continue;
      best.t = t + when; best.type = 'rail'; best.with = k;
    }
    const v2 = vx * vx + vy * vy, va = 2 * (vx * ax + vy * ay), a2 = ax * ax + ay * ay;
    for (let k = 0; k < JAWS.length; k++) {
      const qx = x - JAWS[k][0], qy = y - JAWS[k][1];
      if (JAWS[k][0] < x0 - R || JAWS[k][0] > x1 + R || JAWS[k][1] < y0 - R || JAWS[k][1] > y1 + R) continue;
      const when = t + firstTouch(qx * qx + qy * qy - REACH * REACH, 2 * (qx * vx + qy * vy), v2 + 2 * (qx * ax + qy * ay), va, a2, best.t - t);
      if (when < best.t) { best.t = when; best.type = 'jaw'; best.with = k; }
    }
    for (let k = 0; k < POCKETS.length; k++) {
      const p = POCKETS[k];
      if (p.x + p.r < x0 || p.x - p.r > x1 || p.y + p.r < y0 || p.y - p.r > y1) continue;
      const qx = x - p.x, qy = y - p.y;
      const when = t + firstTouch(qx * qx + qy * qy - p.r * p.r, 2 * (qx * vx + qy * vy), v2 + 2 * (qx * ax + qy * ay), va, a2, best.t - t);
      if (when < best.t) { best.t = when; best.type = 'pocket'; best.with = k; }
    }
    if (flying)
      for (const [c0, c1, c2] of [[HX + OUT - x, -vx, -ax], [HX + OUT + x, vx, ax], [HY + OUT - y, -vy, -ay], [HY + OUT + y, vy, ay]]) {
        const when = t + firstBelow(c0, c1, c2, best.t - t);
        if (when < best.t) { best.t = when; best.type = 'off'; best.with = -1; }
      }
  };

  /** Ball i's state has just changed: starts its new motion, and looks again for everything that counted on the old one. */
  const start = (t, ...changed) => {
    for (const i of changed) {
      if (now[i].state !== GONE) {
        const m = setOff(now[i], t);
        pieces[i] = m;
        const track = tracks[i];
        if (track.at(-1).t === t) track[track.length - 1] = m;
        else track.push(m);
      }
    }
    for (const i of changed) look(i, t);
    for (let j = 0; j < n; j++) if (!changed.includes(j) && next[j].type === 'ball' && changed.includes(next[j].with)) look(j, t);
  };
  for (let i = 0; i < n; i++) look(i, 0);

  /** Ball i leaves the table. Its last piece carries it on, for the screen to draw it fall. */
  const leave = (i, t) => {
    const b = now[i];
    const m = { ...setOff({ ...b, z: b.z + 1e-9 }, t), state: GONE };
    b.state = GONE;
    pieces[i] = m;
    tracks[i].push(m);
  };

  let clock = 0;
  let stop = seconds;
  let pair = null; // for `hit`: the two that met first, until each has met something more
  for (let count = 0; count < MOST_EVENTS; count++) {
    let i = 0;
    for (let k = 1; k < n; k++) if (next[k].t < next[i].t) i = k;
    const { t, type, with: other } = next[i];
    if (pair && !pair.length) break;
    if (!(t <= stop)) { clock = t === Infinity ? clock : stop; break; }
    clock = t;
    const b = now[i];
    at(pieces[i], t - pieces[i].t, b);
    if (type === 'ball') {
      at(pieces[other], t - pieces[other].t, now[other]);
      if (until === 'hit' && !pair) {
        stop = Math.min(seconds, t + 0.7);
        pair = [i, other];
      } else if (pair) pair = pair.filter((k) => k !== i && k !== other);
      const all = b.z > 0 || now[other].z > 0 ? [i, other] : clusterOf(now, i, other);
      if (all.length === 2) {
        events.push({ t, type, a: i, b: other, speed: hitBalls(b, now[other]) });
        start(t, i, other);
      } else {
        for (const k of all) if (k !== i && k !== other) at(pieces[k], t - pieces[k].t, now[k]);
        for (const [p, q, speed] of squeeze(now, all)) events.push({ t, type, a: p, b: q, speed });
        // Two that only lean on each other may not have been squeezed at all: they are parted, or they would meet for ever.
        const c = now[other];
        if ((b.vx - c.vx) * (c.x - b.x) + (b.vy - c.vy) * (c.y - b.y) > 0) hitBalls(b, c);
        start(t, ...all);
        // Past the first hit into a crowd no line can be read, so the aiming line need not work it out.
        if (until === 'hit' && all.length > 8) break;
      }
    } else if (type === 'rail' || type === 'jaw') {
      let nx, ny;
      if (type === 'rail') ({ nx, ny } = RAILS[other]);
      else {
        const [jx, jy] = JAWS[other];
        const l = Math.sqrt((b.x - jx) ** 2 + (b.y - jy) ** 2);
        nx = (b.x - jx) / l; ny = (b.y - jy) / l;
      }
      if (b.z >= R * (1 + NOSE)) {
        // Over the top of the cushion: nothing to bounce off, and nothing to come back from.
        events.push({ t, type: 'off', a: i });
        leave(i, t);
        start(t, i);
        continue;
      }
      const speed = hitRail(b, nx, ny);
      events.push({ t, type: 'rail', a: i, speed, x: b.x, y: b.y, jaw: type === 'jaw' || !RAILS[other].main });
      start(t, i);
    } else if (type === 'pocket' && b.z < R * 1.5) {
      events.push({ t, type, a: i, pocket: other, speed: Math.sqrt(b.vx * b.vx + b.vy * b.vy) });
      leave(i, t);
      start(t, i);
    } else if (type === 'pocket' || type === 'off') {
      events.push({ t, type: 'off', a: i });
      leave(i, t);
      start(t, i);
    } else if (pieces[i].state === AIR) {
      b.z = 0;
      events.push({ t, type: 'land', a: i, speed: -b.vz });
      settle(b);
      start(t, i);
    } else {
      // The end of a slide is a roll and the end of a roll is rest, exactly: what is left is rounding.
      if (pieces[i].state === SLIDE) { b.wx = -b.vy / R; b.wy = b.vx / R; } else b.vx = b.vy = b.wx = b.wy = 0;
      start(t, i);
    }
  }
  const end = pieces.map((m) => (m.state === GONE ? null : (({ x, y }) => ({ x, y }))(at(m, clock - m.t, {}))));
  return { tracks, events, end, seconds: clock };
}

/**
 * Where a ball of a finished shot is at a time, for the screen. Writes x, y, z, its speed and its spin into `out`.
 * @param {object[]} track One of `play`'s tracks.
 * @param {number} t Seconds since the stroke.
 * @param {object} [out] Reused between frames. It keeps its place in the track, so time should run forward.
 */
export function where(track, t, out = {}) {
  let k = out.track === track && track[out.piece].t <= t ? out.piece : 0;
  while (k + 1 < track.length && track[k + 1].t <= t) k++;
  out.track = track;
  out.piece = k;
  return at(track[k], Math.max(0, t - track[k].t), out);
}

// ---------- setting the table ----------
/** Random numbers from 0 to 1 that a seed fixes: the same seed, the same rack. */
export function dice(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Where a ball touches a cushion at the latest: its middle is kept this side of it when it is put down by hand. */
export const LIMIT_X = HX - REACH - 0.0005;
export const LIMIT_Y = HY - REACH - 0.0005;

/** Whether a ball may be put down at (x, y): on the cloth, in no pocket's jaws, and clear of the others. */
export function free(balls, x, y, but = -1) {
  if (Math.abs(x) > LIMIT_X || Math.abs(y) > LIMIT_Y) return false;
  for (const p of POCKETS) if ((x - p.x) ** 2 + (y - p.y) ** 2 < (p.r + (p.side ? 0.005 : 0.03)) ** 2) return false;
  return balls.every((b, i) => !b || i === but || (b.x - x) ** 2 + (b.y - y) ** 2 > (2 * R + 0.0002) ** 2);
}

/** Balls racked in rows, `rows` holding their numbers, with row `on` across the foot spot. Real racks have hair's breadths between balls. */
function rack(rows, on, count, random) {
  const balls = Array.from({ length: count }, () => null);
  balls[0] = { x: 0, y: HEAD };
  const gap = 2 * R + 0.0004;
  const across = gap / 2, back = gap * 0.8660254037844386;
  rows.forEach((row, r) =>
    row.forEach((ball, k) => {
      const jitter = () => (random() - 0.5) * 0.0003;
      balls[ball] = { x: (2 * k - (row.length - 1)) * across + jitter(), y: FOOT + (r - on) * back + jitter() };
    }),
  );
  return balls;
}

const shuffle = (list, random) => {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
};

/** Fifteen balls: the 8 in the middle, and one of each kind in the back corners. */
export function rackEight(seed) {
  const random = dice(seed);
  const solids = shuffle([1, 2, 3, 4, 5, 6, 7], random), stripes = shuffle([9, 10, 11, 12, 13, 14, 15], random);
  const corners = shuffle([solids.pop(), stripes.pop()], random);
  const rest = shuffle([...solids, ...stripes], random);
  const take = (k) => rest.splice(0, k);
  return rack([take(1), take(2), [rest.pop(), 8, rest.pop()], take(4), [corners[0], ...take(3), corners[1]]], 0, 16, random);
}

/** Nine balls in a diamond: the 1 in front, and the 9 in the middle, on the foot spot (WPA 5.2, October 2026). */
export function rackNine(seed) {
  const random = dice(seed);
  const rest = shuffle([2, 3, 4, 5, 6, 7, 8], random);
  const take = (k) => rest.splice(0, k);
  return rack([[1], take(2), [rest.pop(), 9, rest.pop()], take(2), take(1)], 2, 10, random);
}

/** Puts a ball back on the foot spot, or as near behind it as there is room. */
export function spot(balls, ball) {
  for (let k = 0; k < 400; k++) {
    // First back along the line to the cushion, then forward from the spot.
    const y = k < 200 ? FOOT + k * 0.003 : FOOT - (k - 200) * 0.003;
    if (free(balls, 0, y, ball)) {
      balls[ball] = { x: 0, y };
      return;
    }
  }
}
