// What Blue Chalk says about a shot once it is over: what was out of the ordinary in it, and why it missed.
import { GONE, POCKETS, R, where } from './sim.js';

/** "3", "3 and 11", "3, 4 and 11". */
export const list = (balls) => (balls.length > 1 ? `${balls.slice(0, -1).join(', ')} and ${balls.at(-1)}` : String(balls[0]));
export const downNow = (balls) => `The ${list(balls)} ${balls.length > 1 ? 'are' : 'is'} down.`;

/**
 * What to praise in a good shot, or nothing.
 * @param {object} before The game before the shot. @param {object} result The shot. @param {object} verdict What the referee said.
 * @param {number} lift The slope of the cue. @param {boolean} ranOut Whether the breaker won without the other coming to the table.
 */
export function praise(before, { events }, { potted, game }, lift, ranOut) {
  const down = potted.filter((p) => p.ball);
  if (before.breaking) return down.some((p) => p.ball === 9) && game.winner !== null ? 'The 9 on the break!' : '';
  if (ranOut) return 'Broke and ran out!';
  if (down.length > 1) return `${down.length} in one!`;
  if (lift > 0.42) return 'Over the top!';
  const { ball, pocket } = down[0];
  const upTo = events.filter((e) => e.t <= events.find((x) => x.type === 'pocket' && x.a === ball).t);
  const p = POCKETS[pocket];
  // A bank comes off a cushion well away from the pocket. A ball that brushes the rail on its way in is no bank.
  if (upTo.some((e) => e.type === 'rail' && e.a === ball && !e.jaw && e.speed > 0.25 && Math.hypot(e.x - p.x, e.y - p.y) > 0.4)) return 'A bank shot!';
  const hit = upTo.find((e) => e.type === 'ball');
  if ((hit.a || hit.b) !== ball) return 'A combination!';
  if (upTo.some((e) => e.type === 'rail' && e.a === 0 && !e.jaw && e.t < hit.t)) return 'Off a kick!';
  return '';
}

/**
 * Why a ball meant for a pocket did not go in, from how it left the hit: too full, too thin, or right but too soft. '' when
 * something else came between.
 */
export function whyMissed({ events, tracks }, ball, pocket) {
  const hit = events.find((e) => e.type === 'ball');
  if (!hit || (hit.a || hit.b) !== ball) return '';
  const start = tracks[ball].find((m) => m.t === hit.t);
  if (!start || start.state === GONE) return '';
  const cue = where(tracks[0], Math.max(0, hit.t - 1e-6));
  const p = POCKETS[pocket].aim;
  const want = Math.atan2(p[0] - start.x, p[1] - start.y), went = Math.atan2(start.vx, start.vy), came = Math.atan2(cue.vx, cue.vy);
  const turn = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
  const off = turn(went, want), cut = turn(want, came);
  const far = Math.hypot(p[0] - start.x, p[1] - start.y);
  // Within what the pocket takes, it had the right line.
  if (Math.abs(off) < (R * 0.9) / Math.max(far, 0.1)) return events.some((e) => e.type === 'rail' && e.a === ball && e.jaw) ? 'It caught the jaw.' : 'The line was right: too soft.';
  const much = Math.abs(off) > 0.12 ? 'Much too' : 'A touch too';
  if (Math.abs(cut) < 0.05) return `${off > 0 ? 'It went right: aim a hair further right on the ball' : 'It went left: aim a hair further left on the ball'}.`;
  return off * cut < 0 ? `${much} full: aim nearer its edge.` : `${much} thin: aim nearer its middle.`;
}
