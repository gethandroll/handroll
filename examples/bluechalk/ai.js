// The opponent. It sees what a player sees, the balls where they stand, and thinks as one does: which ball into which
// pocket, how hard and with what spin, and what that leaves. It plays each idea through the same physics as the game,
// judges it by the same rules, and picks the best for how well it can carry it out. Then its hand shakes: the level is how much.
import { FOOT, HEAD, LENGTH, POCKETS, R, WIDTH, dice, free, play } from './sim.js';
import { judge, mustCall, targets } from './rules.js';

/**
 * The three levels. `hand` is the usual error of the aim in degrees and `touch` of the speed in parts; `ahead` is how much the
 * place the cue ball comes to counts; `spins` the ways it can strike the ball; `safe` whether it plays to leave nothing.
 */
export const LEVELS = [
  { name: 'Rookie', about: 'Pots the easy ones and hopes.', hand: 0.5, touch: 0.12, ahead: 0.15, spins: [0, 0.2], sides: [0], speeds: [1.5, 2.6], tries: 40, safe: false },
  { name: 'Regular', about: 'Plays the next ball too, and misses a long cut.', hand: 0.17, touch: 0.07, ahead: 0.55, spins: [-0.3, 0, 0.3], sides: [0], speeds: [1.1, 1.8, 2.8], tries: 90, safe: true },
  { name: 'Shark', about: 'Runs the table if you let it.', hand: 0.06, touch: 0.03, ahead: 0.9, spins: [-0.4, -0.15, 0.1, 0.4], sides: [-0.25, 0, 0.25], speeds: [0.9, 1.4, 2.1, 3.2], tries: 160, safe: true },
];

const MOST = 11;
const DEG = Math.PI / 180;
const { hypot, min, max, abs, sqrt } = Math;

/** Whether a ball can roll from one point to another past the rest. `width` is how near another ball's middle may be. */
function clear(balls, ax, ay, bx, by, skip, width = 2 * R) {
  const l = hypot(bx - ax, by - ay) || 1e-9;
  const dx = (bx - ax) / l, dy = (by - ay) / l;
  return balls.every((b, i) => {
    if (!b || skip.includes(i)) return true;
    const along = (b.x - ax) * dx + (b.y - ay) * dy;
    if (along < 0 || along > l) return along < 0 ? true : hypot(b.x - bx, b.y - by) >= width;
    return abs((b.x - ax) * dy - (b.y - ay) * dx) >= width;
  });
}

/** Every plain pot there is from where the cue ball stands: the ball, the pocket, and how far off the aim may be and still pot it. */
export function pots(balls, cue, wanted) {
  const found = [];
  for (const ball of wanted) {
    const o = balls[ball];
    for (let k = 0; k < POCKETS.length; k++) {
      const p = POCKETS[k];
      const ux = p.aim[0] - o.x, uy = p.aim[1] - o.y;
      const far = hypot(ux, uy);
      const dx = ux / far, dy = uy / far;
      const square = -(dx * p.in[0] + dy * p.in[1]); // 1 straight into the mouth
      if (square < (p.side ? 0.62 : 0.72) && far > 0.12) continue;
      const gx = o.x - 2 * R * dx, gy = o.y - 2 * R * dy;
      const near = hypot(gx - cue.x, gy - cue.y);
      const ax = (gx - cue.x) / (near || 1), ay = (gy - cue.y) / (near || 1);
      const cos = ax * dx + ay * dy; // of the cut
      if (cos < 0.17 || abs(gx) > WIDTH / 2 - R || abs(gy) > LENGTH / 2 - R) continue;
      if (!clear(balls, o.x, o.y, p.aim[0], p.aim[1], [0, ball]) || !clear(balls, cue.x, cue.y, gx, gy, [0, ball])) continue;
      const room = max(0.004, (p.mouth * square) / 2 - R * 0.95);
      const slack = (((room / far) * 2 * R * cos) / max(near, 0.05)) / DEG; // degrees the aim may be off
      found.push({ ball, pocket: k, dx: ax, dy: ay, ux: dx, uy: dy, cos, near, far, slack });
    }
  }
  return found.sort((a, b) => b.slack - a.slack);
}

/** How likely a normal error of `hand` stays within `slack`. */
const likely = (slack, hand) => {
  const z = slack / (hand * 1.414);
  const t = 1 / (1 + 0.47047 * z);
  return 1 - t * (0.3480242 - t * (0.0958798 - t * 0.7478556)) * Math.exp(-z * z);
};

/** How good a table is for the player whose shot it is, from 0 to 1. */
export function outlook(game, hand) {
  const wanted = targets(game);
  if (!wanted.length) return 0;
  if (game.hand) return 0.9;
  if (!game.balls[0]) return 0;
  const [best, second] = pots(game.balls, game.balls[0], wanted);
  if (!best) return 0.05;
  const after = wanted.length <= 1 || !second ? 0 : 0.12 * likely(second.slack, hand);
  return min(1, 0.05 + 0.83 * likely(best.slack, hand) + after);
}

/** The aim that really sends the ball at the pocket: throw and the curve of a spun cue ball are met by aiming off, as a player learns to. */
function corrected(balls, pot, tip) {
  let { dx, dy } = pot;
  for (let round = 0; round < 3; round++) {
    const { tracks, events } = play(balls, { dx, dy, ...tip }, { until: 'hit', seconds: 12 });
    const hit = events.find((e) => e.type === 'ball');
    if (!hit || (hit.a || hit.b) !== pot.ball) return round ? { dx, dy } : null;
    const off = tracks[pot.ball].find((m) => m.t === hit.t);
    if (!off) return null;
    const v = hypot(off.vx, off.vy) || 1;
    const wrong = (off.vx * pot.uy - off.vy * pot.ux) / v; // the sine of how far right of the pocket it goes
    if (abs(wrong) < 0.0015) break;
    // Turning the aim by a little turns the ball by near/(2R cos) times as much, the other way.
    const turn = max(-0.05, min(0.05, (-wrong * 2 * R * max(pot.cos, 0.3)) / max(pot.near, 0.06)));
    const [c, s] = [1 - (turn * turn) / 2, turn];
    [dx, dy] = [dx * c - dy * s, dx * s + dy * c];
    const l = hypot(dx, dy);
    dx /= l; dy /= l;
  }
  return { dx, dy };
}

/** What a shot is worth to the player at the table, when it comes off: from -1, the game is lost, to 1. */
function worth(game, said, shot, level) {
  const result = play(game.balls, shot);
  const verdict = judge(game, said, result);
  const next = verdict.game;
  if (next.winner !== null) return { value: next.winner === game.turn ? 1 : -1, verdict };
  if (verdict.foul) return { value: -0.75, verdict };
  const good = outlook(next, max(level.hand, 0.1));
  return { value: verdict.stays ? 0.35 + 0.6 * (level.ahead * good + (1 - level.ahead) * 0.5) : -0.65 * good, verdict };
}

const angle = (dx, dy) => Math.atan2(dy, dx);

/** The best shot for where the cue ball stands. */
function think(game, level, random) {
  const { balls } = game;
  const wanted = targets(game);
  let best = null;
  const offer = (idea) => { if (!best || idea.score > best.score) best = idea; };
  // The likeliest pots, each at several speeds and spins, played through.
  for (const pot of pots(balls, balls[0], wanted).slice(0, level.tries > 60 ? 7 : 4)) {
    const least = sqrt(0.55 * (pot.far + 0.12)) / max(pot.cos, 0.25) + 0.35 * sqrt(pot.near);
    for (const base of level.speeds) {
      const speed = min(8, max(least, 0.5) * base * 0.75);
      for (const top of level.spins)
        for (const side of level.sides) {
          if (side && (abs(top) > 0.3 || base > 3)) continue;
          const tip = { speed, top, side };
          const aim = corrected(balls, pot, tip);
          if (!aim) continue;
          const shot = { ...aim, ...tip };
          const said = { call: { ball: pot.ball, pocket: pot.pocket } };
          const { value, verdict } = worth(game, said, shot, level);
          if (!verdict.potted.some((p) => p.ball === pot.ball && p.pocket === pot.pocket)) continue;
          // Harder strokes and more spin are carried out less well.
          const hand = level.hand * (0.8 + speed / 8 + abs(top) * 0.5 + abs(side) * 1.5);
          const chance = likely(pot.slack, hand);
          offer({ score: chance * value + (1 - chance) * -0.3, shot, said, pot, chance });
        }
    }
  }
  if (best && (best.chance > 0.3 || !level.safe) && best.score > -0.15) return best;

  // Nothing to pot: look all round for a legal shot, off a cushion too, and for the one that leaves least.
  const legal = [];
  for (let k = 0; k < 180; k++) {
    const a = ((k + random()) / 180) * 2 * Math.PI;
    const shot = { dx: Math.cos(a), dy: Math.sin(a), speed: 2.2, top: 0.1, side: 0 };
    const { events } = play(balls, shot, { until: 'hit', seconds: 6 });
    const hit = events.find((e) => e.type === 'ball');
    if (hit && wanted.includes(hit.a || hit.b)) legal.push(a);
  }
  const said = { call: mustCall(game) ? { ball: wanted[0], pocket: 0 } : null };
  for (let k = 0; k < level.tries && legal.length; k++) {
    const a = legal[Math.floor(random() * legal.length)] + (random() - 0.5) * 0.02;
    const shot = { dx: Math.cos(a), dy: Math.sin(a), speed: (level.safe ? 0.7 : 1.3) + random() * random() * 4, top: (random() - 0.5) * 0.6, side: 0 };
    // A shot like this is good only when one a little off is good as well.
    const off = shake(shot, { ...level, hand: max(0.25, level.hand) }, random);
    const one = worth(game, said, shot, level), two = worth(game, said, off, level);
    // A ball that drops where nobody called it is luck, and not to be counted on.
    const lucky = (w) => (w.verdict.potted.length ? min(w.value, 0.15) : w.value);
    offer({ score: (lucky(one) + lucky(two)) / 2 - 0.02 * shot.speed, shot, said, pot: null, chance: 0 });
  }
  if (best) return best;
  const ball = balls[wanted[0]];
  const l = hypot(ball.x - balls[0].x, ball.y - balls[0].y);
  return { score: -1, shot: { dx: (ball.x - balls[0].x) / l, dy: (ball.y - balls[0].y) / l, speed: 2, top: 0, side: 0 }, said, pot: null, chance: 0 };
}

/** A number with the bell curve's spread. */
const bell = (random) => (random() + random() + random() + random() + random() + random() - 3) * 1.414;

/** The shot as a hand of this level makes it. A person's misses have a pattern: worse when they hit hard or spin, and cuts hit too full. */
function shake(shot, level, random, pot = null) {
  const spread = level.hand * (0.8 + shot.speed / 8 + abs(shot.top) * 0.5 + abs(shot.side) * 1.5);
  let wrong = bell(random) * spread;
  if (pot && pot.cos < 0.94) wrong += Math.sign(shot.dx * pot.uy - shot.dy * pot.ux) * -0.25 * spread;
  const a = angle(shot.dx, shot.dy) + wrong * DEG;
  const tip = () => bell(random) * level.touch * 0.25;
  let top = shot.top + tip(), side = (shot.side || 0) + tip();
  const l = hypot(top, side);
  if (l > 0.5) { top *= 0.5 / l; side *= 0.5 / l; }
  return { dx: Math.cos(a), dy: Math.sin(a), speed: min(MOST, max(0.3, shot.speed * (1 + bell(random) * level.touch))), top, side };
}

/** Places worth trying for a cue ball in hand: short, and at a slight angle to a pot, so that the next ball can be reached. */
function places(game, level) {
  const found = [];
  const { balls } = game;
  for (const ball of targets(game)) {
    const o = balls[ball];
    for (const p of POCKETS) {
      const l = hypot(p.aim[0] - o.x, p.aim[1] - o.y);
      const dx = (p.aim[0] - o.x) / l, dy = (p.aim[1] - o.y) / l;
      if (!clear(balls, o.x, o.y, p.aim[0], p.aim[1], [0, ball])) continue;
      for (const away of [0.22, 0.4])
        for (const turn of [0, 0.35, -0.35]) {
          const [c, s] = [Math.cos(turn), Math.sin(turn)];
          const x = o.x - 2 * R * dx - away * (dx * c - dy * s), y = o.y - 2 * R * dy - away * (dx * s + dy * c);
          if (!free(balls, x, y, 0) || (game.hand === 'head' && y >= HEAD)) continue;
          const [best] = pots(balls, { x, y }, [ball]);
          if (best) found.push({ x, y, good: min(best.slack, 1.5) + (turn ? 0.2 * level.ahead : 0) });
        }
    }
  }
  return found.sort((a, b) => b.good - a.good).slice(0, level.tries > 100 ? 5 : 3);
}

/**
 * The opponent's turn: where it puts the cue ball if that is in hand, what it says, and how it strikes.
 * @param {import('./rules.js').Game} game
 * @param {number} which The level, 0 to 2.
 * @param {number} seed Its hand's: the same seed, the same shot.
 */
export function plan(game, which, seed) {
  const level = LEVELS[which];
  const random = dice(seed);
  if (game.breaking) {
    const place = { x: (random() - 0.5) * 0.3, y: HEAD - 0.03 };
    const front = game.balls.slice(1).reduce((a, b) => (b && b.y < a.y ? b : a), { x: 0, y: FOOT });
    const l = hypot(front.x - place.x, front.y - place.y);
    const shot = { dx: (front.x - place.x) / l, dy: (front.y - place.y) / l, speed: [8.5, 10, 11][which], top: -0.05, side: 0 };
    return { place, shot: shake(shot, { ...level, hand: min(level.hand, 0.2) }, random), call: null };
  }
  let table = game;
  let place = null;
  let best = null;
  if (game.hand) {
    const spots = places(game, level);
    if (!spots.length) spots.push(anywhere(game, random));
    for (const at of spots) {
      const balls = [...game.balls];
      balls[0] = { x: at.x, y: at.y };
      const tried = { ...game, balls };
      const idea = think(tried, level, random);
      if (!best || idea.score > best.score) { best = idea; place = balls[0]; table = tried; }
    }
  } else best = think(table, level, random);
  return { place, shot: shake(best.shot, level, random, best.pot), call: best.said.call, sure: best.chance };
}

/** Somewhere legal for the cue ball when nowhere is good. */
function anywhere(game, random) {
  for (;;) {
    const x = (random() - 0.5) * WIDTH, y = game.hand === 'head' ? HEAD - random() * 0.4 : (random() - 0.5) * LENGTH;
    if (free(game.balls, x, y, 0)) return { x, y };
  }
}

/** What the opponent answers when the rules give it a choice. */
export function decide(game, which) {
  const { options } = game.choice;
  const good = game.balls[0] ? outlook({ ...game, hand: false, turn: game.choice.who }, LEVELS[which].hand) : 0;
  if (options.includes('hand')) return 'hand';
  if (options.includes('spot')) return 'spot';
  if (options.includes('shoot')) return good > 0.45 ? 'shoot' : 'pass';
  return good > 0.5 ? 'accept' : 'rack';
}
