// What the player is shown before the stroke. The guide is no drawing of what ought to happen: it is the beginning of the
// real shot, played by the physics with the spin and strength set now, and cut short. So it bends when the shot will bend.
import { pots } from './ai.js';
import { GONE, POCKETS, R, REST, ROLL, play, where } from './sim.js';

export const SLOWEST = 0.3, FASTEST = 11;
/** The cue ball's speed, in m/s, for a pull from 0 to 1: fine at the soft end, a full break at the other. */
export const speedOf = (pull) => SLOWEST + (FASTEST - SLOWEST) * pull ** 2;

/** How far past the hit each guide shows: of the ball that is hit, and of the cue ball, in metres. */
export const GUIDES = { long: [0.75, 0.5], short: [0.2, 0.15], off: [0, 0] };

/**
 * Points along a ball's way from time `from`, until `length` metres or `until`, no later than the shot was worked out. Every
 * moment its motion changes is one of them, so that a corner at a cushion is where the ball turns, and a curve is close-set.
 */
function trail(track, from, until, length = Infinity) {
  const times = [from];
  track.forEach((piece, k) => {
    const a = Math.max(from, piece.t), b = Math.min(until, track[k + 1]?.t ?? Infinity);
    if (piece.state === GONE || piece.state === REST || !(b > a)) return;
    const steps = Math.min(40, Math.ceil((b - a) / (piece.state === ROLL ? 0.12 : 0.012)));
    for (let i = 1; i <= steps; i++) times.push(a + ((b - a) * i) / steps);
  });
  const points = [];
  const p = {};
  let run = 0;
  for (const t of times) {
    // At the end of a piece the next one begins in the same place.
    where(track, t, p);
    const last = points.at(-1);
    const step = last ? Math.hypot(p.x - last[0], p.y - last[1]) : 0;
    if (run + step > length) {
      const k = (length - run) / step;
      points.push([last[0] + (p.x - last[0]) * k, last[1] + (p.y - last[1]) * k]);
      return points;
    }
    run += step;
    if (!last || step > 0) points.push([p.x, p.y]);
  }
  return points;
}

/**
 * The guide for a shot.
 * @returns {{ path: number[][], ghost: number[] | null, ball: number, object: number[][], after: number[][] }} `path` is the cue ball's
 *   way to the hit, `ghost` where it is then, `ball` the one it hits (0 for none), `object` and `after` the ways of the two from there.
 */
export function guide(balls, shot, kind = 'long') {
  const [far, on] = GUIDES[kind];
  const { tracks, events, seconds } = play(balls, shot, { until: 'hit', seconds: 20 });
  const hit = events.find((e) => e.type === 'ball' && (e.a === 0 || e.b === 0));
  if (!hit) {
    return { path: trail(tracks[0], 0, seconds, 3.5), ghost: null, ball: 0, object: [], after: [] };
  }
  const path = trail(tracks[0], 0, hit.t);
  const at = where(tracks[0], hit.t);
  const ball = hit.a || hit.b;
  // Past the hit, each line ends where that ball next meets another: from there on it is the player's to foresee.
  const next = (n) => events.find((e) => e.type === 'ball' && e.t > hit.t + 1e-6 && (e.a === n || e.b === n))?.t ?? Infinity;
  const until = (n) => Math.min(seconds, next(n));
  return {
    path, ghost: [at.x, at.y], ball,
    object: far ? trail(tracks[ball], hit.t, until(ball), far) : [],
    after: on ? trail(tracks[0], hit.t, until(0), on) : [],
  };
}

/** The pocket a ball looks bound for, from the first of its way: the one its line passes nearest, or -1 when none is near. `any` takes the nearest all the same. */
export function bound(object, ball, any = false) {
  if (object.length < 2) return -1;
  const [x, y] = [ball.x, ball.y];
  const q = object[Math.min(object.length - 1, 3)];
  const l = Math.hypot(q[0] - x, q[1] - y) || 1;
  const dx = (q[0] - x) / l, dy = (q[1] - y) / l;
  let best = -1, least = any ? Infinity : 0.35;
  POCKETS.forEach((p, k) => {
    const along = (p.aim[0] - x) * dx + (p.aim[1] - y) * dy;
    if (along <= 0) return;
    const off = Math.abs((p.aim[0] - x) * dy - (p.aim[1] - y) * dx) / Math.max(0.3, Math.sqrt(along));
    if (off < least) { least = off; best = k; }
  });
  return best;
}

/** The aim to begin with: at the middle of the wanted ball that is easiest to pot, or else of the nearest with nothing in the way. */
export function firstAim(balls, wanted) {
  const c = balls[0];
  const [easy] = pots(balls, c, wanted);
  if (easy) return Math.atan2(balls[easy.ball].x - c.x, balls[easy.ball].y - c.y);
  let best = null;
  for (const i of wanted) {
    const b = balls[i];
    const far = Math.hypot(b.x - c.x, b.y - c.y);
    const blocked = balls.some((o, j) => {
      if (!o || j === 0 || j === i) return false;
      const along = ((o.x - c.x) * (b.x - c.x) + (o.y - c.y) * (b.y - c.y)) / far;
      return along > 0 && along < far && Math.abs((o.x - c.x) * (b.y - c.y) - (o.y - c.y) * (b.x - c.x)) / far < 2 * R;
    });
    const cost = far + (blocked ? 5 : 0);
    if (!best || cost < best.cost) best = { cost, angle: Math.atan2(b.x - c.x, b.y - c.y) };
  }
  return best ? best.angle : 0;
}

/** How full the ball is hit: 0 is dead centre, 1 a miss by a hair; less than 0 when the cue ball passes on its left. */
export function fullness({ path, ghost, ball }, balls) {
  if (!ball) return null;
  const from = path.at(-3) ?? path[0];
  const l = Math.hypot(ghost[0] - from[0], ghost[1] - from[1]) || 1;
  const dx = (ghost[0] - from[0]) / l, dy = (ghost[1] - from[1]) / l;
  return ((ghost[0] - balls[ball].x) * dy - (ghost[1] - balls[ball].y) * dx) / (2 * R);
}
