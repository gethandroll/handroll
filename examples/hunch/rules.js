// The rules of Hunch, with no page, clock or chance in them: how a guess is marked, what the marks tell, what the strict
// rules refuse, which day is which, how two phones' games of one day become one, and what the numbers count.

/** Guesses in a day's game. */
export const TRIES = 7;

// ---- marking ----
// A mark for each letter of a guess: = it is in its place, < or > it is in the word but further that way, - it is not in
// the word, or not once more than is marked already.

/**
 * Marks a guess. Letters in their place come first. Each other letter is then paired with the nearest of its kind that is
 * still free in the word, nearest pairs first, so an arrow always points at a letter that no other mark speaks for.
 */
export function mark(guess, word) {
  const marks = [...guess].map((c, i) => (c === word[i] ? '=' : '-'));
  const pairs = [];
  for (let i = 0; i < guess.length; i++)
    if (marks[i] === '-') for (let j = 0; j < word.length; j++) if (marks[j] !== '=' && word[j] === guess[i]) pairs.push([Math.abs(i - j), i, j]);
  pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  const taken = new Set();
  for (const [, i, j] of pairs) {
    if (marks[i] !== '-' || taken.has(j)) continue;
    marks[i] = j < i ? '<' : '>';
    taken.add(j);
  }
  return marks.join('');
}

/**
 * What the guesses so far tell: `places`, the letter of each place that is known, and `keys`, for each letter tried, `=`
 * where one is in its place, `<`, `>` or `<>` for the ways its arrows pointed, `-` when it is not in the word.
 */
export function known(guesses, word) {
  const places = Array(word.length).fill('');
  const keys = {};
  for (const guess of guesses)
    [...mark(guess, word)].forEach((m, i) => {
      const c = guess[i];
      const had = keys[c] ?? '';
      if (m === '=') {
        places[i] = c;
        keys[c] = '=';
      } else if (m === '-') keys[c] = had || '-';
      else if (had !== '=') keys[c] = ['<', '>'].filter((way) => way === m || had.includes(way)).join('');
    });
  return { places, keys };
}

/**
 * The letter each place of the line stands for: the one typed there, else the one its ring told of. A space is a place
 * emptied on purpose, to guess against what is known.
 */
export const lineOf = (slots, places) => slots.map((c, i) => (c || places[i]).trim());

const nth = (n) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;
const count = (text, c) => text.split(c).length - 1;

/** Why the strict rules refuse a guess, in words, or null. The hidden word itself is never refused. */
export function strictly(guess, guesses, word) {
  for (const before of guesses) {
    const marks = mark(before, word);
    for (let i = 0; i < before.length; i++) if (marks[i] === '=' && guess[i] !== before[i]) return `${before[i]} is ringed: keep it ${nth(i + 1)}.`;
    for (let i = 0; i < before.length; i++) {
      const c = before[i];
      if (marks[i] === '=') continue;
      if (guess[i] === c) return marks[i] === '-' ? `${c} is struck out as the ${nth(i + 1)} letter.` : `${c} has an arrow: move it from ${nth(i + 1)}.`;
      if (marks[i] === '<' && !guess.slice(0, i).includes(c)) return `${c} belongs further left than ${nth(i + 1)}.`;
      if (marks[i] === '>' && !guess.slice(i + 1).includes(c)) return `${c} belongs further right than ${nth(i + 1)}.`;
    }
    for (const c of new Set(before)) {
      const there = [...before].filter((x, i) => x === c && marks[i] !== '-').length;
      if (count(guess, c) < there) return `${c} is in the word ${there} times.`;
      if (count(before, c) > there && count(guess, c) > there) return there ? `There is no other ${c} in the word.` : `${c} is struck out.`;
    }
  }
  return null;
}

const SAY = { '=': 'in place', '<': 'further left', '>': 'further right', '-': 'not in the word' };
/** A marked guess as a screen reader says it: "S not in the word, T further left". */
export const spoken = (guess, word) => {
  const marks = mark(guess, word);
  return [...guess].map((c, i) => `${c} ${marks[i] === '-' && [...guess].some((x, j) => x === c && marks[j] !== '-') ? 'no other' : SAY[marks[i]]}`).join(', ');
};

// ---- days ----
// A day is its date on the phone, as 2026-12-27. Days are counted in UTC, where every one has 24 hours.

const DAY = 86_400_000;
export const isDay = (text) => typeof text === 'string' && /^\d{4}-\d\d-\d\d$/.test(text) && !Number.isNaN(Date.parse(text)) && new Date(text).toISOString().slice(0, 10) === text;
/** The date on this device's own calendar. */
export const dayOf = (date) => `${String(date.getFullYear()).padStart(4, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
export const numberOf = (day) => Date.parse(day) / DAY;
export const addDays = (day, n) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);

/** The first day with a word. Days before the app was added can be played as past days, back to this one. */
export const FIRST = '2026-11-01';
/** Which of `length` words a day has. After the last the list starts again from its first. */
export const turnOf = (day, length) => (((numberOf(day) - numberOf(FIRST)) % length) + length) % length;

// ---- the owner's own words ----

/** Letters an own word may have: fewer is no puzzle, more do not fit across a phone. */
export const SHORTEST = 3;
export const LONGEST = 10;
const SPELLED = { ß: 'SS', ẞ: 'SS', æ: 'AE', Æ: 'AE', œ: 'OE', Œ: 'OE', ø: 'O', Ø: 'O', đ: 'D', Đ: 'D', ł: 'L', Ł: 'L', ı: 'I' };

/**
 * An own word as it is played: capitals without accents, spaces, hyphens or other signs. Where two are written, as in
 * "grey / gray", the first is the word. Gives `{ word, parts, more }`, `parts` the letters in each piece of "ice cream"
 * and `more` whether another word was written, or `{ why }` when it cannot be played.
 */
export function ownWord(text) {
  const [first, ...others] = (typeof text === 'string' ? text : '').split(/[/,;|\n]|\s+or\s+/i).filter((piece) => /[\p{L}\p{N}]/u.test(piece));
  if (!first) return { why: 'it has no letters' };
  const plain = plainly(first);
  if (/\p{N}/u.test(plain)) return { why: 'it has a number in it' };
  if (/[^\P{L}A-Z]/u.test(plain)) return { why: 'it has letters other than A to Z' };
  const parts = plain.match(/[A-Z]+/g).map((piece) => piece.length);
  const word = plain.replace(/[^A-Z]/g, '');
  if (word.length < SHORTEST) return { why: `it is shorter than ${SHORTEST} letters` };
  if (word.length > LONGEST) return { why: `it has ${word.length} letters, and ${LONGEST} is the most that fit` };
  return { word, parts, more: others.length > 0 };
}

const plainly = (text) => text.replace(/[ßẞæÆœŒøØđĐłŁı]/g, (c) => SPELLED[c]).normalize('NFKD').replace(/[\p{M}'’]/gu, '').toUpperCase();

/** Whether a clue holds the word itself. A word of up to four letters must stand alone: CAT is not told by "Catherine". */
function tells(clue, word) {
  const text = plainly(clue);
  if (word.length > 4) return text.replace(/[^A-Z]/g, '').includes(word);
  const pieces = text.split(/[^A-Z]+/);
  return pieces.some((piece, i) => piece === word || piece === `${word}S` || piece + (pieces[i + 1] ?? '') === word);
}

/**
 * The own words by day, from their records. Of two for one day the one written last counts, as somebody putting a word
 * right by writing another means it. Gives `{ byDay, notes }`: `notes` says of each record not played why.
 */
export function ownWords(records) {
  const byDay = new Map();
  const notes = []; // `clue` when only the clue is held back
  const written = records.filter((r) => r?.data && typeof r.data === 'object').sort((a, b) => a.created - b.created || (a.id < b.id ? -1 : 1));
  for (const { id, data } of written) {
    const note = (why) => notes.push({ id, date: String(data.date ?? '').slice(0, 40), text: String(data.word ?? '').slice(0, 80), why });
    if (!isDay(data.date)) {
      note('its date is not a day');
      continue;
    }
    const own = ownWord(data.word);
    if (own.why) {
      note(own.why);
      continue;
    }
    const before = byDay.get(data.date);
    if (before) notes.push({ id: before.id, date: data.date, text: before.text, why: 'another was written later for the same day' });
    byDay.set(data.date, { ...own, id, text: String(data.word).slice(0, 80), clue: typeof data.clue === 'string' ? data.clue.trim().slice(0, 200) : '' });
  }
  for (const [date, own] of byDay) {
    if (!tells(own.clue, own.word)) continue;
    own.clue = '';
    own.held = true;
    notes.push({ id: own.id, date, text: own.text, clue: true, why: 'the word is in it' });
  }
  return { byDay, notes };
}

// ---- a day's game ----
// { day, word, guesses, late, strict }: `late` when it was begun after its day, so that it is counted apart.

export const solved = (game) => game.guesses.at(-1) === game.word;
export const over = (game) => solved(game) || game.guesses.length >= TRIES;

/** A game as a record holds it, or null for one that cannot be read: a game an agent wrote is anything. */
export function read(data) {
  const letters = (text) => typeof text === 'string' && /^[A-Z]{3,10}$/.test(text);
  if (!data || !isDay(data.day) || !letters(data.word) || !Array.isArray(data.guesses)) return null;
  const guesses = [];
  for (const guess of data.guesses) {
    if (!letters(guess) || guess.length !== data.word.length || guesses.includes(guess)) continue;
    guesses.push(guess);
    if (guess === data.word || guesses.length === TRIES) break;
  }
  if (!guesses.length) return null;
  return { day: data.day, word: data.word, guesses, late: data.late === true, strict: data.strict === true };
}

export const written = (game) => ({ day: game.day, word: game.word, guesses: game.guesses, solved: solved(game), done: over(game), late: game.late, strict: game.strict });

/**
 * The one game of a day played on two phones: `saved` is what Handroll has, `mine` what this phone has. A finished game
 * that is saved stands. Otherwise the guesses are put together, those saved first, as every one was made and told
 * something; only when that would be more than a game holds does the finished one count alone, or the longer.
 */
export function joined(saved, mine) {
  if (!saved || !mine) return saved ?? mine;
  if (over(saved) || saved.word !== mine.word) return over(saved) || !over(mine) ? saved : mine;
  const guesses = [...saved.guesses, ...mine.guesses.filter((guess) => !saved.guesses.includes(guess))];
  const late = saved.late && mine.late;
  const strict = saved.strict && mine.strict && guesses.every((guess, i) => !strictly(guess, guesses.slice(0, i), saved.word));
  if (guesses.length < TRIES || (guesses.length === TRIES && guesses.at(-1) === saved.word)) return { ...saved, guesses, late, strict };
  if (over(mine)) return { ...mine, late };
  return { ...(mine.guesses.length > saved.guesses.length ? mine : saved), late };
}

// ---- the numbers ----

/**
 * What the games add up to. `games` holds one for each day. A run is of days in a row solved on their own day: a day still
 * open does not end it, and a past day played later neither makes nor mends one.
 */
export function numbers(games, today) {
  const done = games.filter(over);
  const daily = done.filter((game) => !game.late);
  const spread = Array(TRIES).fill(0);
  for (const game of daily) if (solved(game)) spread[game.guesses.length - 1]++;
  const days = daily.filter(solved).map((game) => numberOf(game.day)).sort((a, b) => a - b);
  let best = 0;
  let length = 0;
  days.forEach((n, i) => {
    length = n - 1 === days[i - 1] ? length + 1 : 1;
    best = Math.max(best, length);
  });
  // It is still going when today is solved, or can be: yesterday was, and today is not lost.
  const last = days.at(-1);
  const now = numberOf(today);
  const lost = daily.some((game) => game.day === today && !solved(game));
  const run = last >= now || (last === now - 1 && !lost) ? length : 0;
  const past = done.filter((game) => game.late);
  return { played: daily.length, solved: days.length, run, best, spread, pastPlayed: past.length, pastSolved: past.filter(solved).length };
}

/** The newest day played on its day: with the clock put back before it, no day may count towards the run again. */
export const newest = (games) => games.reduce((day, game) => (!game.late && game.day > day ? game.day : day), '');

// ---- telling others ----

/** The marks as signs that every phone draws as plain text, never as emoji. */
const SIGNS = { '=': '○', '<': '←', '>': '→', '-': '·' };

/**
 * The result to send: how it went, then a line for each guess in the marks of the game, and not one letter. `date` is the
 * day in words; `run` is told when it is two days or more.
 */
export function result(game, { date, run = 0, own = false }) {
  const how = solved(game) ? `Got it on guess ${game.guesses.length} of ${TRIES}` : `Missed it in ${TRIES} guesses`;
  return [
    `Hunch, ${date}`,
    `${how}${game.strict ? ', strict rules' : ''}`,
    ...(own ? [`A word of our own, ${game.word.length} letters`] : []),
    ...(run > 1 && !game.late ? [`${run} days in a row`] : []),
    ...game.guesses.map((guess) => [...mark(guess, game.word)].map((m) => SIGNS[m]).join(' ')),
  ].join('\n');
}
