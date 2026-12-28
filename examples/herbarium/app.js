import { handroll } from '/_handroll/client.js';
import { createSound } from '/_handroll/lib/sound@1.0.0/index.js';
import { albumLine, card, openAlbum, plural, refresh, sofar } from './album.js';
import { fit, spot, towards } from './board.js';
import { dayOf, dealNamed } from './deals.js';
import { flowerById, picture } from './flowers.js';
import { behind, load, save } from './keep.js';
import { LAYOUTS } from './layouts.js';
import { count, heldBy, isFree, pairsOf, play, replay } from './rules.js';

const $ = (id) => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
/** The end of a sheet takes no tap until none has come for this long, in milliseconds: those were meant for the tiles. */
const WAIT = 1100;

const sound = createSound({
  lift: { hz: 520, s: 0.07, wave: 'triangle', gain: 0.14 },
  press: { hz: [392, 587], s: 0.26, wave: 'triangle', gain: 0.18 },
  held: { hz: 170, to: 130, s: 0.09, wave: 'triangle', gain: 0.16 },
  mix: { hz: 2200, to: 900, s: 0.22, noise: 1, gain: 0.1 },
  won: { hz: [392, 494, 587, 784, 988], s: 1, wave: 'triangle', gain: 0.18, hold: 0.5 },
});

let kept = load();
let deal; // what the name of the deal on the table stands for
let tables; // every table from the deal to now: undo is the one before
let size;
let chosen = null; // the place of the tile picked up
let way; // what the worker found for this table: pairs, null for none, undefined while it looks or when it gave up
let back = 0; // with no way on, how many moves back there was one
let thought = false;
let asked = 0;
let hintWaits = false;
let hinted; // the table last helped with: asking twice there is one hint

const game = () => (kept.games[kept.on] ??= { moves: [], hints: 0 });
const now = () => tables.at(-1);
const nameOf = (i) => flowerById.get(now()[i]).name;
/** A day's sheet by its date. */
const dayName = (day) => (day === dayOf(new Date()) ? 'Today’s sheet' : new Date(`${day}T12:00`).toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long' }));
const titleOf = ({ sheet, day, layout }) => (sheet ? `Sheet ${sheet}` : day ? dayName(day) : layout.name);
/** The same, short enough to stand beside the name of the game. */
const shortTitle = (d) => (d.day && d.day !== dayOf(new Date()) ? new Date(`${d.day}T12:00`).toLocaleDateString('en', { weekday: 'short', day: 'numeric', month: 'short' }) : titleOf(d));

// ---------- The deal on the table ----------

function open() {
  deal = dealNamed(kept.on);
  if (!deal) {
    kept.on = `s${kept.sheet}`;
    deal = dealNamed(kept.on);
  }
  const g = game();
  tables = replay(deal.layout, deal.table, g.moves);
  g.moves.length = tables.length - 1;
  chosen = null;
}

let warned = false;
/** Keeps and draws the table as it now is. */
function changed() {
  if (!save(kept) && !warned) {
    warned = true;
    label({ text: 'This browser keeps nothing for the app, so this table is lost when you close it.' });
  }
  draw();
  think();
}

/**
 * Takes over what another window has saved since, and answers whether there was nothing. Everything that changes a table
 * asks this first: an old copy written over a newer one would lose the moves made there.
 */
function fresh() {
  if (!behind()) return true;
  kept = load();
  show();
  return false;
}

/** Puts the kept deal on the table. */
function show({ dealt = false } = {}) {
  open();
  document.documentElement.style.setProperty('--own-table', deal.layout.table);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(document.documentElement).backgroundColor);
  build();
  draw();
  think();
  if (game().won) return ended();
  $('won').hidden = true;
  $('after').hidden = true;
  $('bar').hidden = false;
  if (dealt) dealOut();
  if (!stuck()) greet();
}

function greet() {
  if (kept.met || game().moves.length) label({ name: deal.layout.name, text: game().moves.length ? 'Just as you left it.' : `${plural(deal.flowers.length, 'kind', 'kinds')} of flower, and it can all be cleared.` });
  else {
    label({});
    $('empty').hidden = false;
    $('label-words').hidden = true;
  }
}

function playDeal(name) {
  if (!fresh()) return;
  const from = kept.on;
  kept.on = name;
  if (kept.games[name]?.won) delete kept.games[name];
  game();
  save(kept);
  show({ dealt: name !== from || !game().moves.length });
  $('say').textContent = `${titleOf(deal)}, ${deal.layout.name}.`;
}

function startAgain() {
  if (!fresh()) return;
  const name = kept.on;
  const before = kept.games[name];
  kept.games[name] = { moves: [], hints: 0 };
  save(kept);
  show({ dealt: true });
  if (!before.moves.length || before.won) return;
  label({
    name: 'Started again',
    text: `You had taken ${plural(pairsTaken(before), 'pair', 'pairs')}.`,
    action: 'Go back to it',
    act: () => {
      if (!fresh() || kept.on !== name) return;
      kept.games[name] = before;
      save(kept);
      show();
    },
  });
}

const mixesIn = (g) => g.moves.filter((move) => move.mix !== undefined).length;
const pairsTaken = (g) => g.moves.length - mixesIn(g);

const pick = (id) => `p-${id}-${kept.picks[id] ?? 1}`;

// ---------- Playing ----------

function tap(i) {
  if (!fresh() || game().won || now()[i] === null) return;
  unlight();
  const held = heldBy(deal.layout, now(), i);
  if (held) {
    sound.play('held');
    for (const k of held.tiles) tiles[k].classList.add('holds');
    if (!calm.matches) tiles[i].animate({ translate: ['0', '-5px', '5px', '-3px', '0'] }, 240);
    label({ name: `${nameOf(i)} is held`, text: held.why === 'under' ? 'Something lies on it. Take that away first.' : 'It has a tile on both sides. Its left or its right must be open.' });
    return;
  }
  if (chosen === null || now()[chosen] !== now()[i]) {
    chosen = i;
    sound.play('lift');
    draw();
    label({ flower: now()[i], text: 'Now tap another one.' });
  } else if (chosen === i) {
    chosen = null;
    draw();
    greetQuietly();
  } else take([chosen, i]);
}
const greetQuietly = () => label({ text: 'Put back. Tap two flowers that are the same.' });

function take([a, b]) {
  const id = now()[a];
  const focused = document.activeElement === tiles[a] || document.activeElement === tiles[b];
  const from = [a, b].map((i) => tiles[i].getBoundingClientRect());
  tables.push(play(deal.layout, now(), [a, b]));
  game().moves.push([a, b]);
  chosen = null;
  kept.met = true;
  if (!count(now())) win();
  changed();
  if (game().won) return ended({ fly: [id, from] });
  sound.play('press');
  // The sentence with a flower's first pair; with its second, that no more of it are to come.
  label({ flower: id, text: now().includes(id) ? flowerById.get(id).says : 'That was the last pair of them here.' });
  fly(id, from);
  if (focused) focusOn(b);
  stuck();
}

function undo() {
  goBack(1);
}
function goBack(n) {
  if (!fresh() || game().won || tables.length < 2) return;
  const before = now();
  tables.length = Math.max(1, tables.length - n);
  game().moves.length = tables.length - 1;
  chosen = null;
  unlight();
  changed();
  sound.play('lift');
  if (!calm.matches) now().forEach((t, i) => t !== before[i] && t !== null && tiles[i].animate({ opacity: [0, 1], scale: [1.15, 1] }, 200));
  if (!stuck()) label({ name: 'Undone', text: tables.length > 1 ? `${plural(tables.length - 1, 'step', 'steps')} from the start.` : 'This is how the sheet began.' });
}

function shuffleLeft() {
  if (!fresh() || game().won) return;
  const move = { mix: crypto.getRandomValues(new Uint32Array(1))[0] };
  tables.push(play(deal.layout, now(), move));
  game().moves.push(move);
  chosen = null;
  unlight();
  changed();
  sound.play('mix');
  if (!calm.matches) now().forEach((t, i) => t !== null && tiles[i].animate({ scale: ['0 1', '1 1'] }, { duration: 260, easing: 'ease-out' }));
  stuck();
  label({ name: 'Shuffled', text: 'What is left can all be cleared. Undo takes you back to how it was.' });
}

/** With no pair to take, says so and lights the two ways on. */
function stuck() {
  const none = !game().won && !pairsOf(deal.layout, now()).length;
  $('undo').classList.toggle('wanted', none);
  $('mix').classList.toggle('wanted', none);
  if (none) label({ name: 'No two free flowers match', text: 'Undo as far as you like, or shuffle what is left.' });
  return none;
}

function win() {
  const g = game();
  g.won = true;
  const has = sofar()?.pressed ?? new Map();
  g.fresh = deal.flowers.filter((id) => !has.has(id));
  if (deal.sheet) kept.sheet = Math.max(kept.sheet, deal.sheet + 1);
  if (deal.nth) kept.picks[deal.layout.id] = deal.nth + 1;
  const mixes = mixesIn(g);
  const data = { deal: kept.on, layout: deal.layout.id, pairs: pairsTaken(g), hints: g.hints, shuffles: mixes, flowers: deal.flowers, ...(deal.day && { day: deal.day }) };
  void keepSheet(data);
}

/** Makes a record of a cleared sheet. One that cannot be made now is owed, and made when the app is opened again. */
async function keepSheet(data) {
  try {
    await handroll.records.create('sheet', data);
  } catch (error) {
    owe(data);
    // Signed out: the label says that, and what to do about it.
    if (error.status !== 401) label({ name: 'Not saved yet', text: 'This sheet is kept on this phone, and saved when you open the app again.' });
    return;
  }
  await catchUp();
}
/** Another window's save since is taken in first, as this is no move of the player's. */
function owe(data) {
  if (behind()) kept = load();
  const text = JSON.stringify(data);
  if (!kept.owed.some((one) => JSON.stringify(one) === text)) kept.owed.push(data);
  save(kept);
}
/** Tries the sheets owed, each once. */
async function payBack() {
  for (const data of kept.owed) {
    try {
      await handroll.records.create('sheet', data);
    } catch {
      return;
    }
    if (behind()) kept = load();
    const text = JSON.stringify(data);
    kept.owed = kept.owed.filter((one) => JSON.stringify(one) !== text);
    save(kept);
  }
}

/** The end of a sheet: its flowers, and the way on, which waits until no tap meant for the tiles can reach it. */
function ended({ fly: flown } = {}) {
  const g = game();
  if (flown) {
    sound.play('won');
    fly(...flown);
  }
  $('won-title').textContent = `${titleOf(deal)} cleared`;
  const mixes = mixesIn(g);
  const help = [g.hints && plural(g.hints, 'hint', 'hints'), mixes && plural(mixes, 'shuffle', 'shuffles')].filter(Boolean);
  $('won-how').textContent = `${plural(pairsTaken(g), 'pair', 'pairs')} pressed, ${help.length ? `with ${help.join(' and ')}` : 'with no help'}.`;
  const cards = deal.flowers.map((id) => {
    const flower = flowerById.get(id);
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'won';
    const picture = card(flower, 'span');
    if (g.fresh?.includes(id)) {
      const mark = document.createElement('span');
      mark.className = 'new';
      mark.textContent = 'New';
      picture.append(mark);
    }
    el.append(picture, flower.name);
    el.setAttribute('aria-pressed', 'false');
    el.onclick = () => {
      for (const other of cards) other.setAttribute('aria-pressed', String(other === el));
      label({ flower: id, text: flower.says });
    };
    return el;
  });
  $('won-flowers').style.setProperty('--cols', cards.length > 6 ? 4 : 3);
  $('won-flowers').replaceChildren(...cards);
  const next = deal.nth ? pick(deal.layout.id) : `s${kept.sheet}`;
  const to = dealNamed(next);
  $('next').textContent = to.sheet ? `Sheet ${to.sheet}: ${to.layout.name}` : `Another ${to.layout.name}`;
  $('next').onclick = () => playDeal(next);
  const fresh = g.fresh?.length ?? 0;
  label({ name: fresh ? `${plural(fresh, 'new flower', 'new flowers')} for your herbarium` : 'Well pressed', text: 'Tap a flower to read about it.' });
  $('won').hidden = false;
  $('won').scrollTop = 0;
  $('bar').hidden = true;
  $('after').hidden = false;
  if (!flown) return;
  $('won').inert = $('after').inert = true;
  if (!calm.matches) {
    $('won').animate({ opacity: [0, 1] }, { duration: 300, delay: 250, fill: 'backwards' });
    cards.forEach((el, i) => el.animate({ opacity: [0, 1], scale: [0.5, 1] }, { duration: 260, delay: 300 + i * 35, easing: 'ease-out', fill: 'backwards' }));
  }
  petals();
  let timer;
  const wait = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      removeEventListener('pointerdown', wait, true);
      $('won').inert = $('after').inert = false;
      $('next').focus({ preventScroll: true });
    }, WAIT);
  };
  addEventListener('pointerdown', wait, true);
  wait();
}

/** Petals in the sheet's own colours, down over its end. */
function petals() {
  if (calm.matches) return;
  const { width, height } = $('fly').getBoundingClientRect();
  for (let i = 0; i < 36; i++) {
    const el = document.createElement('div');
    el.className = 'petal';
    el.style.background = flowerById.get(deal.flowers[i % deal.flowers.length]).ground;
    const x = Math.random() * width;
    const turn = Math.random() * 360;
    $('fly').append(el);
    el.animate(
      [
        { translate: `${x}px -40px`, rotate: `${turn}deg` },
        { translate: `${x + Math.random() * 120 - 60}px ${height - 24}px`, rotate: `${turn + 300}deg`, opacity: 1, offset: 0.9 },
        { translate: `${x}px ${height}px`, rotate: `${turn + 330}deg`, opacity: 0 },
      ],
      { duration: 1500 + Math.random() * 1400, delay: Math.random() * 700, fill: 'backwards', easing: 'linear' },
    ).onfinish = () => el.remove();
  }
}

// ---------- The way on ----------

const thinker = new Worker('think.js', { type: 'module' });
thinker.onerror = () => {
  thought = true;
  if (hintWaits) hint();
};
thinker.onmessage = ({ data }) => {
  if (data.id !== asked) return;
  ({ way, back } = data);
  thought = true;
  if (hintWaits) hint();
};
function think() {
  asked++;
  way = undefined;
  thought = hintWaits = false;
  if (!game().won) thinker.postMessage({ id: asked, layout: deal.layout.id, tables });
}

function hint() {
  if (!fresh() || game().won) return;
  hintWaits = !thought;
  if (hintWaits) return;
  unlight();
  chosen = null;
  draw();
  if (stuck()) return;
  if (way === null) {
    label({ name: 'No way on from here', text: `Go back ${plural(back, 'step', 'steps')}, or shuffle.`, action: 'Go back', act: () => goBack(back) });
    return;
  }
  const pair = way?.[0] ?? pairsOf(deal.layout, now())[0];
  if (hinted !== asked) {
    hinted = asked;
    game().hints++;
    save(kept);
  }
  for (const i of pair) tiles[i].classList.add('lit');
  label({ flower: now()[pair[0]], text: way ? 'These two match, and the rest can be cleared after them.' : 'These two match.' });
}

function unlight() {
  for (const el of tiles) el.classList.remove('lit', 'holds');
}

// ---------- Drawing ----------

let tiles = [];

function build() {
  tiles = deal.layout.places.map((p, i) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = p.z % 2 ? 'tile odd' : 'tile';
    el.append(new Image());
    el.firstChild.alt = '';
    el.draggable = false;
    el.onclick = () => tap(i);
    return el;
  });
  $('table').replaceChildren(...tiles);
  measure();
}

function measure() {
  const { width, height } = $('table').getBoundingClientRect();
  size = fit(deal.layout, width, height);
  for (const el of [$('table'), $('fly')])
    for (const [name, value] of [
      ['--w', size.w],
      ['--h', size.h],
      ['--t', size.t],
    ])
      el.style.setProperty(name, `${value}px`);
  deal.layout.places.forEach((p, i) => {
    const { x, y } = spot(size, p);
    tiles[i].style.left = `${x}px`;
    tiles[i].style.top = `${y}px`;
  });
}

function dress(el, id) {
  if (el.dataset.flower === id) return;
  const flower = flowerById.get(id);
  el.dataset.flower = id;
  el.style.setProperty('--ground', flower.ground);
  el.firstChild.src = picture(flower);
}

function draw() {
  const t = now();
  $('table').classList.toggle('dim', kept.set.dim);
  tiles.forEach((el, i) => {
    el.hidden = t[i] === null;
    if (t[i] === null) return;
    dress(el, t[i]);
    const free = isFree(deal.layout, t, i);
    el.classList.toggle('held', !free);
    el.classList.toggle('chosen', chosen === i);
    el.setAttribute('aria-label', `${nameOf(i)}, ${free ? 'free' : 'held'}`);
    el.setAttribute('aria-pressed', String(chosen === i));
    el.tabIndex = -1;
  });
  const first = chosen ?? t.findIndex((_, i) => isFree(deal.layout, t, i));
  if (first >= 0) tiles[first].tabIndex = 0;
  $('title').textContent = shortTitle(deal);
  $('left').textContent = game().won ? '' : `${plural(count(t) / 2, 'pair', 'pairs')} left`;
  $('undo').disabled = tables.length < 2;
}

/** The label under the table: what was just pressed, or what to do next. It never covers a tile or changes its height. */
function label({ flower, name = flower && flowerById.get(flower).name, text = '', action, act }) {
  $('empty').hidden = true;
  $('label-words').hidden = false;
  $('label-picture').hidden = !flower;
  if (flower) {
    $('label').style.setProperty('--ground', flowerById.get(flower).ground);
    $('label-picture').src = picture(flowerById.get(flower));
  }
  $('label-name').textContent = name ?? '';
  $('label-text').textContent = text;
  $('label-do').hidden = !action;
  $('label-do').textContent = action ?? '';
  $('label-do').onclick = act ?? null;
  $('say').textContent = [name, text].filter(Boolean).join('. ');
}

/** The two tiles go down to the label, which names them. They are pictures only: the table takes the next tap at once. */
function fly(id, from) {
  if (calm.matches) return;
  const box = $('fly').getBoundingClientRect();
  const to = $('label').getBoundingClientRect();
  for (const rect of from) {
    const el = document.createElement('div');
    el.className = 'tile';
    el.append(new Image());
    dress(el, id);
    const x = rect.left - box.left;
    const y = rect.top - box.top;
    $('fly').append(el);
    el.animate(
      [
        { translate: `${x}px ${y}px`, scale: 1, opacity: 1 },
        { translate: `${x}px ${y - 10}px`, scale: 1.14, opacity: 1, offset: 0.3 },
        { translate: `${to.left - box.left + 6}px ${to.top - box.top}px`, scale: 0.6, opacity: 0.2 },
      ],
      { duration: 460, easing: 'ease-in-out' },
    ).onfinish = () => el.remove();
  }
}

function dealOut() {
  if (calm.matches) return;
  deal.layout.places.forEach((p, i) => tiles[i].animate({ opacity: [0, 1], translate: ['0 -24px', '0 0'] }, { duration: 220, delay: p.z * 110 + p.y * 12, easing: 'ease-out', fill: 'backwards' }));
}

// ---------- Keyboard ----------

function focusOn(near) {
  const free = tiles.flatMap((_, i) => (isFree(deal.layout, now(), i) ? [i] : []));
  const [p, far] = [deal.layout.places, (i) => Math.hypot(p[i].x - p[near].x, p[i].y - p[near].y)];
  const [to] = free.sort((a, b) => far(a) - far(b));
  if (to !== undefined) tiles[to].focus();
}
$('table').addEventListener('keydown', (event) => {
  const i = tiles.indexOf(document.activeElement);
  if (i < 0 || !event.key.startsWith('Arrow')) return;
  event.preventDefault();
  const to = towards(
    deal.layout,
    tiles.flatMap((_, k) => (isFree(deal.layout, now(), k) ? [k] : [])),
    i,
    event.key,
  );
  if (to !== undefined) tiles[to].focus();
});

// ---------- The menu ----------

const state = (name) => (kept.games[name]?.moves.length && !kept.games[name].won ? 'Not finished' : '');

function openMenu() {
  if (!fresh()) return;
  const { layout } = dealNamed(`s${kept.sheet}`);
  const today = dayOf(new Date());
  $('sheets-name').textContent = `Sheet ${kept.sheet}`;
  $('sheets-how').textContent = state(`s${kept.sheet}`) || layout.name;
  $('today-how').textContent = sofar()?.days.has(today) || kept.games[`d${today}`]?.won ? 'Cleared. Play it again' : state(`d${today}`) || new Date().toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long' });
  $('days').replaceChildren(
    ...Array.from({ length: 7 }, (_, i) => {
      const date = new Date();
      date.setDate(date.getDate() - 6 + i);
      const day = dayOf(date);
      const done = Boolean(sofar()?.days.has(day));
      const el = document.createElement('button');
      el.type = 'button';
      el.className = done ? 'done' : '';
      const number = document.createElement('b');
      number.textContent = date.getDate();
      const weekday = document.createElement('span');
      weekday.textContent = date.toLocaleDateString('en', { weekday: 'short' });
      el.append(weekday, number);
      if (done) {
        const mark = document.createElement('span');
        mark.className = 'unseen';
        mark.textContent = 'cleared';
        weekday.className = 'unseen';
        el.prepend('✓');
        el.append(mark);
      }
      el.onclick = () => from(() => playDeal(`d${day}`));
      return el;
    }),
  );
  const { cleared = 0, alone = 0, pairs = 0, streak = 0 } = sofar() ?? {};
  $('streak').textContent = streak > 1 ? `${streak} days in a row` : streak ? 'One day cleared. Tomorrow makes two in a row.' : 'Clear a day’s sheet to begin a row of days.';
  $('sofar').replaceChildren(
    ...[
      [cleared, 'sheets cleared'],
      [alone, 'with no help'],
      [pairs, 'pairs pressed'],
    ].map(([n, what]) => {
      const box = document.createElement('div');
      const [dt, dd] = [document.createElement('dt'), document.createElement('dd')];
      dt.textContent = what;
      dd.textContent = sofar() ? n.toLocaleString() : '–';
      box.append(dt, dd);
      return box;
    }),
  );
  $('album-how').textContent = albumLine();
  $('dim').checked = kept.set.dim;
  $('sound').checked = sound.effectsOn;
  $('layouts').replaceChildren(
    ...LAYOUTS.map((one) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.style.setProperty('--own', one.table);
      el.append(plan(one), one.name);
      const small = document.createElement('small');
      small.textContent = state(pick(one.id)) || plural(one.places.length, 'tile', 'tiles');
      el.append(small);
      el.onclick = () => from(() => playDeal(pick(one.id)));
      return el;
    }),
  );
  openDialog($('menu'));
  $('menu').scrollTop = 0;
}

/** A layout seen from above, small: the tiles paler the higher they lie. */
function plan({ places, across, down }) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `-0.2 -0.2 ${across * 2 + 0.4} ${down * 2.4 + 0.4}`);
  svg.setAttribute('aria-hidden', 'true');
  for (const { x, y, z } of places) {
    const tile = document.createElementNS(NS, 'rect');
    for (const [name, value] of Object.entries({ x, y: y * 1.2, width: 2, height: 2.4, rx: 0.3, 'fill-opacity': Math.min(1, 0.4 + z * 0.2) })) tile.setAttribute(name, value);
    svg.append(tile);
  }
  return svg;
}

const from = (act) => {
  $('menu').close();
  act();
};
$('open-menu').onclick = $('after-menu').onclick = openMenu;
$('undo').onclick = undo;
$('hint').onclick = hint;
$('mix').onclick = shuffleLeft;
$('sheets').onclick = () => from(() => playDeal(`s${kept.sheet}`));
$('today').onclick = () => from(() => playDeal(`d${dayOf(new Date())}`));
$('again').onclick = () => from(startAgain);
$('open-album').onclick = () => from(() => (openAlbum(), openDialog($('album'))));
$('dim').onchange = () => {
  if (!fresh()) return;
  kept.set.dim = $('dim').checked;
  save(kept);
  draw();
};
$('sound').onchange = () => (sound.effectsOn = $('sound').checked);
/** The phone's Back closes an open dialog: opening one is a step in the page's history, and closing it takes the step back. */
function openDialog(dialog) {
  if (!history.state?.open) history.pushState({ open: true }, '');
  dialog.showModal();
}
if (history.state?.open) history.replaceState(null, '');
addEventListener('popstate', () => document.querySelector('dialog[open]')?.close());
for (const dialog of document.querySelectorAll('dialog')) {
  dialog.addEventListener('close', () => !document.querySelector('dialog[open]') && history.state?.open && history.back());
  dialog.querySelector('.close').onclick = () => dialog.close();
  dialog.addEventListener('click', (event) => event.target === dialog && dialog.close());
}

handroll.on('write-failed', ({ request }) => {
  // Only owed here: saved again from this handler, a write refused for good would come back for ever.
  if (request?.body?.data?.deal) owe(request.body.data);
  label({ name: 'A sheet was not saved', text: 'It is kept on this phone, and tried again when you open the app.' });
});
const signIn = () => location.assign('/install');
$('sign-in').onclick = signIn;
handroll.on('auth-required', () => {
  $('sign-in').hidden = $('dot').hidden = false;
  label({ name: 'This phone is signed out', text: 'Cleared sheets wait here.', action: 'Sign in', act: signIn });
});
handroll.on('change', () => void catchUp());
addEventListener('storage', () => fresh());
new ResizeObserver(measure).observe($('table'));

// ---------- Opening ----------

show();
save(kept);
void payBack().then(catchUp);

/**
 * Reads the records, and goes on after the last sheet cleared on any phone: a new one, one whose browser forgot, or one
 * left open while another was played. A table already begun stays.
 */
async function catchUp() {
  await refresh();
  const next = sofar()?.sheet ?? 1;
  if (next <= kept.sheet || !fresh()) return;
  const idle = deal.sheet && deal.sheet < next && !game().moves.length;
  kept.sheet = next;
  save(kept);
  if (idle) playDeal(`s${next}`);
}
