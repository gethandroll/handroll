// The school: shots to learn, then tricks. Each sets the balls, says what to do and why it works, and asks for something
// the physics can check. `show` is a shot that does it, for the "Show me" button; the tests play every one.
import { AIR, R } from './sim.js';
import { whyMissed } from './tell.js';

/**
 * @typedef {object} Lesson
 * @property {string} id Kept in the records: never change one.
 * @property {string} name
 * @property {'learn' | 'trick'} shelf
 * @property {string} say What to do.
 * @property {string} why Why it works.
 * @property {Record<number, [number, number]>} balls Where they stand, by number. 0 is the cue ball.
 * @property {{ pot?: Record<number, number>, land?: [number, number, number], first?: number, rails?: number, tour?: number, low?: boolean, up?: boolean, back?: number }} goal
 *   `pot`: which ball in which pocket, -1 for any; `land`: the cue ball stops in the ring (x, y, radius); `first`: the ball it must
 *   meet first; `rails`: cushions it must touch before that ball; `tour`: cushions it must touch in all; `low`: no jumping; `up`: by way of the far cushion; `back`: the cue ball stops nearer than this y.
 * @property {number} [start] The way the aim starts, in radians to the right of straight up the table; else at the ball to be hit.
 * @property {{ dx: number, dy: number, speed: number, top?: number, side?: number, lift?: number }} show
 */

/** @type {Lesson[]} */
export const LESSONS = [
  {
    id: 'lag', name: 'Lag', shelf: 'learn',
    say: 'Send the cue ball up the table and back. Leave it in the ring.',
    why: 'Feel for strength is half the game. Learn this one and the rest are easier.',
    balls: { 0: [0, -0.584] },
    goal: { up: true, land: [0, -1, 0.17] },
    show: { dx: 0, dy: 1, speed: 1.572, top: 0.35 },
  },
  {
    id: 'straight', name: 'Straight in', shelf: 'learn',
    say: 'Pot the 1 in the marked pocket.',
    why: 'The ball leaves along the line through both middles. Put the ring where that line points at the pocket.',
    balls: { 0: [-0.057, 0.096], 1: [0.25, 0.62] },
    goal: { pot: { 1: 5 } },
    show: { dx: 0.505616, dy: 0.862758, speed: 2.4 },
  },
  {
    id: 'stop', name: 'Stop', shelf: 'learn',
    say: 'Pot the 1 and leave the cue ball where it hit.',
    why: 'Strike a little low. By the time it arrives the backspin has rubbed off, and all its speed goes into the 1.',
    balls: { 0: [-0.005, 0.284], 1: [0.3, 0.75] },
    goal: { pot: { 1: 5 }, land: [0.269, 0.702, 0.09] },
    show: { dx: 0.546866, dy: 0.83722, speed: 2.175, top: -0.3 },
  },
  {
    id: 'follow', name: 'Follow', shelf: 'learn',
    say: 'Pot the 1 in the marked pocket. Let the cue ball run on into the ring.',
    why: 'Strike high. The hit takes its speed but not its roll, and the roll carries it on.',
    balls: { 0: [-0.507, 0], 1: [-0.1, 0] },
    goal: { pot: { 1: 3 }, land: [0.22, 0, 0.14] },
    show: { dx: 1, dy: 0, speed: 1.133, top: 0.183 },
  },
  {
    id: 'draw', name: 'Draw', shelf: 'learn',
    say: 'Pot the 1 and bring the cue ball back past the line.',
    why: 'Strike as low as the tip will hold. The ball must still spin backwards when it arrives, and the harder it goes the more of that is left.',
    balls: { 0: [0.05, 0.368], 1: [0.3, 0.75] },
    goal: { pot: { 1: 5 }, back: 0.25 },
    show: { dx: 0.549083, dy: 0.835768, speed: 2.77, top: -0.45 },
  },
  {
    id: 'half', name: 'Half a ball', shelf: 'learn',
    say: 'Cut the 1 into the marked pocket.',
    why: 'Aim the middle of the cue ball at the edge of the 1. That turns it 30 degrees, a little less for throw.',
    balls: { 0: [0.196, -0.05], 1: [0.22, 0.55] },
    goal: { pot: { 1: 5 } },
    show: { dx: -0.012233, dy: 0.999925, speed: 1.63, top: 0.078 },
  },
  {
    id: 'thirty', name: 'The 30 degree rule', shelf: 'learn',
    say: 'Pot the 1 with a rolling cue ball, and leave the cue ball in the ring.',
    why: 'A rolling cue ball that hits near half a ball turns off about 30 degrees, whatever the speed.',
    balls: { 0: [-0.186, 0.253], 1: [0.05, 0.75] },
    goal: { pot: { 1: 5 }, land: [-0.181, 0.832, 0.13] },
    show: { dx: 0.380305, dy: 0.924861, speed: 0.9744, top: 0.418 },
  },
  {
    id: 'ninety', name: 'The 90 degree rule', shelf: 'learn',
    say: 'Pot the 1 and slide off square into the ring.',
    why: 'With no roll on it, the cue ball leaves at a right angle to the ball it hit.',
    balls: { 0: [0.335, 0.203], 1: [0.3, 0.6] },
    goal: { pot: { 1: 5 }, land: [-0.44, 0.915, 0.13] },
    show: { dx: -0.177075, dy: 0.984197, speed: 1.685, top: -0.06 },
  },
  {
    id: 'thin', name: 'Thin cut', shelf: 'learn',
    say: 'Shave the 1 into the marked pocket.',
    why: 'A thin hit passes on little speed. Strike harder than it looks.',
    balls: { 0: [-0.321, 0.183], 1: [-0.2, 0.8] },
    goal: { pot: { 1: 4 } },
    show: { dx: 0.270879, dy: 0.962613, speed: 1.965 },
  },
  {
    id: 'side', name: 'Side spin', shelf: 'learn',
    say: 'Pot the 1 and spin off the cushion into the ring.',
    why: 'Side does little until the cushion. There it takes hold and opens the angle.',
    balls: { 0: [0.182, 0.44], 1: [0.4, 0.95] },
    goal: { pot: { 1: 5 }, land: [0.18, 1.008, 0.15] },
    show: { dx: 0.378399, dy: 0.925642, speed: 1.843, top: 0.05, side: -0.369 },
  },
  {
    id: 'throw', name: 'Throw', shelf: 'learn',
    say: 'Two balls touch, and they do not quite point at the marked pocket. Pot the 1 there all the same.',
    why: 'Hit the 2 off its middle. As it leaves, it rubs the 1 a few degrees to the side.',
    balls: { 0: [-0.2, -0.35], 1: [0.1, 0.3], 2: [0.06932, 0.25176] },
    goal: { pot: { 1: 5 } },
    show: { dx: 0.452455, dy: 0.891787, speed: 2.08 },
  },
  {
    id: 'bank', name: 'Off the cushion', shelf: 'learn',
    say: 'Bank the 1 across into the marked pocket.',
    why: 'It comes off nearly as it went on, but a hard hit comes off straighter.',
    balls: { 0: [-0.249, -0.338], 1: [0.395, -0.081] },
    goal: { pot: { 1: 2 } },
    show: { dx: 0.917025, dy: 0.398829, speed: 3.371, top: 0.047 },
  },
  {
    id: 'kick', name: 'Behind the wall', shelf: 'learn',
    say: 'The way is shut. Reach the 1 off a cushion.',
    why: 'Aim at where the 1 would stand if the cushion were a mirror.',
    balls: { 0: [0, -0.5], 1: [0, 0.5], 2: [0, 0.05], 3: [-0.075, 0.05], 4: [0.075, 0.05] },
    goal: { first: 1, rails: 1 },
    show: { dx: 0.79937, dy: 0.600839, speed: 2.804, top: 0.144 },
  },
  {
    id: 'train', name: 'The train', shelf: 'trick',
    say: 'Five in a row. Hit the last, and the 1 leaves the front.',
    why: 'The push runs through all five in under a thousandth of a second, and only the end is free to go.',
    balls: { 0: [-0.3, -0.55], 1: [0.12, 0.25], 2: [0.09489, 0.19864], 3: [0.06977, 0.14728], 4: [0.04466, 0.09593], 5: [0.01954, 0.04457] },
    goal: { pot: { 1: 5 }, first: 5 },
    show: { dx: 0.473396, dy: 0.88085, speed: 2.4 },
  },
  {
    id: 'split', name: 'Split', shelf: 'trick',
    say: 'Both balls, both far pockets, one stroke.',
    why: 'Hit both at once and each leaves along its own line, 30 degrees to either side.',
    balls: { 0: [0, -0.4], 1: [-0.02859, 0.2], 2: [0.02859, 0.2] },
    goal: { pot: { 1: 4, 2: 5 } },
    start: 0,
    show: { dx: 0, dy: 1, speed: 4.96, top: 0.36 },
  },
  {
    id: 'combo', name: 'Combination', shelf: 'trick',
    say: 'Play the 2 into the 1, and the 1 into the marked pocket.',
    why: 'Aim the 2 as if it were the cue ball. Every error doubles, so keep them close.',
    balls: { 0: [-0.085, -0.555], 1: [0.2, 0.2], 2: [0.076, -0.127] },
    goal: { pot: { 1: 5 }, first: 2 },
    show: { dx: 0.352636, dy: 0.935761, speed: 2.204 },
  },
  {
    id: 'tour', name: 'Round the table', shelf: 'trick',
    say: 'Pot the 1 in the marked pocket, then take three cushions into the ring.',
    why: 'Roll and a little side keep the cue ball running after the hit.',
    balls: { 0: [0.486, -0.254], 1: [0.42, -0.75] },
    goal: { pot: { 1: 1 }, tour: 3, land: [0.249, 0.991, 0.2] },
    show: { dx: -0.189255, dy: -0.981928, speed: 3.753, top: 0.297, side: 0.161 },
  },
  {
    id: 'jump', name: 'Jump', shelf: 'trick',
    say: 'Over the 2. Pot the 1 in the marked pocket.',
    why: 'Raise the cue. You drive the ball down on the slate and it bounces.',
    balls: { 0: [-0.166, 0.213], 1: [0.33, 0.85], 2: [0.097, 0.55] },
    goal: { pot: { 1: 5 }, first: 1 },
    show: { dx: 0.610615, dy: 0.791928, speed: 3.907, top: 0.025, lift: 0.656 },
  },
  {
    id: 'swerve', name: 'Swerve', shelf: 'trick',
    say: 'The 2 is in the way. Curve round it on the cloth and hit the 1.',
    why: 'Raise the cue a little and strike low on one side. The spin pulls the ball round as it slides.',
    balls: { 0: [0, -0.55], 1: [0, 0.55], 2: [-0.02, -0.1] },
    goal: { first: 1, low: true },
    show: { dx: 0.112567, dy: 0.993644, speed: 2.169, top: -0.202, side: -0.405, lift: 0.318 },
  },
  {
    id: 'butterfly', name: 'Butterfly', shelf: 'trick',
    say: 'Six balls, six pockets, one stroke. Hit it dead straight and nearly as hard as you can.',
    why: 'The push runs outward through each wing, and every ball leaves along a line of its own.',
    balls: { 0: [0, -0.31129], 1: [0.028585, 0.188713], 2: [-0.028585, 0.188713], 3: [0.085297, 0.181494], 4: [-0.085297, 0.181494], 5: [0.109772, 0.23316], 6: [-0.109772, 0.23316] },
    goal: { pot: { 1: -1, 2: -1, 3: -1, 4: -1, 5: -1, 6: -1 } },
    start: 0,
    show: { dx: 0, dy: 1, speed: 10.72, top: -0.035 },
  },
];

/** The table for a lesson: an entry for each number up to the highest it uses. */
export function layout(lesson) {
  const balls = Array.from({ length: Math.max(...Object.keys(lesson.balls).map(Number)) + 1 }, () => null);
  for (const [ball, [x, y]] of Object.entries(lesson.balls)) balls[ball] = { x, y };
  return balls;
}

/**
 * Whether a shot did what the lesson asks.
 * @returns {{ done: boolean, said: string }} `said` is what was missing.
 */
export function check({ goal }, { events, end, tracks }) {
  const down = new Map(events.filter((e) => e.type === 'pocket').map((e) => [e.a, e.pocket]));
  const hit = events.find((e) => e.type === 'ball' && (e.a === 0 || e.b === 0));
  const miss = (said) => ({ done: false, said });
  if (!end[0]) return miss(down.has(0) ? 'The cue ball went down.' : 'The cue ball left the table.');
  // Round a ball, not over it: a hop higher than half a ball is a jump.
  if (goal.low && tracks[0].some((m) => m.state === AIR && m.z + (m.vz * m.vz) / 19.62 > R)) return miss('It flew over. Send it round, on the cloth.');
  if (goal.first !== undefined) {
    if (!hit) return miss('The cue ball hit nothing.');
    if ((hit.a || hit.b) !== goal.first) return miss(`The ${hit.a || hit.b} was hit first.`);
    const rails = events.filter((e) => e.type === 'rail' && e.a === 0 && e.t < hit.t).length;
    if (rails < (goal.rails ?? 0)) return miss('It has to come off a cushion first.');
  }
  for (const [ball, pocket] of Object.entries(goal.pot ?? {})) {
    if (!down.has(Number(ball))) return miss(`The ${ball} stayed up. ${pocket >= 0 && Object.keys(goal.pot).length === 1 ? whyMissed({ events, tracks }, Number(ball), pocket) : ''}`.trim());
    if (pocket >= 0 && down.get(Number(ball)) !== pocket) return miss(`The ${ball} went down in another pocket.`);
  }
  if (goal.up && !events.some((e) => e.type === 'rail' && e.a === 0 && e.y > 1)) return miss('Send it to the far cushion first.');
  if (goal.tour && events.filter((e) => e.type === 'rail' && e.a === 0 && !e.jaw).length < goal.tour) return miss(`The cue ball touched fewer than ${goal.tour} cushions.`);
  if (goal.back !== undefined && end[0].y > goal.back) return miss('Good pot, but the cue ball did not come back past the line. Strike lower, or harder.');
  if (goal.land) {
    const [x, y, r] = goal.land;
    if (Math.hypot(end[0].x - x, end[0].y - y) > r) {
      // Too much or too little: how far it ran from where it last changed its way, against how far that is from the ring.
      const from = tracks[0].filter((m) => events.some((e) => e.t === m.t && (e.a === 0 || e.b === 0))).at(-1) ?? tracks[0][0];
      const ran = Math.hypot(end[0].x - from.x, end[0].y - from.y), way = Math.hypot(x - from.x, y - from.y);
      const across = Math.abs((end[0].x - from.x) * (y - from.y) - (end[0].y - from.y) * (x - from.x)) / (way || 1);
      const much = goal.up ? (end[0].y > y ? 'it stopped short' : 'it ran too far') : across > r * 1.5 ? 'it went off to the side' : ran > way ? 'it ran too far' : 'it stopped short';
      return miss(goal.pot ? `Good pot, but the cue ball missed the ring: ${much}.` : `The ring was missed: ${much}.`);
    }
  }
  return { done: true, said: '' };
}
