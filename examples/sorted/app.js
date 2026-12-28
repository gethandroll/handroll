// The page of Sorted: the cabinet, a puzzle being played, and its end. The rules are in rules.js, saving is in store.js.
import { handroll } from '/_handroll/client.js';
import { settle } from '/_handroll/lib/settle@1.0.1/index.js';
import { createSound } from '/_handroll/lib/sound@1.0.0/index.js';
import saira from './font-saira.js';
import * as rules from './rules.js';
import { createStore } from './store.js';

const { MISTAKES, PUZZLES } = rules;
const $ = (id) => document.getElementById(id);
const make = (tag, props, ...inside) => {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...inside);
  return el;
};
const ASK = 'Write me a week of Sorted puzzles about my own life. Ask me first about the people, places and habits you do not know.';

const sound = createSound({
  pick: { hz: 520, to: 700, s: 0.05, wave: 'triangle', gain: 0.18 },
  back: { hz: 420, to: 300, s: 0.05, wave: 'triangle', gain: 0.14 },
  shut: { hz: 170, to: 60, s: 0.2, noise: 0.35, gain: 0.4 },
  jam: { hz: 130, to: 95, s: 0.22, wave: 'square', noise: 0.3, gain: 0.16 },
  won: { hz: [392, 523, 659, 784], s: 0.55, wave: 'triangle', gain: 0.18, hold: 0.7 },
});

// ---- saving ----

let signedOut = false;

/** `records.create` picks an id of its own at each call; a game's id is made from its puzzle, so that there is one a puzzle. */
async function post(kind, id, data) {
  let res;
  try {
    res = await fetch('/api/records', { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify({ kind, data, id }) });
  } catch {
    throw Object.assign(new Error('There is no connection.'), { status: 0 });
  }
  const answer = await res.json().catch(() => null);
  if (res.status === 202) return { record: { id, kind, data, version: 1, deleted: null, pending: true }, queued: true };
  if (res.status === 401) signOut();
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), answer?.error, { status: res.status });
  return answer;
}

const storage = (() => {
  try {
    return localStorage;
  } catch {
    return null; // refused: the store keeps the game in memory
  }
})();
/** Names this page and its reloads: what it keeps before it knows who is here is for nobody else. */
function tabName() {
  try {
    sessionStorage['sorted.page'] ??= crypto.randomUUID();
    return sessionStorage['sorted.page'];
  } catch {
    return crypto.randomUUID();
  }
}
const store = createStore(handroll, {
  post,
  place: location.host,
  storage,
  who: async () => {
    // `no-store` asks the server itself. Without its answer, Handroll's worker may still know who signed in here last. Each
    // answer is read to its end, or the browser holds the request open.
    const ask = async (options) => {
      try {
        const res = await fetch('/api/me', options);
        return { status: res.status, id: (await res.json())?.me?.id };
      } catch {
        return {};
      }
    };
    const { status, id } = await ask({ cache: 'no-store', signal: AbortSignal.timeout(5000) });
    if (status === 200) signedOut = false;
    else if (status === 401) signedOut = true;
    return status === 200 ? { live: true, id } : { live: false, id: status === 401 ? undefined : (await ask()).id };
  },
  tab: tabName(),
  changed: () => started && changed(),
  moved: () => goHome(),
});

// ---- what is on the screen ----

let started = false; // whether it is known whose games to show
let own = []; // the agent's puzzles as readPuzzle gives them
let open = null; // the puzzle on the screen, see `openPuzzle`
let today = rules.dayOf(new Date());
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const dayWords = (day, options) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options }).format(rules.dayNumber(day) * 864e5);
const longDay = (day) => dayWords(day, { weekday: 'long', day: 'numeric', month: 'long' });
const shortDay = (day) => dayWords(day, { day: 'numeric', month: 'long', ...(day.slice(0, 4) !== today.slice(0, 4) && { year: 'numeric' }) });

const find = (key) => PUZZLES.find((puzzle) => puzzle.key === key) ?? own.find(({ puzzle }) => puzzle?.key === key)?.puzzle;
const games = () => store.keys().map((key) => store.game(key)).filter(Boolean);
const mistakesOf = (game) => (game.mistakes ? plural(game.mistakes, 'mistake') : 'no mistakes');

/** What became of a puzzle: '' when it was not begun, 'playing', 'solved' or 'lost'. */
function stateOf(puzzle) {
  const game = store.game(puzzle.key);
  if (!game) return { is: '', words: 'not opened yet' };
  if (game.result) return { is: game.result, words: game.result === 'solved' ? `sorted, ${mistakesOf(game)}` : 'out of mistakes', game };
  const { found, wrong } = rules.replay(puzzle, game.guesses ?? []);
  return found.length || wrong.length ? { is: 'playing', words: `begun, ${found.length} of 4 shut`, game } : { is: '', words: 'not opened yet' };
}

function say(words) {
  $('say').textContent = words;
}

// ---- the cabinet ----

function renderNotice() {
  const unread = 'Your games could not be read, so what you did on another phone is not shown here.';
  const waiting = store.unsaved();
  const kept = plural(waiting, 'game');
  const [is, are] = waiting === 1 ? ['is', 'it'] : ['are', 'them'];
  const words = signedOut
    ? 'This phone is signed out of Handroll. Go on playing: your games are kept here, and saved once you '
    : store.refused().length
      ? `Handroll did not take a game: ${store.refused()[0]} It is kept on this phone.`
      : waiting && !navigator.onLine
        ? `No connection. ${kept} ${is} kept on this phone, and saved when there is one.`
        : waiting && slow
          ? `${kept} ${is} kept on this phone. Saving ${are} has not worked yet, and is tried again.`
          : store.known() || !store.failed()
            ? store.fresh()
              ? ''
              : `${navigator.onLine ? 'Handroll does not answer' : 'No connection'}. Your games are shown as they were last read.`
            : unread;
  $('notice').hidden = !words;
  $('notice').replaceChildren(words, ...(signedOut ? [make('a', { href: '/install', textContent: 'sign in again' }), store.known() ? '.' : `. ${unread}`] : []));
}
let slow = false; // a game has waited longer than saving takes
let slowTimer = 0;

function renderRun() {
  const { now, last, lastLength, today: done } = rules.runs(rules.daysOf(games()), today);
  $('run').textContent = now
    ? `${plural(now, 'day')} in a row${done ? '' : `, ${last === rules.dayAfter(today, -1) ? (now === 1 ? 'yesterday' : 'up to yesterday') : `to ${shortDay(last)}`}. Today is still open.`}`
    : !store.known()
      ? store.failed()
        ? 'Your run is not known until your games can be read.'
        : 'Looking up your games…'
      : last
      ? `No run now. The last was ${plural(lastLength, 'day')}, to ${shortDay(last)}.`
      : 'Sort the day’s puzzle on its day, and a run begins.';
}

function renderHome() {
  const puzzle = rules.puzzleOf(today);
  const state = stateOf(puzzle);
  const days = rules.daysOf(games());
  $('today-date').textContent = longDay(today);
  $('today-name').textContent = puzzle.name;
  const earlier = state.game?.result && !days.has(today);
  $('today-do').textContent = earlier
    ? `${state.is === 'solved' ? 'Sorted' : 'Played'} before. Play it again for today`
    : { solved: `Sorted, ${state.game && mistakesOf(state.game)}. Look again`, lost: 'Out of mistakes. See the answers', playing: `Go on: ${state.words.replace('begun, ', '')}`, '': 'Open today’s drawer' }[state.is];
  renderNotice();
  renderRun();

  $('written').classList.toggle('none', !own.length);
  $('empty-words').textContent = own.length
    ? 'For more, say to your agent:'
    : 'Your agent can write puzzles out of your own life: your street, your family’s sayings, the band you were in. Say to it:';
  $('own-failed').hidden = !store.failed() || own.length > 0;
  $('own').replaceChildren(
    ...own.map(({ name, puzzle, problems, record }) => {
      if (!puzzle) {
        const id = `ask-${record.id}`;
        const words = `Please put right my Sorted puzzle “${name}”, without telling me the answers: ${problems.join(' ')}`;
        const copy = make('button', { type: 'button', className: 'copy', textContent: 'Copy this for your agent' });
        copy.dataset.copy = id;
        return make('li', { className: 'bad' }, make('h3', { textContent: name }), make('p', { textContent: 'This one cannot be played yet.' }), make('ul', {}, ...problems.map((p) => make('li', { textContent: p }))), make('p', { id, textContent: words, hidden: true }), copy);
      }
      const state = stateOf(puzzle);
      const early = !state.is && puzzle.day > today;
      const button = make('button', { type: 'button', className: 'one' }, make('span', { textContent: name }), make('span', { className: 'state', textContent: early ? `opens ${shortDay(puzzle.day)}` : puzzle.day === today && !state.is ? 'for today' : state.words }));
      if (early) button.disabled = true;
      else button.dataset.key = puzzle.key;
      return make('li', {}, button);
    }),
  );

  $('all-title').textContent = `All ${PUZZLES.length} drawers`;
  const left = PUZZLES.filter((p) => !['solved', 'lost'].includes(stateOf(p).is)).length;
  $('more').textContent = `More than ${PUZZLES.length}? Your agent writes them`;
  $('all-line').textContent = !store.known() ? 'One is for each day. Open any other as well.' : left ? `One is for each day. Open any other as well: ${left === PUZZLES.length ? 'all are' : left === 1 ? '1 is' : `${left} are`} still to finish.` : 'You have finished every one. Your agent can write you more.';
  $('cabinet').replaceChildren(
    ...PUZZLES.map((p) => {
      const { is, words } = stateOf(p);
      const { ahead, day } = rules.dateOf(p, today);
      const when = !ahead ? 'Today' : ahead === 1 ? 'Tomorrow' : dayWords(day, ahead > 1 ? { weekday: 'short' } : { day: 'numeric', month: 'short' });
      const unseen = (textContent) => make('span', { className: 'unseen', textContent });
      const button = make(
        'button',
        { type: 'button' },
        make('span', { className: 'tag' }, unseen('No. '), String(p.number)),
        make('span', { className: 'when', textContent: when }),
        unseen(`, ${words}`),
        make('span', { className: 'knob', ariaHidden: 'true', textContent: { solved: '✓', lost: '✕', playing: '…', '': '' }[is] }),
      );
      button.dataset.key = p.key;
      button.dataset.is = is;
      if (ahead > 0) button.dataset.soon = '';
      if (p === puzzle) button.dataset.today = '';
      return make('li', {}, button);
    }),
  );
}

// ---- a puzzle ----

const desk = (key) => `desk.${key}`;
const second = (key) => `again.${key}`;

/** The guesses of the puzzle on the screen: its record's, or those of a second playing, which only this phone keeps. */
const guessesOf = ({ puzzle, second: more }) => (more ? more.guesses : (store.game(puzzle.key)?.guesses ?? []));

function openPuzzle(key, { again = false } = {}) {
  const puzzle = find(key);
  if (!puzzle) return false;
  const game = store.game(key);
  let more = store.get(second(key));
  const daily = puzzle === rules.puzzleOf(today);
  if (again || (more && !game?.result && store.read())) {
    more = game?.result ? { day: daily && !rules.daysOf(games()).has(today) ? today : null, guesses: [] } : null;
    if (more) store.set(second(key), more);
    else store.drop(second(key));
    store.drop(desk(key));
  }
  const kept = store.get(desk(key));
  const words = rules.wordsOf(puzzle);
  const whole = Array.isArray(kept?.order) && kept.order.length === words.length && words.every((word) => kept.order.includes(word));
  open = { puzzle, second: more, order: whole ? kept.order : rules.deal(puzzle, words), picked: whole ? kept.picked : [], day: kept?.day ?? null };
  // The day a puzzle is played for is the one it was opened on, though midnight passes before the first guess.
  if (!guessesOf(open).length && !(open.day && rules.dayAfter(open.day) === today)) open.day = daily ? today : null;
  keepDesk();
  store.set('at', key);
  if (location.hash !== `#${key}`) history.pushState(null, '', `#${key}`);
  $('home').hidden = true;
  $('game').hidden = false;
  document.title = `${puzzle.name} - Sorted`;
  const { ahead, day } = puzzle.number ? rules.dateOf(puzzle, today) : { ahead: 0 };
  say(ahead > 0 && !guessesOf(open).length ? `This one is for ${ahead === 1 ? 'tomorrow' : longDay(day)}. Play it now, and you know it on its day.` : '');
  render();
  open.seen = JSON.stringify(current());
  scrollTo(0, 0);
  $('game-name').focus({ preventScroll: true });
  return true;
}

function goHome() {
  open = null;
  store.drop('at');
  if (location.hash) history.pushState(null, '', location.pathname);
  $('home').hidden = false;
  $('game').hidden = true;
  document.title = 'Sorted';
  renderHome();
  scrollTo(0, 0);
}

function keepDesk() {
  const { puzzle, order, picked, day } = open;
  if (store.set(desk(puzzle.key), { order, picked, day })) return;
  say('This phone keeps nothing for Sorted, so a game is lost when you close it before it is saved.');
}

/** The game on the screen now. One that ended on another phone with other guesses is shown as it ended there. */
function current() {
  const game = rules.replay(open.puzzle, guessesOf(open));
  const kept = !open.second && store.game(open.puzzle.key);
  // Finished with words the agent has changed since: over all the same, though its guesses no longer say how.
  if (kept?.result && !game.result) Object.assign(game, { result: kept.result, mistakes: kept.mistakes ?? 0 });
  return game;
}

const holes = (level) => {
  const el = make('span', { className: 'holes', ariaHidden: 'true' });
  for (let i = 0; i < level; i++) el.append(make('i'));
  return el;
};

function shutDrawer(group, over) {
  const level = make('span', { className: 'unseen', textContent: `Drawer ${group.level} of 4: ` });
  const body = make('div', {}, make('b', {}, level, group.link), make('span', { className: 'words', textContent: group.words.join(', ') }));
  if (over && group.how) body.append(make('span', { className: 'how', textContent: `${group.how[0].toUpperCase()}${group.how.slice(1)}.` }));
  if (over && !group.found) body.append(make('span', { className: 'not', textContent: 'You did not shut this one.' }));
  const li = make('li', { className: `shut${over && !group.found ? ' open' : ''}` }, holes(group.level), body);
  li.dataset.level = group.level;
  return li;
}

function render() {
  measure();
  const { puzzle } = open;
  const game = current();
  const all = rules.answer(puzzle, game.found).map((group) => (game.mistakes === undefined ? group : { ...group, found: true }));
  const over = Boolean(game.result);
  const gone = new Set(game.found.flatMap(({ words }) => words));
  open.picked = open.picked.filter((word) => !gone.has(word) && open.order.includes(word)).slice(0, 4);
  $('game-name').textContent = puzzle.name;
  $('game-name').className = puzzle.name.length > 14 ? 'long' : '';

  const left = MISTAKES - game.wrong.length;
  $('left-words').textContent = over ? '' : `${plural(left, 'mistake')} left`;
  $('screws').replaceChildren(...(over ? [] : Array.from({ length: MISTAKES }, (_, i) => make('i', { className: i < left ? '' : 'out' }))));

  $('shut').replaceChildren(...(over ? all : game.found.map(({ group }) => all[group])).map((group) => shutDrawer(group, over)));
  $('shut').hidden = !game.found.length && !over;
  $('play').hidden = over;
  $('result').hidden = !over;
  $('over').hidden = !over;
  if (over) return renderResult(game);

  const words = open.order.filter((word) => !gone.has(word));
  const old = new Map([...$('strips').children].map((el) => [el.dataset.word, el]));
  const strips = words.map((word) => {
    const el = old.get(word) ?? make('button', { type: 'button', className: 'strip', textContent: word });
    el.dataset.word = word;
    el.ariaPressed = String(open.picked.includes(word));
    return el;
  });
  // The same buttons stay in the page, so that the focus and a screen reader's place stay with them.
  if (strips.some((el, i) => $('strips').children[i] !== el) || old.size !== strips.length) $('strips').replaceChildren(...strips);
  renderSlots();
}

function renderSlots() {
  const { picked } = open;
  $('slots').replaceChildren(
    ...picked.map((word) => {
      const el = make('span', { className: 'strip', textContent: word });
      el.style.display = 'grid';
      el.style.placeItems = 'center';
      el.dataset.word = word;
      return el;
    }),
    ...Array.from({ length: 4 - picked.length }, () => make('span')),
  );
  const short = 4 - picked.length;
  $('submit').textContent = short === 4 ? 'Pick four that belong together' : short ? `Pick ${short} more` : 'Shut the drawer';
  $('submit').classList.toggle('ready', !short);
  $('submit').ariaDisabled = String(short > 0);
}

const EASE = 'cubic-bezier(0.2, 0.9, 0.25, 1)';
/** Moves an element from where another box was to its own place. */
function travel(el, from, ms = 170) {
  if (calm.matches || !el?.animate || !from) return;
  const to = el.getBoundingClientRect();
  el.animate([{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)` }, { transform: 'none' }], { duration: ms, easing: EASE });
}

function pick(word) {
  const strip = [...$('strips').children].find((el) => el.dataset.word === word);
  if (open.picked.includes(word)) {
    open.picked = open.picked.filter((w) => w !== word);
    sound.play('back');
  } else if (open.picked.length === 4) {
    say('Four is all a drawer takes. Tap one of them to put it back.');
    return;
  } else {
    open.picked = [...open.picked, word];
    sound.play('pick');
  }
  say('');
  keepDesk();
  last.settled = false;
  strip.ariaPressed = String(open.picked.includes(word));
  const from = strip.getBoundingClientRect();
  renderSlots();
  travel([...$('slots').children].find((el) => el.dataset.word === word), from);
}

/** When the last guess was judged, and whether nothing was picked or put back since. */
const last = { at: 0, settled: false };

function submit() {
  const { puzzle, picked } = open;
  // The second tap of a double one would talk over the answer to the first, or shut the drawer that was just filled.
  if (last.settled && performance.now() - last.at < 1000) return;
  const game = current();
  if (game.result) return render(); // finished in another window
  if (picked.length < 4) return say(picked.length ? `Pick ${4 - picked.length} more first.` : 'Pick four words first.');
  const before = rules.triedBefore(game, picked);
  if (before) {
    shake();
    return say(`You tried these four before: ${before.near ? 'still one away' : 'not these'}. It was not counted again.`);
  }
  const from = $('drawer').getBoundingClientRect().top;
  const guess = { words: picked, at: Date.now() };
  const guesses = [...guessesOf(open), guess];
  const after = rules.replay(puzzle, guesses);
  const right = after.found.length > game.found.length;
  if (right) open.picked = [];
  // What is left can only be the last drawer: it is picked for the player, who still shuts it.
  if (right && after.found.length === 3) open.picked = open.order.filter((word) => !after.found.some(({ words }) => words.includes(word)));
  // With a group gone the others move together, and three of one may meet.
  if (right) arrange({ keep: true, gone: after.found.flatMap(({ words }) => words) });
  keepDesk();
  keepGame(guesses, after);
  render();
  Object.assign(last, { at: performance.now(), settled: true });
  open.seen = JSON.stringify(current());

  if (right) {
    const { group } = after.found.at(-1);
    say(`Right: ${puzzle.groups[group].link}.${after.found.length === 3 ? ' The last four are in the drawer.' : ''}`);
    sound.play(after.result ? 'won' : 'shut');
    slam(group + 1, from);
  } else {
    sound.play('jam');
    const left = MISTAKES - current().wrong.length;
    say(`${after.wrong.at(-1).near ? 'One away: three of these belong together.' : 'Not these four.'} ${plural(left, 'mistake')} left.`);
    if (!after.result) shake();
  }
  if (after.result) finish();
}

/** Puts the words still on the table in a new order, or mends the one they have. */
function arrange({ keep = false, gone }) {
  const here = open.order.filter((word) => !gone.includes(word));
  open.order = [...rules.deal(open.puzzle, here, { keep }), ...gone];
}

/** Writes down what was guessed, on this phone first. */
function keepGame(guesses, { result, wrong }) {
  const { puzzle, second: more, day } = open;
  const now = rules.dayOf(new Date());
  if (more) {
    open.second = { ...more, guesses };
    store.set(second(puzzle.key), open.second);
    const game = store.game(puzzle.key);
    if (result && more.day && Math.abs(rules.dayNumber(now) - rules.dayNumber(more.day)) <= 1) store.put(puzzle.key, { ...game, again: [...(game.again ?? []), { day: more.day, result, mistakes: wrong.length }] });
    return;
  }
  const old = store.game(puzzle.key);
  store.put(puzzle.key, {
    ...old,
    puzzle: puzzle.key,
    name: puzzle.name,
    guesses,
    ...(day && { day }),
    ...(result && { result, ended: now }),
    mistakes: wrong.length,
  });
}

function shake() {
  if (calm.matches) return;
  $('drawer').animate([0, -9, 8, -6, 4, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: 320, easing: 'ease-out' });
}

/** The drawer shuts: its four strips slide together into the front that has just been labelled. */
function slam(level, top) {
  const li = [...$('shut').children].find((el) => el.dataset.level === String(level));
  if (!li || calm.matches) return;
  const to = li.getBoundingClientRect();
  li.animate(
    [
      { transform: `translateY(${top - to.top}px) scale(1, 1.6)`, offset: 0, easing: 'cubic-bezier(0.5, 0, 0.9, 0.5)' },
      { transform: 'translateY(-6px) scale(1.015, 0.9)', offset: 0.6, easing: 'ease-out' },
      { transform: 'none', offset: 1 },
    ],
    { duration: 460 },
  );
  // The label is printed letter by letter, as such a machine does.
  li.querySelector('b').animate([{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 480, delay: 300, easing: 'steps(14)', fill: 'backwards' });
  const words = li.querySelector('.words');
  words.animate([{ opacity: 0, letterSpacing: '0.35em' }, { opacity: 1, letterSpacing: 'normal' }], { duration: 300, delay: 160, easing: EASE, fill: 'backwards' });
}

// ---- the end ----

function finish() {
  scrollTo(0, 0);
  settle($('result'));
}

function renderResult(game) {
  const { puzzle, second: more } = open;
  const solved = game.result === 'solved';
  const wrong = game.mistakes ?? game.wrong.length;
  $('share').hidden = game.mistakes !== undefined;
  const words = solved ? (wrong ? `Sorted, with ${plural(wrong, 'mistake')}` : 'Sorted. Not one mistake') : game.mistakes === undefined ? `Out of mistakes, with ${game.found.length} of 4 shut` : 'Out of mistakes';
  $('over').textContent = more ? `Second go. ${words}` : words;
  renderWrong(game);
  $('traps').hidden = !puzzle.traps.length;
  $('traps').querySelector('ul').replaceChildren(...puzzle.traps.map(({ note }) => make('li', { textContent: note })));
  const next = nextPuzzle();
  $('next').hidden = !next;
  if (next) {
    const { ahead, day } = next.number ? rules.dateOf(next, today) : {};
    $('next').textContent = !next.number ? `Open ${next.name}` : ahead ? `Open ${next.name}, of ${shortDay(day)}` : `Open today’s, ${next.name}`;
  }
  $('again').textContent = 'Play it again';
  $('share').textContent = shareLabel();
  $('share-text').hidden = true;
  $('shared').textContent = '';
  open.over = game;
  const first = store.game(puzzle.key);
  open.first = more && first?.result ? `Your first result stands: ${first.result === 'solved' ? `sorted, ${mistakesOf(first)}` : 'out of mistakes'}. ` : '';
  renderKept();
}

function renderKept() {
  const { puzzle, first } = open;
  $('kept').textContent = first + (store.saved(puzzle.key) ? 'Saved.' : signedOut ? 'Kept on this phone, and saved once you are signed in again.' : navigator.onLine && !slow ? 'Saving…' : 'Kept on this phone, not saved yet.');
}

const nextPuzzle = () =>
  rules.nextAfter(today, own.flatMap(({ puzzle }) => puzzle ?? []), (key) => key === open.puzzle.key || Boolean(store.game(key)?.result));

/** The player's wrong guesses; and for an agent's puzzle, a word they were sure of, which it may have overlooked. */
function renderWrong({ wrong }) {
  const { puzzle } = open;
  $('wrong').hidden = !wrong.length;
  $('wrong').querySelector('ul').replaceChildren(...wrong.map(({ words, near }) => make('li', {}, make('b', { textContent: words.join(', ') }), near ? ' one away' : ' not close')));
  const near = puzzle.number ? [] : wrong.filter((guess) => guess.near);
  $('fits').replaceChildren(
    ...(near.length ? [make('p', { textContent: 'Was one of these right as well? Your agent cannot know. Copy it a line:' })] : []),
    ...near.map(({ odd, from }, i) => {
      const { link } = puzzle.groups[from[0]];
      const line = make('p', { id: `fit-${i}`, hidden: true, textContent: `In my Sorted puzzle “${puzzle.name}”, I think “${odd}” fits “${link}” too. If you agree, name it in also_fits, or change the word.` });
      const copy = make('button', { type: 'button', className: 'copy', textContent: `I think ${odd.toUpperCase()} fits “${link}” too` });
      copy.dataset.copy = line.id;
      return make('div', {}, line, copy);
    }),
  );
}

async function copy(words, note, box) {
  try {
    await navigator.clipboard.writeText(words);
    note('Copied.');
  } catch {
    box?.();
  }
}

const shareLabel = () => (navigator.share ? 'Tell a friend' : 'Copy the result');
let shareTimer = 0;
$('share').addEventListener('click', async () => {
  const words = rules.shareText(open.puzzle, open.over, { again: Boolean(open.second) });
  // The button itself says what came of it, where the eye is; the line below says it to a screen reader.
  const note = (text, label = text.replace('.', '')) => {
    $('shared').textContent = text;
    $('share').textContent = label;
    clearTimeout(shareTimer);
    shareTimer = setTimeout(() => ($('share').textContent = shareLabel()), 3000);
  };
  const byHand = () => {
    $('share-text').hidden = false;
    $('share-text').value = words;
    $('share-text').select();
    $('share-text').scrollIntoView({ block: 'nearest' });
    note('This phone did not let it be copied. Select it and copy it yourself.', 'Not copied. Copy it below');
  };
  if (!navigator.share) return copy(words, note, byHand);
  try {
    await navigator.share({ text: words });
    note('Shared.');
  } catch (error) {
    if (error.name === 'AbortError') note('Not shared.');
    else await copy(words, note, byHand);
  }
});

document.addEventListener('click', (e) => {
  const button = e.target.closest('.copy');
  if (!button) return;
  const from = $(button.dataset.copy);
  const label = (button.dataset.label ??= button.textContent);
  copy(
    from.textContent,
    () => {
      button.textContent = 'Copied';
      setTimeout(() => (button.textContent = label), 2500);
    },
    () => {
      from.hidden = false;
      getSelection().selectAllChildren(from);
      button.textContent = 'It could not be copied. It is selected for you';
    },
  );
});

// ---- the count, and how to play ----

/** Opens a dialog as a step of the browser's history, so that its back button closes it and leaves the page below alone. */
function showDialog(dialog) {
  history.pushState({ dialog: true }, '', location.href);
  dialog.showModal();
}
for (const dialog of document.querySelectorAll('dialog')) dialog.addEventListener('close', () => history.state?.dialog && history.back());

function openCount() {
  const list = games();
  const { finished, solved, mistakes, clean } = rules.counts(list);
  const run = rules.runs(rules.daysOf(list), today);
  const rows = [
    ['Days in a row now', run.now],
    ['Longest run', run.best],
    ['Puzzles sorted', solved],
    ['Without a mistake', clean],
    ['Not sorted', finished - solved],
    ['Mistakes in all', mistakes],
  ];
  $('count-run').textContent = $('run').textContent;
  $('numbers').replaceChildren(...rows.map(([name, n]) => make('div', {}, make('dt', { textContent: name }), make('dd', { textContent: n }))));
  $('count-line').textContent = 'A run counts the days whose own puzzle you sorted on that day; past ones do not mend a day you missed. Every puzzle counts once, by the first game of it that you finished and that was saved, whichever phone it was on.';
  showDialog($('count'));
}

function openHelp() {
  const last = rules.dayAfter('2027-01-01', PUZZLES.length - 1);
  $('help-days').textContent = `There are ${PUZZLES.length} puzzles in the cabinet, and everybody has the same one on the same date. The last of them is for ${dayWords(last, { day: 'numeric', month: 'long', year: 'numeric' })}. After it they come round again from No. 1, so a day’s puzzle can then be one you know. New ones come from your agent.`;
  $('sound').checked = sound.effectsOn;
  showDialog($('help'));
}
$('more').addEventListener('click', () => {
  $('written').scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth' });
  $('own-title').focus({ preventScroll: true });
});
$('sound').addEventListener('change', () => {
  sound.effectsOn = $('sound').checked;
  sound.play('pick');
});
$('help').addEventListener('close', () => store.set('met', true));
for (const dialog of document.querySelectorAll('dialog')) dialog.addEventListener('click', (e) => (e.target === dialog || e.target.closest('.close')) && dialog.close());

// ---- hands ----

$('ask').textContent = `“${ASK}”`;
$('open-help').addEventListener('click', openHelp);
$('open-count').addEventListener('click', openCount);
$('today').addEventListener('click', () => {
  freshDay();
  const puzzle = rules.puzzleOf(today);
  const done = store.game(puzzle.key)?.result && !rules.daysOf(games()).has(today);
  // Begun again for today already: go on with it.
  openPuzzle(puzzle.key, { again: done && store.get(second(puzzle.key))?.day !== today });
});
for (const id of ['cabinet', 'own'])
  $(id).addEventListener('click', (e) => {
    const { key } = e.target.closest('button')?.dataset ?? {};
    if (key) openPuzzle(key);
  });
$('strips').addEventListener('click', (e) => {
  const { word } = e.target.closest('.strip')?.dataset ?? {};
  if (word) pick(word);
});
$('slots').addEventListener('click', (e) => {
  const { word } = e.target.closest('.strip')?.dataset ?? {};
  if (word) pick(word);
});
/** The arrow keys walk over the strips as they lie. */
$('strips').addEventListener('keydown', (e) => {
  const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  const strips = [...$('strips').children];
  const at = strips.indexOf(document.activeElement);
  if (!step || at < 0) return;
  e.preventDefault();
  if (step[0]) return strips[(at + step[0] + strips.length) % strips.length].focus();
  const box = strips[at].getBoundingClientRect();
  const middle = (b) => b.left + b.width / 2;
  const beyond = strips.map((el) => [el, el.getBoundingClientRect()]).filter(([, b]) => (step[1] > 0 ? b.top > box.top + 5 : b.top < box.top - 5));
  beyond.sort(([, a], [, b]) => Math.abs(a.top - box.top) - Math.abs(b.top - box.top) || Math.abs(middle(a) - middle(box)) - Math.abs(middle(b) - middle(box)));
  beyond[0]?.[0].focus();
});
$('shuffle').addEventListener('click', () => {
  const boxes = new Map([...$('strips').children].map((el) => [el, el.getBoundingClientRect()]));
  arrange({ gone: current().found.flatMap(({ words }) => words) });
  keepDesk();
  render();
  for (const [el, box] of boxes) travel(el, box, 260);
  say('Shuffled.');
});
$('clear').addEventListener('click', () => {
  say(open.picked.length ? 'The drawer is empty.' : 'There was nothing in the drawer.');
  open.picked = [];
  keepDesk();
  render();
});
$('submit').addEventListener('click', submit);
$('back').addEventListener('click', goHome);
$('home-again').addEventListener('click', goHome);
$('next').addEventListener('click', () => openPuzzle(nextPuzzle().key));
$('again').addEventListener('click', () => openPuzzle(open.puzzle.key, { again: true }));

function route() {
  document.querySelector('dialog[open]')?.close();
  const key = location.hash.slice(1);
  if (open ? open.puzzle.key === key : !key) return;
  if (!key || !openPuzzle(key)) {
    if (open || !key) goHome();
  }
}
addEventListener('popstate', route);

// ---- news from elsewhere ----

/** Something was read, saved, or changed in another window or on another phone. */
function changed() {
  own = store.puzzles().map((record) => ({ ...rules.readPuzzle(record), record })).sort((a, b) => (b.puzzle?.day ?? '').localeCompare(a.puzzle?.day ?? '') || b.record.created - a.record.created);
  clearTimeout(slowTimer);
  if (!store.unsaved()) slow = false;
  else if (!slow)
    slowTimer = setTimeout(() => {
      slow = true;
      tell();
    }, 8000);
  if (!open) {
    renderHome();
    // An own puzzle in the address could not be opened before the records were read.
    if (location.hash) route();
    return;
  }
  const { puzzle } = open;
  open.puzzle = find(puzzle.key) ?? puzzle; // one that was deleted is played to its end
  const before = $('result').hidden;
  if (open.puzzle !== puzzle && String(rules.wordsOf(open.puzzle)) !== String(rules.wordsOf(puzzle))) {
    open.order = rules.deal(open.puzzle, rules.wordsOf(open.puzzle));
    say('Your agent has just changed this puzzle.');
  }
  const game = current();
  const text = JSON.stringify(game);
  if (text !== open.seen || open.puzzle !== puzzle) render();
  // Guesses came from another phone: what the page last said, of its own guess, is no longer the count.
  if (text !== open.seen && open.puzzle === puzzle && !game.result) say(`This puzzle was played on another phone too. ${plural(MISTAKES - game.wrong.length, 'mistake')} left.`);
  open.seen = text;
  if (before && !$('result').hidden) finish(); // it was finished on another phone, under the player's finger
  tell();
}

function tell() {
  if (!open) return renderNotice();
  if (!$('result').hidden) renderKept();
}
function signOut() {
  signedOut = true;
  tell();
}

/** Midnight changes what the cabinet offers, and nothing about a puzzle that is on the screen. */
function freshDay() {
  const now = rules.dayOf(new Date());
  if (now === today) return;
  today = now;
  if (!open) renderHome();
}
setInterval(freshDay, 20_000);
document.addEventListener('visibilitychange', freshDay);

handroll.on('change', store.load);
handroll.on('auth-required', signOut);
handroll.on('write-failed', store.load); // the game is still here, and is laid over what Handroll has now
handroll.on('queue', () => tell());
addEventListener('online', () => {
  tell();
  store.retry();
});
addEventListener('offline', tell);
addEventListener('storage', (e) => store.isGame(e.key) && changed());

// ---- the room there is ----

/** Counted in the letters' own size, which a person may have set larger: a tall phone with large letters is a small one. */
function measure() {
  const lines = innerHeight / parseFloat(getComputedStyle(document.documentElement).fontSize);
  const side = innerWidth > innerHeight && innerWidth >= 560 && innerHeight < 500;
  for (const [name, is] of Object.entries({ snug: lines < 43, tiny: lines < 36, stick: lines >= 40, side })) document.body.classList.toggle(name, is);
}
addEventListener('resize', measure);

// ---- start ----

new FontFace('Saira Condensed', Uint8Array.from(atob(saira), (c) => c.charCodeAt(0)), { weight: '800' })
  .load()
  .then((font) => document.fonts.add(font))
  .catch(() => {}); // the phone's own narrow letters serve

const looking = setTimeout(renderHome, 300); // it says that it is looking
await store.start();
clearTimeout(looking);
started = true;
$('home').inert = false;
const at = location.hash.slice(1) || store.get('at');
if (at && find(at) && !(store.game(at)?.result && !location.hash)) openPuzzle(at);
else {
  if (at && !location.hash) history.replaceState(null, '', `#${at}`); // an agent's puzzle: opened once it has been read
  renderHome();
  if (!store.get('met') && !store.keys().length) openHelp();
}
store.load();
