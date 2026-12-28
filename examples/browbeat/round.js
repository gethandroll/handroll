// One round, from the forehead to the last second. It is moved on by `step` with the time that has passed and how the phone
// is held, and touches neither the page nor the clock, so a test can play whole rounds of it.
//
// What must outlive the app is the plain object `newRound` makes. Everything else (whose turn of the head it is, how far the
// countdown got) begins again when a round is taken up after a pause.
import { createTilt } from './tilt.js';

export const LENGTHS = [60, 90, 120];
/** Upright and sideways this long, the countdown begins. */
const READY_MS = 600;
/** Leaning more than this is not upright. */
const UPRIGHT = 35;
/** The phone was taken down again during the countdown. */
const DOWN = 55;
/** A tilt begun before the time ran out has this long to finish. */
const GRACE_MS = 700;
/** How long an answer shows at least. By touch, how long it shows. */
const FLASH_MS = { tilt: 250, touch: 480 };
/** Held tilted this long, the phone has been laid down or handed over. */
export const LAID_MS = 4000;
/** The end is shown this long, and nothing pressed meanwhile counts. */
export const END_MS = 2400;

export const newRound = (deck, name, seconds, team = null) => ({ deck, name, seconds, left: seconds * 1000, card: null, marks: [], team });

export const score = (round) => round.marks.filter((m) => m.mark === 'right').length;

/**
 * Plays a round. `deal()` gives the next card, or null when there is none left.
 * `step` gives what happened, as words: 'count', 'lowered', 'go', 'right', 'pass', 'card', 'tick', 'laid', 'time', 'empty', 'done'.
 */
export function createPlay(round, { by, deal }) {
  /** @type {'place' | 'count' | 'card' | 'answer' | 'end' | 'done'} */
  let phase = 'place';
  let ms = 0; // in this phase
  let grace = 0;
  let tilt = createTilt();
  /** @type {'right' | 'pass' | null} */
  let answer = null;
  let leans = [];
  let news = [];
  let leftAt = 0; // when the last answer came

  const to = (next) => {
    phase = next;
    ms = 0;
  };
  const show = () => {
    round.card ??= deal();
    answer = null;
    if (round.card === null) return finish('empty');
    to('card');
    news.push('card');
  };
  const finish = (why) => {
    if (phase === 'card' && round.card !== null) round.marks.push({ card: round.card, mark: 'missed' });
    round.card = null;
    round.left = 0;
    to('end');
    news.push(why);
  };
  const mark = (what) => {
    leftAt = round.left;
    round.marks.push({ card: round.card, mark: what });
    round.card = null;
    answer = what;
    to('answer');
    news.push(what);
  };

  return {
    round,
    get by() {
      return by;
    },
    get phase() {
      return phase;
    },
    get answer() {
      return answer;
    },
    /** 3, 2 or 1 during the countdown. */
    get count() {
      return 3 - Math.min(2, Math.floor(ms / 1000));
    },
    /** From tilting to touching, when the phone turns out not to tell its tilt. */
    touch() {
      by = 'touch';
    },
    /** By touch, the countdown waits for a press. */
    go() {
      if (phase !== 'place') return;
      to('count');
      leans = [];
      news.push('count');
    },
    /** An answer by a press or a key. Only a card being shown takes one: never the countdown, the last answer or the end. */
    press(what) {
      if (phase !== 'card') return false;
      mark(what);
      return true;
    },
    /** @param {number} dt milliseconds @param {{ lean: number, sideways: boolean } | null} pose */
    step(dt, pose) {
      const tilting = by === 'tilt';
      const before = ms;
      ms += dt;
      if (phase === 'place') {
        if (!tilting) ms = 0;
        else if (!pose?.sideways || Math.abs(pose.lean) > UPRIGHT) ms = 0;
        else if (ms >= READY_MS) this.go();
      } else if (phase === 'count') {
        if (tilting && pose) {
          if (Math.abs(pose.lean) > DOWN) {
            to('place');
            news.push('lowered');
          } else if (ms > 2000) leans.push(pose.lean);
        }
        if (phase === 'count') {
          if (ms >= 3000) {
            tilt = createTilt(leans.length ? leans.reduce((a, b) => a + b, 0) / leans.length : 0);
            news.push('go');
            show();
          } else if (Math.floor(ms / 1000) > Math.floor(before / 1000)) news.push('count');
        }
      } else if (phase === 'card' || phase === 'answer') {
        const was = round.left;
        round.left = Math.max(0, was - dt);
        const second = Math.ceil(round.left / 1000);
        if (second && second <= 10 && second < Math.ceil(was / 1000)) news.push('tick');
        const what = tilting && pose ? tilt.feed(pose.lean, dt) : null;
        if (phase === 'card') {
          if (what) mark(what);
          else if (!round.left) {
            grace += dt;
            if (!(tilting && tilt.leaning) || grace > GRACE_MS) finish('time');
          }
        } else if (!round.left) finish('time');
        else if (ms >= FLASH_MS[by] && !(tilting && tilt.side)) show();
        else if (tilting && tilt.heldMs >= LAID_MS) {
          // Nobody answered: the card and the time come back.
          round.card = round.marks.pop().card;
          round.left = leftAt;
          to('place');
          news.push('laid');
        }
      } else if (phase === 'end' && ms >= END_MS) {
        to('done');
        news.push('done');
      }
      const told = news;
      news = [];
      return told;
    },
  };
}
