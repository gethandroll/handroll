import { handroll } from '/_handroll/client.js';
import { settle } from '/_handroll/lib/settle@1.0.1/index.js';
import { ANSWERS, isWord } from './answers.js';
import { BOLD, MEDIUM } from './font.js';
import { pen } from './pen.js';
import { FIRST, TRIES, addDays, dayOf, isDay, known, lineOf, mark, newest, numberOf, numbers, over, ownWords, result, solved, spoken, strictly, turnOf } from './rules.js';
import { createStore } from './store.js';

const $ = (selector) => document.querySelector(selector);
const memory = {
  get(key) {
    try {
      return JSON.parse(localStorage.getItem(key) ?? 'null');
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {} // a browser that keeps nothing: the page says so
  },
};
const storage = (() => {
  try {
    localStorage.setItem('hunch.try', '1');
    localStorage.removeItem('hunch.try');
    return localStorage;
  } catch {
    return null;
  }
})();

const today = () => dayOf(new Date());
/** A day in words. Read at noon, so that no time zone moves it. */
const said = (day, options) => new Intl.DateTimeFormat(undefined, options).format(new Date(`${day}T12:00`));
const LONG = { weekday: 'long', day: 'numeric', month: 'long' };
const FULL = { day: 'numeric', month: 'long', year: 'numeric' };
const plural = (n, one, many) => `${n.toLocaleString()} ${new Intl.PluralRules().select(n) === 'one' ? one : many}`;
/** An element with its properties and what is in it. Words are put in as text, never as HTML. */
function el(tag, props = {}, ...inside) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === false) continue;
    if (key in node && key !== 'list') node[key] = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...inside.filter((x) => x !== null && x !== undefined));
  return node;
}

// ---- the records ----

/** Saves a record under an id made here: the data client picks a new one at each call, and a day must have only one. */
async function create(id, data) {
  let res;
  try {
    res = await fetch('/api/records', { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify({ kind: 'game', data, id }) });
  } catch {
    throw Object.assign(new Error('There is no connection.'), { status: 0, code: 'offline' });
  }
  const answer = await res.json().catch(() => null);
  if (res.status === 202) return { record: { id, version: 1 }, queued: true };
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), answer?.error, { status: res.status });
  return answer;
}

let refusal = '';
const store = createStore(handroll, {
  create,
  async live() {
    let res;
    try {
      res = await fetch('/api/me', { cache: 'no-store' });
      await res.arrayBuffer();
    } catch {
      return false;
    }
    if (res.status === 401) throw Object.assign(new Error('Signed out'), { status: 401 });
    return res.ok;
  },
  personNow: async () => (await (await fetch('/api/me')).json()).me.id,
  changed: () => refresh(),
  trouble(error) {
    refusal = error?.message ?? '';
  },
  host: location.host,
  storage,
  locks: navigator.locks ?? null,
});

// The owner's own words, from the last reading until they are read again: a word must not change under the first letter.
let own = ownWords(memory.get('hunch.words') ?? []);
async function readWords() {
  try {
    const records = (await store.all('word')).map(({ id, created, data }) => ({ id, created, data }));
    memory.set('hunch.words', records);
    own = ownWords(records);
  } catch {} // not reachable: those read last time stay
}
const wordOf = (day) => own.byDay.get(day)?.word ?? ANSWERS[turnOf(day, ANSWERS.length)];

// ---- the table: the day that is open ----

/** `{ day, word, late, slots, at }`: `slots` are the letters typed and not yet a guess (`lineOf` in rules.js), `at` the one the next goes to. */
let table = null;
let strict = memory.get('hunch.strict') === true;
let shown = '[]'; // the guesses of the open day that are on the page
let inOrder = []; // the letters typed since the line was begun, with nothing picked or rubbed out between
let picked = false; // the place the next letter goes to was picked, by a tap or an arrow key
let ended = false; // its end is on the page
let nowDay = today();
let reading = true; // Handroll has not been asked yet since the app was opened

const game = () => store.game(table.day);
const guessesOf = (one) => JSON.stringify(one?.guesses ?? []);
const typed = () => table.slots.some((c) => c.trim());
const line = () => lineOf(table.slots, facts().places);
/** The first place with no letter after `from`, or before it; past the end when the line is full. */
function gap(from = -1) {
  const letters = line();
  const next = letters.findIndex((c, i) => i > from && !c);
  const any = next >= 0 ? next : letters.findIndex((c) => !c);
  return any >= 0 ? any : letters.length;
}
/** A day counts for the run when it is begun on its date, and no later day has been played before it by a clock put on. */
const isLate = (day) => day !== today() || day < newest(store.games());
const keepTable = () => memory.set('hunch.table', { ...table, on: nowDay });

function open(day, kept) {
  const had = store.game(day);
  const word = had?.word ?? kept?.word ?? wordOf(day);
  const slots = kept?.slots?.length === word.length ? kept.slots.map((c) => (/^[A-Z ]$/.test(c) ? c : '')) : Array(word.length).fill('');
  table = { day, word, late: had?.late ?? kept?.late ?? isLate(day), slots, at: 0 };
  table.at = Number.isInteger(kept?.at) && kept.at >= 0 && kept.at <= word.length ? kept.at : gap();
  shown = guessesOf(had);
  inOrder = [];
  ended = false;
  keepTable();
  say('');
  draw();
}

/** Whether this is the page loaded again, and not the app opened anew: the browser forgets this when the app is closed. */
const again = (() => {
  try {
    const was = sessionStorage.getItem('hunch.open');
    sessionStorage.setItem('hunch.open', '1');
    return was === '1';
  } catch {
    return false;
  }
})();

/** The app opens on today, with the letters left on it. A page only loaded again shows the day it had, as over midnight. */
function start() {
  const kept = memory.get('hunch.table');
  const day = today();
  nowDay = day;
  if (kept?.day && Array.isArray(kept.slots)) {
    const had = store.game(kept.day);
    const begun = (had && !over(had)) || (!had && kept.slots.some(Boolean));
    const beside = Math.abs(numberOf(kept.on) - numberOf(day)) === 1 && kept.day === kept.on;
    if (kept.day === day || (again && (kept.on === day || (begun && beside)))) return open(kept.day, begun ? kept : null);
  }
  open(day);
}

// ---- saying ----

let told = 0;
/** Says something under the page and, in more words where they help, to a screen reader, again even when they are the same. */
function say(text, aloud = text) {
  const line = $('#spoken');
  clearTimeout(told);
  $('#say').textContent = text;
  line.textContent = '';
  if (aloud) told = setTimeout(() => (line.textContent = aloud), 60);
}

// ---- drawing ----

function cells(guess, word, fresh) {
  const marks = mark(guess, word);
  const row = el('span', { className: `letters${fresh ? ' draw' : ''}`, ariaHidden: 'true' });
  [...guess].forEach((c, i) => {
    const cell = el('span', { className: 'cell' }, el('b', {}, c));
    cell.dataset.mark = marks[i];
    cell.style.setProperty('--i', i);
    cell.append(pen(marks[i], i + c.charCodeAt(0)));
    row.append(cell);
  });
  return row;
}

/** The line being written: a button for each letter, so that a wrong one is put right by a tap. */
function writing(places) {
  const row = el('span', { className: 'letters' });
  lineOf(table.slots, places).forEach((c, i) => {
    const pale = c && !table.slots[i];
    const cell = el('button', { type: 'button', className: `cell${c ? ' full' : ''}`, ariaLabel: `Letter ${i + 1}, ${c || 'empty'}${pale ? ', filled in from its ring' : ''}` }, el(pale ? 'i' : 'b', {}, c));
    if (i === table.at) cell.setAttribute('aria-current', 'true');
    cell.addEventListener('click', () => {
      table.at = i;
      picked = true;
      inOrder = [];
      keepTable();
      drawLine();
      $('#rows .now').querySelectorAll('button')[i].focus();
    });
    row.append(cell);
  });
  return row;
}

const facts = () => known(game()?.guesses ?? [], table.word);

function drawLine() {
  const now = $('#rows .now');
  if (now) now.querySelector('.letters').replaceWith(writing(facts().places));
  $('#guess').classList.toggle('ready', line().every(Boolean));
  $('#empty').hidden = !!game() || typed();
  // With large text the page is longer than the screen: the line being written stays in sight above the keys.
  if (game() || typed()) $('#rows .now')?.scrollIntoView({ block: 'nearest' });
}

function drawRows(freshFrom = Infinity) {
  const guesses = game()?.guesses ?? [];
  const done = game() && over(game());
  const { places } = facts();
  const rows = $('#rows');
  rows.style.setProperty('--n', table.word.length);
  rows.replaceChildren(
    ...Array.from({ length: TRIES }, (_, i) => {
      const li = el('li', {}, el('span', { className: 'no', ariaHidden: 'true' }, String(i + 1)));
      const guess = guesses[i];
      if (guess) {
        li.append(cells(guess, table.word, i >= freshFrom), el('span', { className: 'unseen' }, `Guess ${i + 1}, ${guess}: ${spoken(guess, table.word)}`));
        if (guess === table.word && i >= freshFrom) li.classList.add('solved');
      } else if (i === guesses.length && !done) {
        li.className = 'now';
        li.append(writing(places));
      } else li.setAttribute('aria-hidden', 'true');
      return li;
    }),
  );
}

const KEYS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
const KEY_SAYS = { '=': 'in place', '<': 'in the word, further left', '>': 'in the word, further right', '<>': 'in the word, elsewhere', '-': 'not in the word' };
function drawKeys() {
  const { keys } = facts();
  for (const button of $('#keys').querySelectorAll('[data-key]')) {
    const c = button.dataset.key;
    const m = keys[c];
    button.querySelector('svg')?.remove();
    if (m) {
      button.dataset.mark = m;
      button.append(pen(m, c.charCodeAt(0)));
    } else delete button.dataset.mark;
    button.ariaLabel = m ? `${c}, ${KEY_SAYS[m]}` : c;
  }
}
for (const line of KEYS) {
  const row = el('div', { className: 'keys' });
  for (const c of line) {
    const key = el('button', { type: 'button' }, el('b', {}, c));
    key.dataset.key = c;
    key.addEventListener('click', () => write(c));
    row.append(key);
  }
  if (line === KEYS[2]) {
    const back = el('button', { type: 'button', className: 'wide', ariaLabel: 'Rub out' });
    back.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5.5h11.5v13H9L3 12zM12 9.5l5 5M17 9.5l-5 5"/></svg>';
    back.addEventListener('click', rub);
    row.append(back);
  }
  $('#keys').append(row);
}

/** A long clue is folded to two lines, so that the keys stay where they are. */
function fold(folded) {
  const text = $('#clue-text');
  text.classList.toggle('folded', folded);
  $('#clue-more').hidden = folded && text.scrollHeight <= text.clientHeight + 2;
  $('#clue-more').textContent = folded ? 'More' : 'Less';
  $('#clue-more').ariaLabel = folded ? 'More of the clue' : 'Less of the clue';
  $('#clue-more').setAttribute('aria-expanded', String(!folded));
}
$('#clue-more').addEventListener('click', () => fold(!$('#clue-text').classList.contains('folded')));

function drawIntro() {
  const mine = own.byDay.get(table.day);
  const ours = mine?.word === table.word ? mine : null;
  const n = table.word.length;
  $('#clue').hidden = !ours;
  if (ours) {
    const pieces = ours.parts.length > 1 ? `, written in ${ours.parts.length} pieces of ${new Intl.ListFormat().format(ours.parts.map(String))}` : '';
    const clue = ours.held ? ' Its clue had the word in it, so it is held back.' : ours.clue && ` ${ours.clue}`;
    $('#clue-text').replaceChildren(el('b', {}, 'A word of your own'), `: ${n} letters${pieces}.${clue}`);
    fold(true);
  }
  $('#ask').textContent = `Guess the hidden word: ${n} letters, ${TRIES} guesses.${n === 6 ? '' : ' Any letters count as a guess today.'}`;
  $('#date').textContent = said(table.day, LONG) + (table.day === nowDay ? '' : table.day === addDays(nowDay, -1) ? ', yesterday' : ', a past day');
}

function drawNotes() {
  const now = game();
  $('#signed-out').hidden = !store.signedOut();
  $('#unkept').hidden = store.keeps();
  $('#refused').hidden = !refusal;
  if (refusal) $('#refused').textContent = `A game was not saved: ${refusal} It is still on this phone.`;
  const todays = store.game(nowDay);
  $('#waiting').hidden = table.day === nowDay || (!!now && over(now)) || (!!todays && over(todays));
  const before = store.game(addDays(nowDay, -1));
  $('#unfinished').hidden = table.day !== nowDay || !before || over(before) || before.late;
  const last = newest(store.games());
  const back = table.day === nowDay && nowDay < last;
  $('#apart').hidden = !back;
  if (back) $('#apart span').textContent = `You have already played ${said(last, FULL)}, which is later than this phone’s date. So this day is counted apart from your run.`;
  $('#apart-fix').hidden = !back || numberOf(last) - numberOf(nowDay) < 2;
}

function drawEnd() {
  const now = game();
  const done = !!now && over(now);
  $('#typing').hidden = done;
  $('#end').hidden = !done;
  if (!done) return;
  const won = solved(now);
  const n = now.guesses.length;
  $('#end-title').textContent = won ? (n === 1 ? 'Got it at once' : `Got it on guess ${n}`) : 'Missed it';
  $('#end-word').replaceChildren('The word: ', el('b', {}, now.word));
  const { run } = numbers(store.games(), nowDay);
  $('#end-run').textContent = now.late ? 'Counted with your past days.' : won && run > 1 ? `${run.toLocaleString()} days in a row.` : '';
  drawNext();
}

/** What comes after an ended game: the time until the next word, or a button to a day not played. */
function drawNext() {
  const open = !store.game(nowDay) || !over(store.game(nowDay));
  $('#end-next').textContent = open && table.day !== nowDay ? 'Today’s word' : 'Numbers';
  const midnight = new Date();
  midnight.setHours(24, 0, 0, 0);
  const minutes = Math.max(1, Math.ceil((midnight - Date.now()) / 60_000));
  const [h, m] = [Math.floor(minutes / 60), minutes % 60];
  const left = [h && plural(h, 'hour', 'hours'), m && plural(m, 'minute', 'minutes')].filter(Boolean).join(' ');
  $('#next').textContent = open && table.day !== nowDay ? 'Today’s word is still to be found.' : `The next word comes at midnight, in ${left}.`;
}

function draw(freshFrom) {
  drawRows(freshFrom);
  drawLine();
  drawKeys();
  drawIntro();
  drawNotes();
  const done = !!game() && over(game());
  if (done && !ended) {
    $('#shared').textContent = '';
    $('#share-text').hidden = true;
  }
  drawEnd();
  ended = done;
}

/** Something was read or saved: the open day is drawn again only when it is not as it was. */
function refresh() {
  if (!table) return;
  // A sheet that was opened before everything was read shows it once it is.
  if ($('#numbers').open) showNumbers();
  if ($('#days').open) drawMonth();
  const now = game();
  const fresh = now && now.word !== table.word;
  if (!now && !typed() && shown === '[]' && wordOf(table.day) !== table.word) return open(table.day);
  // Compared by the words, not by how many: a guess made here may have given way to another phone's.
  if (guessesOf(now) === shown && !fresh) {
    drawNotes();
    return;
  }
  const before = ended;
  const touched = shown !== '[]' || typed();
  const more = guessesOf(now).length > shown.length;
  if (fresh) {
    table.word = now.word;
    table.slots = Array(now.word.length).fill('');
  }
  shown = guessesOf(now);
  if (now) table.late = now.late;
  if (!typed()) table.at = gap();
  draw();
  keepTable();
  if (now && over(now) && !before) settle($('#end'));
  // A phone that had shown nothing of this day yet has nothing to explain.
  if (!touched) return;
  if (now && over(now) && !before) say('This day was finished somewhere else. That game counts.');
  else say(more ? 'Guesses you made somewhere else are in.' : 'This day changed in Handroll.');
}

// ---- playing ----

function write(c) {
  if (game() && over(game())) return;
  inOrder.push(c);
  picked = false;
  if (table.at >= table.slots.length) {
    // Somebody who writes a whole word, not only the letters that are not filled in, runs out of places before its end. As
    // many letters in a row as the line has are such a word, and with the last of them the line is put right.
    if (inOrder.length === table.slots.length) {
      table.slots = inOrder;
      inOrder = [];
      keepTable();
      say('', table.slots.join(' '));
      return drawLine();
    }
    return say(`${table.slots.length} letters are in. Guess, or tap one to change it.`);
  }
  table.slots[table.at] = c;
  table.at = gap(table.at);
  keepTable();
  drawLine();
}

/** Rubs out the letter that is picked, a pale one too, or else the last one typed before it. */
function rub() {
  if (game() && over(game())) return;
  inOrder = [];
  const { slots, at } = table;
  if (slots[at]?.trim()) slots[at] = '';
  else if (picked && slots[at] === '' && line()[at]) slots[at] = ' ';
  else {
    const last = slots.findLastIndex((slot, i) => i < at && slot.trim());
    if (last < 0) return;
    slots[last] = '';
    table.at = last;
  }
  picked = false;
  keepTable();
  drawLine();
}

/** Refused gently: the letters stay, and no guess is used. */
function refuse(why) {
  const row = $('#rows .now');
  row.classList.remove('no-word');
  void row.offsetWidth;
  row.classList.add('no-word');
  say(why);
}

const isOwn = (guess) => guess === table.word || [...own.byDay.values()].some(({ word }) => word === guess);

function submit() {
  const now = game();
  if (now && over(now)) return;
  const letters = line();
  const missing = letters.filter((c) => !c).length;
  if (missing) return say(missing === table.slots.length ? `Write ${table.slots.length} letters first.` : `${plural(missing, 'letter', 'letters')} to go.`);
  const guess = letters.join('');
  const guesses = now?.guesses ?? [];
  if (guesses.includes(guess)) return refuse(`You have tried ${guess} already. No guess used.`);
  if (guess.length === 6 && !isWord(guess) && !isOwn(guess)) return refuse(`${guess} is not in the word list. No guess used.`);
  const rules = strict && strictly(guess, guesses, table.word);
  if (rules) return refuse(`${rules} No guess used.`);
  const next = { day: table.day, word: table.word, guesses: [...guesses, guess], late: table.late, strict: strict && (now?.strict ?? true) };
  table.slots = Array(table.word.length).fill('');
  const saved = store.keep(next);
  shown = guessesOf(saved);
  inOrder = [];
  table.at = gap();
  keepTable();
  draw(guesses.length);
  if (!over(saved)) {
    const left = `${plural(TRIES - saved.guesses.length, 'guess', 'guesses')} left.`;
    say(left, `${spoken(guess, table.word)}. ${left}`);
    return;
  }
  settle($('#end'));
  say(solved(saved) ? `${guess} it is!` : `The word was ${saved.word}.`);
}
$('#guess').addEventListener('click', submit);

addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || (game() && over(game()))) return;
  // A letter key counts wherever the focus is. Enter on a button presses that button, unless it is a letter of the line.
  const line = e.target.closest?.('#rows button');
  if (/^[a-z]$/i.test(e.key)) write(e.key.toUpperCase());
  else if (e.key === 'Backspace') rub();
  else if (e.key === 'Enter' && !e.repeat && (line || !e.target.closest?.('button, a'))) submit();
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    inOrder = [];
    picked = true;
    table.at = Math.max(0, Math.min(table.slots.length - 1, table.at + (e.key === 'ArrowLeft' ? -1 : 1)));
    keepTable();
    drawLine();
    say('', `Letter ${table.at + 1}, ${line()[table.at] || 'empty'}`);
  } else return;
  e.preventDefault();
  if (line && !(game() && over(game()))) $('#rows .now').querySelectorAll('button')[Math.min(table.at, table.slots.length - 1)].focus();
});

// ---- the end ----

$('#share').addEventListener('click', async () => {
  const now = game();
  const text = result(now, { date: said(now.day, FULL), run: now.day === nowDay ? numbers(store.games(), nowDay).run : 0, own: own.byDay.get(now.day)?.word === now.word });
  const done = (words) => ($('#shared').textContent = words);
  done('');
  if (navigator.share) {
    try {
      await navigator.share({ text });
      return done('Shared.');
    } catch (error) {
      if (error.name === 'AbortError') return done('Not shared: you closed it.');
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    done('Copied. Paste it where you like.');
  } catch {
    const box = $('#share-text');
    box.value = text;
    box.hidden = false;
    box.select();
    done('This browser would not copy it. Here it is, to copy by hand.');
  }
});
$('#end-next').addEventListener('click', () => ($('#end-next').textContent === 'Numbers' ? showNumbers() : go(nowDay)));
$('#waiting').addEventListener('click', () => go(nowDay));
$('#unfinished').addEventListener('click', () => go(addDays(nowDay, -1)));
$('#apart-fix').addEventListener('click', () => {
  for (const one of store.games()) if (one.day > nowDay && !one.late) store.set({ ...one, late: true });
  table.late = isLate(table.day);
  keepTable();
  drawNotes();
  say('Counted from today again.');
});

// ---- the way back ----
// Today is where the browser's history of the app begins. A sheet, and a day that is not today, are each one step from it,
// so that Back closes the one and leaves the other, and only from today leaves the app.

let closed = false; // the sheet is closed already, and its step is being taken back
let after = null; // what to do once it is

function go(day) {
  if (day === nowDay && history.state?.day) return history.back();
  if (day !== nowDay) history[history.state?.day ? 'replaceState' : 'pushState']({ day }, '');
  open(day, table.day === day ? table : null);
}
function show(dialog) {
  if (dialog.open) return;
  history.pushState({ day: history.state?.day, sheet: true }, '');
  dialog.showModal();
}
addEventListener('popstate', () => {
  const sheet = document.querySelector('dialog[open]');
  if (closed || sheet) {
    closed = false;
    sheet?.close();
    after?.();
    after = null;
  } else {
    const day = history.state?.day ?? nowDay;
    if (day !== table.day) open(day);
    else if (history.state?.day) history.back();
  }
});
// A page loaded again has no sheet open.
if (history.state?.sheet) history.replaceState({ day: history.state.day }, '');

// ---- the sheets ----

for (const dialog of document.querySelectorAll('dialog')) {
  dialog.addEventListener('close', () => {
    if (!history.state?.sheet) return;
    closed = true;
    history.back();
  });
  dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => e.target === dialog && dialog.close());
}

$('#example').append(cells('DANGER', 'GARDEN'), el('span', { className: 'unseen' }, spoken('DANGER', 'GARDEN')));
for (const li of document.querySelectorAll('.key li, .told li')) li.querySelector('b').append(pen(li.dataset.mark, 1));
$('#open-help').addEventListener('click', () => {
  $('#strict').checked = strict;
  sayStrict();
  const last = addDays(FIRST, ANSWERS.length - 1);
  $('#about-words').textContent = `There are ${ANSWERS.length.toLocaleString()} hidden words, one a day from ${said(FIRST, FULL)} to ${said(last, FULL)}, the same for everybody. After the last, the list starts again from its first word.`;
  show($('#help'));
});
function sayStrict() {
  const now = game();
  const middle = now && !over(now);
  $('#strict-when').textContent = !middle ? '' : now.strict === strict ? '' : strict ? 'They hold from your next guess. This game was begun without them, so it is not told as a strict one.' : 'They are off from your next guess, so this game is not told as a strict one.';
}
$('#strict').addEventListener('change', (e) => {
  strict = e.target.checked;
  memory.set('hunch.strict', strict);
  sayStrict();
});

function showNumbers() {
  const n = numbers(store.games(), nowDay);
  $('#figures').replaceChildren(
    ...[
      ['Played', n.played],
      ['Solved', n.solved],
      ['Of all played', n.played ? n.solved / n.played : null],
      ['Run now', n.run],
      ['Best run', n.best],
    ].map(([name, value]) => el('div', {}, el('dt', {}, name), el('dd', {}, name !== 'Of all played' ? value.toLocaleString() : value === null ? '–' : value.toLocaleString(undefined, { style: 'percent' })))),
  );
  const most = Math.max(1, ...n.spread);
  const now = game();
  $('#spread').replaceChildren(
    ...n.spread.map((times, i) => {
      const bar = el('span', { ariaHidden: 'true' }, times.toLocaleString());
      bar.style.setProperty('--part', `${(times / most) * 100}%`);
      const latest = now && !now.late && solved(now) && now.guesses.length === i + 1;
      return el('li', { className: `${times ? '' : 'none'}${latest ? ' latest' : ''}` }, el('b', { ariaHidden: 'true' }, String(i + 1)), bar, el('span', { className: 'unseen' }, `${plural(i + 1, 'guess', 'guesses')}: ${plural(times, 'day', 'days')}`));
    }),
  );
  $('#past').textContent = n.pastPlayed ? `Past days: ${n.pastSolved.toLocaleString()} solved of ${n.pastPlayed.toLocaleString()} played.` : 'No past days played yet. They are under Days.';
  const waits = store.unsaved();
  $('#saved').textContent = reading ? 'Still reading the games Handroll has.' : waits ? `${plural(waits, 'day is', 'days are')} kept on this phone and not saved in Handroll yet.` : n.played + n.pastPlayed ? 'Every game is saved in Handroll.' : '';
  show($('#numbers'));
}
$('#open-numbers').addEventListener('click', showNumbers);

let month = '';
const shift = (by) => {
  const [y, m] = month.split('-').map(Number);
  month = dayOf(new Date(y, m - 1 + by, 1)).slice(0, 7);
  drawMonth();
};
$('#month-back').addEventListener('click', () => shift(-1));
$('#month-on').addEventListener('click', () => shift(1));

function drawMonth() {
  $('#month').textContent = said(`${month}-01`, { month: 'long', year: 'numeric' });
  $('#month-back').disabled = month <= FIRST.slice(0, 7);
  $('#month-on').disabled = month >= nowDay.slice(0, 7);
  const [y, m] = month.split('-').map(Number);
  // The week begins as it does where the phone is; Monday where the browser cannot say.
  const locale = new Intl.Locale(navigator.language);
  const first = (locale.getWeekInfo?.() ?? locale.weekInfo)?.firstDay ?? 1;
  const lead = (new Date(y, m - 1, 1).getDay() - first + 7) % 7;
  const grid = [];
  for (let i = 0; i < 7; i++) grid.push(el('span', { className: 'day-name', ariaHidden: 'true' }, said(`2026-11-0${((first + i - 1) % 7) + 2}`, { weekday: 'narrow' })));
  for (let i = 0; i < lead; i++) grid.push(el('span'));
  for (let d = 1; d <= new Date(y, m, 0).getDate(); d++) {
    const day = `${month}-${String(d).padStart(2, '0')}`;
    const had = store.game(day);
    const how = el('span', { className: 'how', ariaHidden: 'true' });
    let words = 'not played';
    if (had && solved(had)) {
      how.append(String(had.guesses.length), pen('=', d));
      words = `solved in ${plural(had.guesses.length, 'guess', 'guesses')}`;
    } else if (had && over(had)) {
      how.append('\u2007', pen('-', d));
      how.classList.add('missed');
      words = 'missed';
    } else if (had) {
      how.append('\u2007', pen('dots'));
      how.classList.add('begun');
      words = `begun, ${plural(had.guesses.length, 'guess', 'guesses')} made`;
    } else how.append('\u2007');
    const button = el('button', { type: 'button', disabled: day < FIRST || day > nowDay, ariaLabel: `${said(day, LONG)}, ${words}` }, String(d), how);
    if (day === nowDay) button.setAttribute('aria-current', 'date');
    button.addEventListener('click', () => {
      after = () => go(day);
      $('#days').close();
    });
    grid.push(button);
  }
  $('#calendar').replaceChildren(...grid);
}

const AGENT_WORDS = 'In my Hunch app, hide a word of our own for each of the next seven days: names, places and jokes of our family, 3 to 10 letters. Save each as a record of kind “word” with its date, the word and a clue that does not contain it. Ask me for ideas, but do not tell me which day has which.';
$('#open-days').addEventListener('click', () => {
  month = (nowDay < FIRST ? FIRST : nowDay).slice(0, 7);
  drawMonth();
  // How many and when, never which: they are still to be guessed.
  const coming = [...own.byDay.keys()].filter((day) => day > nowDay).sort();
  $('#own').textContent = coming.length ? `${plural(coming.length, 'word waits', 'words wait')} on a day to come, the next on ${said(coming[0], LONG)}.` : 'None waits on a day to come.';
  $('#own-notes').replaceChildren(...own.notes.map(({ date, why, clue }) => el('li', {}, `The ${clue ? 'clue' : 'word'} for ${isDay(date) ? said(date, FULL) : date || 'no date'} is ${clue ? 'held back' : 'not played'}: ${why}.`)));
  $('#agent-words').textContent = AGENT_WORDS;
  $('#copied').textContent = '';
  show($('#days'));
});
$('#copy-agent').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(AGENT_WORDS);
    $('#copied').textContent = 'Copied. Paste it to your agent.';
  } catch {
    getSelection().selectAllChildren($('#agent-words'));
    $('#copied').textContent = 'This browser would not copy it. It is selected above.';
  }
});

// ---- time, and what happens elsewhere ----

/** Midnight may have passed. A game that was begun goes on; a page nobody has written on turns to the new day. */
function tick() {
  if (!table || document.hidden) return;
  const day = today();
  if (day !== nowDay) {
    const wasToday = table.day === nowDay;
    nowDay = day;
    if (wasToday && !game() && !typed()) return open(day);
    drawIntro();
    drawNotes();
  }
  if (game() && over(game())) drawNext();
}
setInterval(tick, 10_000);

/** Half an hour away is a game left, not one under way: who comes back the next morning comes back to today's word. */
const LEFT_MS = 30 * 60_000;
let leftAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    leftAt = Date.now();
    return;
  }
  const was = nowDay;
  tick();
  const away = leftAt > 0 && Date.now() - leftAt > LEFT_MS;
  const midnight = was !== nowDay || !history.state?.day;
  if (table && away && midnight && table.day !== nowDay && !document.querySelector('dialog[open]')) go(nowDay);
});

// How much of the screen the keys take, which stay at its foot when the page is longer than it.
new ResizeObserver(() => {
  const taken = $('#typing').offsetHeight;
  document.documentElement.style.setProperty('--keys', `${taken}px`);
  if (table && !$('#clue').hidden) fold($('#clue-text').classList.contains('folded'));
}).observe($('#typing'));

const load = async () => {
  tick();
  await readWords();
  await store.sync();
  reading = false;
  refresh();
};
handroll.on('change', load);
handroll.on('write-failed', () => store.sync());
handroll.on('auth-required', () => store.endSignIn());
addEventListener('online', load);
addEventListener('storage', (e) => {
  if (e.key?.startsWith('hunch.games.')) store.reload();
});

// ---- begin ----

await Promise.allSettled(
  [
    ['500', MEDIUM],
    ['800', BOLD],
  ].map(async ([weight, base64]) => {
    const font = new FontFace('Shantell Sans', Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)), { weight });
    document.fonts.add(await font.load());
  }),
);
// On a phone that has never read the own words, today's could be one of them, so they are read before the page is drawn.
if (!memory.get('hunch.words')) await readWords();
start();
if (history.state?.day && table.day === nowDay) history.replaceState(null, '');
load();
