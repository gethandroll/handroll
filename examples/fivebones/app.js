// Five Bones on the screen: which screen is shown, who plays, the end of a game, and what is told. The table is in table.js,
// the pages to read in pages.js, the rules in rules.js, and where the dice come from in fair.js.
import { handroll } from '/_handroll/client.js';
import { settle } from '/_handroll/lib/settle@1.0.1/index.js';
import { createSound } from '/_handroll/lib/sound@1.0.0/index.js';
import { keyOf, readGame, recordOf } from './book.js';
import { $, fit, listed, make, number, plural, say, toast } from './dom.js';
import { newSeed, sealOf } from './fair.js';
import shoulders from './font-shoulders.js';
import { isKept, now, onOther, put } from './keep.js';
import { createPages, drawHelp, drawSheets, totals } from './pages.js';
import { LEVELS } from './phone.js';
import { newGame, standing } from './rules.js';
import { createStore } from './store.js';
import { createTable } from './table.js';

const MOST = 6; // people round the phone
const less = matchMedia('(prefers-reduced-motion: reduce)');
const dark = matchMedia('(prefers-color-scheme: dark)');

const sound = createSound({
  lift: { hz: 240, to: 520, s: 0.12, noise: 0.7, gain: 0.12 },
  knock: { hz: 1700, to: 900, s: 0.045, wave: 'triangle', noise: 0.45, gain: 0.5 },
  keep: { hz: [620, 930], s: 0.09, wave: 'triangle', gain: 0.32, hold: 0.5 },
  free: { hz: [620, 415], s: 0.09, wave: 'triangle', gain: 0.26, hold: 0.5 },
  pencil: { hz: 520, s: 0.05, wave: 'triangle', gain: 0.3 },
  score: { hz: [523, 784], s: 0.16, wave: 'square', gain: 0.12, hold: 0.6 },
  zero: { hz: 190, to: 95, s: 0.22, wave: 'sawtooth', gain: 0.2, hold: 0.3 },
  five: { hz: [392, 523, 659, 784, 1047, 1319], s: 0.75, wave: 'square', gain: 0.16, hold: 0.8 },
  win: { hz: [523, 523, 784, 1047, 784, 1047], s: 0.95, wave: 'square', gain: 0.14, hold: 0.85 },
});
const buzz = (pattern) => {
  if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(pattern);
};

// ---- the drawn dice, and the worker that throws them ----

/** What draws the dice: null while it loads, false where there is no 3D, and the dice are then drawn flat. */
let stage = null;
const flights = new Map();
let worker = null;
let started = false;
let asked = 0;
/** Has a throw or a heap worked out. Null when that fails or takes too long: the dice are then laid down. */
const ask = (kind, patience = 1200) => (what) =>
  new Promise((resolve) => {
    const id = ++asked;
    flights.set(id, resolve);
    setTimeout(() => flights.delete(id) && resolve(null), patience);
    const send = () => worker?.postMessage({ id, [kind]: what });
    if (started) send();
    else worker?.addEventListener('message', send, { once: true });
  });

function startWorker() {
  worker = new Worker('/thrower.js', { type: 'module' });
  worker.addEventListener('message', ({ data }) => {
    started = true;
    if (data.ready) return;
    flights.get(data.id)?.(data.flight);
    flights.delete(data.id);
  });
}

const canvas = make('canvas');
canvas.setAttribute('aria-hidden', 'true');
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const paint = () => stage && stage.paint({ light: css('--pool'), slot: css('--slot') });

async function startStage() {
  try {
    const { createStage } = await import('./stage.js');
    stage = createStage(canvas, {
      hit: (strength) => sound.play('knock', { pitch: 0.8 + Math.random() * 0.5, gain: 0.15 + strength * 0.85 }),
      moved: () => table.placeDice(),
      lost: () => {
        stage = false;
        canvas.remove();
        show();
      },
    });
    new ResizeObserver(() => {
      if (!stage || !canvas.isConnected) return;
      stage.resize();
      table.placeDice();
    }).observe(canvas);
    paint();
    dark.addEventListener('change', paint);
  } catch {
    stage = false; // no WebGL, or its library could not be read
  }
  if (stage) startWorker();
  show();
}

/** The one canvas, in the scene of the screen that is shown. */
function mount(screen) {
  const scene = $(screen).querySelector('[data-scene]');
  if (!stage || !scene) return false;
  if (canvas.parentNode !== scene) scene.prepend(canvas);
  stage.resize();
  return true;
}

// ---- which screen ----

const store = createStore(handroll, { changed: () => redraw(), told: (text) => toast(text) });
const open = (where) => (location.hash = where);
const pages = createPages({ store, open });
const table = createTable({ stage: () => stage, ask: ask('thrown'), sound, buzz, finished: finish });
const SCREENS = ['home', 'new', 'table', 'over', 'book', 'game', 'check', 'help', 'left', 'all'];
let on = null;

const route = () => {
  const [name, id] = location.hash.slice(1).split('/');
  if (name === 'table' && !now().games.length) return now().over ? ['over'] : ['home'];
  if (name === 'over' && !now().over) return ['home'];
  if (name === 'all' && !now().games.length) return ['home'];
  return SCREENS.includes(name) ? [name, id] : ['home'];
};

function show() {
  const [name] = route();
  const moved = on !== name;
  if (moved && on === 'table') table.close();
  on = name;
  for (const screen of SCREENS) $(screen).hidden = screen !== name;
  document.body.dataset.screen = name;
  mount(name);
  if (name === 'table') table.open();
  if (name === 'home' && stage) stage.lay([5, 3, 6, 2, 4], [], { rack: false });
  if (name === 'over') celebrate();
  redraw();
  if (!moved) return;
  scrollTo(0, 0);
  if (name === 'new') startLineup();
  // An agent may have written games in since it was last read.
  if (name === 'book') void store.load();
  // A screen reader hears where it is; nothing is ringed for a finger.
  if (name !== 'home' && name !== 'table') $(name).querySelector('h1')?.focus({ preventScroll: true });
}
addEventListener('hashchange', show);
for (const button of document.querySelectorAll('.back')) {
  button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4l-8 8 8 8"/></svg>';
  button.addEventListener('click', () => (history.length > 1 ? history.back() : (location.hash = '')));
}

/** Puts what is kept and what the book holds on the screen that is shown. */
function redraw() {
  const [name, id] = route();
  drawNotices();
  if (name === 'home') drawHome();
  if (name === 'new') drawNew();
  if (name === 'over') drawOver();
  if (name === 'book') pages.drawBook();
  if (name === 'game') pages.drawGame(id);
  if (name === 'left') drawLeft();
  if (name === 'all') drawAll();
  if (name === 'check') {
    const playing = now().games.find((g) => g.id === id);
    const finished = now().over?.id === id ? readGame(now().over) : null;
    void pages.drawCheck(playing ?? finished ?? store.games().find((g) => g.id === id) ?? null, Boolean(playing));
  }
}

function drawNotices() {
  const lines = [];
  const waiting = Object.values(now().out).filter((o) => !o.why).length;
  if (store.signedOut)
    lines.push(make('p', {}, `You are signed out on this phone. You can go on playing. ${waiting ? `${plural(waiting, 'finished game is', 'finished games are')} kept here and saved when you sign in. ` : 'Finished games are kept here and saved when you sign in. '}`, make('a', { href: '/install', textContent: 'Sign in again' })));
  if (!isKept()) lines.push(make('p', { textContent: 'This phone is not letting the app keep anything. A game is lost if you close it before its end.' }));
  const text = lines.map((line) => line.textContent).join('');
  if ($('notices').textContent !== text) $('notices').replaceChildren(...lines);
}

// ---- home ----

const whoPlays = (game) => listed(game.players.map((p) => p.name));
const howFar = (game) => {
  const st = standing(game);
  return `turn ${st.round} of 13, ${st.sheets.map((s) => s.total).join(' – ')}`;
};
function drawHome() {
  const { games, names } = now();
  // For who has not played on this phone yet.
  $('empty').hidden = names.length > 0 || games.length > 0;
  $('go-on').hidden = !games.length;
  if (games.length) $('go-on').lastElementChild.textContent = `${whoPlays(games[0])}, ${howFar(games[0])}`;
  $('play').classList.toggle('go', !games.length);
  $('play').firstElementChild.textContent = games.length ? 'New game' : 'Play';
  $('left-open').hidden = games.length < 2;
  $('left-open').textContent = plural(games.length - 1, 'more unfinished game', 'more unfinished games');
  $('sound').setAttribute('aria-pressed', sound.effectsOn);
}
$('sound').addEventListener('click', () => {
  sound.effectsOn = !sound.effectsOn;
  if (sound.effectsOn) sound.play('keep');
  drawHome();
});
$('go-on').addEventListener('click', () => open('table'));
$('play').addEventListener('click', () => open('new'));
$('book-open').addEventListener('click', () => open('book'));
$('help-open').addEventListener('click', () => open('help'));
$('left-open').addEventListener('click', () => open('left'));
$('fair-open').addEventListener('click', () => open('check'));
$('seal-open').addEventListener('click', () => open(`check/${now().games[0].id}`));
$('scores-open').addEventListener('click', () => open('all'));

function drawLeft() {
  $('left-list').replaceChildren(
    ...now().games.map((game) =>
      make(
        'li',
        {},
        make('button', { type: 'button', className: 'played', onclick: () => goOn(game.id) }, make('small', { textContent: howFar(game) }), make('span', { textContent: whoPlays(game) })),
        make('button', { type: 'button', textContent: 'Remove', ariaLabel: `Remove the game of ${whoPlays(game)}`, onclick: () => forget(game) }),
      ),
    ),
  );
}
function goOn(id) {
  put(({ games }) => ({ games: [...games.filter((g) => g.id === id), ...games.filter((g) => g.id !== id)] }));
  location.replace('#table');
}
function forget(game) {
  put(({ games }) => ({ games: games.filter((g) => g.id !== game.id) }));
  show();
  toast('Game removed.', 'Undo', () => {
    put(({ games }) => ({ games: [...games.filter((g) => g.id !== game.id), game] }));
    show();
  });
}

function drawAll() {
  const [game] = now().games;
  const { sheets } = standing(game);
  drawSheets($('all-sheet'), game.players.map((p, i) => ({ ...p, ...sheets[i], full: true })));
}
$('restart').addEventListener('click', () => {
  // The one on the table is not lost: it is among the unfinished.
  void begin(now().games[0].players, true);
});

// ---- who plays ----

let people = [];
let level = null;
function startLineup() {
  const { lineup } = now();
  people = (lineup ?? []).filter((p) => !p.phone).map((p) => p.name);
  level = lineup?.find((p) => p.phone)?.phone ?? null;
  $('name').value = '';
  $('name-wrong').textContent = '';
  drawNew();
}

/** The names to offer: those who played on this phone, then those in the book. */
function knownNames() {
  const names = new Map();
  for (const name of [...now().names, ...store.games().flatMap((g) => g.players.filter((p) => !p.phone).map((p) => p.name))])
    if (!['no name', 'phone'].includes(keyOf(name)) && !names.has(keyOf(name))) names.set(keyOf(name), name);
  return [...names.values()];
}

function drawNew() {
  const taken = new Set(people.map(keyOf));
  $('lineup').replaceChildren(
    ...people.map((name, i) =>
      make('li', {}, make('span', { textContent: name }), make('button', { type: 'button', className: 'icon', textContent: '×', ariaLabel: `Take ${name} out`, onclick: () => (people.splice(i, 1), drawNew(), $('start').focus()) })),
    ),
  );
  const full = people.length >= MOST;
  $('known').replaceChildren(
    ...knownNames()
      .filter((name) => !taken.has(keyOf(name)))
      .slice(0, 12)
      .map((name) => make('button', { type: 'button', textContent: `+ ${name}`, disabled: full, ariaLabel: `Add ${name}`, onclick: () => (people.push(name), drawNew()) })),
  );
  $('add').hidden = full;
  const choices = $('phone').querySelector('.choices');
  const picked = document.activeElement?.closest?.('.choices') && document.activeElement.value;
  choices.replaceChildren(
    ...[{ id: '', name: 'No' }, ...LEVELS].map(({ id, name }) =>
      make('label', {}, make('input', { type: 'radio', name: 'level', value: id, checked: (level ?? '') === id, onchange: () => ((level = id || null), drawNew()) }), make('span', { textContent: name })),
    ),
  );
  if (picked !== undefined && picked !== false) choices.querySelector(`[value="${picked}"]`)?.focus();
  const average = LEVELS.find((l) => l.id === level)?.average;
  $('phone-note').textContent = average ? `It scores about ${average} a game on average.` : '';
  const names = [...people, ...(level ? ['the phone'] : [])];
  $('start').lastElementChild.textContent = names.length > 1 ? listed(names) : (names[0] ?? 'Add a name first');
}

$('add').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('name').value.trim().replace(/\s+/g, ' ');
  const taken = people.some((p) => keyOf(p) === keyOf(name));
  const phones = keyOf(name) === 'phone';
  $('name-wrong').textContent = !name ? 'Type a name, like Nina.' : phones ? 'Phone is the name of the phone itself. Add a letter.' : taken ? `${name} plays already. Add a letter to tell two apart.` : '';
  const wrong = !name || phones || taken;
  $('name').setAttribute('aria-invalid', wrong);
  if (wrong) return;
  people.push(name);
  $('name').value = '';
  $('name').setAttribute('aria-invalid', 'false');
  drawNew();
  $('name').focus();
});

$('start').addEventListener('click', () => {
  // A name typed and not yet added is meant to play.
  $('name-wrong').textContent = '';
  if ($('name').value.trim() && people.length < MOST) $('add').requestSubmit();
  if ($('name-wrong').textContent) return;
  if (!people.length) {
    $('name-wrong').textContent = 'Type a name, like Nina.';
    $('name').setAttribute('aria-invalid', 'true');
    return $('name').focus();
  }
  void begin([...people.map((name) => ({ name })), ...(level ? [{ name: 'Phone', phone: level }] : [])], true);
});

let beginning = false;
async function begin(players, replace) {
  if (beginning) return;
  beginning = true;
  const seed = newSeed();
  const seal = await sealOf(seed);
  const day = new Date();
  const date = [day.getFullYear(), day.getMonth() + 1, day.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  const several = players.filter((p) => !p.phone).length > 1;
  const game = { ...newGame({ id: crypto.randomUUID(), date, seed, seal, players }), ready: !several };
  put(({ games, names }) => ({
    // One with no throw in it yet makes way.
    games: [game, ...games.filter((g) => g.turns.length)],
    over: null,
    lineup: players,
    names: [...new Map([...players.filter((p) => !p.phone).map((p) => p.name), ...names].map((name) => [keyOf(name), name])).values()].slice(0, 30),
  }));
  beginning = false;
  if (replace) location.replace('#table');
  else open('table');
  if (location.hash === '#table') show();
}

// ---- the end of a game ----

/** Writes a finished game down for the book before anything of its end is shown. */
function finish(game) {
  const data = recordOf(game);
  if (now().games.some((g) => g.id === game.id))
    put(({ games, out }) => ({ games: games.filter((g) => g.id !== game.id), over: { id: game.id, data }, out: { ...out, [game.id]: { data } } }));
  void store.send();
  location.replace('#over');
}

function drawOver() {
  const { id, data } = now().over;
  const { players } = readGame({ id, data });
  const won = players.filter((p) => p.won);
  const alone = players.length === 1;
  $('over-title').textContent = alone ? players[0].name : won.length > 1 ? 'A tie' : `${won[0].name} wins`;
  fit($('over-title'), 7);
  $('over-total').textContent = Math.max(...players.map((p) => p.total));
  $('over-list').hidden = alone;
  $('over-list').replaceChildren(...totals(players));
  // Told only when the whole book was read: a best is one that no other game beats.
  const others = store.games().filter((g) => g.id !== id);
  const best = Math.max(...others.flatMap((g) => g.players.filter((p) => !p.phone).map((p) => p.total)));
  const top = Math.max(...players.filter((p) => !p.phone).map((p) => p.total));
  $('over-note').textContent = store.state !== 'whole' || !others.length ? '' : top > best ? `A new best. The old one was ${number(best)}.` : alone ? `The best in the book is ${number(best)}.` : '';
  const out = now().out[id];
  // Not on its way and not in what was read of the book: it was taken out, or the book is not read yet.
  const there = store.games().some((g) => g.id === id);
  $('over-saved').textContent = !out ? (there ? 'In the score book.' : store.state === 'whole' ? 'Not in the score book any more.' : '') : out.why ? `The score book did not take it: ${out.why} It stays on this phone.` : store.signedOut ? 'Kept on this phone until you sign in again.' : store.full ? `Kept on this phone until there is room. ${store.full}` : 'Kept on this phone. Going into the score book …';
  $('again').lastElementChild.textContent = alone ? '' : `${nextPlayers()[0].name} starts`;
}
/** Another goes first next time. */
const nextPlayers = () => {
  const players = now().over.data.players.map(({ name, phone }) => (phone ? { name, phone } : { name }));
  return [...players.slice(1), players[0]];
};

let told = null; // the game whose end was announced
/** Announces the end of a game once, and has the dice of the end fall when they do not lie there already. */
function celebrate() {
  const { id, data } = now().over;
  if (told !== id) {
    told = id;
    const { players } = readGame(now().over);
    const won = players.filter((p) => p.won);
    if (!won.length || won.some((p) => !p.phone)) sound.play('win');
    buzz([30, 50, 30, 50, 90]);
    settle($('over'), { quiet: 600 });
    say(`The game is over. ${players.map((p) => `${p.name} ${p.total}`).join(', ')}.`);
  }
  if (!stage || stage.heaped) return;
  if (less.matches) stage.lay(data.turns?.at(-1)?.slice(0, 5).split('').map(Number) ?? [5, 3, 6, 2, 4], [], { rack: false });
  else void stage.pour(36, ask('poured', 5000));
}
$('over').addEventListener('pointerdown', () => stage && stage.hurry());
$('again').addEventListener('click', () => void begin(nextPlayers(), true));
$('over-sheet').addEventListener('click', () => open(`game/${now().over.id}`));
$('over-check').addEventListener('click', () => open(`check/${now().over.id}`));
$('over-home').addEventListener('click', () => {
  put(() => ({ over: null }));
  location.replace('#');
});

// ---- start ----

onOther(() => (on === 'table' ? table.flying || show() : show()));

const bytes = Uint8Array.from(atob(shoulders), (c) => c.charCodeAt(0));
await new FontFace('Shoulders', bytes).load().then(
  (font) => document.fonts.add(font),
  () => {}, // the phone's own heavy letters serve
);
drawHelp();
show();
void startStage();
void store.load();
