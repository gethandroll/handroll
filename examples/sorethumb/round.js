// One round, as plain data that is written to the phone after every step, so that a phone that dies goes on where it was:
//
//   deal    the phone goes round, and each looks at the word
//   talk    each says a word about it
//   vote    everybody points
//   reveal  whom they pointed at, and what they are
//   guess   a caught thumb says what the word was
//   end     who, what, and the points
//
// Nothing here knows of the screen. Players are named by their place in `players`.
import { any } from './deal.js';

export const FEWEST = 3;
export const MOST = 12;
/** From here on two thumbs can be chosen. */
export const TWO_FROM = 7;

export const POINTS = { caught: 1, stolen: 2, away: 3 };

/** How likely a sore thumb is to begin, where 1 is as likely as anybody else: a first clue with nothing to lean on is hard. */
const BEGINS = 0.35;

/** The name each player goes by: one left empty is a number, and the second of two alike gets one. */
export function namesOf(players) {
  const taken = new Set();
  return players.map(({ name }, i) => {
    const said = name.trim() || `Player ${i + 1}`;
    let now = said;
    for (let n = 2; taken.has(now.toLowerCase()); n++) now = `${said} ${n}`;
    taken.add(now.toLowerCase());
    return now;
  });
}

export function newRound({ players, word, pack, help, thumbs: count, minutes = 0 }, random = Math.random) {
  const names = namesOf(players);
  const places = players.map((_, i) => i);
  const thumbs = [];
  while (thumbs.length < count)
    thumbs.push(
      any(
        places.filter((i) => !thumbs.includes(i)),
        random,
      ),
    );
  const weights = places.map((i) => (thumbs.includes(i) ? BEGINS : 1));
  let at = random() * weights.reduce((a, b) => a + b);
  const first = weights.findIndex((w) => (at -= w) < 0);
  return {
    phase: 'deal',
    players: players.map(({ id }, i) => ({ id, name: names[i] })),
    word,
    pack,
    help,
    thumbs: thumbs.sort((a, b) => a - b),
    first: Math.max(0, first),
    minutes,
    at: 0, // whose turn it is to look
    looked: false,
    ends: null, // when the time for talking is up, by the clock
    accused: [],
    guesses: {}, // whether each caught thumb named the word
    shown: false, // whether the word has been shown after the guess
  };
}

/** Whoever has looked hands the phone on. */
export function pass(round, now = Date.now()) {
  if (round.phase !== 'deal' || !round.looked) return false;
  round.looked = false;
  round.at++;
  if (round.at === round.players.length) {
    round.phase = 'talk';
    round.ends = round.minutes ? now + round.minutes * 60_000 : null;
  }
  return true;
}

/** Those who speak, in turn: whoever begins, and then round the table. */
export const order = ({ players, first }) => players.map((_, i) => (first + i) % players.length);

export const caught = (round) => round.accused.filter((i) => round.thumbs.includes(i));

/** The table points at these: as many as there are thumbs, or fewer, or nobody when it is a tie. */
export function accuse(round, places) {
  if (round.phase !== 'vote' || places.length > round.thumbs.length) return false;
  round.accused = [...places];
  round.phase = 'reveal';
  return true;
}

/** The wrong name was tapped: the table points again. */
export function voteAgain(round) {
  if (!['reveal', 'guess', 'end'].includes(round.phase)) return false;
  Object.assign(round, { phase: 'vote', accused: [], guesses: {}, shown: false });
  return true;
}

/** From what the accused are to the guess, or straight to the end when no thumb was caught. */
export function afterReveal(round) {
  if (round.phase !== 'reveal') return false;
  round.phase = caught(round).length ? 'guess' : 'end';
  return true;
}

/** Whether a caught thumb named the word. The round ends when that is known of each. */
export function guess(round, place, named) {
  if (!caught(round).includes(place) || !['guess', 'end'].includes(round.phase)) return false;
  round.guesses[place] = named;
  if (caught(round).every((i) => i in round.guesses)) round.phase = 'end';
  return true;
}

/** What each player gets for a round that has ended. */
export function pointsOf(round) {
  const held = caught(round);
  const kept = held.filter((i) => !round.guesses[i]).length;
  return round.players.map((_, i) => {
    if (!round.thumbs.includes(i)) return kept * POINTS.caught;
    if (!held.includes(i)) return POINTS.away;
    return round.guesses[i] ? POINTS.stolen : 0;
  });
}
