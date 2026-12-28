// The rules of Sorted, with no page, clock or storage in them: what a good puzzle is, what a guess is worth, which puzzle
// belongs to a day, and what the numbers say.
import one from './puzzles-1.js';
import two from './puzzles-2.js';
import three from './puzzles-3.js';

export const MISTAKES = 4;
/** Longer than this a word does not fit a phone at the largest text, and a link is a paragraph. */
const WORD_MAX = 26;
const LINK_MAX = 90;
/** With more ways than this to sort the words, nobody could tell what a wrong guess is. */
const WAYS_MAX = 60;
/** The day that puzzle 1 is for. */
const FIRST = '2027-01-01';

/** A word as it is compared: capitals, accents, spaces and the shape of an apostrophe make no other word. */
export const fold = (word) =>
  String(word ?? '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[‘’ʼ`´]/g, "'")
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

// ---- puzzles ----

export const PUZZLES = [...one, ...two, ...three].map(({ groups, traps }, i) => ({
  key: `n${i + 1}`,
  number: i + 1,
  name: `No. ${i + 1}`,
  groups: groups.map(([link, words, how = '']) => ({ link, words: words.split(' '), how })),
  fits: {},
  traps: traps.map(([word, , note]) => ({ word, note })),
}));

const text = (value) => (typeof value === 'string' || typeof value === 'number' ? String(value).replace(/\s+/g, ' ').trim() : '');
const list = (value) => (Array.isArray(value) ? value : []);
/** How many days ahead a puzzle counts as one that is still to come. */
const SOON = 7;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * A puzzle an agent wrote, from its record: `puzzle` to play, or `problems`, sentences that say what is wrong with it.
 * They name a group by its place and never a word or a link, since the reader may still play it once it is put right.
 */
export function readPuzzle(record) {
  const data = record.data && typeof record.data === 'object' ? record.data : {};
  const problems = [];
  const groups = list(data.groups).map((group) => ({ link: text(group?.link), words: list(group?.words).map(text), how: text(group?.how).replace(/[.\s]+$/, '') }));
  const name = text(data.title) || 'A puzzle with no title';
  if (groups.length !== 4) problems.push(`It has ${plural(groups.length, 'group')}, and needs four.`);
  const seen = new Map(); // each word by the group it was first seen in
  const doubles = new Set();
  groups.forEach(({ link, words }, i) => {
    const which = `Group ${i + 1}`;
    if (!link) problems.push(`${which} does not say what its words share.`);
    else if (link.length > LINK_MAX) problems.push(`What ${which.toLowerCase()} says its words share is ${link.length} letters long, and ${LINK_MAX} is the most.`);
    if (words.length !== 4) problems.push(`${which} has ${plural(words.length, 'word')}, and needs four.`);
    const blank = words.filter((word) => !fold(word)).length;
    if (blank) problems.push(`${which} has ${plural(blank, 'blank word')}.`);
    const long = words.filter((word) => [...word].length > WORD_MAX).length;
    if (long) problems.push(`${which} has ${plural(long, 'word')} longer than ${WORD_MAX} letters.`);
    for (const word of words.map(fold)) {
      if (!word) continue;
      if (!seen.has(word)) seen.set(word, i);
      else if (seen.get(word) === i) doubles.add(`${which} has the same word twice.`);
      else doubles.add(`Groups ${seen.get(word) + 1} and ${i + 1} have a word in common, and each word can only go in one.`);
    }
  });
  problems.push(...doubles);
  // A day nobody can read may stand for a birthday, so the puzzle is not shown before somebody has said which.
  const day = text(data.day);
  if (day && !isDay(day)) problems.push('The day it opens on is not a date like 2027-03-14.');
  const links = groups.map(({ link }) => fold(link));
  if (links.some((link, i) => link && links.indexOf(link) !== i)) problems.push('Two groups share the same thing, so nobody could tell them apart.');

  // A word that also fits another group, by the groups it may be sorted into.
  const fits = {};
  for (const also of list(data.also_fits)) {
    const [word, group] = [fold(also?.word), Number(also?.group) - 1];
    if (!seen.has(word) || !groups[group]) problems.push('It says that a word would also fit another group, but there is no such word or group in it.');
    else if (seen.get(word) !== group) fits[word] = [...new Set([...(fits[word] ?? []), group])];
  }
  const puzzle = {
    key: record.id,
    number: null,
    name,
    day: day || null,
    groups,
    fits,
    traps: list(data.traps)
      .map((trap) => ({ word: text(trap?.word), note: text(trap?.note) }))
      .filter(({ note }) => note),
  };
  if (!problems.length && waysOf(puzzle, []).length > WAYS_MAX) problems.push('Too many words fit more than one group, so there are too many right answers.');
  return problems.length ? { name, problems: [...new Set(problems)] } : { name, puzzle, problems };
}

export const wordsOf = (puzzle) => puzzle.groups.flatMap(({ words }) => words);

const ways = new WeakMap();
/** Every way to sort the whole puzzle, as a map from each word to its group; nearly always one. `found` narrows them. */
export function waysOf(puzzle, found) {
  if (!ways.has(puzzle)) {
    const words = wordsOf(puzzle);
    const may = words.map((word, i) => [Math.floor(i / 4), ...(puzzle.fits[fold(word)] ?? [])]);
    const out = [];
    const room = [4, 4, 4, 4];
    const way = [];
    const put = (i) => {
      if (out.length > WAYS_MAX) return;
      if (i === words.length) return void out.push(new Map(words.map((word, j) => [word, way[j]])));
      for (const group of may[i]) {
        if (!room[group]) continue;
        room[group]--;
        way[i] = group;
        put(i + 1);
        room[group]++;
      }
    };
    put(0);
    ways.set(puzzle, out);
  }
  return ways.get(puzzle).filter((way) => found.every(({ group, words }) => words.every((word) => way.get(word) === group)));
}

/**
 * What four words are worth after the groups already found: `right` with the group, `near` when three of them belong
 * together, else `wrong`. Where a puzzle can be sorted in two ways, either is right for as long as the rest can follow.
 */
export function judge(puzzle, found, words) {
  let near = false;
  for (const way of waysOf(puzzle, found)) {
    const counts = [0, 0, 0, 0];
    for (const word of words) counts[way.get(word)]++;
    if (counts.includes(4)) return { is: 'right', group: counts.indexOf(4) };
    near ||= counts.includes(3);
  }
  return { is: near ? 'near' : 'wrong' };
}

const asSet = (words) => words.map(fold).sort().join('|');

/** The game its guesses make: the groups found, in order, the wrong guesses, and whether it is over. */
export function replay(puzzle, guesses) {
  const all = new Map(wordsOf(puzzle).map((word) => [fold(word), word]));
  const game = { found: [], wrong: [], order: [], result: null };
  const tried = new Set();
  for (const guess of guesses) {
    if (game.result) break;
    const words = [...new Set(list(guess?.words).map((word) => all.get(fold(word))))];
    // A guess at words the puzzle no longer has, the same four once more, or a word already filed: not a guess.
    if (words.length !== 4 || words.includes(undefined) || tried.has(asSet(words))) continue;
    if (words.some((word) => game.found.some((group) => group.words.includes(word)))) continue;
    tried.add(asSet(words));
    const { is, group } = judge(puzzle, game.found, words);
    if (is === 'right') {
      game.found.push({ group, words });
      game.order.push({ group });
    } else {
      // The drawers its words came from, the one with most of them first.
      const way = waysOf(puzzle, game.found)[0];
      const count = (g) => words.filter((word) => way.get(word) === g).length;
      const from = words.map((word) => way.get(word)).sort((a, b) => count(b) - count(a) || a - b);
      const guess = { words, near: is === 'near', from, odd: words.find((word) => way.get(word) !== from[0]) };
      game.wrong.push(guess);
      game.order.push(guess);
    }
    if (game.found.length === 4) game.result = 'solved';
    else if (game.wrong.length === MISTAKES) game.result = 'lost';
  }
  return game;
}

/** The same four guessed before, or undefined. */
export const triedBefore = (game, words) => game.wrong.find((guess) => asSet(guess.words) === asSet(words));

const threeInARow = (puzzle, words) => {
  const home = (word) => puzzle.groups.findIndex((group) => group.words.includes(word));
  return words.some((word, i) => i > 1 && home(word) === home(words[i - 1]) && home(word) === home(words[i - 2]));
};
/**
 * The words in a new order, or in the one they have if `keep` is set and it will do: never three of a group side by side,
 * which would be an answer dealt with the question. Four words that are left are one group in any order.
 */
export function deal(puzzle, words, { keep = false, random = Math.random } = {}) {
  let out = [...words];
  if (keep && !threeInARow(puzzle, out)) return out;
  for (let tries = 0; tries < 200; tries++) {
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    if (words.length <= 4 || !threeInARow(puzzle, out)) break;
  }
  return out;
}

/** All four groups in their order, the ones not found sorted for the player. */
export function answer(puzzle, found) {
  const way = waysOf(puzzle, found)[0];
  return puzzle.groups.map((group, i) => ({ ...group, level: i + 1, words: wordsOf(puzzle).filter((word) => way.get(word) === i), found: found.some((f) => f.group === i) }));
}

// ---- one game, on more than one phone ----

const again = (a, b) => [...new Map([...list(b), ...list(a)].filter((one) => isDay(one?.day)).map((one) => [one.day, one])).values()].sort((x, y) => (x.day < y.day ? -1 : 1));

/**
 * What two copies of a game's data make together; `base` is what Handroll has. A finished game stands, and the first to
 * reach Handroll is the one that counts. Until then every guess made on either phone is in it, in the order they were made.
 */
export function merge(base, mine) {
  if (!base) return mine;
  if (!mine) return base;
  const more = again(base.again, mine.again);
  const done = base.result ? base : mine.result ? mine : null;
  const guesses = new Map();
  for (const guess of [...list(base.guesses), ...list(mine.guesses)]) {
    if (!Array.isArray(guess?.words)) continue;
    const key = asSet(guess.words);
    if (!guesses.has(key) || guesses.get(key).at > guess.at) guesses.set(key, guess);
  }
  const day = base.day ?? mine.day;
  return {
    ...(done ?? {
      ...mine,
      ...base,
      ...(day && { day }),
      guesses: [...guesses.values()].sort((a, b) => a.at - b.at || (asSet(a.words) < asSet(b.words) ? -1 : 1)),
    }),
    ...(more.length && { again: more }),
  };
}

// ---- days ----

/** Days since 1970 of a "2027-01-01"; days are counted without hours, so no clock change can lose one. */
export const dayNumber = (day) => Date.parse(`${day}T00:00:00Z`) / 864e5;
export const dayAfter = (day, n = 1) => new Date((dayNumber(day) + n) * 864e5).toISOString().slice(0, 10);
export const isDay = (day) => typeof day === 'string' && /^\d{4}-\d\d-\d\d$/.test(day) && Number.isFinite(dayNumber(day)) && dayAfter(day, 0) === day;
/** The date on the phone, in the time zone it is in now. */
export const dayOf = (date) => [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n, i) => String(n).padStart(i ? 2 : 4, '0')).join('-');

/** The puzzle of a day. After the last comes the first again, for ever. */
export function puzzleOf(day) {
  const n = PUZZLES.length;
  return PUZZLES[(((dayNumber(day) - dayNumber(FIRST)) % n) + n) % n];
}

/**
 * When a puzzle of the cabinet has its day, seen from today: `ahead` is the number of days until then if it comes within a
 * week, and 0 or less for the day it last had.
 */
export function dateOf(puzzle, today) {
  const n = PUZZLES.length;
  const ago = (((puzzleOf(today).number - puzzle.number) % n) + n) % n;
  const ahead = n - ago <= SOON ? n - ago : 0 - ago;
  return { ahead, day: dayAfter(today, ahead) };
}

/**
 * What to play next: today's, else one the agent wrote, else the last past day's that is not finished. Never one of the
 * days to come, which would be used up before its day. `done` says whether the puzzle of a key is finished.
 */
export function nextAfter(today, own, done) {
  const open = (puzzle) => !done(puzzle.key);
  const daily = puzzleOf(today);
  if (open(daily)) return daily;
  const mine = own.find((puzzle) => open(puzzle) && !(puzzle.day > today));
  if (mine) return mine;
  return PUZZLES.filter((puzzle) => dateOf(puzzle, today).ahead < 0 && open(puzzle)).sort((a, b) => dateOf(b, today).ahead - dateOf(a, today).ahead)[0] ?? null;
}

/**
 * The days whose own puzzle was finished, each true when it was solved. A game counts for the day it was opened on, also
 * when midnight passed in the middle, but not when it was left lying for longer.
 */
export function daysOf(games) {
  const days = new Map();
  const add = (day, result, ended) => {
    if (!isDay(day) || !result) return;
    if (isDay(ended) && Math.abs(dayNumber(ended) - dayNumber(day)) > 1) return;
    days.set(day, days.get(day) || result === 'solved');
  };
  for (const game of games) {
    add(game.day, game.result, game.ended);
    for (const more of list(game.again)) add(more?.day, more?.result, more?.day);
  }
  return days;
}

/**
 * The run of days solved. `now` is the run that still stands: it is not broken by today's puzzle, which can still be
 * played. A date later than today, left by a clock that was put back, does not break it either.
 */
export function runs(days, today) {
  const solved = [...days].filter(([, ok]) => ok).map(([day]) => day).sort();
  let [best, length, last] = [0, 0, null];
  for (const day of solved) {
    length = last && dayAfter(last) === day ? length + 1 : 1;
    last = day;
    best = Math.max(best, length);
  }
  const stands = last !== null && last >= dayAfter(today, -1) && days.get(today) !== false;
  return { now: stands ? length : 0, best, last, lastLength: length, today: days.has(today) };
}

export function counts(games) {
  const done = games.filter((game) => game.result === 'solved' || game.result === 'lost');
  const solved = done.filter((game) => game.result === 'solved');
  const mistakes = done.map((game) => Math.min(MISTAKES, Math.max(0, Math.trunc(Number(game.mistakes)) || 0)));
  return {
    finished: done.length,
    solved: solved.length,
    mistakes: mistakes.reduce((a, b) => a + b, 0),
    clean: solved.filter((game) => !game.mistakes).length,
  };
}

// ---- telling a friend ----

/**
 * How it went, a line for each try, and no word of it. A drawer that shut is `[•••]`, its holes saying which. One that
 * jammed never got its second bracket: it shows, by their holes, the drawers its four words belonged in.
 */
export function shareText(puzzle, game, { again = false } = {}) {
  const holes = (group) => '•'.repeat(group + 1);
  const lines = game.order.map(({ group, from, near }) => (from ? `[${from.map(holes).join(' ')}  ${near ? 'one away' : 'not close'}` : `[${holes(group)}]`));
  const wrong = game.wrong.length;
  return [`Sorted ${puzzle.name}${again ? ', played again' : ''}`, ...lines, `${game.found.length} of 4 drawers shut, ${wrong ? plural(wrong, 'mistake') : 'no mistakes'}`].join('\n');
}
