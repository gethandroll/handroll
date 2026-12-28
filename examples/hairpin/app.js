import { handroll } from '/_handroll/client.js';
import * as THREE from '/_handroll/lib/three@0.187.0/index.js';
import { createLoop } from '/_handroll/lib/loop@1.0.1/index.js';
import { drag, keys } from '/_handroll/lib/pointer@1.1.0/index.js';
import { REST, RULES, handOf, newRun, pack, replay, step as move, unpack } from './car.js';
import { clamp } from './exact.js';
import { bendsOf, layRoad, START } from './road.js';
import { ROADS } from './roads.js';
import { MEDALS } from './medals.js';
import { createPace } from './pace.js';
import { LEVELS, createScene } from './scene.js';
import { anyRun, keep, keepUnsaved, load, mine, others, read, save, sendAgain, store } from './store.js';
import { hum, sound, wake } from './engine.js';

const $ = (id) => document.getElementById(id);
const make = (tag, className, text) => {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
};
const say = (text) => ($('live').textContent = text);
/** Whether the car is driven with keys: guessed from the pointer at first, then known from what was last used. */
let byKeys = !matchMedia('(pointer: coarse)').matches;
addEventListener('pointerdown', (e) => e.pointerType === 'touch' && (byKeys = false), true);
addEventListener('keydown', (e) => /^(Arrow|Key[ADS]$|Space$|Shift)/.test(e.code) && (byKeys = true), true);
const calm = matchMedia('(prefers-reduced-motion: reduce)');

// ---------- what this device remembers: choices, never runs ----------
const prefs = load('prefs', {});
const options = { still: prefs.still ?? calm.matches, view: 'menu' };
calm.addEventListener('change', () => prefs.still === undefined && (options.still = calm.matches));

// ---------- the roads ----------
const RANKS = ['bronze', 'silver', 'gold', 'ace'];
const WORDS = { bronze: 'Bronze', silver: 'Silver', gold: 'Gold', ace: 'Ace' };
const roads = ROADS.map((r) => ({ ...r, medals: MEDALS[r.id] }));
const TODAY = roads.length;
const localDate = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
let today = load('today', null);
let making = null; // the day whose road is being made, and its promise: {date, road}
let asked = false; // whether someone waits for it, and not only the page, which makes it ahead of time
/** The road of a date, made off the page's thread. */
const makeDay = (date) =>
  new Promise((resolve, reject) => {
    const worker = new Worker('day.js', { type: 'module' });
    worker.onmessage = ({ data }) => (resolve(data), worker.terminate());
    worker.onerror = () => (reject(new Error('The road of today could not be made. Try again.')), worker.terminate());
    worker.postMessage(date);
  });
const haveToday = () => roads[TODAY]?.date === localDate();
/** The road of the day, from this device or made now. Asked for while it is being made, it is the same making that is waited for. */
function makeToday() {
  const date = localDate();
  if (today?.date === date && today.rules === RULES) return (roads[TODAY] = today), Promise.resolve();
  if (making?.date !== date) {
    const mine = { date };
    mine.road = makeDay(date)
      .then((road) => {
        // One of a day that has gone by meanwhile is of no use.
        if (making !== mine) return;
        today = { ...road, rules: RULES };
        save('today', today);
        roads[TODAY] = today;
      })
      .finally(() => {
        if (making === mine) making = null;
        drawDay();
      });
    making = mine;
  }
  return making.road;
}
/** The two buttons that lead to the road of today, as things stand: nothing else writes on them. */
function drawDay() {
  asked &&= making !== null;
  $('open-today').textContent = asked ? 'Building it' : 'Today’s road';
  $('result-next-road').textContent = game.at === TODAY ? 'First road' : asked && game.at === TODAY - 1 ? 'Building it' : 'Next road';
}
const laid = (road) => (road.laid ??= layRoad(road.road));
const time = (ms) => (ms >= 60000 ? `${Math.floor(ms / 60000)}:${((ms % 60000) / 1000).toFixed(3).padStart(6, '0')}` : (ms / 1000).toFixed(3));
const gapText = (ms) => `${ms < 0 ? '−' : '+'}${(Math.abs(ms) / 1000).toFixed(3)}`;
/** Your best on a road, checked: {ms, hands}, or undefined. */
const bestOf = (road) => mine(road.id, laid(road))?.data;
/** The best medal a time earns on a road, or null. */
const rankOf = (road, ms) => RANKS.findLast((rank) => ms <= road.medals[rank].ms) ?? null;

// ---------- who you race ----------
const chosen = {}; // by road: a rival's id, or 'none'; nothing is the next one up
function rivalsOf(road) {
  const list = others(road.id, laid(road)).map((p) => ({ ...p, person: true }));
  for (const rank of RANKS) list.push({ id: rank, name: `${WORDS[rank]} ghost`, ms: road.medals[rank].ms, hands: road.medals[rank].run, ok: true });
  // A person before a medal where the times are equal: they are the better company.
  return list.sort((a, b) => a.ms - b.ms || (a.person ? 1 : -1));
}
/** The one you chose, or whoever is just ahead of your best: the slowest of those quicker than you. */
function rivalOf(road) {
  if (chosen[road.id] === 'none') return null;
  const list = rivalsOf(road).filter((r) => r.ok);
  const picked = list.find((r) => r.id === chosen[road.id]);
  const best = bestOf(road)?.ms ?? Infinity;
  // On a road never finished that is silver's: bronze is a pace to finish at, not one to race.
  return picked ?? (best === Infinity ? list.find((r) => r.id === 'silver') : list.filter((r) => r.ms < best).at(-1)) ?? null;
}

// ---------- the state of the game ----------
const game = { mode: 'load', at: 0, road: null, run: null, was: { x: 0, y: 0, z: 0, a: 0 }, hands: [], ghosts: [], tries: 0, over: 0, bends: [], bend: 0, tips: [], rival: null, best: null, before: null };
let scene = null;
const held = keys();

// ---------- the hands ----------
const REACH = 58; // pixels of thumb for a full lock
const LIFT = 38, BRAKE = 66; // pixels down
const pad = $('pad'), knob = $('knob');
let thumb = null; // where the thumb is and where it counts from
let keyed = 0; // how far the keys have turned the wheel

function showPad() {
  pad.hidden = !thumb;
  if (!thumb) return;
  pad.style.transform = `translate(${thumb.x0}px, ${thumb.y0}px)`;
  knob.style.transform = `translate(${clamp(thumb.x - thumb.x0, -REACH, REACH)}px, ${clamp(thumb.y - thumb.y0, 0, 60)}px)`;
  const foot = footOf();
  pad.className = foot === 1 ? 'brake' : foot ? 'lift' : '';
}
/** The brake, from how far down the thumb is. A thumb swings in an arc, so far to the side it may hang a little lower. */
function footOf() {
  const down = thumb.y - thumb.y0 - Math.abs(thumb.x - thumb.x0) * 0.3;
  return down > BRAKE ? 1 : down > LIFT ? 0.5 : 0;
}
drag($('view'), {
  start(p) {
    wake();
    go();
    if (game.mode !== 'drive') return;
    thumb = { x: p.x, y: p.y, x0: p.x, y0: p.y };
    showPad();
  },
  move(p) {
    // A thumb left on the glass from the try before counts from where it is now.
    if (!thumb && game.mode === 'drive') thumb = { x: p.x, y: p.y, x0: p.x, y0: p.y };
    if (!thumb) return;
    thumb.x = p.x;
    thumb.y = p.y;
    // The place it counts from comes along when the thumb goes past the end, so turning back bites at once.
    thumb.x0 = clamp(thumb.x0, p.x - REACH, p.x + REACH);
    thumb.y0 = clamp(thumb.y0, p.y - BRAKE - 26, p.y);
    showPad();
  },
  end: letGo,
});
function letGo() {
  thumb = null;
  showPad();
}
const down = (...codes) => codes.some((c) => held.held(c));
function readHand() {
  if (thumb) {
    const x = clamp((thumb.x - thumb.x0) / REACH, -1, 1);
    return handOf(Math.sign(x) * Math.abs(x) ** 1.25, footOf());
  }
  const way = (down('ArrowRight', 'KeyD') ? 1 : 0) - (down('ArrowLeft', 'KeyA') ? 1 : 0);
  // A key held turns the wheel further the longer it is held; a tap only nudges it.
  if (!way) keyed = 0;
  else keyed = way * Math.min(1, (keyed * way > 0 ? Math.abs(keyed) : 0.35) + 2.6 / 60);
  return handOf(keyed, down('ArrowDown', 'KeyS', 'Space') ? 1 : down('ShiftLeft', 'ShiftRight') ? 0.5 : 0);
}

// ---------- a try ----------
function show(road) {
  if (game.road === road) return;
  game.road = road;
  scene.show(laid(road), road.sky, road.id);
  // What the co-driver reads out: the bends, and the crests a car flies from.
  game.bends = [...bendsOf(laid(road)), ...laid(road).crests.map(({ at, long }) => ({ at: at + long / 2, side: 1, crest: true }))].sort((a, b) => a.at - b.at);
  game.tries = 0;
}

/** A new try, in the same frame it is asked for; from the title it waits for the thumb, which is still on its button. */
function start(waits = false) {
  const { road } = game;
  const best = bestOf(road);
  game.best = best ? { name: 'You', ms: best.ms, hands: best.hands } : null;
  game.before = best?.ms ?? null;
  game.rival = rivalOf(road);
  game.ghosts = [game.best, game.rival].map((g) => g && { ...g, hands: unpack(g.hands), run: newRun(laid(road)), was: { x: 0, y: 0, z: 0, a: 0 } });
  Object.assign(game, { mode: waits ? 'ready' : 'drive', run: newRun(laid(road)), hands: [], over: 0, bend: 0, tips: best ? [] : [...road.tips] });
  Object.assign(game.was, { x: game.run.x, y: game.run.y, z: game.run.z, a: game.run.a });
  game.tries++;
  options.view = 'drive';
  document.body.classList.add('driving');
  keyed = 0;
  letGo();
  scene.reset();
  for (const id of ['home', 'result', 'gap', 'tip', 'flash']) $(id).hidden = true;
  $('tip').className = '';
  $('hud').hidden = false;
  for (const box of document.querySelectorAll('dialog[open]')) box.close();
  $('name-0').textContent = 'You, before';
  $('name-1').textContent = game.rival?.name ?? '';
  $('mark-best').hidden = !game.best;
  $('mark-rival').hidden = !game.rival;
  document.activeElement?.blur();
  hideAt.gap = hideAt.tip = hideAt.flash = 0;
  gapAt = null;
  if (game.mode === 'ready') {
    pop('tip', byKeys ? 'Press an arrow key to go' : 'Put your thumb down here to go', 600);
    $('tip').className = 'low';
  } else sound.play('go', { gain: 0.6 });
  loop.start();
}
/** The first touch: off it goes. */
function go() {
  if (game.mode !== 'ready') return;
  $('tip').className = '';
  game.mode = 'drive';
  hideAt.tip = 1;
  sound.play('go', { gain: 0.6 });
}

const hideAt = { gap: 0, tip: 0, flash: 0 };
function pop(id, text, seconds) {
  $(id).textContent = text;
  $(id).hidden = false;
  hideAt[id] = performance.now() + seconds * 1000;
}

/** Whoever your parts are measured against: the rival, or else your own best. */
const against = () => game.ghosts[1] ?? game.ghosts[0];

function step() {
  if (game.mode === 'home') return showOff();
  const { run } = game;
  if (!run || !['drive', 'over', 'result'].includes(game.mode)) return;
  if (run.tick % 2 === 0 && game.mode === 'drive') game.hands.push(readHand());
  const hand = game.hands[run.tick >> 1] ?? REST;
  for (const g of game.ghosts) {
    if (!g) continue;
    const { x, y, z, a } = g.run;
    Object.assign(g.was, { x, y, z, a });
    move(g.run, g.hands[g.run.tick >> 1] ?? REST);
  }
  const { x, y, z, a } = run;
  Object.assign(game.was, { x, y, z, a });
  move(run, hand);
  const { did } = run;
  if (did.hit) {
    sound.play(did.hit > 5 ? 'crash' : 'brush', { gain: clamp(did.hit / 9, 0.35, 1) });
    scene.sparks(run, did.hit);
    if (did.hit > 6 && !options.still) navigator.vibrate?.(30);
  }
  if (did.land > 2.5) {
    sound.play('land', { gain: clamp(did.land / 9, 0.3, 1) });
    scene.land(run, did.land);
  }
  if (did.fall) {
    sound.play('fall');
    pop('flash', 'Off!', 0.8);
  }
  if (did.back) {
    sound.play('back');
    scene.reset();
  }
  if (did.split) {
    const other = against();
    const theirs = other?.run.splits[run.splits.length - 1] ?? null;
    // A ghost still on its way to the line has no time there yet: yours is ahead, by how much is known when it comes.
    if (other) gapAt = { part: run.splits.length - 1, ms: did.split };
    if (theirs !== null) showGap();
    else if (!other) popGap(time(did.split), '', true);
  }
  if (gapAt && against()?.run.splits[gapAt.part] !== undefined) showGap();
  if (did.finish) finish();
}
let gapAt = null;
function popGap(text, on, good) {
  $('gap').replaceChildren(make('b', '', text), make('small', '', on));
  $('gap').className = good ? 'good' : '';
  $('gap').hidden = false;
  hideAt.gap = performance.now() + 1700;
}
function showGap() {
  const gap = gapAt.ms - against().run.splits[gapAt.part];
  gapAt = null;
  popGap(gapText(gap), against() === game.ghosts[0] ? 'on your best' : `on ${against().name}`, gap <= 0);
  sound.play(gap <= 0 ? 'split' : 'behind');
}

/** The line is crossed: the car rolls on by itself, and the result waits until the road has been let go of. */
function finish() {
  const { run, road } = game;
  game.mode = 'over';
  game.over = performance.now();
  hushed = game.over;
  options.view = 'over';
  scene.cheer(run);
  gapAt = null;
  letGo();
  pop('flash', time(run.ms), 2);
  $('tip').hidden = true;
  sound.play('finish');
  const text = pack(game.hands);
  const beat = game.before === null || run.ms < game.before;
  game.kept = beat ? keep(road.id, laid(road), run.ms, text) : null;
  const rank = rankOf(road, run.ms), had = game.before === null ? null : rankOf(road, game.before);
  if (rank && RANKS.indexOf(rank) > (had ? RANKS.indexOf(had) : -1)) setTimeout(() => sound.play('medal'), 700);
}

const SETTLE = 1700; // milliseconds from the line to the result
const ARM = 500; // and, once nothing has been tapped for this long, its buttons can be pressed
let hushed = 0; // when the last tap or key came that was meant for the road
function result() {
  const { run, road } = game;
  game.mode = 'result';
  const rank = rankOf(road, run.ms);
  const beat = game.before === null || run.ms < game.before;
  const next = RANKS[rank ? RANKS.indexOf(rank) + 1 : 0];
  $('result-road').textContent = `${road.name}, try ${game.tries}`;
  $('result-medal').parentElement.className = `won ${rank ?? 'none'}`;
  $('result-word').textContent = rank ? WORDS[rank] : 'Finished';
  $('result-time').textContent = time(run.ms);
  const line = $('result-against');
  line.className = beat ? 'up' : 'down';
  line.hidden = game.before === null;
  line.textContent = game.before === null ? '' : beat ? `${gapText(run.ms - game.before)} on your best` : `${gapText(run.ms - game.before)} on your best of ${time(game.before)}`;
  const g = against();
  // The rival may still be on its way: its run is driven to the end, aside, for its times.
  const full = g && replay(laid(road), g.hands);
  $('parts').replaceChildren(
    ...(g ? [...run.splits, run.ms] : []).map((ms, i, all) => {
      const theirs = [...full.splits, full.ms];
      const gap = ms - (all[i - 1] ?? 0) - (theirs[i] - (theirs[i - 1] ?? 0));
      const li = make('li', gap <= 0 ? 'up' : 'down', gapText(gap).slice(0, -1));
      li.prepend(make('small', '', ['Start', 'Second', 'Third', 'Last'][i]));
      return li;
    }),
  );
  $('parts').hidden = !g;
  $('parts-of').hidden = !g;
  const whom = g === game.ghosts[0] ? 'your best' : g?.person ? g.name : `the ${g?.name}`;
  $('result-next').textContent = next ? `${time(run.ms - road.medals[next].ms)} s off ${WORDS[next].toLowerCase()}` : 'Only your own best is left to beat';
  $('parts-of').textContent = `Each part against ${whom}`;
  $('kept').textContent = '';
  game.kept?.then(({ ok, words }) => {
    if (game.run === run && game.mode === 'result') $('kept').textContent = words;
    else if (!ok) notice(words, { about: 'save' });
    if (ok) settled('save');
  });
  drawDay();
  const sheet = $('result');
  sheet.inert = true;
  sheet.hidden = false;
  sheet.scrollTop = 0;
  $('hud').hidden = true;
  options.view = 'result';
  document.body.classList.remove('driving');
  say(`Finished in ${time(run.ms)}. ${rank ? `${WORDS[rank]} medal. ` : ''}${line.textContent}.`);
  hushed = Math.max(hushed, performance.now());
  arm(run);
}
/** Opens the result's buttons when the thumb that was driving has come to rest: one still tapping must not skip the result. */
function arm(run) {
  if (game.run !== run || game.mode !== 'result') return;
  const left = hushed + ARM - performance.now();
  if (left > 0) return void setTimeout(arm, left, run);
  $('result').inert = false;
  $('again').focus({ preventScroll: true });
}
const stray = () => {
  if (game.mode === 'over' || (game.mode === 'result' && $('result').inert)) hushed = performance.now();
};
addEventListener('pointerdown', stray, true);
addEventListener('keydown', stray, true);
const armed = () => game.mode === 'result' && !$('result').inert;

// ---------- drawing ----------
const shown = { clock: '', speed: -1, note: '', text: '' };
const TURNS = ['M18 56V24a12 12 0 0 1 24 0V46M32 38l10 11 10-11', 'M16 56V30Q16 18 28 18H46M36 7l12 11-12 11', 'M18 56V38L40 16M24 13h19v19', 'M22 56V40L38 12M26 15l13-5 5 14', 'M26 56V36L34 8M23 17l12-10 9 13'];
const CREST = 'M4 44Q18 44 30 26 42 44 56 44M20 16L30 6 40 16';
const turnOf = (b) => (b.crest ? CREST : TURNS[b.hairpin ? 0 : Math.max(1, b.grade - 1)]);
const spot = {};
let lastFrame = 0;

function notes(run) {
  // A bend stays on the board until the car is nearly out of it: the next one's arrow would turn it the wrong way.
  while (game.bend < game.bends.length && (game.bends[game.bend].to ?? game.bends[game.bend].at + 6) - 7 < run.at.i) game.bend++;
  const [now, then] = [game.bends[game.bend], game.bends[game.bend + 1]];
  const box = document.querySelector('.note-now'), small = document.querySelector('.note-after');
  const off = now ? now.at - run.at.i : Infinity;
  const near = off < 45 + run.speed * 2.6;
  const key = near ? `${game.bend}` : '';
  if (key !== shown.note) {
    shown.note = key;
    box.className = `note-now ${near ? 'on' : ''} ${now?.side < 0 ? 'left' : ''} ${now?.grade < 3 ? 'sharp' : ''}`;
    if (near) box.querySelector('path').setAttribute('d', turnOf(now));
    small.className = `note-after ${near && then ? 'on' : ''} ${then?.side < 0 ? 'left' : ''}`;
    if (then) small.querySelector('path').setAttribute('d', turnOf(then));
  }
  const text = !near ? '' : off > 5 ? `${Math.round(off / 10) * 10} m` : 'Now';
  if (text !== shown.text) box.querySelector('b').textContent = shown.text = text;
}

function draw(alpha) {
  const now = performance.now();
  const dt = Math.min(0.1, (now - lastFrame) / 1000 || 0.016);
  lastFrame = now;
  const { run, mode } = game;
  if (mode === 'load') return;
  if (mode === 'home') return scene.draw(game.demo ? [game.demo] : [], alpha, dt);
  if (mode === 'over' && now - game.over > SETTLE) result();
  scene.draw([{ run, was: game.was }, ...game.ghosts], alpha, dt);
  hum(mode === 'drive' || mode === 'over' ? run : null);
  if (mode === 'result') {
    // The car rolls out behind the result, and then the picture stays.
    if (now - game.over > 9000 || options.still) loop.stop();
    return;
  }
  judge(now);

  const clock = time(run.state === 'done' ? run.ms : Math.round((run.tick * 1000) / 120)).slice(0, run.state === 'done' ? undefined : -1);
  if (clock !== shown.clock) $('clock').textContent = shown.clock = clock;
  const speed = mode === 'ready' ? 0 : Math.round(run.speed * 3.6);
  if (speed !== shown.speed) $('speed').firstElementChild.textContent = shown.speed = speed;
  notes(run);
  for (const id of ['gap', 'tip', 'flash'])
    if (hideAt[id] && now > hideAt[id]) {
      $(id).hidden = true;
      hideAt[id] = 0;
    }
  if (game.tips.length && run.at.i - START >= game.tips[0][0] - 14) pop('tip', tipFor(game.tips.shift()), 3.4);
  const whole = laid(game.road).finish - START;
  const tags = [];
  const mark = (id, r) => ($(id).style.transform = `translateX(${clamp((r.at.i - START) / whole, 0, 1) * innerWidth}px)`);
  mark('mark-you', run);
  game.ghosts.forEach((g, i) => {
    const tag = $(`name-${i}`);
    if (g) mark(i ? 'mark-rival' : 'mark-best', g.run);
    const at = g && mode === 'drive' && g.run.state === 'drive' && Math.hypot(g.run.x - run.x, g.run.z - run.z) > 7 ? scene.nameSpot(i, spot) : null;
    tag.hidden = !at || at.y < 0.2 || tags.some((t) => Math.abs(t.x - at.x) < 0.3 && Math.abs(t.y - at.y) < 0.05);
    if (at) tags.push({ ...at });
    if (at) tag.style.transform = `translate(${at.x * innerWidth}px, ${at.y * innerHeight}px) translate(-50%, -100%)`;
  });
}
/** A tip in the words of whoever drives: [metre, for a thumb, for keys where they differ]. */
const tipFor = ([, thumb, keyed]) => (byKeys ? (keyed ?? thumb) : thumb);

// ---------- keeping up ----------
const pace = createPace(LEVELS.length - 1);
function judge(now) {
  const level = pace(now, scene.level);
  if (level === scene.level) return;
  scene.setLevel(level);
  save('level', level);
}

// ---------- the title ----------
/** On the title, silver's driver takes the road shown. With less motion the car stands on it. */
function setOff() {
  const road = laid(game.road);
  const run = newRun(road);
  game.demo = { run, was: { x: run.x, y: run.y, z: run.z, a: run.a }, hands: unpack(game.road.medals.silver.run), rest: 0 };
  scene.reset();
}
function showOff() {
  const { demo } = game;
  if (!demo || options.still) return;
  const { x, y, z, a, state } = demo.run;
  Object.assign(demo.was, { x, y, z, a });
  if (state === 'done' && ++demo.rest > 200) return setOff();
  move(demo.run, demo.hands[demo.run.tick >> 1] ?? REST);
}
/** The name in its largest size that breaks no word. */
function fitName() {
  const el = $('road-name');
  el.style.fontSize = '';
  for (let size = parseFloat(getComputedStyle(el).fontSize); el.scrollWidth > el.clientWidth + 1 && size > 24; size -= 3) el.style.fontSize = `${size}px`;
}
/** The way of a road as an SVG path that fits a box, and its first point. */
function routeOf(road, w, h, every) {
  const { x, z, n } = laid(road);
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < n; i++) {
    x0 = Math.min(x0, x[i]);
    x1 = Math.max(x1, x[i]);
    z0 = Math.min(z0, z[i]);
    z1 = Math.max(z1, z[i]);
  }
  // Laid on its side when it is longer than wide, so a long road fills the space it has.
  const turn = z1 - z0 > (x1 - x0) * 1.1;
  const [a0, a1, b0, b1] = turn ? [z0, z1, x0, x1] : [x0, x1, z0, z1];
  const k = Math.min(w / (a1 - a0), h / (b1 - b0));
  const at = (i) => (turn ? [(z1 - z[i]) * k, (x[i] - b0) * k] : [(x[i] - a0) * k, (z[i] - b0) * k]);
  let d = '';
  for (let i = 0; i < n; i += every) d += `${i ? 'L' : 'M'}${at(i).map((v) => (v + 5).toFixed(1)).join(' ')}`;
  return { d, first: at(0) };
}
function drawMap(road) {
  const { d, first: [cx, cy] } = routeOf(road, 190, 110, 4);
  for (const path of document.querySelectorAll('#map path')) path.setAttribute('d', d);
  document.querySelector('#map circle').setAttribute('cx', cx + 5);
  document.querySelector('#map circle').setAttribute('cy', cy + 5);
}
function medalIcon(rank, won) {
  const svg = $('result-medal').cloneNode(true);
  svg.removeAttribute('id');
  svg.setAttribute('class', `medal ${rank} ${won ? 'won' : ''}`);
  return svg;
}

function home(at = game.at) {
  // Past midnight the road of the day is another one.
  const old = at === TODAY && !haveToday();
  const turned = at !== game.at || game.road !== roads[at];
  game.at = at;
  const road = roads[at];
  game.mode = 'home';
  options.view = 'menu';
  document.body.classList.remove('driving');
  hum(null);
  letGo();
  for (const id of ['hud', 'result']) $(id).hidden = true;
  for (const box of document.querySelectorAll('dialog[open]')) box.close();
  $('home').hidden = false;
  const best = bestOf(road)?.ms;
  const rank = best && rankOf(road, best);
  $('number').textContent = at === TODAY ? new Intl.DateTimeFormat('en', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${road.date}T12:00`)) : `Road ${at + 1} of ${TODAY}`;
  $('road-name').textContent = road.name;
  $('road-name').className = road.name.length > 10 ? 'long' : '';
  fitName();
  $('lesson').textContent = byKeys ? (road.keys ?? road.lesson) : road.lesson;
  $('medals').replaceChildren(
    ...RANKS.map((r) => {
      const li = make('li');
      const won = rank && RANKS.indexOf(r) <= RANKS.indexOf(rank);
      li.append(medalIcon(r, won), make('span', '', WORDS[r]), make('b', '', time(road.medals[r].ms)), make('span', 'sr', won ? 'won' : 'not won yet'));
      return li;
    }),
  );
  $('empty').hidden = Boolean(best) || !store.ready;
  $('empty').textContent = anyRun() ? 'No time here yet. Reach the finish and one is yours.' : 'No times yet. Reach the finish and the first is yours.';
  $('best').hidden = !best;
  $('best').replaceChildren('Your best ', make('b', '', best ? time(best) : ''));
  $('rival-name').textContent = rivalOf(road)?.name ?? (best ? 'Your best' : 'The clock');
  drawMap(road);
  if (turned) {
    $('fade').classList.add('on');
    // Two frames, so that the dark is on the screen before the page is busy making the mountain.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (game.road !== roads[game.at]) show(roads[game.at]);
      setOff();
      $('fade').classList.remove('on');
      loop.start();
    }));
  } else {
    setOff();
    loop.start();
  }
  save('at', at);
  if (old) goToday();
}
/** Goes to the road of today from the title or a result, making it first where need be. */
async function goToday() {
  const { run, at } = game;
  try {
    // More than once only when midnight goes by meanwhile.
    while (!haveToday()) {
      const made = makeToday();
      asked = true;
      drawDay();
      await made;
    }
  } catch (error) {
    return notice(error.message, { about: 'day' });
  }
  settled('day');
  // A sheet opened meanwhile is somebody at work: the title turns when it is closed.
  for (let sheet; (sheet = document.querySelector('dialog[open]')); ) await new Promise((closed) => sheet.addEventListener('close', closed, { once: true }));
  // Whoever has gone elsewhere since, or begun a try, stays there.
  if (game.at === at && (game.mode === 'home' || (game.mode === 'result' && game.run === run))) home(TODAY);
}
const turnTo = (by) => {
  const next = game.at + by;
  if (next === TODAY || next < 0) return void goToday();
  home(next > TODAY ? 0 : next);
};

function drive() {
  wake();
  // Asked before its mountain stood: it is made now.
  if (game.road !== roads[game.at]) show(roads[game.at]);
  $('fade').classList.remove('on');
  start(true);
}

// ---------- lists ----------
const madeOf = (road) => {
  const words = ['tar', 'dirt', 'snow'].filter((_, i) => laid(road).on.includes(i)).join(' and ');
  return words[0].toUpperCase() + words.slice(1);
};
function openRoads() {
  // The last row is the day's: its road when there is one of today, and else the way to it. Never the one of a day gone by.
  const day = make('button');
  day.type = 'button';
  const dayWords = make('span');
  dayWords.append(make('b', '', 'Today’s road'), make('small', '', 'A new one every day'));
  day.append(dayWords);
  day.addEventListener('click', () => ($('roads').close(), goToday()));
  const dayRow = make('li');
  dayRow.append(day);
  $('road-list').replaceChildren(
    ...(haveToday() ? roads : roads.slice(0, TODAY)).map((road, i) => {
      const best = bestOf(road)?.ms;
      const rank = best && rankOf(road, best);
      const button = make('button');
      button.type = 'button';
      button.setAttribute('aria-current', String(i === game.at));
      const text = make('span');
      text.append(make('b', '', road.name), make('small', '', `${i === TODAY ? 'Today: ' : ''}${madeOf(road)}, ${laid(road).finish - START} m`));
      const route = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      route.setAttribute('viewBox', '0 0 200 120');
      route.setAttribute('class', 'route');
      const way = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      way.setAttribute('d', routeOf(road, 190, 110, 9).d);
      route.append(way);
      button.append(route, text, make('span', 'ms', best ? time(best) : ''), medalIcon(rank || 'bronze', Boolean(rank)));
      // The sheet may be open past midnight, so the day is asked for again.
      button.addEventListener('click', () => ($('roads').close(), i === TODAY ? goToday() : home(i)));
      const li = make('li');
      li.append(button);
      return li;
    }),
    ...(haveToday() ? [] : [dayRow]),
  );
  $('roads').showModal();
}
function openRivals() {
  const road = roads[game.at];
  const now = rivalOf(road)?.id ?? 'none';
  const row = (id, icon, name, small, ms, ok = true) => {
    const button = make('button');
    button.type = 'button';
    button.disabled = !ok;
    button.setAttribute('aria-pressed', String(id === now));
    const text = make('span');
    text.append(make('b', '', name), make('small', '', small));
    button.append(icon, text, make('span', 'ms', ms ? time(ms) : ''));
    button.addEventListener('click', () => {
      chosen[road.id] = id;
      $('rivals').close();
      home();
    });
    const li = make('li');
    li.append(button);
    return li;
  };
  const best = bestOf(road)?.ms;
  $('rival-list').replaceChildren(
    ...rivalsOf(road).map((r) =>
      r.person
        ? row(r.id, make('span', 'dot other'), r.name, r.ok ? 'Time checked on this phone' : 'This time does not hold when driven again', r.ms, r.ok)
        : row(r.id, medalIcon(r.id, Boolean(best) && best <= r.ms), r.name, best && best <= r.ms ? 'Beaten' : 'The house driver', r.ms),
    ),
    row('none', make('span', 'dot nobody'), best ? 'Only your best' : 'Nobody', best ? 'Your own ghost, alone' : 'An empty road', best),
  );
  $('rivals').showModal();
}
function openSettings() {
  $('set-sound').checked = sound.effectsOn;
  $('set-still').checked = options.still;
  $('how').textContent = !byKeys
    ? 'Put a thumb anywhere low on the screen. Slide it to steer, pull it down a little to lift off the gas, further to brake. To slide, turn in and brake for a moment, then steer the slide.'
    : 'Left and right arrows or A and D steer. Down, S or the space bar brakes, Shift lifts off the gas. R starts again, Escape pauses. To slide, turn in and brake for a moment, then steer the slide.';
  $('settings').showModal();
}

// ---------- pause ----------
function pause() {
  if (game.mode !== 'drive' && game.mode !== 'ready') return;
  game.mode = 'paused';
  hum(null);
  letGo();
  loop.stop();
  $('paused').showModal();
}
function resume() {
  if (game.mode !== 'paused') return;
  if ($('paused').open) $('paused').close();
  // The sheet gives the focus back to the button that opened it, and the keys belong to the car.
  document.activeElement?.blur();
  wake();
  // The road waits for the hands to be back on it.
  game.mode = 'ready';
  pop('tip', byKeys ? 'Press an arrow key to drive on' : 'Put your thumb down to drive on', 600);
  $('tip').className = 'low';
  loop.start();
}

const loop = createLoop(step, draw, { onHide: () => (game.mode === 'drive' || game.mode === 'ready' ? pause() : hum(null)) });
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && scene && game.mode !== 'paused' && game.mode !== 'load') loop.start();
});

// ---------- wiring ----------
const click = (id, fn) =>
  $(id).addEventListener('click', () => {
    wake();
    sound.play('tap');
    fn();
  });
click('drive', drive);
click('prev', () => turnTo(-1));
click('next', () => turnTo(1));
click('open-roads', openRoads);
click('open-today', goToday);
click('open-rivals', openRivals);
click('open-settings', openSettings);
click('pause', pause);
// Over the line there is a result to see first.
click('again-now', () => game.mode === 'over' || start());
click('again', () => armed() && start());
click('result-home', () => armed() && home());
click('result-next-road', () => armed() && turnTo(1));
click('resume', resume);
click('paused-again', () => start());
click('paused-home', () => home());
for (const id of ['roads', 'rivals', 'settings']) click(`${id}-close`, () => $(id).close());
// A tap beside a sheet closes it.
for (const id of ['roads', 'rivals', 'settings']) $(id).addEventListener('click', (e) => e.target === $(id) && e.clientY < $(id).getBoundingClientRect().top && $(id).close());
$('paused').addEventListener('cancel', (e) => (e.preventDefault(), resume()));
$('set-sound').addEventListener('change', (e) => (sound.effectsOn = e.target.checked));
$('set-still').addEventListener('change', (e) => {
  options.still = prefs.still = e.target.checked;
  save('prefs', prefs);
});
let spaced = false; // whether the space bar went down where it may press a button
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const { mode } = game;
  if (/^Arrow|^Space$/.test(e.code) && (mode === 'drive' || mode === 'over' || (mode === 'ready' && document.activeElement === document.body))) e.preventDefault();
  // The brake is also the key that presses a button: one still held from the road presses nothing.
  if (e.code === 'Space') {
    spaced = !e.repeat && (mode !== 'result' || armed());
    if (mode === 'result' && !spaced) e.preventDefault();
  }
  if (e.repeat || document.querySelector('dialog[open]')) return;
  wake();
  if (mode === 'ready' && e.code !== 'Escape' && e.code !== 'KeyP' && e.code !== 'Tab') {
    // A button reached by Tab still does what Enter and the space bar do to it.
    if (document.activeElement === document.body || !/^(Enter|Space)$/.test(e.code)) go();
    return;
  }
  if (e.code === 'KeyR' && (mode === 'drive' || armed())) start();
  else if ((e.code === 'Escape' || e.code === 'KeyP') && (mode === 'drive' || mode === 'ready')) {
    e.preventDefault();
    pause();
  } else if (e.code === 'Escape' && armed()) home();
  else if (mode === 'home' && e.code === 'ArrowLeft') turnTo(-1);
  else if (mode === 'home' && e.code === 'ArrowRight') turnTo(1);
  else if (mode === 'home' && e.code === 'Enter' && document.activeElement === document.body) drive();
});
addEventListener('keyup', (e) => game.mode === 'result' && e.code === 'Space' && !spaced && e.preventDefault());
const fit = () => {
  scene?.resize(innerWidth, innerHeight);
  if (game.mode === 'home') fitName();
};
addEventListener('resize', () => {
  fit();
  if (game.mode === 'result' || game.mode === 'paused') draw(1);
});
$('view').addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  loop.stop();
  hum(null);
  if (game.mode === 'drive' || game.mode === 'ready') pause();
  $('cannot-text').textContent = 'The phone took its graphics back for a moment. The road comes back by itself; if it does not, close the app and open it again.';
  $('cannot').hidden = false;
});
$('view').addEventListener('webglcontextrestored', () => {
  $('cannot').hidden = true;
  if (game.mode === 'home') loop.start();
  else if (game.mode !== 'load') draw(1);
});

handroll.on('change', async () => {
  await read();
  if (game.mode === 'home' && !document.querySelector('dialog[open]')) home();
});
/** A line at the top of the title and the result, for what must be seen; it never covers a road being driven. */
let noticed = ''; // what the line is about, so that it goes when that is over
function notice(text, { link = false, about = '' } = {}) {
  noticed = about;
  $('notice-text').textContent = text;
  $('notice-link').hidden = !link;
  $('notice').hidden = !text;
}
const settled = (about) => noticed === about && notice('');
/** A road by the id a run is kept under: one of the nine, or a day's, which may be over by the time a run is sent. */
async function laidOf(id) {
  const [, date] = /^day-(\d{4}-\d\d-\d\d)$/.exec(id) ?? [];
  const road = roads.find((r) => r.id === id) ?? (date && (await makeDay(date).catch(() => null)));
  return road ? laid(road) : null;
}
// One at a time: two refusals of one road must each see what the other left.
let sending = Promise.resolve();
handroll.on('write-failed', (error) => {
  sending = sending.then(async () => {
    const said = await sendAgain(error, laidOf);
    if (said?.words) notice(said.ok ? `A time you drove offline: ${said.words}` : said.words, { about: said.ok ? '' : 'save' });
    if (game.mode === 'home' && !document.querySelector('dialog[open]')) home();
  });
});
// The run goes on: what it earns waits on this phone until the person has signed in again.
handroll.on('auth-required', () => notice('Your sign-in here has ended. Your times wait on this phone.', { link: true }));
$('notice-close').addEventListener('click', () => notice(''));

// ---------- start ----------
try {
  scene = createScene(THREE, $('view'), options);
} catch {
  $('cannot-text').textContent = 'Tornanti draws in 3D with WebGL 2, and this browser has none. Try the latest Safari or Chrome.';
  $('cannot').hidden = false;
}
if (scene) {
  // Last time's detail, tried one step higher: the phone may have been busy.
  scene.setLevel(Math.max(0, load('level', 0) - 1));
  fit();
  const at = load('at', 0);
  if (at === TODAY) await makeToday().catch(() => {});
  home(roads[at] ? at : 0);
  await read();
  if (game.mode === 'home') home();
  if (store.failed) say('Your times could not be read. Check your connection.');
  makeToday().catch(() => {});
  if (store.ready) {
    const said = await keepUnsaved(laidOf);
    if (said) notice(said.ok ? `A time from before: ${said.words}` : said.words, { about: said.ok ? '' : 'save' });
    if (said && game.mode === 'home' && !document.querySelector('dialog[open]')) home();
  }
}
window.tornanti = { game, scene, options, start, home };
