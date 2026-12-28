// Blue Chalk's referee: eight-ball and nine-ball by the WPA's Rules of Play of 21 October 2026, whose numbers are given
// beside each rule, and clearing the table alone. It holds a game as plain data, reads what a shot did from the physics'
// events, and says what follows. It draws nothing and asks nobody: what a player must choose is in `game.choice`.
import { HEAD, LENGTH, REACH, WIDTH, rackEight, rackNine, spot } from './sim.js';

/**
 * @typedef {object} Game
 * @property {'eight' | 'nine' | 'clear'} kind
 * @property {number} seed The rack's.
 * @property {({x: number, y: number} | null)[]} balls
 * @property {0 | 1} turn Whose shot it is, and `breaker`, who broke.
 * @property {boolean} breaking The next shot is the break.
 * @property {('solid' | 'stripe' | null)[]} groups Each player's balls at eight-ball; null while the table is open.
 * @property {false | 'head' | 'any'} hand Whether the cue ball is in hand: behind the head string, or anywhere.
 * @property {number[]} fouls Fouls in a row at nine-ball, by player.
 * @property {boolean} mayPush The next shot may be called a push out.
 * @property {boolean} callAll Every shot is called, as the world rules have it, and not the 8 alone.
 * @property {number | null} winner
 * @property {{ who: number, why: string, options: string[] } | null} choice What a player must settle before the next shot.
 * @property {number} shots Shots played so far.
 */

export const kindOf = (ball) => (ball === 8 ? 'eight' : ball < 8 ? 'solid' : 'stripe');
const other = (player) => 1 - player;

/** @returns {Game} */
export function newGame(kind, { seed = 1, breaker = 0, callAll = false } = {}) {
  return {
    kind, seed, balls: kind === 'nine' ? rackNine(seed) : rackEight(seed), turn: breaker, breaker, breaking: true, groups: [null, null],
    hand: 'head', fouls: [0, 0], mayPush: false, callAll, winner: null, choice: null, shots: 0,
  };
}

/** The balls the cue ball may meet first. */
export function targets(game) {
  const left = game.balls.map((b, i) => (b ? i : 0)).filter(Boolean);
  if (game.kind === 'nine') return left.slice(0, 1); // 5.7: the lowest on the table
  if (game.kind === 'clear' || game.breaking) return left;
  const group = game.groups[game.turn];
  if (group) {
    const mine = left.filter((i) => kindOf(i) === group);
    return mine.length ? mine : left.filter((i) => i === 8);
  }
  // 4.4: while the table is open any ball but the 8, unless a whole group is down: it may be claimed, to play for the 8.
  const claimed = ['solid', 'stripe'].some((kind) => !left.some((i) => kindOf(i) === kind));
  return left.filter((i) => i !== 8 || claimed);
}

/** Whether the next shot must name its pocket. */
export const mustCall = (game) => game.kind === 'eight' && !game.breaking && (game.callAll || targets(game).includes(8));

/** What each foul is called and what it means, for the screen. */
export const FOULS = {
  scratch: 'The cue ball went down.',
  cueOff: 'The cue ball left the table.',
  nothing: 'The cue ball hit nothing.',
  wrong: 'The wrong ball was hit first.',
  noRail: 'No ball reached a cushion after the hit.',
  off: 'A ball left the table.',
  weakBreak: 'Fewer than four balls reached a cushion.',
  kitchen: 'From behind the line, the first ball hit must be past it.',
};

const HX = WIDTH / 2 - REACH, HY = LENGTH / 2 - REACH;

/** The shot as the rules see it: what was hit first, what went down where, what reached a cushion after the hit. */
export function read(before, events) {
  const potted = events.filter((e) => e.type === 'pocket').map((e) => ({ ball: e.a, pocket: e.pocket }));
  const off = events.filter((e) => e.type === 'off').map((e) => e.a);
  const hitAt = events.findIndex((e) => e.type === 'ball' && (e.a === 0 || e.b === 0));
  const first = hitAt < 0 ? null : events[hitAt].a || events[hitAt].b;
  const railed = new Set();
  const seen = new Set();
  events.forEach((e, k) => {
    if (e.type !== 'rail') return;
    const from = before[e.a];
    // 2.7: a ball that rests on a cushion must leave it before it can reach it.
    const rested = !seen.has(e.a) && (Math.abs(from.x) > HX - 0.001 || Math.abs(from.y) > HY - 0.001) && Math.hypot(e.x - from.x, e.y - from.y) < 0.02;
    seen.add(e.a);
    if (!rested && k > hitAt && hitAt >= 0) railed.add(e.a);
  });
  return { potted, off, first, railed, hitAt };
}

/**
 * Judges a shot.
 * @param {Game} game The game before it.
 * @param {{ call?: { ball?: number, pocket: number } | null, push?: boolean }} said What the player said before it.
 * @param {{ events: object[], end: object[], tracks: object[][] }} result The shot, from `play`.
 * @returns {{ game: Game, foul: string | null, potted: { ball: number, pocket: number }[], spotted: number[], said: string, stays: boolean }}
 *   `foul` is a name in FOULS, `said` a line for the players when there is more to say, `stays` whether the same player shoots.
 */
export function judge(game, { call = null, push = false }, result) {
  const { potted, off, first, railed, hitAt } = read(game.balls, result.events);
  const balls = result.end.map((b) => b && { ...b });
  const me = game.turn, them = other(me);
  const down = potted.map((p) => p.ball).filter(Boolean);
  const cueDown = potted.some((p) => p.ball === 0), cueOff = off.includes(0);
  const next = { ...game, balls, shots: game.shots + 1, breaking: false, hand: false, mayPush: false, choice: null, groups: [...game.groups], fouls: [...game.fouls] };
  const spotted = [];
  const out = (more = {}) => ({ game: next, foul: null, potted, spotted, said: '', stays: next.turn === me && next.winner === null, ...more });
  const back = (ball) => { spot(balls, ball); spotted.push(ball); };
  const legal = targets(game);

  let foul = null;
  if (cueDown) foul = 'scratch';
  else if (cueOff) foul = 'cueOff';
  else if (first === null && !push) foul = 'nothing';
  else if (!legal.includes(first) && !push) foul = 'wrong';
  else if (off.some(Boolean)) foul = 'off';
  else if (game.hand === 'head' && !game.breaking && first !== null && !crossed(game, result, hitAt)) foul = 'kitchen'; // 3.11
  else if (!down.length && !railed.size && !push) foul = 'noRail';
  if (cueDown || cueOff) balls[0] = null;

  if (game.kind === 'clear') {
    // Alone: nothing passes to anybody. A foul costs a shot, and the cue ball comes back in hand.
    if (foul === 'noRail') foul = null;
    if (foul) next.shots++;
    if (!balls[0]) next.hand = 'any';
    for (const ball of off.filter(Boolean)) back(ball);
    if (!balls.some((b, i) => b && i)) next.winner = me;
    return out({ foul, stays: true });
  }

  const objectsRailed = [...railed].filter(Boolean).length;

  // ---------- eight-ball ----------
  if (game.kind === 'eight') {
    const eightDown = down.includes(8), eightOff = off.includes(8);
    if (game.breaking) {
      if (foul === 'wrong' || foul === 'noRail') foul = null; // 4.3 b: any ball may be hit first
      const weak = !down.length && objectsRailed < 4;
      if (eightDown || eightOff) back(8);
      if (!foul && eightDown) {
        next.choice = { who: me, why: 'The 8 went down on the break.', options: ['spot', 'rack'] }; // 4.3 e
        return out();
      }
      if (!foul && !weak) {
        if (!down.length) next.turn = them; // 4.3 c: a ball down on the break leaves the table open
        return out();
      }
      next.turn = them;
      if (weak && !foul) {
        next.choice = { who: them, why: FOULS.weakBreak, options: ['accept', 'rack', 'again'] }; // 4.3 d
        return out({ foul: 'weakBreak' });
      }
      if (eightDown) next.choice = { who: them, why: `${FOULS[foul]} So did the 8.`, options: ['hand', 'rack'] }; // 4.3 f
      else if (weak) next.choice = { who: them, why: FOULS[foul], options: ['hand', 'rack', 'again'] };
      else if (balls[0]) next.choice = { who: them, why: FOULS[foul], options: ['hand', 'accept'] }; // 4.3 g, h
      else behind(next, back);
      return out({ foul });
    }
    const mine = game.groups[me];
    if (eightDown || eightOff) {
      const cleared = legal.includes(8);
      const right = call && potted.some((p) => p.ball === 8 && p.pocket === call.pocket);
      const won = !foul && cleared && !!right && !eightOff;
      next.winner = won ? me : them; // 4.8
      const said = won ? 'The 8, in the pocket called.' : eightOff ? 'The 8 left the table.' : foul ? `The 8 went down on a foul. ${FOULS[foul]}`
        : !cleared ? 'The 8 went down too soon.' : 'The 8 went down in a pocket that was not called.';
      return out({ foul, said });
    }
    if (foul) {
      next.turn = them;
      next.hand = 'any'; // 4.9
      return out({ foul });
    }
    // 4.4, 4.5: what counts is a ball of one's own, or while the table is open any but the 8.
    const counts = potted.filter((p) => p.ball && (!mine || kindOf(p.ball) === mine) && (!game.callAll || (call && p.pocket === call.pocket && (!call.ball || p.ball === call.ball))));
    if (!counts.length) {
      next.turn = them;
      const uncalled = game.callAll && down.length ? 'Not the shot that was called.' : '';
      return out({ said: uncalled });
    }
    if (!mine) {
      next.groups[me] = kindOf(counts[0].ball);
      next.groups[them] = next.groups[me] === 'solid' ? 'stripe' : 'solid';
      return out({ said: 'groups' });
    }
    return out();
  }

  // ---------- nine-ball ----------
  const nineDown = down.includes(9), nineOff = off.includes(9);
  const weak = game.breaking && !down.length && objectsRailed < 4; // 5.3 b
  if (weak && !foul) foul = 'weakBreak';
  if (foul) {
    if (nineDown || nineOff) back(9); // 5.6
    next.fouls[me]++;
    next.turn = them;
    next.hand = 'any';
    if (next.fouls[me] >= 3) {
      next.winner = them; // 5.8
      return out({ foul, said: 'Three fouls in a row lose the rack.' });
    }
    return out({ foul, said: next.fouls[me] === 2 ? 'Two fouls in a row. A third loses the rack.' : '' });
  }
  next.fouls[me] = 0;
  if (push) {
    if (nineDown) back(9);
    next.turn = them;
    next.choice = { who: them, why: 'A push out.', options: ['shoot', 'pass'] }; // 5.4
    return out();
  }
  if (game.breaking) {
    const past = balls.filter((b, i) => i && b && b.y < HEAD).length;
    if (!down.length && past < 3) {
      // 5.3 c, and regulation 16: with none down, three balls must come past the head string, or the shot may be handed back.
      next.turn = them;
      next.choice = { who: them, why: 'No ball went down on the break, and fewer than three came back over the white line.', options: ['shoot', 'pass'] };
      next.softBreak = true;
      return out();
    }
    next.mayPush = !nineDown;
  }
  if (nineDown) {
    next.winner = me; // 5.5
    return out({ said: game.breaking ? 'The 9 on the break!' : 'The 9 is down.' });
  }
  if (!down.length) next.turn = them;
  return out();
}

/** Gives the cue ball in hand behind the head string. When every ball that may be hit is behind it too, the nearest to it is spotted (1.6). */
function behind(game, back) {
  game.hand = 'head';
  game.balls[0] = null; // it is taken up, wherever it lay
  const all = targets(game);
  if (all.length && all.every((i) => game.balls[i].y < HEAD)) back(all.reduce((a, b) => (game.balls[b].y > game.balls[a].y ? b : a)));
}

/** Whether, before the first hit, the cue ball came past the head string or the ball it hit stood past it (3.11). */
function crossed(game, { tracks, events }, hitAt) {
  const at = events[hitAt].t;
  const ball = events[hitAt].a || events[hitAt].b;
  if (game.balls[ball].y >= HEAD) return true;
  return tracks[0].some((piece) => piece.t <= at && piece.y >= HEAD);
}

/** What each choice says on its button. */
export const CHOICES = {
  accept: 'Play it as it lies',
  hand: 'Cue ball in hand, behind the line',
  rack: 'Rack again and break',
  again: 'Make them break again',
  spot: 'Spot the 8 and play on',
  shoot: 'Take the shot',
  pass: 'Hand the shot back',
};

/** Settles `game.choice` with one of its options. */
export function choose(game, option) {
  const { who } = game.choice;
  const next = { ...game, choice: null, turn: who, balls: game.balls.map((b) => b && { ...b }) };
  const soft = next.softBreak;
  delete next.softBreak;
  if (option === 'rack' || option === 'again') {
    const breaker = option === 'rack' ? who : other(who);
    return { ...newGame(game.kind, { seed: (game.seed * 48271 + 11) % 2147483647, breaker, callAll: game.callAll }), shots: game.shots };
  }
  if (option === 'hand') behind(next, (ball) => spot(next.balls, ball));
  if (option === 'pass') {
    next.turn = other(who);
    next.mayPush = !!soft; // regulation 16: handed back after a soft break, the breaker may push out
  }
  return next;
}
