// Marmalanche's screens: the rules are in sim.js, the drawing in scene.js, what is kept in store.js. One thumb plays it. A tap
// or a slide on the street chooses a step, a button of the deck chooses a stall or an improvement, and only the one big
// button buys, so that no tap on the street ever costs anything.
import { handroll } from '/_handroll/client.js';
import { createLoop } from '/_handroll/lib/loop@1.0.1/index.js';
import { drag } from '/_handroll/lib/pointer@1.1.0/index.js';
import { settle } from '/_handroll/lib/settle@1.0.1/index.js';
import { CLOTH, COLS, FRUIT, HZ, RECIPES, ROWS, STALLS, STREETS } from './data.js';
import shrikhand from './font.js';
import { createScene } from './scene.js';
import * as sim from './sim.js';
import { hear, music, sound, work } from './sounds.js';
import { counted, dayStreet, stars, streetSpill } from './spills.js';
import { local, makeStore } from './store.js';

const $ = (id) => document.getElementById(id);
const make = (tag, props = {}, ...children) => {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children.filter((c) => c !== null && c !== undefined));
  return el;
};
const icon = (name, cls = '') => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.setAttribute('class', cls);
  svg.setAttribute('aria-hidden', 'true');
  svg.append(use);
  return svg;
};
/** Writes only what is new: the street draws sixty times a second, and most of its numbers stay. */
const put = (el, text) => {
  if (el.textContent !== text) el.textContent = text;
};
const number = new Intl.NumberFormat();
const rules = new Intl.PluralRules('en');
const plural = (n, one, many) => `${number.format(n)} ${rules.select(n) === 'one' ? one : many}`;
const fruits = (type, n) => plural(n, FRUIT[type].name.toLowerCase(), FRUIT[type].many);
const price = (n) => make('span', { className: 'price' }, icon('coin'), String(n));
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const dated = (iso, options) => new Intl.DateTimeFormat('en-GB', options).format(new Date(`${iso}T12:00:00`));
const weekday = (iso) => dated(iso, { weekday: 'long' });
const less = matchMedia('(prefers-reduced-motion: reduce)');

const street = $('street');
const store = makeStore(handroll, { changed, told: (words) => toast(words) });
let scene = null;
let pictures = {};

// ---- what is being played ----
let now = null; // {slot: a street's id or 'day', game, run, practice}
let picked = { cell: -1, type: null, stall: 0, side: -1 };
let paused = false;
let speed = Math.min(3, Math.max(1, local.get('speed', 1)));
let signedOut = false;

const demo = sim.newGame('corner');
/** The street behind the first screen: fruit that nobody stops. */
function rollDemo() {
  demo.cloth = CLOTH;
  demo.over = null;
  demo.through = {};
  if (!demo.lines.length && demo.fruit.length < 14)
    demo.lines = ['orange', 'lemon', 'cherry', 'orange', 'grape', 'pineapple', 'coconut'].map((type, i) => ({ type, n: [12, 8, 16, 10, 6, 3, 3][i], gap: [16, 21, 8, 19, 30, 60, 55][i], next: demo.tick + i * 25, gate: -1, tough: 1, turn: 0 }));
  sim.tick(demo);
}

function keep() {
  if (!now) return;
  const { slot, game, run, practice } = now;
  const how = store.keep(slot, { game: sim.pack(game), run, practice, saved: Date.now(), splashes: scene?.splashes ?? [] });
  if (how === 'full') toast('This phone will not store the game: it lasts until you close it.', 'store');
  if (how === 'elsewhere') fallBehind();
}
/** Another window has gone on with this game: this one stops, writes nothing, and takes over from there when it is wanted again. */
function fallBehind() {
  if (!now || now.behind) return;
  now.behind = true;
  hold(true);
  music.stop();
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
  openMenu();
}
function catchUp() {
  const held = kept(now.slot);
  now = null;
  if (held) open(held.slot, held);
  else goHome();
}
/** A game as it was kept, or nothing when what is there is not one. */
function kept(slot) {
  const held = store.game(slot);
  if (held?.game?.v !== 1 || !Array.isArray(held.game.fruit) || !Array.isArray(held.game.stalls)) return null;
  const game = sim.unpack(held.game);
  if (game.fruit.some((f) => !Object.hasOwn(FRUIT, f.type)) || game.stalls.some((x) => !Object.hasOwn(STALLS, x?.type))) return null;
  if (slot !== 'day' ? game.street !== slot : !/^\d{4}-\d{2}-\d{2}$/.test(game.street)) return null;
  return { slot, game, run: held.run, practice: held.practice === true, saved: held.saved, splashes: held.splashes };
}

const results = () => store.results();
const firstTry = (all, date) => all.days.get(date)?.get(store.me);
const winsOf = (all) => all.wins.get(store.me) ?? new Map();

function open(slot, held) {
  now = held;
  local.set('at', slot);
  unpick();
  hold(false);
  document.body.dataset.screen = 'play';
  street.tabIndex = 0;
  $('home').hidden = true;
  for (const id of ['top', 'next', 'deck', 'bucket']) $(id).hidden = false;
  scene?.setStreet(now.game);
  scene?.wash(held.splashes);
  scene?.step(now.game);
  layTray();
  paint();
  layout();
  if (now.game.over) finish();
  else {
    void handroll.wakeLock.request();
    music.play();
    $('street').focus({ preventScroll: true });
  }
}
/** Every way into a street comes through here. A game left unfinished there is gone on with, unless the player said to throw it away. */
function start(id, { day = false, gentle = false, practice = false, afresh = false } = {}) {
  const slot = day ? 'day' : id;
  const left = kept(slot);
  if (left && !left.game.over && !afresh) return open(slot, left);
  open(slot, { slot, game: sim.newGame(id, { day, gentle }), run: crypto.randomUUID(), practice, splashes: [] });
  keep();
}

function goHome() {
  if (now && !now.behind) keep();
  now = null;
  local.set('at', null);
  void handroll.wakeLock.release();
  music.stop();
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
  document.body.dataset.screen = 'home';
  street.tabIndex = -1; // there is nothing to choose on it yet
  for (const id of ['top', 'next', 'deck', 'bucket']) $(id).hidden = true;
  $('home').hidden = false;
  scene?.setStreet(demo);
  scene?.wash();
  scene?.choose({ game: demo });
  showHome();
  layout();
  $('home').scrollTop = 0;
}

function hold(on) {
  paused = on;
}

// ---- the first screen ----

const starRow = (n) => make('span', { className: 'stars', role: 'img', ariaLabel: `${n} of 3 stars` }, ...[1, 2, 3].map((i) => icon('star', i <= n ? '' : 'off')));

function board(list, date) {
  const tries = [...(results().days.get(date) ?? [])].sort((a, b) => b[1].stopped - a[1].stopped);
  list.replaceChildren(...tries.map(([who, t]) => make('li', { className: who === store.me ? 'me' : '' }, make('span', { textContent: store.nameOf(who) }), make('b', { textContent: number.format(t.stopped) }))));
  list.hidden = !tries.length;
}

function showHome() {
  if (now) return;
  const all = results();
  const wins = winsOf(all);
  // Each street keeps its own game, so none is lost to another.
  const halves = new Map(STREETS.map((s) => [s.id, kept(s.id)]).filter(([, held]) => held && !held.game.over));
  const half = [...halves.values()].sort((a, b) => b.saved - a.saved)[0];
  const on = $('on');
  on.hidden = !half;
  on.slot = half?.slot;
  if (!on.hidden) on.textContent = `Carry on: ${sim.streetOf(half.game).name}, spill ${Math.max(1, half.game.wave)}`;

  const date = today();
  const old = kept('day');
  const open = old && !old.game.over ? old : null;
  const late = open && open.game.street !== date;
  const shown = late ? open.game.street : date;
  const day = dayStreet(shown);
  put($('today-name'), late ? `${weekday(shown)}’s street` : 'Today’s street');
  put($('today-about'), `${dated(shown, { day: 'numeric', month: 'long' })}. ${day.twist.name}: ${day.twist.about.charAt(0).toLowerCase()}${day.twist.about.slice(1)}${firstTry(all, shown) ? '' : ' It goes on until the cloth is gone, and only your first try counts.'}`);
  board($('today-board'), shown);
  $('empty').hidden = !$('today-board').hidden;
  const mine = firstTry(all, shown);
  const going = open && open.game.street === shown;
  $('today').textContent = going ? `Carry on: ${plural(open.game.stopped, 'fruit', 'fruit')} stopped` : mine ? 'Practise it again' : 'Play today’s street';
  $('give-up').hidden = !late;
  $('give-up').textContent = open?.practice ? 'Leave this practice, and go on to today’s' : `Stop there with ${number.format(open?.game.stopped ?? 0)}, and go on to today’s`;

  // Somebody new starts with the first street: a day has one try that counts, and every kind of stall.
  $('card').classList.toggle('new', !wins.size && !all.days.get(shown)?.has(store.me));
  const at = [...document.querySelectorAll('.street')].indexOf(document.activeElement);
  $('streets').replaceChildren(
    ...STREETS.map((s, i) => {
      const won = wins.get(s.id);
      const shut = i > 0 && !wins.has(STREETS[i - 1].id) && !won;
      const button = make('button', { type: 'button', className: 'street', disabled: shut }, make('span', { textContent: String(i + 1) }), make('b', { textContent: s.name }), won ? starRow(won.stars) : make('span'), make('small', { textContent: shut ? `Keep the cloth on ${STREETS[i - 1].name} first.` : halves.has(s.id) ? `Left in spill ${Math.max(1, halves.get(s.id).game.wave)} of ${s.spills.length}. Tap to carry on.` : s.about }));
      button.addEventListener('click', () => {
        start(s.id, { gentle: $('gentle').checked });
      });
      return make('li', {}, button);
    }),
  );
  document.querySelectorAll('.street')[at]?.focus({ preventScroll: true });
  $('open-book').textContent = `Recipe book, ${all.recipes.get(store.me)?.size ?? 0} of ${Object.keys(RECIPES).length}`;
  const count = store.waiting();
  $('waiting').hidden = !count || signedOut;
  $('waiting').textContent = `${plural(count, 'result waits', 'results wait')} on this phone, and ${count === 1 ? 'goes' : 'go'} to Handroll when it can be reached.`;
  $('signed').hidden = !signedOut;
}
const open_ = (slot) => {
  const held = kept(slot);
  if (held) open(slot, held);
};

$('on').addEventListener('click', () => open_($('on').slot));
$('today').addEventListener('click', () => {
  const date = today();
  start(date, { day: true, practice: !!firstTry(results(), date) });
});
$('give-up').addEventListener('click', () => {
  const half = kept('day');
  if (half) countDay(half);
  store.keep('day', null);
  showHome();
});
$('gentle').checked = local.get('gentle', false) === true;
$('gentle').addEventListener('change', () => local.set('gentle', $('gentle').checked));

/** Keeps a first try of a day, once. */
function countDay({ game, run, practice }) {
  if (!practice) store.add('day', { run, date: game.street, stopped: game.stopped, spills: Math.min(99, game.wave) });
}

// ---- the deck ----

const stallNow = () => now?.game.stalls.find((s) => s.id === picked.stall);
const unpick = () => void (picked = { cell: -1, type: null, stall: 0, side: -1 });

function layTray() {
  const { stalls } = sim.streetOf(now.game);
  $('tray').replaceChildren(
    ...stalls.map((type, i) => {
      const b = make('button', { type: 'button', className: 'ware' }, make('img', { src: pictures[type] ?? '', alt: '', width: 42, height: 42 }), make('span', { textContent: STALLS[type].name }), price(0));
      b.dataset.type = type;
      b.setAttribute('aria-keyshortcuts', String(i + 1));
      b.addEventListener('click', () => arm(type));
      return b;
    }),
  );
}

function arm(type) {
  const same = picked.type === type;
  picked = { cell: picked.stall ? -1 : picked.cell, type: same ? null : type, stall: 0, side: -1 };
  hear('blip', 40);
  paint();
  $('tray').querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

/** Chooses a step: a stall that stands there, or the step for the stall in hand. */
function choose(cell) {
  if (!now || now.game.over) return;
  if (cell < 0) return;
  const stall = sim.stallAt(now.game, cell);
  if (stall && picked.type !== 'bucket') {
    if (picked.stall !== stall.id) {
      picked = { cell, type: null, stall: stall.id, side: -1 };
      $('deck').scrollTop = 0; // its sheet is read from the top
    }
  } else picked = { cell, type: picked.type, stall: 0, side: -1 };
  paint();
}

const seconds = (n) => `${n < 1 ? n.toFixed(2).replace(/0$/, '') : n.toFixed(1)}\u00a0s`;
/** What an improvement changes, in numbers taken from the rules themselves. */
function changes(type, ups, side) {
  const a = sim.statsOf(type, ups);
  const b = sim.statsOf(type, side ? [ups[0], ups[1] + 1] : [ups[0] + 1, ups[1]]);
  const lines = [];
  const say = (key, name, show = (n) => String(n >= 10 ? Math.round(n) : Math.round(n * 10) / 10)) => {
    if (a[key] !== b[key] && b[key] !== undefined) lines.push(a[key] ? `${name} ${show(a[key])} → ${show(b[key])}` : `${name} ${show(b[key])}`);
  };
  say('damage', 'Harm');
  say('burn', 'Burns a second');
  say('every', 'Every', seconds);
  say('range', 'Reach');
  if (type !== 'corks') say('hits', 'Fruit at once');
  say('knives', 'Knives');
  say('shots', 'Corks');
  say('push', 'Steps back');
  if (type === 'gelato') say('chill', 'Breaths to freeze', (n) => String(Math.ceil(1 / n)));
  say('freeze', 'Frozen for', seconds);
  return lines.join(', ');
}

const newIn = (game, k) => {
  // The first spill of this street that brings a fruit the ones before did not.
  const before = new Set();
  for (let i = 0; i < k; i++) for (const [type] of counted(sim.spillOf(game, i))) before.add(type);
  // The worst of them, when there are more.
  return counted(sim.spillOf(game, k))
    .map(([type]) => type)
    .filter((type) => !before.has(type))
    .sort((a, b) => FRUIT[b].value - FRUIT[a].value)[0];
};
const fresh = new Map();
function newNext(game) {
  const key = `${game.street} ${game.wave}`;
  if (!fresh.has(key)) fresh.set(key, game.wave < sim.spills(game) ? newIn(game, game.wave) : undefined);
  return fresh.get(key);
}

/** The line over the deck: what to do, what is wrong, or what comes. */
function words(game, reason, short) {
  const { type, cell } = picked;
  const stall = stallNow();
  if (stall) return `${STALLS[stall.type].name}: ${STALLS[stall.type].does}`;
  if (cell >= 0 && reason) return `${reason}. ${sim.isHouse(game, cell) || sim.isFountain(game, cell) ? 'Tap another step.' : 'Try another step.'}`;
  if (type === 'bucket') return cell < 0 ? 'Freezes the fruit round one step, once a spill. Tap where.' : 'The fruit in the ring freezes, all but bananas.';
  if (type && cell < 0) return `${STALLS[type].does} Now tap a step.`;
  if (type) {
    const dearer = type !== 'crate' && game.stalls.some((s) => s.type === type) ? ' Each more of a kind costs more.' : type === 'crate' && game.stalls.some((s) => s.type === type) ? ' Each stack costs 3 more.' : '';
    if (short) return `${STALLS[type].does} You are ${short} ${short === 1 ? 'coin' : 'coins'} short.`;
    const count = (extra) => sim.routes(game, extra).reduce((n, r) => Math.max(n, r.length), 0);
    const [was, is] = [count(-1), count(cell)];
    const out = sim.leftOut(game, cell);
    if (out) return `The way down goes from ${was} to ${is} steps, and leads past ${plural(out, 'stall', 'stalls')} that would no longer reach it.`;
    return `${STALLS[type].does} ${was === is ? `The way down stays ${is} steps.` : `The way down grows from ${was} to ${is} steps.`}${sim.besideFountain(game, cell) && type !== 'crate' ? ' The fountain makes it a fifth faster.' : ''}${dearer}`;
  }
  if (cell >= 0) return 'What goes here? Pick a stall.';
  if (!game.stalls.length) return 'Fruit rolls along the arrows. Pick a stall to put in its way.';
  if (!game.wave) return 'Build more, or send the first spill down.';
  const next = newNext(game);
  if (next) return `New in the next spill: ${FRUIT[next].many}. ${FRUIT[next].tip}`;
  if (game.lines.length || game.fruit.length) return 'Build, improve and sell while it rolls. Tap a stall to improve it.';
  return 'The street is clear. Tap a stall to improve it.';
}

let meaning = '';
let waitUntil = 0;
/** The big button. When what it does changes it takes no tap for a moment, so that a second tap on Build never sends a spill. */
function big(does, disabled, act, ...content) {
  const go = $('go');
  const key = does + (disabled ? '' : '!');
  if (key !== meaning) {
    meaning = key;
    go.dataset.does = does.split(' ')[0];
    if (performance.now() - lastTap < 700) rest();
  }
  go.disabled = disabled;
  go.act = act;
  const text = content.map((c) => (typeof c === 'string' ? c : c.textContent)).join('|');
  if (go.dataset.text !== text) {
    go.dataset.text = text;
    go.replaceChildren(...content);
  }
}
let lastTap = -1e9;
let resting = 0;
function rest() {
  waitUntil = performance.now() + 600;
  $('go').classList.add('wait');
  clearTimeout(resting);
  resting = setTimeout(() => $('go').classList.remove('wait'), 600);
}
$('go').addEventListener('click', () => {
  lastTap = performance.now();
  if (lastTap < waitUntil) return rest();
  $('go').act?.();
});

let painted = 0;
function paint() {
  if (!now) return;
  painted = performance.now();
  const { game } = now;
  put($('coins').lastElementChild, number.format(game.coins));
  put($('cloth').lastElementChild, String(game.cloth));
  $('cloth').classList.toggle('low', game.cloth <= 6);
  const last = sim.spills(game);
  put($('spill').firstElementChild, game.wave ? `Spill ${game.wave}${last < Infinity ? `/${last}` : ''}` : last < Infinity ? plural(last, 'spill', 'spills') : 'Today');

  const more = game.wave < last;
  const key = `${game.street} ${game.wave}`;
  if ($('next').dataset.key !== key) {
    $('next').dataset.key = key;
    const spill = more ? sim.spillOf(game, game.wave) : null;
    $('next-word').textContent = more ? (game.wave + 1 === last ? 'Last spill' : 'Next') : 'Nothing more comes';
    $('next-fruit').replaceChildren(...(spill ? counted(spill).map(([type, n]) => make('span', {}, make('img', { src: pictures[type] ?? '', alt: '', width: 28, height: 28 }), make('span', { className: 'sr', textContent: FRUIT[type].name }), `×${n}`)) : []), ...(spill && spill.tough > 1.005 ? [make('span', { className: 'tough', textContent: spill.tough < 2 ? `${Math.round((spill.tough - 1) * 100)}% tougher` : `${spill.tough.toFixed(1)}× as tough` })] : []));
  }

  if (street.dataset.step !== String(picked.cell)) street.dataset.step = picked.cell; // the step chosen, -1 for none
  const stall = stallNow();
  if (picked.stall && !stall) unpick();
  const { type, cell } = picked;
  const ice = type === 'bucket';
  const reason = cell >= 0 && !stall && !ice ? sim.refuses(game, cell) : '';
  const cost = type && !ice ? sim.priceOf(game, type) : 0;
  const short = Math.max(0, cost - game.coins);
  put($('line-text'), words(game, reason, short));
  $('bucket').disabled = !game.bucket || !game.fruit.length || !!game.over;
  $('bucket').setAttribute('aria-pressed', String(ice));
  $('drop').hidden = !(type || stall || cell >= 0);

  $('tray').hidden = !!stall;
  $('stall').hidden = !stall;
  if (!stall)
    for (const b of $('tray').children) {
      const p = sim.priceOf(game, b.dataset.type);
      put(b.lastElementChild.lastChild, String(p));
      b.classList.toggle('dear', p > game.coins);
      b.setAttribute('aria-pressed', String(b.dataset.type === type));
    }
  else paintStall(game, stall);

  const back = sim.undoable(game);
  $('undo').disabled = !back;
  $('pause').setAttribute('aria-label', paused ? 'Go on' : 'Pause');
  const way = paused ? '#i-play' : '#i-pause';
  if ($('pause').querySelector('use').getAttribute('href') !== way) $('pause').querySelector('use').setAttribute('href', way);
  put($('speed'), `${speed}×`);
  $('speed').setAttribute('aria-label', `Speed ${speed}. Change it`);

  if (stall && picked.side === 2) big(`buy sale ${stall.id}`, false, sell, 'Sell it: ', price(sim.saleOf(stall)), ' back');
  else if (stall && picked.side >= 0) {
    const { up, price: p, shut } = sim.nextUp(game, stall, picked.side);
    if (up && !shut) big(`buy ${stall.id} ${picked.side}`, game.coins < p, buy, make('span', { textContent: up.name }), ' ', price(p), ...(game.coins < p ? [make('small', { textContent: `${p - game.coins} coins short` })] : []));
    else big('none', true, null, 'It has it all');
  } else if (stall) big('none', true, null, [0, 1].some((side) => ((o) => o.up && !o.shut)(sim.nextUp(game, stall, side))) ? 'Pick an improvement' : 'It has it all');
  else if (type && cell < 0) big('none', true, null, 'Tap a step');
  else if (ice) big('buy ice', false, pour, 'Tip the bucket');
  else if (type && reason) big('none', true, null, 'Not there');
  else if (type) big('buy new', short > 0, build, make('span', { textContent: `Build ${STALLS[type].name}` }), ' ', price(cost), ...(short ? [make('small', { textContent: `${short} coins short` })] : []));
  else if (sim.ready(game)) {
    const extra = sim.early(game);
    big('send', false, send, game.wave + 1 === last ? 'Send the last spill' : `Send spill ${game.wave + 1}`, ...(extra ? [make('small', { textContent: `Early: ${extra} coins more` })] : []));
  } else big('rolling', true, null, more ? `Spill ${game.wave} is coming in` : 'The last of it is rolling');

  scene?.choose({
    game,
    cell,
    type: stall ? stall.type : type,
    ups: stall ? (picked.side >= 0 && picked.side < 2 && !sim.nextUp(game, stall, picked.side).shut && stall.ups[picked.side] < 3 ? stall.ups.map((n, i) => n + (i === picked.side ? 1 : 0)) : stall.ups) : [0, 0],
    isNew: !stall && !!type,
    bad: !!reason || short > 0,
    free: type && !stall && !ice ? free(game) : null,
    way: !!(type && !stall) || (!game.lines.length && !game.fruit.length) || paused,
  });
  peek();
}

/** The steps a stall may stand on, worked out again when the stalls change or fruit moves on. */
let freeKey = '';
let freeCells = [];
function free(game) {
  const key = `${game.street} ${game.stalls.map((s) => s.cell).join()} ${Math.floor(game.tick / HZ)}`;
  if (key !== freeKey) {
    freeKey = key;
    freeCells = Array.from({ length: COLS * ROWS }, (_, cell) => cell).filter((cell) => !sim.refuses(game, cell));
  }
  return freeCells;
}

function paintStall(game, stall) {
  const kind = STALLS[stall.type];
  const offers = [0, 1].map((side) => ({ side, ...sim.nextUp(game, stall, side) }));
  const key = JSON.stringify([stall.id, stall.ups, picked.side, offers.map((o) => game.coins >= o.price)]);
  if ($('sides').dataset.key !== key) {
    $('sides').dataset.key = key;
    const focus = $('sides').contains(document.activeElement);
    $('sides').replaceChildren(
      ...offers.map(({ side, up, price: p, shut }) => {
        const row = make('span', { className: 'pips', role: 'img', ariaLabel: `${kind.sides[side].name}, ${stall.ups[side]} of 3` }, ...[0, 1, 2].map((i) => make('i', { className: i < stall.ups[side] ? 'had' : '' })));
        const b = make('button', { type: 'button', className: 'side', disabled: !up || shut }, row, make('b', { textContent: up?.name ?? kind.sides[side].ups[2].name }), make('span', { textContent: !up ? 'All three: it gets no better.' : shut ? `Closed: this stall went for ${kind.sides[1 - side].name.toLowerCase()}.` : up.does }));
        if (up && !shut) {
          const numbers = changes(stall.type, stall.ups, side);
          if (numbers) b.append(make('em', { textContent: numbers }));
          const later = kind.sides[side].ups.slice(stall.ups[side] + 1).map((u) => u.name);
          b.append(price(p));
          // With the other side past its first, this one gets no further.
          if (stall.ups[1 - side] > 1) b.append(make('small', { textContent: 'The only one: the other side went further.' }));
          else if (later.length) b.append(make('small', { textContent: `Then ${later.join(', then ')}` }));
        }
        b.setAttribute('aria-pressed', String(picked.side === side));
        b.addEventListener('click', () => {
          picked.side = picked.side === side ? -1 : side;
          hear('blip', 40);
          paint();
        });
        return b;
      }),
    );
    if (focus) $('sides').querySelector('[aria-pressed=true], button:not(:disabled)')?.focus({ preventScroll: true });
  }
  const aims = !['crate', 'sugar'].includes(stall.type);
  $('aim').hidden = !aims;
  put($('aim'), stall.aim ? 'Target: toughest' : 'Target: furthest down');
  put($('sell'), `Sell for ${sim.saleOf(stall)}`);
  $('sell').setAttribute('aria-pressed', String(picked.side === 2));
}

// ---- what the player does ----

const say = (text) => void ($('say').textContent = text);
function did(name) {
  hear(name, 0);
  scene?.built();
  keep();
  paint();
}
function build() {
  const { type, cell } = picked;
  const stall = sim.build(now.game, type, cell);
  if (!stall) return paint();
  // Crates go up one after another; anything else is put down once.
  picked = { cell: -1, type: type === 'crate' ? type : null, stall: 0, side: -1 };
  say(`${STALLS[type].name} built. ${now.game.coins} coins left.`);
  did('build');
}
function buy() {
  const stall = stallNow();
  const { up } = sim.nextUp(now.game, stall, picked.side);
  if (!sim.improve(now.game, stall, picked.side)) return paint();
  picked.side = -1;
  say(`${up.name} bought. ${now.game.coins} coins left.`);
  did('better');
}
function send() {
  if (!sim.send(now.game)) return;
  paused = false;
  unpick();
  say(`Spill ${now.game.wave} is on its way.`);
  did('horn');
}
$('drop').addEventListener('click', () => {
  unpick();
  paint();
});
$('undo').addEventListener('click', () => {
  lastTap = performance.now();
  if (!sim.undo(now.game)) return;
  picked.side = -1;
  say(`Undone. ${now.game.coins} coins.`);
  did('sold');
});
$('sell').addEventListener('click', () => {
  picked.side = picked.side === 2 ? -1 : 2;
  paint();
});
$('bucket').addEventListener('click', () => {
  lastTap = performance.now();
  const had = picked.type === 'bucket';
  picked = { cell: had ? -1 : sim.bestTip(now.game), type: had ? null : 'bucket', stall: 0, side: -1 };
  paint();
});
function pour() {
  const events = sim.tip(now.game, picked.cell);
  if (!events) return paint();
  heard(events);
  scene?.happen(events, now.game);
  unpick();
  did('gelato');
}
function sell() {
  const stall = stallNow();
  if (!stall || !sim.sell(now.game, stall)) return;
  unpick();
  say(`Sold. ${now.game.coins} coins.`);
  did('sold');
}
$('aim').addEventListener('click', () => {
  const stall = stallNow();
  stall.aim = 1 - stall.aim;
  keep();
  paint();
});
$('pause').addEventListener('click', () => {
  hold(!paused);
  paint();
});
$('speed').addEventListener('click', () => {
  speed = (speed % 3) + 1;
  local.set('speed', speed);
  paint();
});

let slid = false;
const under = (x, y) => scene?.cellUnder(x, y, picked.type ? null : new Set(now.game.stalls.map((s) => s.cell))) ?? -1;
drag(street, {
  start: () => void (slid = false),
  move(p) {
    if (!now || Math.hypot(p.dx, p.dy) < 12) return;
    slid = true;
    // The step lies above the thumb, where it is seen.
    const cell = scene?.cellUnder(p.x, p.y - 46, null) ?? -1;
    if (cell >= 0 && cell !== picked.cell) choose(cell);
  },
  end(p, cancelled) {
    if (!now || cancelled || slid) return;
    const cell = under(p.x, p.y);
    if (cell >= 0) choose(cell);
    // A tap beside the street puts away what was looked at, never the stall in hand.
    else if (!picked.type) {
      unpick();
      paint();
    }
  },
});

addEventListener('keydown', (e) => {
  if (!now || document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey) return;
  const on = e.target.closest?.('button, input, summary, a');
  if (on && (e.key === 'Enter' || e.key === ' ')) return;
  const { stalls } = sim.streetOf(now.game);
  const moves = { ArrowUp: -COLS, ArrowDown: COLS, ArrowLeft: -1, ArrowRight: 1 };
  if (e.key in moves) {
    let cell = picked.cell < 0 ? 38 : picked.cell + moves[e.key];
    if (cell < 0 || cell >= COLS * ROWS || (Math.abs(moves[e.key]) === 1 && picked.cell >= 0 && Math.floor(cell / COLS) !== Math.floor(picked.cell / COLS))) cell = picked.cell;
    choose(cell);
    const stall = sim.stallAt(now.game, cell);
    say(`Row ${Math.floor(cell / COLS) + 1}, column ${(cell % COLS) + 1}: ${stall ? STALLS[stall.type].name : sim.refuses(now.game, cell) || 'free'}.`);
  } else if (/^[1-8]$/.test(e.key) && stalls[e.key - 1]) arm(stalls[e.key - 1]);
  else if ((e.key === 'Enter' && $('go').dataset.does === 'buy') || (e.key === ' ' && $('go').dataset.does === 'send')) {
    if (!e.repeat && !$('go').disabled) $('go').click();
  } else if (e.key === 'p') $('pause').click();
  else if (e.key === 'b') $('bucket').click();
  else if (e.key === 'u') $('undo').click();
  else if (e.key === 'Escape') $('drop').click();
  else return;
  e.preventDefault();
});

// ---- the loop ----

let sinceKept = 0;
let odd = false;
const loop = createLoop(
  () => {
    if (!now) {
      if (!less.matches || demo.tick < 260) {
        rollDemo();
        scene?.step(demo);
      }
      return;
    }
    const { game } = now;
    if (paused || game.over || document.querySelector('dialog[open]')) return;
    for (let i = 0; i < speed && !game.over; i++) {
      const events = sim.tick(game);
      if (events.length) heard(events);
      scene?.happen(events, game);
    }
    scene?.step(game);
    if (++sinceKept >= 3 * HZ && (game.fruit.length || game.lines.length)) {
      sinceKept = 0;
      keep();
    }
    if (performance.now() - painted > 120) paint();
    if (game.over) over();
  },
  (alpha) => {
    if (!scene) return;
    const still = !!now && (paused || !!now.game.over || !!document.querySelector('dialog[open]'));
    // Nothing rolls: half the frames are enough, and the phone stays cool.
    odd = !odd;
    if (odd && now?.game.over !== 'won' && (still || (now && !now.game.fruit.length && !now.game.lines.length))) return;
    // The petals fall on, though the street stands still.
    const wed = now?.game.over === 'won' && $('end').open;
    if (wed) scene.petals();
    scene.render(now?.game ?? demo, alpha, still && !wed);
  },
  {
    hz: HZ,
    onHide() {
      if (!now || now.game.over) return;
      hold(true);
      keep();
      music.stop();
    },
  },
);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  loop.start();
  if (now && !now.game.over && !now.behind) {
    music.play();
    paint();
    if ((now.game.fruit.length || now.game.lines.length) && !document.querySelector('dialog[open]')) openMenu();
  } else if (!now) showHome();
});
addEventListener('pagehide', () => {
  if (now && !now.game.over) keep();
});

function heard(events) {
  for (const e of events) {
    if (e.e === 'work' && work[e.type]) hear(...work[e.type]);
    else if (e.e === 'knife') hear('knife', 90);
    else if (e.e === 'cork') hear('cork', 80);
    else if (e.e === 'pop') hear(FRUIT[e.type].size > 0.3 ? 'big' : 'squish', 55, { pitch: 1.5 - FRUIT[e.type].size * 2 + (e.x % 0.3) });
    else if (e.e === 'stain') hear('stain', 160);
    else if (e.e === 'clear') {
      hear('clear', 0);
      say(`The street is clear. ${e.pay} coins.`);
      toast(`Street clear: ${e.pay} coins`, 'clear', 1800);
      keep();
    } else if (e.e === 'recipe' && e.first) found(e.name);
  }
}
function found(name) {
  if (results().recipes.get(store.me)?.has(name)) return;
  store.add('recipe', { recipe: name });
  hear('recipe', 0);
  toast(`New recipe: ${RECIPES[name].name}. ${RECIPES[name].does}`, 'recipe', 6500);
}

let toastEnd = 0;
let toastKind = '';
function toast(text, kind = '', ms = 5000) {
  const el = $('toast');
  // A recipe is read to its end.
  if (toastKind === 'recipe' && kind === 'clear' && !el.hidden) return;
  toastKind = kind;
  el.hidden = false;
  el.textContent = text;
  clearTimeout(toastEnd);
  toastEnd = setTimeout(() => (el.hidden = true), ms);
}

// ---- the end ----

/** A street is won or lost: the result is written down before anything is shown. */
function over() {
  const { game, run } = now;
  if (now.slot === 'day') countDay(now);
  else if (game.over === 'won') {
    const had = winsOf(results()).get(game.street);
    const s = stars(game.cloth, game.helped);
    if (!had || s > had.stars || (s === had.stars && game.cloth > had.cloth)) store.add('win', { run, street: game.street, cloth: game.cloth, helped: game.helped });
  }
  keep();
  if (now.behind) return;
  unpick();
  paint();
  hear(game.over === 'won' ? 'won' : 'lost', 0);
  music.stop();
  $('toast').hidden = true;
  finish();
}

/** Which try of the day counts can turn out later: the same person may have finished it on another phone first. */
function dayNote() {
  const { game, run, practice } = now;
  const first = firstTry(results(), game.street);
  const counts = practice ? 'This was practice: your first try is the one that counts.' : !first || first.run === run ? 'Your first try of the day, and the one that counts.' : `You had finished it before on another phone, with ${number.format(first.stopped)}. That one counts.`;
  return `In ${plural(game.wave, 'spill', 'spills')}, on ${dated(game.street, { weekday: 'long', day: 'numeric', month: 'long' })}. ${counts}`;
}

function finish() {
  const { game, slot } = now;
  const won = game.over === 'won';
  const day = slot === 'day';
  const at = STREETS.findIndex((s) => s.id === game.street);
  const after = STREETS[at + 1];
  const n = won ? stars(game.cloth, game.helped) : 0;
  $('end-stars').hidden = !won;
  $('end-stars').setAttribute('aria-label', `${n} of 3 stars`);
  $('end-stars').replaceChildren(...[1, 2, 3].map((i) => icon('star', i <= n ? '' : 'off')));
  $('end-title').textContent = day ? `${plural(game.stopped, 'fruit', 'fruit')} stopped` : won ? 'The wedding is on' : 'The tablecloth is gone';
  $('end-note').textContent = day
    ? dayNote()
    : won
      ? `${plural(game.cloth, 'clean square', 'clean squares')} of ${game.gentle ? 2 * CLOTH : CLOTH} left, and ${number.format(game.stopped)} fruit stopped.${game.gentle ? ' On the gentle hill one star is the most.' : game.helped ? ' After going back, one star is the most.' : n < 3 ? ' Three stars take 18.' : ''}`
      : `${sim.streetOf(game).name} was lost in spill ${game.wave} of ${sim.spills(game)}.`;
  const worst = sim.lesson(game);
  $('end-why').hidden = won || !worst;
  if (worst) {
    $('end-fruit').src = pictures[worst.type] ?? '';
    $('end-tip').textContent = `In spill ${worst.spill}, ${fruits(worst.type, worst.n)} got through, at ${plural(FRUIT[worst.type].cloth, 'square', 'squares')} ${worst.n === 1 ? '' : 'each'}`.trim() + `. ${FRUIT[worst.type].tip}${game.coins >= 150 ? ` You had ${number.format(game.coins)} coins to spend.` : ''}`;
  }
  const harm = Object.entries(game.harm).sort((a, b) => b[1] - a[1]);
  const all = harm.reduce((sum, [, h]) => sum + h, 0);
  $('end-harm').hidden = !all;
  $('end-harm').textContent = `What did the most: ${harm.slice(0, 3).map(([by, h]) => `${by === 'jam' ? 'Jam' : STALLS[by].name} ${Math.round((h / all) * 100)}%`).join(', ')}.`;
  if (day) board($('end-board'), game.street);
  $('end-board').hidden = !day || !$('end-board').children.length;

  const next = $('end-next');
  next.hidden = !day && won && !after;
  next.textContent = day ? 'Practise it again' : won ? (after && kept(after.id)?.game.over === null ? `Back to ${after.name}, spill ${Math.max(1, kept(after.id).game.wave)}` : `On to ${after?.name}`) : 'Start again';
  next.act = () => (day ? start(today(), { day: true, practice: !!firstTry(results(), today()) }) : start(won ? after.id : game.street, { gentle: game.gentle }));
  if (day && game.street !== today()) next.textContent = 'Go to today’s street';
  $('end-back').hidden = day || won || !game.back.length;
  if (!$('end-back').hidden) $('end-back').textContent = `Go back to before spill ${JSON.parse(game.back[0]).wave + 1}, for one star at most`;
  $('end-again').hidden = !won || day;
  $('end-again').textContent = 'Play it again';
  $('end-share').hidden = !day;
  $('end-share').textContent = navigator.share ? 'Share it' : 'Copy it to share';
  const dialog = $('end');
  dialog.classList.toggle('won', won);
  // A tap meant for the street presses none of these: they wait until the tapping stops.
  settle(dialog, { quiet: 800 });
  if (!dialog.open) dialog.showModal();
}
const leaveEnd = (act) => () => {
  $('end').close();
  act();
};
$('end-next').addEventListener('click', leaveEnd(() => $('end-next').act()));
$('end-again').addEventListener('click', leaveEnd(() => start(now.game.street, { gentle: now.game.gentle })));
$('end-back').addEventListener('click', leaveEnd(() => {
  const game = sim.goBack(now.game);
  open(now.slot, { ...now, game, run: crypto.randomUUID(), splashes: [] });
  keep();
}));
$('end-home').addEventListener('click', leaveEnd(goHome));
$('end').addEventListener('cancel', (e) => {
  e.preventDefault();
  if (!$('end-home').disabled) $('end-home').click();
});
$('end-share').addEventListener('click', async () => {
  const { game } = now;
  const text = `Marmalanche, ${dated(game.street, { day: 'numeric', month: 'long' })}\n${plural(game.stopped, 'fruit', 'fruit')} stopped in ${plural(game.wave, 'spill', 'spills')}${now.practice ? ', in practice' : ''}`;
  try {
    if (navigator.share) await navigator.share({ text });
    else {
      await navigator.clipboard.writeText(text);
      $('end-share').textContent = 'Copied';
    }
  } catch (error) {
    if (error?.name !== 'AbortError') $('end-share').textContent = 'It could not be shared';
  }
});

// ---- the menu, the book and the facts ----

const fact = (picture, name, text, cls = '') => make('li', { className: cls }, picture, make('div', {}, make('b', { textContent: name }), make('div', { textContent: text })));
const image = (src, size = 56) => make('img', { src: src ?? '', alt: '', width: size, height: size });
const about = (type) => `${FRUIT[type].tip} Ruins ${plural(FRUIT[type].cloth, 'square', 'squares')}.`;

$('next').addEventListener('click', () => {
  const { game } = now;
  if (game.wave >= sim.spills(game)) return;
  const spill = sim.spillOf(game, game.wave);
  $('facts-title').textContent = `Spill ${game.wave + 1}`;
  const newest = newNext(game);
  $('facts-list').replaceChildren(...counted(spill).map(([type, n]) => fact(image(pictures[type]), `${fruits(type, n)}${type === newest ? ', new here' : ''}`, about(type), type === newest ? 'new' : '')));
  $('facts').showModal();
  $('facts').scrollTop = 0; // its button has the focus, and stands at the foot
});
$('facts-close').addEventListener('click', () => $('facts').close());

function openBook() {
  const known = results().recipes.get(store.me) ?? new Set();
  $('recipes').replaceChildren(
    ...Object.entries(RECIPES).map(([id, r]) => {
      const has = known.has(id);
      const two = has ? make('span', { className: 'two' }, ...r.of.map((type) => image(pictures[type], 28))) : make('span', { className: 'what', textContent: '?', ariaHidden: 'true' });
      return fact(two, has ? r.name : 'Not found yet', has ? `${r.of.map((type) => STALLS[type].name).join(' and ')}. ${r.does}` : r.hint, has ? 'new' : 'hidden-yet');
    }),
  );
  // Those of the streets that are open: the rest are met, not read about.
  const wins = winsOf(results());
  const met = new Set(STREETS.filter((s, i) => !i || wins.has(STREETS[i - 1].id)).flatMap((s) => s.spills.flatMap((_, k) => counted(streetSpill(s, k)).flatMap(([type]) => [type, ...(FRUIT[type].into ? [FRUIT[type].into[0]] : [])]))));
  $('fruits').replaceChildren(...Object.keys(FRUIT).filter((type) => met.has(type)).map((type) => fact(image(pictures[type]), FRUIT[type].name, about(type))));
  $('book').showModal();
  $('book').scrollTop = 0;
}
$('open-book').addEventListener('click', openBook);
$('book-close').addEventListener('click', () => $('book').close());

function openMenu() {
  $('effects').checked = sound.effectsOn;
  $('music').checked = sound.musicOn;
  $('menu-title').textContent = now?.behind ? 'Played on in another window' : now ? 'Paused' : 'Sound and help';
  $('menu-close').textContent = now?.behind ? 'Go on from there' : now ? 'Go on' : 'Close';
  $('menu-again').hidden = !now || !!now.behind;
  $('menu-home').hidden = !now;
  askAgain(false);
  $('menu').showModal();
}
/** Starting again throws the game away, so it asks once more on the button itself. */
let asked = false;
let askedAt = 0;
function askAgain(on) {
  asked = on;
  askedAt = performance.now();
  if (!now) return;
  const counts = now.slot === 'day' && !now.practice;
  $('menu-again').textContent = counts
    ? on ? `Yes, stop: ${number.format(now.game.stopped)} is my first try` : 'Stop here and count it'
    : on ? 'Yes, throw this game away' : 'Start again';
}
$('menu-open').addEventListener('click', openMenu);
$('open-set').addEventListener('click', openMenu);
$('menu-close').addEventListener('click', () => $('menu').close());
$('menu').addEventListener('close', () => {
  if ($('menu').open) return; // opened again before this was heard
  if (now?.behind) return catchUp();
  if (!now || now.game.over) return;
  hold(false);
  paint();
});
$('menu-book').addEventListener('click', () => openBook());
$('menu-again').addEventListener('click', () => {
  if (!asked) return askAgain(true);
  // The second of two quick taps is not a yes.
  if (performance.now() - askedAt < 700) return void (askedAt = performance.now());
  const { slot, practice, game } = now;
  $('menu').close();
  if (slot === 'day' && !practice) {
    game.over = 'lost';
    over();
  } else start(game.street, { day: slot === 'day', gentle: game.gentle, practice, afresh: true });
});
$('menu-home').addEventListener('click', goHome);
// What another window of the game writes down is heard of here.
addEventListener('storage', (e) => {
  if (now && store.behind(now.slot)) fallBehind();
  else if (!now && e.key?.startsWith('marmalanche.')) showHome();
});
$('effects').addEventListener('change', () => (sound.effectsOn = $('effects').checked));
$('music').addEventListener('change', () => (sound.musicOn = $('music').checked));

// ---- the platform ----

function changed(why) {
  // Called while the store is being made too, before there is a screen.
  queueMicrotask(() => {
    if (why === 'person' && now) {
      // Somebody else has signed in: the game under way was the other person's, and is kept for them.
      now = null;
      goHome();
    } else if (now?.game.over && now.slot === 'day') {
      board($('end-board'), now.game.street);
      $('end-note').textContent = dayNote();
    } else showHome();
  });
}
handroll.on('auth-required', () => {
  signedOut = true;
  if (now) toast('This phone is signed out. Your game goes on, and is kept here.', 'signed');
  showHome();
});

// ---- start ----

let foot = 0; // how high the deck is with its stalls laid out: the street keeps its place when a taller sheet comes over it
function layout() {
  if (!scene) return;
  const { clientWidth: w, clientHeight: h } = $('stage');
  const wide = now && getComputedStyle($('deck')).left !== '0px';
  const free = wide ? w - $('deck').offsetWidth : w;
  if (now && (!foot || !$('tray').hidden)) foot = $('deck').offsetHeight - Math.max(0, $('line').offsetHeight - parseFloat(getComputedStyle($('line')).minHeight));
  // The street ends where the deck begins: what is under it is not drawn.
  const high = now && !wide ? Math.max(1, h - foot) : h;
  // On a low screen the counters stand over the deck too, and the street has all of the height.
  const beside = wide && $('top').offsetLeft >= free;
  const top = beside ? 4 : now ? $('top').offsetHeight + parseFloat(getComputedStyle($('next')).minHeight) + 8 : 0;
  const key = [free, high, top, !!now].join();
  if (now) {
    $('next').style.top = `${$('top').offsetHeight + 4}px`;
    $('deck').style.top = beside ? `${$('top').offsetHeight + $('next').offsetHeight + 8}px` : '';
    $('deck').style.scrollPaddingBottom = `${$('acts').offsetHeight + 4}px`; // what a key or a reader goes to is not left under the row of buttons
    $('bucket').style.bottom = `${$('deck').offsetHeight + 8}px`;
    // With very large letters on a small phone too little of the street shows to lay it there: then it joins the other buttons.
    const room = wide || h - $('deck').offsetHeight - $('next').offsetTop - $('next').offsetHeight >= 70;
    if (room !== ($('bucket').parentElement === document.body)) {
      if (room) $('deck').before($('bucket'));
      else $('undo').after($('bucket'));
    }
  }
  if (now && key === laid) return;
  laid = key;
  street.style.width = `${free}px`;
  street.style.height = `${high}px`;
  if (now) scene.resize(free, high, top, 2);
  else scene.resize(w, h, document.querySelector('.label').offsetHeight + 24, Math.max(0, h - $('card').offsetTop));
}
let laid = '';
/** A sheet that is taller than the stalls lies over the foot of the street. The street moves up only when what was chosen is under it. */
function peek() {
  const over = $('deck').offsetHeight - foot;
  const { cell } = picked;
  const hidden = scene && now && over > 8 && cell >= 0 && getComputedStyle($('deck')).left === '0px' ? scene.placeOf(cell).y + 24 - (street.offsetHeight - over) : 0;
  street.style.translate = hidden > 0 ? `0 ${-Math.round(hidden)}px` : '';
}
for (const el of [$('stage'), $('deck'), $('acts'), $('top'), $('next')]) new ResizeObserver(() => {
    layout();
    peek();
  }).observe(el);

function broken(note) {
  $('broken').hidden = false;
  $('broken-note').textContent = note;
}
$('broken-again').addEventListener('click', () => location.reload());

const bytes = Uint8Array.from(atob(shrikhand), (c) => c.charCodeAt(0));
new FontFace('Shrikhand', bytes)
  .load()
  .then((face) => {
    document.fonts.add(face);
    layout();
  })
  .catch(() => {}); // The phone's own heavy letters serve.

try {
  scene = createScene(street, {
    onLost() {
      if (now && !now.game.over) {
        hold(true);
        keep();
      }
      broken('The phone took the picture away to save memory. Your game is kept.');
    },
    onBack() {
      $('broken').hidden = true;
      paint();
    },
  });
  scene.calm(less.matches);
  less.addEventListener('change', () => scene.calm(less.matches));
  pictures = scene.portraits();
} catch {
  scene = null;
  broken('Marmalanche needs WebGL 2 to draw, and this browser does not give it. Try the newest Safari or Chrome.');
}

const slot = local.get('at');
const held = slot === 'day' || STREETS.some((s) => s.id === slot) ? kept(slot) : null;
if (held) {
  open(slot, held);
  if (!held.game.over && (held.game.fruit.length || held.game.lines.length)) openMenu();
} else goHome();
loop.start();
void store.sync();
