// How a level is made: which words a loop of letters asks for, and how they cross on the cloth. No screen, clock or chance:
// a level's number, or a pattern's words, always gives the same level.

import { readsWell } from './unread.js';

/** Levels to a cloth: the last of them finishes a sampler, and the next cloth has other colours. */
export const PER_CLOTH = 12;

/** Numbers from 0 to 1 that follow from a seed. */
export function chance(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffled(list, random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Whether a word can be traced on these letters, each used once. */
export function spells(letters, word) {
  if (word.length > letters.length) return false;
  const left = [...letters];
  for (const letter of word) {
    const at = left.indexOf(letter);
    if (at < 0) return false;
    left.splice(at, 1);
  }
  return true;
}

const key = (row, col) => row * 100 + col;

/**
 * One try at crossing the words, in the order given. Each takes the place that crosses most and widens the cloth least.
 * No two words run side by side, so every run of letters on the cloth is a word. Null when one finds no place. `free` is
 * how much chance has a say in the place.
 */
function cross(words, random, cols, rows, free) {
  const cells = new Map(); // key -> { letter, across, down }
  const placed = [];
  let [top, left, bottom, right] = [50, 50, 50, 50];
  const at = (row, col) => cells.get(key(row, col));

  const put = (text, row, col, across) => {
    placed.push({ text, row, col, across });
    [...text].forEach((letter, i) => {
      const [r, c] = across ? [row, col + i] : [row + i, col];
      const cell = at(r, c) ?? { letter };
      cell[across ? 'across' : 'down'] = true;
      cells.set(key(r, c), cell);
      [top, left, bottom, right] = [Math.min(top, r), Math.min(left, c), Math.max(bottom, r), Math.max(right, c)];
    });
  };

  /** How many letters a word would share there, or -1 where it may not go. */
  const shares = (text, row, col, across) => {
    const [dr, dc] = across ? [0, 1] : [1, 0];
    if (at(row - dr, col - dc) || at(row + dr * text.length, col + dc * text.length)) return -1;
    let shared = 0;
    for (let i = 0; i < text.length; i++) {
      const [r, c] = [row + dr * i, col + dc * i];
      const cell = at(r, c);
      if (cell) {
        if (cell.letter !== text[i] || cell[across ? 'across' : 'down']) return -1;
        shared++;
      } else if (at(r + dc, c + dr) || at(r - dc, c - dr)) return -1;
    }
    return shared;
  };

  const wait = [...words];
  const first = wait.shift();
  put(first, 50, 50, first.length <= cols && (first.length > rows || random() < 0.6));
  for (let idle = 0; wait.length && idle < wait.length; ) {
    const text = wait.shift();
    let best = null;
    for (const [k, cell] of cells) {
      if (cell.across && cell.down) continue;
      const [r, c] = [Math.floor(k / 100), k % 100];
      const across = !cell.across;
      for (let i = 0; i < text.length; i++) {
        if (text[i] !== cell.letter) continue;
        const [row, col] = across ? [r, c - i] : [r - i, c];
        const wide = Math.max(right, across ? col + text.length - 1 : col) - Math.min(left, col) + 1;
        const high = Math.max(bottom, across ? row : row + text.length - 1) - Math.min(top, row) + 1;
        if (wide > cols || high > rows) continue;
        const shared = shares(text, row, col, across);
        if (shared < 1) continue;
        const score = shared * 3 - wide * high * 0.25 - Math.abs(wide - high) * 0.4 + random() * free;
        if (!best || score > best.score) best = { row, col, across, score };
      }
    }
    if (best) {
      put(text, best.row, best.col, best.across);
      idle = 0;
    } else {
      wait.push(text);
      idle++;
    }
  }
  if (wait.length) return null;
  return {
    rows: bottom - top + 1,
    cols: right - left + 1,
    words: placed.map(({ text, row, col, across }) => ({ text, row: row - top, col: col - left, across })),
  };
}

/** The words crossed on a cloth of at most `cols` by `rows`: the most compact of many tries, or null. */
export function lay(words, seed, cols = 9, rows = 9, tries = 40, free = 1) {
  const random = chance(seed);
  const long = [...words].sort((a, b) => b.length - a.length);
  let best = null;
  for (let i = 0; i < tries; i++) {
    // Longer words tend to go first. Each is given its chance before the sort: drawn while comparing, the order would hang
    // on how a browser sorts, and phones would show other cloths than the ones that were checked.
    const order = i
      ? long
          .map((word) => ({ word, first: word.length + random() * 1.5 }))
          .sort((a, b) => b.first - a.first)
          .map(({ word }) => word)
      : long;
    const laid = cross(order, random, cols, rows, free);
    if (!laid) continue;
    // The larger side decides how large a letter is on a phone.
    const size = Math.max(laid.cols, laid.rows * 1.05) * 10 + laid.cols * laid.rows * 0.1;
    if (!best || size < best.size) best = { ...laid, size };
  }
  if (!best) return null;
  const { size: _, ...laid } = best;
  return laid;
}

/** How many words a level asks for. It rises gently, and every fifth level is a rest. */
export function wanted(level, letters) {
  if (letters <= 3) return 2 + Math.min(1, level);
  if (letters === 4) return level < 6 ? 3 : 4;
  const rise = { 5: 4 + (level - 12) / 16, 6: 6 + (level - 60) / 45, 7: 7 + (level - 200) / 70 }[letters];
  const most = { 5: 7, 6: 9, 7: 12 }[letters];
  return Math.round(Math.max(4, Math.min(most, rise) - (level % 5 === 4 ? 1.5 : 0)));
}

/** Which words a loop asks for: always one that takes every letter, few that only add an S, and few of three letters. */
function choose(letters, count, candidates, random) {
  const whole = candidates.filter((w) => w.length === letters.length);
  const picked = shuffled(whole, random).slice(0, letters.length > 5 ? 1 : 2);
  const rest = shuffled(
    candidates.filter((w) => !picked.includes(w)),
    random,
  );
  const short = Math.max(2, Math.ceil(count * 0.34));
  const kin = (a, b) => a === `${b}S` || b === `${a}S` || a === `${b}ED` || b === `${a}ED`;
  for (const strict of [true, false]) {
    for (const word of rest) {
      if (picked.length >= count) return picked;
      if (picked.includes(word)) continue;
      if (strict && (picked.some((p) => kin(p, word)) || (letters.length > 4 && word.length === 3 && picked.filter((p) => p.length === 3).length >= short))) continue;
      picked.push(word);
    }
  }
  return picked;
}

/**
 * A level of the game: the loop's letters, in the order they lie on it, and the words on the cloth.
 * @param {string} loop The letters, as one word that takes them all.
 * @param {number} level From 0: how far along it is.
 * @param {string[]} known The words a level may ask for.
 */
export function makeLevel(loop, level, known) {
  const seed = (level + 1) * 7919 + 13;
  const random = chance(seed);
  const candidates = known.filter((w) => spells(loop, w));
  const words = choose(loop, wanted(level, loop.length), candidates, random);
  const small = loop.length < 5;
  for (;;) {
    const laid = small ? (lay(words, seed, 6, 6) ?? lay(words, seed, 8, 8)) : (lay(words, seed, 8, 8) ?? lay(words, seed));
    if (laid) return { letters: threaded(loop, words, random), ...laid };
    words.pop();
  }
}

/**
 * Where a real word that is not asked for would fit as well as the one that is: a word still to be found, of the same
 * length, whose crossing letters and letters already sewn on agree. Then it is as good an answer, and takes the place.
 * @returns {number} The place in `level.words`, or -1.
 */
export function fitsInstead(level, found, shown, word) {
  const squares = (w) => [...w.text].map((letter, i) => ({ letter, key: w.across ? `${w.row}.${w.col + i}` : `${w.row + i}.${w.col}` }));
  return level.words.findIndex((slot, at) => {
    if (found.includes(at) || slot.text.length !== word.length) return false;
    const crossed = new Set(level.words.flatMap((w, i) => (i === at ? [] : squares(w).map((s) => s.key))));
    return squares(slot).every(({ letter, key }, i) => letter === word[i] || !(crossed.has(key) || shown.includes(key)));
  });
}

/**
 * The letters in an order that reads well round the loop, and that gives none of the asked words away: read either way,
 * none of more than three letters is there, unless no such order turns up.
 */
export function threaded(loop, words, random) {
  let kind = '';
  for (let i = 0; i < 400; i++) {
    const order = shuffled(loop, random).join('');
    if (!readsWell(order)) continue;
    kind = order;
    const round = order + order;
    const back = [...round].reverse().join('');
    if (i >= 60 || !words.some((w) => w.length > 3 && (round.includes(w) || back.includes(w)))) break;
  }
  return kind || loop;
}

// ---- a pattern of someone's own words ----

/** The most letters a loop holds, and the shortest and longest word. */
export const LOOP_MOST = 9;
const SHORTEST = 3;
/** The most words a pattern has, as its kind in app.json says. */
const MOST_WORDS = 14;

/** Letters that are not a plain one with a mark on it, as they are written without. */
const SPELT = { ø: 'o', æ: 'ae', œ: 'oe', ß: 'ss', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i', ħ: 'h', ŧ: 't', ŋ: 'n' };
/** A word in capitals, without the marks on its letters. */
const spelt = (word) =>
  word
    .toLowerCase()
    .replace(/[øæœßłđðþıħŧŋ]/g, (letter) => SPELT[letter])
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toUpperCase();
/** A word as it is sewn: A to Z only. */
export const plain = (word) => spelt(word).replace(/[^A-Z]/g, '');

/** The letters a loop needs for all of these words, each as often as the word that needs it most. */
const loopFor = (words) =>
  [...new Set(words.join(''))].map((letter) => letter.repeat(Math.max(...words.map((w) => w.split(letter).length - 1)))).join('');
const meet = (a, b) => [...a].some((letter) => b.includes(letter));

/** Whether every word is joined to every other by words that share letters: else they cannot all cross on one cloth. */
function joined(words) {
  const reached = new Set(words.slice(0, 1));
  for (const word of reached) for (const other of words) if (meet(word, other)) reached.add(other);
  return reached.size === words.length;
}

/** Sets of the words that one loop holds and that are joined, those with the most words first and then those given first. */
function together(words) {
  const sets = [];
  const add = (from, some) => {
    if (some.length && joined(some)) sets.push(some);
    for (let i = from; i < words.length; i++) if (loopFor([...some, words[i]]).length <= LOOP_MOST) add(i + 1, [...some, words[i]]);
  };
  add(0, []);
  return sets.sort((a, b) => b.length - a.length);
}

/**
 * A level from words an agent or a person chose, such as the names of a family: as many of them as one loop holds. Those left
 * out come each with why, or with null when there is no one reason.
 * @returns {{ level: ReturnType<typeof makeLevel> | null, left: { word: string, why: 'short' | 'long' | 'letters' | 'apart' | 'room' | null }[] }}
 */
export function makePattern(list) {
  /** Each word as it is sewn, and as it was given. @type {Map<string, string>} */
  const given = new Map();
  const left = [];
  for (const word of list) {
    const sewn = plain(word);
    // A letter that is none of A to Z, whatever mark it has, cannot be sewn, and the word without it is another word.
    const foreign = [...spelt(word)].some((c) => /\p{L}/u.test(c) && !/[A-Z]/.test(c));
    const why = foreign ? 'letters' : sewn.length < SHORTEST ? 'short' : sewn.length > LOOP_MOST ? 'long' : null;
    if (why) left.push({ word, why });
    else if (!given.has(sewn)) given.set(sewn, word);
  }
  const all = [...given.keys()].slice(0, MOST_WORDS);
  const seed = [...all.join()].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) >>> 0, 7);
  // The largest set nearly always crosses. Some do only when a word does not take the place that looks best.
  for (const words of together(all)) {
    const laid = lay(words, seed, 9, 9, 80) ?? lay(words, seed, 12, 12, 80) ?? lay(words, seed, 12, 12, 240, 20);
    if (!laid) continue;
    for (const [sewn, word] of given) {
      if (words.includes(sewn)) continue;
      const why = !words.some((w) => meet(w, sewn)) ? 'apart' : loopFor([...words, sewn]).length > LOOP_MOST ? 'room' : null;
      left.push({ word, why });
    }
    return { level: { letters: threaded(loopFor(words), words, chance(seed)), ...laid }, left };
  }
  return { level: null, left };
}

/** Says a word left out and why: only what is true of the word itself, or beside the words that are on the cloth. */
export function tellLeft({ word, why }) {
  const reasons = {
    short: 'has fewer than three letters',
    long: `has more letters than the ${LOOP_MOST} a loop holds`,
    letters: 'has letters that are not in A to Z',
    apart: 'shares no letter with the words on the cloth',
    room: `and the words on the cloth need more than the ${LOOP_MOST} letters a loop holds`,
  };
  return why ? `${word} ${reasons[why]}` : word;
}
