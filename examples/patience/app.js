import { handroll } from '/_handroll/client.js';
import { drag } from '/_handroll/lib/pointer@1.1.0/index.js';
import { settle as holdButtons } from '/_handroll/lib/settle@1.0.1/index.js';
import { createSound } from '/_handroll/lib/sound@1.0.0/index.js';
import { finish, isWon, movesOf, nameOf, placeOf, play, rankOf, replay, SUITS, suitOf, tapped } from './rules.js';
import { dayOf, dealNamed, dealOfDay, layout, places, SOLVED, solvedAt } from './table.js';
import { makeCard, pip } from './faces.js';
import { behind, leave, load, save } from './keep.js';
import { openDays, openStats, record, refresh, bestOfDay } from './games.js';
import { clock } from './words.js';

const $ = (id) => document.getElementById(id);
const last = (list) => list[list.length - 1];
const calm = matchMedia('(prefers-reduced-motion: reduce)');

let kept = load();
const sound = createSound({
  lift: { hz: 2400, s: 0.03, noise: 1, gain: 0.05 },
  lay: { hz: 900, to: 500, s: 0.05, noise: 0.85, gain: 0.22 },
  turn: { hz: 3200, to: 1600, s: 0.06, noise: 1, gain: 0.12 },
  home: { hz: [523, 784], s: 0.16, wave: 'triangle', gain: 0.16 },
  no: { hz: 150, to: 110, s: 0.08, wave: 'triangle', gain: 0.18 },
  win: { hz: [523, 659, 784, 1047, 1319], s: 0.75, wave: 'triangle', gain: 0.2, hold: 0.5 },
});

// ---------- The game on the table ----------

/** Every table of the game from the deal to now: undo is the one before. */
let tables;
let solved; // the deal's win, as `win(draw)`, or null
let lay; // where the piles go, from layout()
let at = new Map(); // where each card goes, from places()
let show = null; // a win being shown: { tables, i, timer }
let run = null; // cards going up by themselves: { moves, timer }
let ways; // what the worker answered for the table as it is: a list, null when it could not tell, undefined while it looks
let hinted = 0;

const game = () => (kept.day ? kept.days[kept.day] : kept.free);
const now = () => (show ? show.tables[show.i] : last(tables));

const newGame = (name) => ({ deal: name, draw: kept.set.draw, moves: [], ms: 0 });

function nextDeal() {
  if (kept.set.random) return `r${1 + crypto.getRandomValues(new Uint32Array(1))[0]}`;
  kept.next = kept.next === null ? crypto.getRandomValues(new Uint32Array(1))[0] % SOLVED : (kept.next + 1) % SOLVED;
  return solvedAt(kept.next);
}

/** Puts the kept game on the table; one that cannot be read is dealt again. */
function open() {
  const g = game();
  const known = g && dealNamed(g.deal);
  if (!known) {
    if (kept.day) kept.days[kept.day] = newGame(dealOfDay(kept.day));
    else kept.free = newGame(nextDeal());
    return open();
  }
  solved = known.win;
  tables = replay(known.cards, g.draw, g.moves);
  g.moves.length = tables.length - 1;
}

const underWay = (g) => Boolean(g?.moves.length && !g.won);

/**
 * Keeps a game that something else takes the place of, to go back to from the menu. `again` is for one started again,
 * which is no game of its own in the statistics; any other counts as played once there is no room for it.
 */
function putBy(g, day, again) {
  if (!underWay(g)) return null;
  const one = { game: structuredClone(g), day, again };
  const gone = leave(kept, one);
  if (gone && !gone.day && !gone.again) void record(gone.game, { won: false }).catch(() => {});
  return one;
}

/**
 * Takes over what another window has saved since, and answers whether the table is still the one seen here. Everything
 * that changes a game asks this first: an old copy written over a newer one would lose the moves made there.
 */
function fresh() {
  if (!behind()) return true;
  const table = (k) => JSON.stringify([k.day, { ...(k.day ? k.days[k.day] : k.free), ms: 0 }, k.set]);
  const theirs = load();
  if (table(theirs) === table(kept)) {
    kept = theirs;
    return true;
  }
  stopAll();
  kept = theirs;
  open();
  choices();
  measure();
  clear();
  draw();
  think();
  return false;
}

/** Saves the clock, unless another window has saved since. */
const keep = () => void (behind() ? fresh() : save(kept));

function changed({ dealt = false } = {}) {
  const saved = save(kept);
  clear();
  draw({ dealt });
  think();
  if (!saved && !warned) note('This browser keeps nothing for the app, so this game is lost when you close it.');
  warned ||= !saved;
}
let warned = false;

function newDeal() {
  if (!fresh()) return;
  stopAll();
  const { day } = kept;
  const left = underWay(game());
  // A daily game keeps its place under its day; the other game is the one the new deal takes the place of.
  const one = putBy(kept.free, null, false);
  kept.day = null;
  kept.free = newGame(nextDeal());
  open();
  sound.play('turn');
  changed({ dealt: true });
  if (left) note('New deal.', 'Go back to your game', () => (day ? playDay(day) : goBack(one)));
  $('say').textContent = 'New deal.';
}

function startAgain() {
  if (!fresh()) return;
  stopAll();
  const g = game();
  const one = putBy(g, kept.day, true);
  Object.assign(g, { draw: kept.set.draw, moves: [], ms: 0 });
  delete g.won;
  open();
  changed({ dealt: true });
  if (one) note('Started again.', 'Go back to your game', () => goBack(one));
}

/** Puts a game that was left on the table again. One under way in its place is left in turn, so neither is lost. */
function goBack({ game: { deal, moves, ms }, day, again }) {
  if (!fresh()) return;
  // By what it is, since another window's save may have been read since the button was drawn.
  const at = kept.left.findIndex((l) => l.day === day && l.game.deal === deal && l.game.ms === ms && String(l.game.moves) === String(moves));
  if (at < 0) return;
  stopAll();
  const [one] = kept.left.splice(at, 1);
  putBy(day ? kept.days[day] : kept.free, day, again);
  kept.day = day;
  if (day) kept.days[day] = one.game;
  else kept.free = one.game;
  open();
  changed();
}

function playDay(day) {
  if (!fresh()) return;
  stopAll();
  kept.day = day;
  const g = kept.days[day];
  // A day already won, or not begun, is dealt with the number of cards chosen now.
  if (!underWay(g)) kept.days[day] = newGame(dealOfDay(day));
  open();
  changed({ dealt: true });
}

function leaveDay() {
  if (!fresh()) return;
  stopAll();
  kept.day = null;
  open();
  changed({ dealt: true });
}

/** Plays a move, if the rules allow it. */
function move(what, { quiet = false } = {}) {
  if (!fresh()) return true;
  const before = last(tables);
  const next = play(before, what);
  if (!next) return false;
  const g = game();
  tables.push(next);
  g.moves.push(what);
  kept.met = true;
  if (isWon(next)) {
    win();
    return true;
  }
  if (quiet) {
    save(kept);
    clear();
    draw({ ms: 140 });
    return true;
  }
  changed();
  sound.play(what === 'd' ? 'turn' : what[1] === 'f' ? 'home' : 'lay', what[1] === 'f' ? { pitch: 1 + last(next.home.filter((_, s) => next.home[s] !== before.home[s])) / 24 } : {});
  tell(before, next, what);
  return true;
}

function undo() {
  if (show || !fresh() || tables.length < 2 || game().won) return;
  stopAll();
  tables.pop();
  game().moves.pop();
  changed();
  sound.play('lay');
  $('say').textContent = 'Undone.';
}

/** Says a move for a screen reader. */
function tell(before, next, what) {
  const words = [];
  if (what === 'd') words.push(next.waste.length ? `${nameOf(last(next.waste))}, ${next.stock.length} left in the stock` : 'The waste is the stock again');
  else {
    const to = what[1] === 'f' ? 'its foundation' : `column ${what[1]}`;
    const card = what[1] === 'f' ? next.home.map((n, s) => (n !== before.home[s] ? s * 13 + n - 1 : -1)).find((c) => c >= 0) : next.cols[what[1] - 1].up[before.cols[what[1] - 1].up.length];
    words.push(`${nameOf(card)} to ${to}`);
    const from = next.cols[what[0] - 1];
    if (from && from.down.length < before.cols[what[0] - 1].down.length) words.push(`${nameOf(last(from.up))} turned over`);
  }
  $('say').textContent = `${words.join('. ')}.`;
}

function win() {
  const g = game();
  g.won = true;
  save(kept);
  clear();
  draw({ ms: 420, spread: true });
  sound.play('win');
  think();
  $('won-best').hidden = true;
  // The button waits until the tapping stops: it lies where Finish was, and Enter may have played the last card.
  holdButtons($('won'));
  $('say').textContent = 'You won.';
  record(g, { won: true, day: kept.day, score: last(tables).score })
    .then(() => {
      const best = kept.day && g === game() && bestOfDay(kept.day, g.draw);
      if (best) {
        $('won-best').textContent = best;
        $('won-best').hidden = false;
      }
    })
    .catch((error) => note(`This win was not saved: ${error.message}`));
}

const count = (n, word) => `${n.toLocaleString()} ${word}${new Intl.PluralRules('en').select(n) === 'one' ? '' : 's'}`;

// ---------- What can be done next ----------

const thinker = new Worker('think.js', { type: 'module' });
let asked = 0;
thinker.onerror = () => (ways = null);
thinker.onmessage = ({ data }) => {
  if (data.id !== asked) return;
  ways = data.ways;
  update();
  if (hintWaits) hint();
};

function think() {
  ways = undefined;
  hinted = 0;
  hintWaits = false;
  asked++;
  if (!game().won) thinker.postMessage({ id: asked, table: last(tables) });
  update();
}

let hintWaits = false;
function hint() {
  if (show || run || game().won) return;
  hintWaits = ways === undefined;
  if (hintWaits) return;
  clear();
  if (finish(last(tables))) {
    light($('finish'));
    return note('Every card is face up: Finish puts them all up.');
  }
  if (ways === null) return note('No short way on found. There may still be one, or undo a few moves.');
  if (!ways.length) return update();
  const { move: what, turns, steps } = ways[hinted++ % ways.length];
  const t = last(tables);
  if (turns) {
    light($('stock'));
    for (const card of t.stock.slice(-1)) light(cards[card]);
    return note(t.stock.length ? 'Turn the stock.' : 'Turn the waste back over and go through it again.');
  }
  const next = play(t, what);
  const card = moved(t, next, what);
  const to = what[1] === 'f' ? 'its foundation' : last(t.cols[what[1] - 1].up) === undefined ? 'the empty column' : `the ${nameOf(last(t.cols[what[1] - 1].up))}`;
  light(cards[card]);
  mark(what);
  note(`${nameOf(card)} to ${to}${steps > 1 ? `, first of ${steps} moves` : ''}.`);
}

/** The card a move takes, the lowest of its run. */
const moved = (t, next, what) =>
  what[0] === 'w' ? last(t.waste) : what[1] === 'f' ? last(t.cols[what[0] - 1].up) : next.cols[what[1] - 1].up[t.cols[what[1] - 1].up.length];

const lit = new Set();
function light(el) {
  el.classList.add('lit');
  lit.add(el);
}
function mark(what) {
  const spot = what && target(what);
  $('mark').hidden = !spot;
  if (spot) $('mark').style.translate = `${spot.x}px ${spot.y}px`;
}
/** Where a move's card would lie on the pile it goes to. */
function target(what) {
  if (what[1] === 'f') return lay.home[suitOf(last(now().waste) !== undefined && what[0] === 'w' ? last(now().waste) : last(now().cols[what[0] - 1].up))];
  const on = last(now().cols[what[1] - 1].up);
  return on === undefined ? lay.cols[what[1] - 1] : at.get(on);
}

/** Takes away what only spoke of the table before. */
function clear() {
  for (const el of lit) el.classList.remove('lit');
  lit.clear();
  mark(null);
  $('note').hidden = true;
  clearTimeout(noteTimer);
}

let noteTimer;
function note(text, action, act) {
  clearTimeout(noteTimer);
  $('note-text').textContent = text;
  $('say').textContent = text;
  $('note-do').hidden = !action;
  $('note-do').textContent = action ?? '';
  $('note-do').onclick = () => {
    clear();
    act();
  };
  $('note').hidden = false;
  noteTimer = setTimeout(clear, action ? 9000 : 5000);
}

// ---------- Going up by itself, and showing a win ----------

function goUp() {
  if (!fresh()) return;
  const moves = finish(last(tables));
  if (!moves) return;
  const each = Math.min(70, 2000 / moves.length);
  run = { moves, timer: 0 };
  const step = () => {
    const what = run.moves.shift();
    const more = run.moves.length;
    if (!more) run = null;
    move(what, { quiet: true });
    if (run) run.timer = setTimeout(step, each);
  };
  if (calm.matches) skip();
  else step();
  update();
}

/** Ends the going up at once. */
function skip() {
  if (!fresh()) return;
  clearTimeout(run.timer);
  const { moves } = run;
  run = null;
  const g = game();
  while (moves.length > 1) {
    const what = moves.shift();
    tables.push(play(last(tables), what));
    g.moves.push(what);
  }
  move(moves[0], { quiet: true });
}

function showWin() {
  stopAll();
  const g = game();
  const { cards: pack } = dealNamed(g.deal);
  const moves = solved(g.draw);
  show = { tables: replay(pack, g.draw, moves), i: 0, timer: 0 };
  const step = () => {
    if (show.i === show.tables.length - 1) {
      show.timer = setTimeout(stopShow, 1500);
      return;
    }
    const what = moves[show.i++];
    draw({ ms: 220 });
    update();
    show.timer = setTimeout(step, what === 'd' ? 130 : 420);
  };
  clear();
  draw({ dealt: true });
  update();
  show.timer = setTimeout(step, 900);
  $('stop').focus();
}

function stopShow() {
  clearTimeout(show.timer);
  show = null;
  clear();
  draw();
  update();
  note('That was one way. Your own game is as you left it.');
}

function stopAll() {
  if (run) clearTimeout(run.timer);
  run = null;
  if (show) stopShow();
  dropHold();
}

// ---------- Drawing ----------

const piles = {};
for (const [name, label] of [['stock', ''], ['waste', 'Waste'], ...SUITS.map((s, i) => [`home${i}`, `Foundation of ${s}`]), ...Array.from({ length: 7 }, (_, c) => [`col${c}`, `Column ${c + 1}`])]) {
  const el = document.createElement('div');
  if (label) {
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', label);
  }
  if (name !== 'stock') {
    const slot = document.createElement('div');
    slot.className = 'slot';
    if (name.startsWith('home')) slot.append(pip(Number(name[4])));
    el.append(slot);
    if (name === 'waste') slot.hidden = true;
  }
  piles[name] = el;
  $('piles').append(el);
}
const cards = Array.from({ length: 52 }, (_, i) => makeCard(i));
const placed = cards.map(() => ({ x: 0, y: 0, up: false }));

function measure() {
  const box = $('table').getBoundingClientRect();
  lay = layout(box.width, box.height, { left: kept.set.left });
  $('table').style.setProperty('--w', `${lay.w}px`);
  $('table').style.setProperty('--h', `${lay.h}px`);
  const to = (el, { x, y }) => (el.style.translate = `${x}px ${y}px`);
  to($('stock'), lay.stock);
  lay.home.forEach((spot, s) => to(piles[`home${s}`].firstChild, spot));
  lay.cols.forEach((spot, c) => to(piles[`col${c}`].firstChild, spot));
}

/** Won: the whole pack laid out in order, a suit to a row. */
function spreadOut() {
  const { width, height } = $('table').getBoundingClientRect();
  const apart = Math.max(lay.h * 0.5, Math.min(lay.h * 0.72, (height - 180 - lay.h) / 3));
  const across = Math.min((width - 16 - lay.w) / 12, lay.w * 0.8);
  const from = (width - across * 12 - lay.w) / 2;
  const out = new Map();
  for (let card = 0; card < 52; card++)
    out.set(card, { pile: `home${suitOf(card)}`, x: from + rankOf(card) * across, y: 8 + suitOf(card) * apart, up: true, shows: lay.h, aside: rankOf(card) < 12, buried: false });
  return out;
}

/**
 * Puts every card where the table has it. A card goes from where it is seen now, in the middle of another move too, so a
 * quick player never waits. `dealt` lays the cards out from the stock.
 */
function draw({ dealt = false, ms = 170, spread = Boolean(game().won) && !show } = {}) {
  const t = now();
  at = spread ? spreadOut() : places(t, lay);
  const focused = document.activeElement;
  const still = calm.matches || ms === 0;
  // Read every place first, and only then write, so the page is laid out once.
  const from = cards.map((el, i) => (still || !el.isConnected ? null : el.getAnimations().length ? getComputedStyle(el).translate : `${placed[i].x}px ${placed[i].y}px`));
  $('table').classList.toggle('over', spread);
  const order = {};
  let nth = 0;
  for (const [card, p] of at) {
    const list = (order[p.pile] ??= []);
    const el = cards[card];
    const was = placed[card];
    const moves = Math.abs(was.x - p.x) + Math.abs(was.y - p.y) > 0.5 || held?.cards.includes(card);
    const turns = was.up !== p.up;
    if (still) el.getAnimations().forEach((a) => a.cancel());
    list.push(el);
    el.classList.toggle('down', !p.up);
    el.classList.toggle('aside', p.aside);
    el.classList.toggle('buried', p.buried);
    el.style.setProperty('--index', `${Math.min(lay.w * 0.46, (p.shows - 3) * 0.86)}px`);
    el.style.translate = `${p.x}px ${p.y}px`;
    el.style.zIndex = list.length;
    placed[card] = { x: p.x, y: p.y, up: p.up };
    const free = p.up && !spread && !show && movable(t, card);
    el.inert = !free;
    const timing = { duration: ms, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)', fill: 'backwards', delay: 0 };
    const z = 1000 + list.length;
    if (dealt && !still && p.pile.startsWith('col')) {
      timing.delay = nth++ * 14;
      el.getAnimations().forEach((a) => a.cancel());
      // Unseen until its turn: its face is not to show on the stock.
      const start = { translate: `${lay.stock.x}px ${lay.stock.y}px`, zIndex: z };
      el.animate([{ ...start, opacity: 0 }, { ...start, opacity: 1, offset: 0.01 }, { translate: el.style.translate, zIndex: z, opacity: 1 }], { ...timing, duration: 200 });
    } else if (moves && from[card] && !dealt) {
      if (spread) timing.delay = rankOf(card) * 22 + suitOf(card) * 30;
      el.getAnimations().forEach((a) => a.cancel());
      el.animate({ translate: [from[card], el.style.translate], zIndex: [z, z] }, timing);
    } else if (dealt) el.getAnimations().forEach((a) => a.cancel());
    if (turns && p.up && !still) el.animate({ scale: ['0 1', '1 1'] }, { duration: 150, easing: 'ease-out', delay: timing.delay, fill: 'backwards' });
  }
  for (const [name, el] of Object.entries(piles)) {
    const want = order[name] ?? [];
    // Kept in the order they lie in, which is the order they are read in.
    want.forEach((card, i) => {
      const slot = name === 'stock' ? 0 : 1;
      if (el.children[i + slot] !== card) el.insertBefore(card, el.children[i + slot] ?? null);
    });
  }
  if (focused?.classList.contains('card') && !focused.inert && document.activeElement !== focused) focused.focus({ preventScroll: true });
  t.cols.forEach((col, c) => {
    const under = col.down.length ? `, ${col.down.length} face down` : col.up.length ? '' : ', empty';
    piles[`col${c}`].setAttribute('aria-label', `Column ${c + 1}${under}`);
  });
}

/** Whether a face-up card can be picked up: the waste's and each foundation's top card, and any in a column. */
const movable = (t, card) => Boolean(placeOf(t, card));

/** The words and buttons round the table. */
function update() {
  const g = game();
  const t = now();
  $('time').textContent = clock(show ? 0 : g.ms);
  $('numbers').hidden = !kept.set.numbers;
  $('count').textContent = `${count(show ? show.i : g.moves.length, 'move')} · ${t.score.toLocaleString()}`;
  const day = kept.day && new Date(`${kept.day}T12:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  $('which').textContent = day ? `Daily deal, ${day}` : `Draw ${g.draw} · ${solved ? 'can be won' : 'random'}`;
  $('stock').disabled = Boolean(show || run || g.won) || !(t.stock.length + t.waste.length);
  $('stock').setAttribute('aria-label', t.stock.length ? `Stock, ${t.stock.length} left: turn ${g.draw === 1 ? 'one' : 'three'}` : t.waste.length ? 'Stock, empty: turn the waste back over' : 'Stock, empty');
  $('undo').disabled = Boolean(g.won) || tables.length < 2;
  $('hint').disabled = Boolean(g.won);
  $('empty').hidden = kept.met || Boolean(show) || !solved;
  $('finish').hidden = Boolean(show || run || g.won) || !finish(t);
  $('stuck').hidden = Boolean(show || run || g.won) || ways?.length !== 0;
  $('stuck-undo').disabled = tables.length < 2;
  if (!$('stuck').hidden) {
    const why = `Whatever you move, you can't turn over another card in the columns or play one from the stock. ${solved ? 'This deal can be won from the start.' : 'Nobody knows if this deal can be won from the start.'}`;
    if ($('stuck-why').textContent !== why) $('stuck-why').textContent = why;
    if ($('say').textContent !== 'No way to win.') $('say').textContent = 'No way to win.';
  } else {
    $('stuck-why').textContent = '';
    foldStuck(false);
  }
  $('won').hidden = !g.won || Boolean(show);
  $('won-how').textContent = kept.set.numbers ? `${clock(g.ms)}, ${count(g.moves.length, 'move')}, ${count(last(tables).score, 'point')}` : 'Every card is up.';
  $('bar').hidden = Boolean(show);
  $('showing').hidden = !show;
}

// ---------- Fingers, mouse and keys ----------

/** What a finger is on: the cards it would take, and where they lay. */
let held = null;

function under(x, y) {
  const inside = (p, slack) => x >= p.x - slack && x <= p.x + lay.w + slack && y >= p.y - slack && y <= p.y + lay.h + slack;
  for (const slack of [0, lay.gap]) {
    if (inside(lay.stock, slack)) return { stock: true };
    let best = null;
    // The last to match lies on top: a pile's cards come in the order they lie.
    for (const [card, p] of at) if (p.pile !== 'stock' && inside(p, slack)) best = { card };
    if (best) return best;
  }
  return {};
}

function lift(p) {
  if (show || game().won) return;
  if (run) return skip();
  const on = under(p.x, p.y);
  const t = last(tables);
  const place = on.card !== undefined && placeOf(t, on.card);
  let taken = [];
  if (place) taken = place.above ? t.cols[place.from - 1].up.slice(-place.above - 1) : [on.card];
  held = { ...on, cards: taken, moving: false, x: p.x, y: p.y, spots: taken.map((c) => at.get(c)), to: null };
  for (const card of taken) cards[card].classList.add('held');
}

function carry(p) {
  if (!held) return;
  if (!held.moving) {
    if (Math.hypot(p.dx, p.dy) < 8 || !held.cards.length) return;
    held.moving = true;
    clear();
    sound.play('lift');
    held.cards.forEach((card, i) => {
      cards[card].getAnimations().forEach((a) => a.cancel());
      cards[card].style.zIndex = 2000 + i;
    });
  }
  held.cards.forEach((card, i) => (cards[card].style.translate = `${held.spots[i].x + p.dx}px ${held.spots[i].y + p.dy}px`));
  held.to = nearest(p);
  mark(held.to);
}

/** The move whose pile the card in hand lies over most, or the finger is over. */
function nearest(p) {
  const x = held.spots[0].x + p.dx;
  const y = held.spots[0].y + p.dy;
  let best = null;
  let most = 0;
  for (const what of movesOf(last(tables), held.cards[0])) {
    const spots = what[1] === 'f' ? lay.home : [lay.cols[what[1] - 1]];
    const end = what[1] === 'f' ? 0 : target(what).y - lay.cols[0].y;
    for (const spot of spots) {
      const over = lay.w + lay.gap - Math.abs(x - spot.x);
      const down = Math.min(y + lay.h, spot.y + end + lay.h * 1.6) - Math.max(y, spot.y - lay.gap);
      const finger = p.x >= spot.x && p.x <= spot.x + lay.w && p.y >= spot.y && p.y <= spot.y + end + lay.h * 1.6;
      const share = over > 0 && down > 0 ? over * down + (finger ? lay.w * lay.h : 0) : 0;
      if (share > most && (finger || share > lay.w * lay.h * 0.15)) [best, most] = [what, share];
    }
  }
  return best;
}

/** Lets go of what is in hand; its cards go back where they lay. */
function dropHold() {
  if (!held) return;
  const { cards: taken, moving } = held;
  for (const card of taken) cards[card].classList.remove('held');
  if (moving) settle(taken);
  held = null;
  mark(null);
}

/** Notes where cards let go of are seen, so that the next draw() moves them from there. */
function settle(taken) {
  const seen = taken.map((card) => cards[card].style.translate);
  taken.forEach((card, i) => {
    const [x, y] = seen[i].split(' ').map(parseFloat);
    placed[card] = { ...placed[card], x, y };
  });
  draw();
}

function release(p, cancelled) {
  const was = held;
  if (!was) return;
  if (cancelled) return dropHold();
  if (!was.moving) {
    dropHold();
    tap(was);
  } else {
    const { to, cards: taken } = was;
    held = null;
    mark(null);
    for (const card of taken) {
      cards[card].classList.remove('held');
      const [x, y] = cards[card].style.translate.split(' ').map(parseFloat);
      placed[card] = { ...placed[card], x, y };
    }
    if (!to || !move(to)) draw();
  }
}

function tap({ stock, card }) {
  if (show || run || game().won) return;
  if (stock) return void (move('d') || shake($('stock')));
  if (card === undefined || !at.get(card)?.up) return;
  const what = tapped(last(tables), card);
  if (what) return void move(what);
  const place = placeOf(last(tables), card);
  if (!place) return;
  const taken = place.above ? last(tables).cols[place.from - 1].up.slice(-place.above - 1) : [card];
  for (const c of taken) shake(cards[c]);
  sound.play('no');
  $('say').textContent = `Nowhere for the ${nameOf(card)}.`;
}

/** A tap that cannot be done is answered too. */
function shake(el) {
  const frames = calm.matches ? { opacity: [1, 0.6, 1] } : { rotate: ['0deg', '-3deg', '3deg', '0deg'] };
  el.animate(frames, { duration: 180 });
}

drag($('table'), { start: lift, move: carry, end: release });

// What takes a hand off the table puts the cards back: a second finger, a call, a turned phone.
$('table').addEventListener('pointerdown', (e) => !e.isPrimary && dropHold(), true);
addEventListener('blur', dropHold);
// drag() deals with fingers and the mouse; a click with no pointer behind it is a key or a screen reader.
$('table').addEventListener('click', (e) => {
  if (e.detail) return;
  const el = e.target.closest('button');
  if (el === $('stock')) tap({ stock: true });
  else if (el?.dataset.card) tap({ card: Number(el.dataset.card) });
});

addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]')) return;
  const key = e.key.toLowerCase();
  if ((e.metaKey || e.ctrlKey) && key === 'z') {
    e.preventDefault();
    return undo();
  }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (show) return key === 'escape' ? stopShow() : undefined;
  if (key === 'd') tap({ stock: true });
  else if (key === 'u') undo();
  else if (key === 'h') hint();
  else if (key === 'n') newDeal();
  else if (key.startsWith('arrow')) {
    e.preventDefault();
    step(key.slice(5));
  }
});

/** Moves the focus to the nearest card or pile that way. */
function step(way) {
  const all = [...$('table').querySelectorAll('button')].filter((el) => !el.inert && !el.disabled);
  const spot = (el) => (el === $('stock') ? lay.stock : at.get(Number(el.dataset.card)));
  const from = all.includes(document.activeElement) ? spot(document.activeElement) : null;
  if (!from) return (all.find((el) => el !== $('stock')) ?? all[0])?.focus();
  const [ax, ay] = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[way];
  let best;
  let least = Infinity;
  for (const el of all) {
    const [dx, dy] = [spot(el).x - from.x, spot(el).y - from.y];
    const along = dx * ax + dy * ay;
    const far = along + 2.5 * Math.abs(dx * ay + dy * ax);
    if (along > 1 && far < least) [best, least] = [el, far];
  }
  best?.focus();
}

// ---------- The clock ----------

// It runs while a game is played and seen: not before the first card moves, nor under a sheet, nor with the app away.
let ticked = performance.now();
let unsaved = 0;
setInterval(() => {
  const at = performance.now();
  const passed = Math.min(1500, at - ticked);
  ticked = at;
  const g = game();
  if (document.hidden || show || g.won || !g.moves.length || document.querySelector('dialog[open]')) return;
  g.ms += passed;
  $('time').textContent = clock(g.ms);
  unsaved += passed;
  if (unsaved > 5000) {
    unsaved = 0;
    keep();
  }
}, 500);

document.addEventListener('visibilitychange', () => {
  ticked = performance.now();
  dropHold();
  keep();
});
// Another window of the app has saved: show the game as it is now.
addEventListener('storage', () => void fresh());
addEventListener('pagehide', keep);

// ---------- Buttons and sheets ----------

const close = (id) => $(id).close();
for (const sheet of document.querySelectorAll('dialog')) {
  sheet.querySelector('.close').addEventListener('click', () => sheet.close());
  sheet.addEventListener('click', (e) => e.target === sheet && sheet.close());
}
const on = (id, act) => $(id).addEventListener('click', act);
on('new', newDeal);
on('won-new', newDeal);
on('stuck-new', newDeal);
on('undo', undo);
on('stuck-undo', undo);
on('hint', hint);
on('finish', goUp);
on('stop', () => stopShow());
on('stuck-again', startAgain);
on('stuck-fold', () => foldStuck(!$('stuck').classList.contains('folded')));
on('again', () => (close('menu'), startAgain()));
on('show', () => (close('menu'), showWin()));
on('open-menu', () => {
  if (show) stopShow();
  dropHold();
  fresh();
  choices();
  $('menu').showModal();
  $('menu').scrollTop = 0;
  void openStats();
});
on('daily', () => {
  dropHold();
  fresh();
  const other = kept.day && underWay(kept.free);
  openDays({ day: kept.day ?? dayOf(new Date()), begun: (day) => underWay(kept.days[day]), leave: other ? leaveDay : null, play: playDay });
});

/** Folds "No way to win" up into the rail, off the cards, or opens it again. */
function foldStuck(folded) {
  $('stuck').classList.toggle('folded', folded);
  $('stuck-fold').textContent = folded ? 'Show' : 'Hide';
  $('stuck-fold').setAttribute('aria-expanded', String(!folded));
}

function choices() {
  for (const el of document.querySelectorAll('[data-set]')) {
    const value = kept.set[el.dataset.set];
    if (el.type === 'checkbox') el.checked = value;
    else el.setAttribute('aria-pressed', String(String(value) === el.dataset.to));
  }
  $('sound').checked = sound.effectsOn;
  $('promise').textContent = solved
    ? 'This deal was solved beforehand by a program: at least one way of playing it wins. A wrong turn can still close it, and undo opens it again.'
    : 'This deal is a random shuffle that nobody has solved. It may have no way to win.';
  $('show').hidden = !solved;
  const buttons = kept.left.map((one) => {
    const el = document.createElement('button');
    el.type = 'button';
    const which = one.day ? `the deal of ${new Date(`${one.day}T12:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}` : 'a game';
    el.textContent = `Go back to ${which}: ${count(one.game.moves.length, 'move')}, ${clock(one.game.ms)}`;
    el.addEventListener('click', () => (close('menu'), goBack(one)));
    return el;
  });
  $('left').hidden = !buttons.length;
  $('left-last').replaceChildren(...buttons.slice(0, 1));
  $('left-more').hidden = buttons.length < 2;
  $('left-more').open = false;
  $('left-count').textContent = `${count(buttons.length - 1, 'more game')} you left`;
  $('left-rest').replaceChildren(...buttons.slice(1));
  $('deals-mean').textContent = kept.set.random
    ? 'Any deal: a random shuffle. Of deals like these, about one in five cannot be won even by someone who sees every card.'
    : `Can be won: each deal comes from ${SOLVED.toLocaleString()} a program made and solved beforehand, 500 shuffles with the suits changed about.`;
  for (const [name, value] of Object.entries(kept.set)) document.documentElement.dataset[name] = value;
}

for (const el of document.querySelectorAll('[data-set]'))
  el.addEventListener('click', () => {
    if (!fresh()) return;
    const { set, to } = el.dataset;
    kept.set[set] = el.type === 'checkbox' ? el.checked : { true: true, false: false, 1: 1, 3: 3 }[to] ?? to;
    // A choice about dealing changes a table nobody has touched; a game under way keeps its own until the next deal.
    const g = game();
    if ((set === 'draw' || set === 'random') && !g.moves.length) {
      if (set === 'draw') g.draw = kept.set.draw;
      else if (!kept.day) kept.free = newGame(nextDeal());
      open();
    }
    choices();
    measure();
    changed();
  });
$('sound').addEventListener('click', () => (sound.effectsOn = $('sound').checked));

handroll.on('change', () => void refresh());
handroll.on('write-failed', (error) => note(`A finished game was not saved: ${error.message}`));
handroll.on('auth-required', () => note('Sign in again to save your finished games.', 'Sign in', () => location.assign('/install')));

// ---------- Opening ----------

open();
choices();
measure();
draw({ ms: 0 });
think();
save(kept);
void refresh();
new ResizeObserver(() => {
  dropHold();
  measure();
  draw({ ms: 0 });
}).observe($('table'));
