import { handroll } from '/_handroll/client.js';
import { createLoop } from '/_handroll/lib/loop@1.0.1/index.js';
import { drag, keys } from '/_handroll/lib/pointer@1.1.0/index.js';
import { settle } from '/_handroll/lib/settle@1.0.1/index.js';
import { NUMBERS, createChain, numberOf } from './islands.js';
import { HZ, LEAP, LIGHT, MARKS, newFlight, sound as isSound, step } from './flight.js';
import { SAILS, SHAPES, dye } from './craft.js';
import { createSound } from './sound.js';
import { counts, createLogbook, dayOf, local, noon } from './logbook.js';
import shrikhand from './font.js';

const $ = (id) => document.getElementById(id);
const make = (tag, props = {}, ...kids) => {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...kids);
  return el;
};

// ---- words ----

/** A distance; the space in it does not break. */
const metres = (n) => `${Math.floor(n).toLocaleString()}\u00a0m`;
/** A distance in the fat letters, which have no space that does not break: the style keeps it on one line. */
function figure(el, n) {
  el.textContent = metres(n).replace('\u00a0', ' ');
  el.style.setProperty('--long', el.textContent.length);
}
const dated = (day, form) => noon(day).toLocaleDateString(undefined, form);
/** "Yesterday", or the day by its name. */
function called(day, today) {
  const ago = Math.round((noon(today) - noon(day)) / 86_400_000);
  if (ago === 0) return 'Today';
  if (ago === 1) return 'Yesterday';
  return dated(day, ago > 1 && ago < 7 ? { weekday: 'long' } : { day: 'numeric', month: 'short' });
}
const SKIES = { clear: 'light wind', breezy: 'breezy', showers: 'showers about', windy: 'strong wind' };
const WINGS = {
  heron: ['Heron', 'glides farther'],
  swift: ['Swift', 'keeps its speed'],
  kite: ['Kite', 'climbs faster'],
  petrel: ['Petrel', 'is lifted by rain'],
};
const SAIL_WORDS = {
  plain: ['First cloth', 'Yours from the start'],
  skim: ['Skimmer', 'Fly 300 m low over the sea in one go'],
  cloud: ['Cloudbase', 'Climb to the foot of a cloud'],
  stone: ['Skipping stone', 'Skip off the sea three times in one flight'],
  vent: ['Fire kite', 'Ride high over a volcano'],
  canyon: ['Canyon', 'Take every spark in a canyon'],
  weave: ['Needle and thread', 'Take every spark between the sea stacks'],
  rain: ['Rainmaker', 'Fly through the middle of a shower'],
  fast: ['Red dive', 'Reach 252 km/h: dive from cloud height'],
  strings: ['Five strings', 'Take five whole strings of sparks in one flight'],
  night: ['Night flight', 'Fly 1,000 m after sunset'],
  far5: ['Far islands', 'Fly 5,000 m'],
  far10: ['Beyond the maps', 'Fly 10,000 m'],
};

// ---- what this phone keeps ----

const PREFS = { effects: true, music: true, up: false, sail: 'plain', level: 0, tip: 0, ...local.get('westering.prefs', {}) };
if (!(PREFS.sail in SAILS)) PREFS.sail = 'plain';
const keepPrefs = () => local.set('westering.prefs', PREFS);
const FLIGHT = 'westering.flight';
let wrote = null; // the flight as this window last wrote it down: other text came from another window

/** Writes the flight down as it stands, so that it can be taken up again as it was. */
function writeDown() {
  if (!game || game.ended || game.flight.over) return;
  // Another window has another flight in the air, or has flown on with this one, or down.
  const there = leftOver();
  if (wrote && (there?.id !== game.id || there.flight.t > game.flight.t)) return;
  wrote = { id: game.id, day: game.day, mode: game.mode, by: game.by, flight: game.flight };
  local.set(FLIGHT, wrote);
}
function strike() {
  wrote = null;
  local.set(FLIGHT, null);
}
/** The flight left in the air, if there is one that can go on. */
function leftOver() {
  const kept = local.get(FLIGHT, null);
  if (!kept || !isSound(kept.flight) || typeof kept.id !== 'string' || !['day', 'own', 'calm'].includes(kept.mode)) return null;
  try {
    if (dayOf(noon(kept.day)) !== kept.day) return null;
  } catch {
    return null;
  }
  return kept;
}

// ---- the game ----

const still = matchMedia('(prefers-reduced-motion: reduce)');
const stage = $('stage');
let scene = null;
let today = dayOf(new Date());
/** @type {{ id: string, day: string, mode: 'day' | 'own' | 'calm', flight: any, chain: any, before: any, lines: any[] } | null} */
let game = null;
let where = 'home'; // or 'fly', 'paused' or 'over'
let was = {}; // the glider one step ago
let shownFlight = null; // what the picture shows when nobody flies
let shownChain = null;
const ears = createSound(PREFS);

const logbook = createLogbook(handroll, {
  changed: () => {
    handOver();
    if (where === 'home') paintHome();
    if (where === 'over') paintOver();
    if ($('log').open) paintLog();
  },
  told(what) {
    // What Handroll refuses is told from the logbook, after a reload too.
    if (what === 'signin') $('signin').hidden = false;
    if (where === 'over') paintOver();
  },
});
let lost = 0; // since the picture was taken away

const SHOWN = ['home', 'paused', 'over'];
function show(next) {
  where = next;
  for (const id of SHOWN) $(id).hidden = id !== next;
  $('hud').hidden = next !== 'fly';
  // Last, so that a result's own button is the first a key presses; the style shows them over the rest.
  if (next !== 'fly') $(next).querySelector('.actions').append($('notices'));
  if (next !== 'fly') {
    $('word').hidden = true;
    $('thumb').hidden = true;
  }
}
const say = (text) => ($('live').textContent = text);

/** Lines across the sea where others came down: the pilot's own last day and today, and today's farthest of everybody else. */
function linesFor(day, mode) {
  if (mode !== 'day') {
    const { best } = logbook.standing(today);
    return best ? [{ far: best.metres, name: 'Your farthest', colour: '#ffd21f' }] : [];
  }
  const had = logbook.standing(day);
  const lines = [];
  const mine = had.today?.metres ?? 0;
  // Whoever has been passed today is no mark to fly to any more.
  if (had.last?.metres > mine) lines.push({ far: had.last.metres, name: called(had.last.day, today), colour: '#ffd21f' });
  if (had.today) lines.push({ far: had.today.metres, name: day === today ? 'Your best today' : 'Your best that day', colour: '#ff8fc4' });
  for (const f of logbook.table(day)) if (!logbook.isMe(f.by) && f.metres > mine) lines.push({ far: f.metres, name: logbook.nameOf(f.by), colour: '#7df3e9' });
  return lines.sort((a, b) => a.far - b.far);
}

/** A flight left in the air by another person on this phone is put by for them, and theirs is taken up when they are back. */
function handOver() {
  const pilot = logbook.pilot;
  if (pilot === undefined || !scene) return;
  if (game?.guessed) {
    game.guessed = false;
    if (!logbook.away) game.by = pilot;
    writeDown();
  }
  if (where === 'paused' && game.by !== undefined && game.by !== pilot) {
    local.set(`${FLIGHT}.${game.by}`, wrote);
    strike();
    home();
  }
  const mine = `${FLIGHT}.${pilot}`;
  const left = local.get(mine, null);
  if (where === 'home' && left && !local.get(FLIGHT, null)) {
    local.set(FLIGHT, left);
    local.set(mine, null);
    arrive();
  }
}

function open(chain, flight) {
  shownChain = chain;
  shownFlight = flight;
  scene.open(chain, flight, PREFS.sail);
}

function begin(mode, number, kept = null) {
  const day = kept?.day ?? (today = dayOf(new Date()));
  const chain = shownChain?.number === number && !kept ? shownChain : createChain(number);
  const flight = kept?.flight ?? newFlight(number, { calm: mode === 'calm' });
  game = { id: kept?.id ?? crypto.randomUUID(), day, mode, by: kept ? kept.by : logbook.person, guessed: !kept && logbook.pilot === undefined, flight, chain, before: logbook.standing(day), lines: mode === 'calm' ? [] : linesFor(day, mode) };
  // From the cliff the camera only moves in behind; anywhere else the islands are other ones.
  if (chain !== shownChain || kept || shownFlight.t > 0) open(chain, flight);
  // The same islands again: what trails behind the glider is of the flight before.
  else if (where === 'over') scene.snap(flight);
  scene.dress(flight, PREFS.sail);
  scene.lines = game.lines;
  was = { ...flight };
  ears.key(number);
  $('sun').hidden = $('far').hidden = mode === 'calm';
}

function flyOn({ slowly = false } = {}) {
  if (lost) return noPicture();
  pace = slowly ? 0.12 : 1;
  owed = 0;
  fingers.x = fingers.y = 0;
  show('fly');
  shown = {};
  recent.length = 0;
  loop.start();
  stage.focus({ preventScroll: true });
}

function start(mode, number) {
  // Another window may have left a flight in the air: that one first.
  const left = leftOver();
  if (left && left.id !== game?.id) return arrive();
  strike();
  begin(mode, number);
  tip = PREFS.tip < TIPS.length ? PREFS.tip : -1;
  tipFor = holdTips = 0;
  used = { lean: 0, dive: 0 };
  if (tip < 0 && mode === 'calm') tell('A calm flight has no end and no score', 4);
  writeDown();
  flyOn();
}

function pause() {
  if (where !== 'fly') return;
  if (game.flight.over) return finish();
  writeDown();
  $('paused-title').textContent = 'Paused';
  paintPaused();
  show('paused');
  ears.fly(null);
}

function paintPaused() {
  const { flight, mode, day } = game;
  const over = mode === 'day' ? (day === today ? 'over today’s islands' : `over the islands of ${dated(day, { weekday: 'long' })}`) : `over islands no. ${flight.number.toLocaleString()}`;
  $('paused-far').textContent = mode === 'calm' ? `Calm, ${over}` : `${metres(flight.far)} ${over}`;
  $('finish').textContent = mode === 'calm' ? 'Leave' : 'End this flight';
}

/** The flight is over: written down at once, then shown. */
function finish() {
  today = dayOf(new Date());
  const { flight, mode, day, id } = game;
  const far = Math.floor(flight.far);
  // Ended by its button, it has not come down: closing the app on its result must not write it down again.
  game.ended = true;
  strike();
  ears.fly(null);
  if (mode === 'calm' || far < 1) return home();
  game.before = logbook.standing(day);
  const data = { key: id, day, mode, number: flight.number, metres: far, seconds: Math.max(1, Math.round(flight.t / HZ)), marks: [...flight.marks] };
  game.data = data;
  game.fresh = data.marks.filter((m) => !game.before.marks.includes(m));
  if (counts(data, game.before)) logbook.keep(data, game.by, game.guessed);
  paintOver();
  show('over');
  settle($('over'), { quiet: 500 });
  say(`${$('over-title').textContent}. ${metres(far)}. ${$('over-line').textContent}`);
  if (data.metres > (game.before.best?.metres ?? 0)) ears.play('best');
}

function paintOver() {
  const { data, before, fresh, day, flight } = game;
  const m = data.metres;
  const { best, last, today: had } = before;
  const first = !best;
  // A flight may be ended on a later day than its own.
  const that = day === today ? 'today' : 'that day';
  const lastCalled = last && called(last.day, today);
  const lastDay = lastCalled === 'Yesterday' ? 'yesterday' : lastCalled;
  const title = first
    ? 'Your first flight'
    : m > best.metres
      ? 'Your farthest ever'
      : data.mode === 'day' && last && m > last.metres && m > (had?.metres ?? 0)
        ? `Farther than ${lastDay}`
        : data.mode === 'day' && had && m > had.metres
          ? `Your farthest ${that}`
          : flight.over === 'land'
            ? 'Down with the light'
            : flight.over
              ? 'Down in the sea'
              : 'Flight ended';
  $('over-title').textContent = title;
  figure($('over-far'), m);
  const aim = data.mode === 'day' ? (had && (!last || had.metres > last.metres || m > last.metres) ? [`your farthest ${that}`, had.metres] : last ? [lastDay, last.metres] : null) : best && ['your farthest', best.metres];
  const why = flight.over === 'land' ? 'Too little light to kick off again.' : flight.over ? 'You came in slowly. A fast glider skips off the sea.' : '';
  const against = !aim ? '' : m > aim[1] ? `${metres(m - aim[1])} past ${aim[0]}` : m === aim[1] ? `Level with ${aim[0]}` : `${metres(aim[1] - m)} short of ${aim[0]}`;
  $('over-line').textContent = [why, against].filter(Boolean).join(' ');
  $('over-line').hidden = !why && !against;
  $('over-marks').replaceChildren(
    ...fresh.map((name) => {
      const li = make('li');
      li.append(swatch(name), make('span', {}, SAIL_WORDS[name][0], make('small', { textContent: 'A new sail, in Sails' })));
      return li;
    }),
  );
  $('over-table').ariaLabel = `Everybody’s farthest ${that}`;
  const rows = data.mode === 'day' && logbook.shared ? logbook.table(day) : [];
  paintTable($('over-table'), rows.length > 1 || rows.some((f) => !logbook.isMe(f.by)) ? rows.slice(0, 6) : []);
  const note = logbook.refused ? REFUSED() : (logbook.waiting && !navigator.onLine ? 'Kept on this phone. It goes to Handroll when you are online.' : '');
  $('over-note').hidden = !note;
  $('over-note').textContent = note;
}

const REFUSED = () =>
  logbook.refused === 1 ? 'Handroll did not take one flight. It is only on this phone.' : `Handroll did not take ${logbook.refused} flights. They are only on this phone.`;

function paintTable(list, rows) {
  list.replaceChildren(
    ...rows.map((f) => make('li', { className: logbook.isMe(f.by) ? 'me' : '' }, make('span', { textContent: logbook.isMe(f.by) ? 'You' : logbook.nameOf(f.by) }), make('b', { textContent: metres(f.metres) }))),
  );
}

function home() {
  game = null;
  today = dayOf(new Date());
  const number = numberOf(today);
  if (shownChain?.number !== number || shownFlight.t > 0) open(createChain(number), newFlight(number));
  scene.lines = [];
  scene.snap(shownFlight, 1);
  scene.dress(shownFlight, PREFS.sail);
  show('home');
  paintHome();
  loop.start();
}

function paintHome() {
  if (!shownChain) return;
  $('today').textContent = `${dated(today, { weekday: 'long', day: 'numeric', month: 'long' })}, ${SKIES[shownChain.weather]}`;
  const { best, today: had, last } = logbook.standing(today);
  const parts = [];
  if (had) parts.push(`Today ${metres(had.metres)}`);
  if (last) parts.push(`${called(last.day, today)} ${metres(last.metres)}`);
  if (!parts.length && best) parts.push(`Farthest ${metres(best.metres)}`);
  const lead = logbook.shared && logbook.table(today)[0];
  if (lead && !logbook.isMe(lead.by)) parts.push(`${logbook.nameOf(lead.by)} ${metres(lead.metres)}`);
  $('empty').hidden = !!parts.length;
  $('marks-line').hidden = !parts.length;
  $('marks-line').textContent = parts.join(' · ');
  $('fly').textContent = had ? 'Fly today again' : 'Fly today’s islands';
}

// ---- the thumb ----

const REACH = 50; // pixels of slide for a full lean or dive
const DEAD = 4;
const fingers = { x: 0, y: 0 };
const held = keys();
const stick = { x: 0, y: 0 };
let from = null;
let used = { lean: 0, dive: 0 };

const bent = (d) => {
  const t = Math.max(0, Math.min(1, (Math.abs(d) - DEAD) / (REACH - DEAD)));
  return Math.sign(d) * t;
};
function slide(p) {
  // The middle comes along behind a thumb that slides on, so that turning back is felt at once.
  const dx = p.x - from.x;
  const dy = p.y - from.y;
  const far = Math.hypot(dx, dy);
  const most = REACH * 1.15;
  if (far > most) {
    from.x = p.x - (dx / far) * most;
    from.y = p.y - (dy / far) * most;
  }
  fingers.x = bent(p.x - from.x);
  fingers.y = bent(p.y - from.y) * (PREFS.up ? -1 : 1);
  const ring = $('thumb');
  ring.style.translate = `${from.x}px ${from.y}px`;
  ring.firstChild.style.translate = `${p.x - from.x}px ${p.y - from.y}px`;
}
drag(stage, {
  start(p) {
    ears.wake();
    if (where !== 'fly') return;
    from = { x: p.x, y: p.y };
    $('thumb').hidden = false;
    slide(p);
  },
  move: (p) => from && slide(p),
  end() {
    from = null;
    fingers.x = fingers.y = 0;
    $('thumb').hidden = true;
  },
});
addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]')) return;
  if (e.key === 'Escape' || e.key === 'p') {
    if (where === 'fly') pause();
    else if (where === 'paused') resume();
  } else if (where === 'fly' && e.key.startsWith('Arrow')) e.preventDefault();
});
function readStick() {
  const kx = (held.held('ArrowRight') || held.held('KeyD') ? 1 : 0) - (held.held('ArrowLeft') || held.held('KeyA') ? 1 : 0);
  const ky = (held.held('ArrowDown') || held.held('KeyS') || held.held('Space') ? 1 : 0) - (held.held('ArrowUp') || held.held('KeyW') ? 1 : 0);
  // A key is all or nothing: it comes on over a moment, as a thumb does.
  keyed.x += (kx - keyed.x) * 0.16;
  keyed.y += (ky - keyed.y) * 0.16;
  stick.x = from ? fingers.x : Math.abs(keyed.x) < 0.02 ? 0 : keyed.x;
  stick.y = from ? fingers.y : Math.abs(keyed.y) < 0.02 ? 0 : keyed.y;
  if (Math.abs(stick.x) > 0.2) used.lean++;
  if (stick.y > 0.2) used.dive++;
}
const keyed = { x: 0, y: 0 };

// ---- words over a flight ----

let wordEnd = 0;
function tell(text, seconds = 2.6, big = false) {
  $('word-text').textContent = text;
  $('word').classList.toggle('big', big);
  $('word').hidden = false;
  wordEnd = performance.now() + seconds * 1000;
}

// The first flights say how, one thing at a time. What the thumb must do stays until it has done it, whenever that was.
let tip = -1;
let tipFor = 0;
let holdTips = 0; // steps other words have the place
const TIPS = [
  { text: 'Put a thumb down anywhere and slide it sideways to lean', done: () => used.lean > 20 || used.dive > 60 },
  { text: () => `Slide ${PREFS.up ? 'up' : 'down'} to dive. The faster you go, the higher you swoop`, done: () => used.dive > 24 },
  { text: 'Now let go: the speed carries you up', done: () => stick.y === 0 && game.flight.climb > 0.12 },
  { text: 'Arrows climb where air rises. Slow down in them to go higher', done: () => tipFor > HZ * 5 },
  { text: 'Sparks are white at your height. Each holds the sun up a little', done: () => tipFor > HZ * 5 },
];
/** What has been learnt is not told again, in this flight or the next. */
function nextTip() {
  tip = tip + 1 < TIPS.length ? tip + 1 : -1;
  tipFor = 0;
  PREFS.tip = tip < 0 ? TIPS.length : tip;
  keepPrefs();
}
function tips() {
  if (holdTips > 0) holdTips--;
  if (tip < 0 || holdTips > 0) return;
  const t = TIPS[tip];
  // The swoop is over in a moment: after it, there is nothing to say of it.
  if (t.done() && (tipFor === 0 || tipFor > HZ * 1.6)) {
    nextTip();
    return;
  }
  // Only a fast glider has speed to be carried up by.
  if (tip === 2 && ((stick.y <= 0 && game.flight.v < 36) || tipFor > HZ * 4)) return nextTip();
  tipFor++;
  tell(typeof t.text === 'function' ? t.text() : t.text, 0.4);
}

let atGate = null;
function hoopsAhead() {
  const { flight: f, chain } = game;
  const o = chain.near(f.s);
  for (const island of [o, chain.at(o.i + 1)]) {
    const g = island.gate;
    if (!g || g === atGate || g.s < f.s || g.s - f.s > 420) continue;
    // Said while both are to be seen.
    const seen = g.at.every((x) => {
      const p = scene.place(x, g.y, g.s);
      return p && p.x > 0 && p.x < stage.clientWidth;
    });
    if (!seen) continue;
    atGate = g;
    const [a, b] = g.wings.map((w) => WINGS[w].join(' '));
    tell(`Two hoops, other wings\nLeft: ${a}\nRight: ${b}`, 7);
    holdTips = HZ * 7;
  }
}

/** Says once what rain does, to whoever flies into it. */
function showers() {
  const { flight: f, chain } = game;
  if (game.wet) return;
  const o = chain.near(f.s);
  for (const { rain: w } of [o, chain.at(o.i + 1)])
    if (w && Math.hypot(f.x - w.x, f.s - w.s) < w.r * 0.85) {
      game.wet = true;
      tell(f.wings === 'petrel' ? 'Rain lifts petrel wings' : 'Rain pushes you down. Fly out of it');
      holdTips = HZ * 3;
    }
}

/** What happened in a step, seen, heard and felt. */
function heard(what, more) {
  const f = game.flight;
  ears.play(what === 'spark' && more.whole ? 'whole' : what, more);
  if (what === 'spark') {
    scene.burst(more.x, more.y, more.s, more.whole ? 44 : 13);
    pulse();
    if (more.whole) tell(game.mode === 'calm' ? 'A whole string!' : 'A whole string! More light, and a push', 1.8);
  }
  else if (what === 'skip') {
    scene.burst(f.x, 0.5, f.s, 34, true);
    scene.shake(0.8);
    buzz(20);
  } else if (what === 'knock') {
    scene.shake(1);
    buzz(30);
  } else if (what === 'leap') tell('You kicked off again, for 15 seconds of light');
  else if (what === 'lantern') {
    scene.burst(f.x, f.y, f.s, 44);
    scene.burst(f.x, f.y + 6, f.s, 90);
    scene.shake(0.7);
    tell('Your lantern lifted you. It is burnt up now', 2.6, true);
  } else if (what === 'wings') {
    scene.dress(f, PREFS.sail);
    scene.burst(f.x, f.y, f.s, 60);
    tell(`${WINGS[more][0]} wings, and a new lantern`, 2.6, true);
    holdTips = HZ * 3;
  } else if (what === 'mark') {
    if (!game.before.marks.includes(more)) tell(`${SAIL_WORDS[more][0]}! A new sail`, 3, true);
  } else if (what === 'sunset' && !game.dusk) {
    game.dusk = true;
    tell('The sun is down. Stay up as long as you can', 4, true);
  }
  else if (what === 'whale') {
    scene.burst(f.x, f.y, f.s, 50, true);
    scene.shake(0.5);
    tell('A whale’s breath!', 1.6);
  } else if (what === 'miss' && more < 40) tell(`Past the hoop by ${Math.max(1, Math.round(more))} m`, 1.8);
  else if (what === 'down') scene.burst(f.x, f.y, f.s, 40, f.over === 'sea');
}
/** The sun over a flight swells a moment with the light a spark gives. */
function pulse() {
  const el = $('sun');
  el.classList.remove('more');
  void el.offsetWidth;
  el.classList.add('more');
}
function buzz(ms) {
  try {
    if (PREFS.effects) navigator.vibrate?.(ms);
  } catch {
    // Not every phone can.
  }
}

// ---- the loop ----

let pace = 1; // slower for a moment as a flight is taken up again
let owed = 0;
let shown = {};
let endIn = 0;
const recent = [];
let frameAt = 0;
let skipped = false;

function tick() {
  if (where !== 'fly') return;
  pace = Math.min(1, pace + 1 / HZ / 1.4);
  owed += pace;
  if (owed < 1) return;
  owed -= 1;
  const f = game.flight;
  if (f.over) {
    // It lies there a moment before the result.
    if (--endIn <= 0) finish();
    return;
  }
  readStick();
  Object.assign(was, f);
  step(f, game.chain, stick, heard);
  if (f.over) {
    endIn = HZ * 0.9;
    // Kept now: the app may be closed before the result shows.
    if (game.mode !== 'calm') local.set(FLIGHT, { ...wrote, ended: true, flight: f });
    return;
  }
  tips();
  hoopsAhead();
  showers();
  if (f.t % HZ === 0) writeDown();
  while (game.lines[0] && f.far > game.lines[0].far) {
    const line = game.lines.shift();
    ears.play('line');
    tell(line.name === 'Your farthest' ? 'Farther than ever' : line.name.startsWith('Your best') ? line.name.replace('best', 'farthest') : `Past ${line.name === 'Yesterday' ? 'yesterday' : line.name}`, 2.6, true);
  }
}

function draw(part) {
  const now = performance.now();
  // On a screen that stands still, every other frame is enough.
  if (where !== 'fly' && (skipped = !skipped)) return;
  const dt = Math.min(0.1, (now - frameAt) / 1000);
  frameAt = now;
  const f = game?.flight ?? shownFlight;
  if (where === 'fly') {
    scene.draw(was, f, Math.min(1, pace < 1 ? owed + part * pace : part), dt);
    ears.fly(f.over ? null : f);
    paintHud(f, now);
    watch(dt * 1000);
  } else if (where === 'home') scene.draw(f, f, 1, dt, true);
  else scene.draw(was, f, 1, dt * 0.25);
}

/** Changes the page only where something else is to be read. */
function put(id, value, set) {
  if (shown[id] === value) return;
  shown[id] = value;
  set($(id), value);
}
function paintHud(f, now) {
  put('far', Math.floor(f.far), (el, n) => figure(el, n));
  const line = game.lines[0];
  const next = line && line.far - f.far < 2500 ? `${line.name} in ${metres(Math.max(1, Math.ceil((line.far - f.far) / 10) * 10))}` : '';
  put('next', next, (el) => {
    el.hidden = !next;
    el.textContent = next;
  });
  const fast = f.v > 50 ? `${Math.round((f.v * 3.6) / 5) * 5} km/h` : '';
  put('fast', fast, (el) => {
    el.hidden = !fast;
    el.textContent = fast;
  });
  if (!game.late && !f.over && game.mode !== 'calm' && f.light < LEAP) {
    game.late = true;
    tell('Little light left. Land will hold you now', 3.5, true);
  }
  const part = Math.ceil((f.light / LIGHT) * 60) / 60;
  put('sun-at', part, (el) => {
    const a = Math.PI * (1 - (1 - part)) * 0.5 + (part ? 0 : -0.16);
    el.setAttribute('cx', String(28 + Math.cos(a) * 22));
    el.setAttribute('cy', String(28 - Math.sin(a) * 22));
  });
  put('sun', part < 0.2, (el) => el.classList.toggle('low', part < 0.2));
  if (!$('word').hidden && now > wordEnd) $('word').hidden = true;
}

/** Looks go before smoothness: half of the last 45 frames late, and the picture gets simpler. */
function watch(ms) {
  recent.push(ms);
  if (recent.length < 45) return;
  const middle = [...recent].sort((a, b) => a - b)[22];
  recent.length = 0;
  if (middle > 19.5 && scene.level < 4) {
    scene.level += 1;
    PREFS.level = scene.level;
    keepPrefs();
  }
}

const loop = createLoop(tick, draw, {
  hz: HZ,
  onHide: () => {
    pause();
    writeDown();
  },
});
addEventListener('pagehide', writeDown);
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !scene) return;
  // Another window may have flown on, or ended the flight, while this one lay behind it.
  if (where === 'paused') {
    const kept = local.get(FLIGHT, null);
    if (kept?.id !== wrote?.id || kept?.flight?.t !== wrote?.flight?.t) return arrive();
  }
  if (where === 'home' && dayOf(new Date()) !== today) home();
  loop.start();
});
setInterval(() => {
  if (where === 'home' && !document.hidden && dayOf(new Date()) !== today && !document.querySelector('dialog[open]')) home();
}, 5000);

// ---- buttons ----

$('fly').addEventListener('click', () => {
  today = dayOf(new Date());
  start('day', numberOf(today));
});
$('own').addEventListener('click', () => start('own', 1 + Math.floor(Math.random() * NUMBERS)));
$('calm').addEventListener('click', () => start('calm', 1 + Math.floor(Math.random() * NUMBERS)));
$('pause').addEventListener('click', pause);
function resume() {
  flyOn({ slowly: true });
  ears.wake();
}
$('resume').addEventListener('click', resume);
$('finish').addEventListener('click', finish);
$('again').addEventListener('click', () => {
  // Past midnight the islands are the new day's.
  today = dayOf(new Date());
  if (game.mode === 'day') start('day', numberOf(today));
  else start(game.mode, game.flight.number);
});
$('leave').addEventListener('click', home);

for (const dialog of document.querySelectorAll('dialog')) {
  dialog.querySelector('.close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => e.target === dialog && dialog.close());
}
$('open-log').addEventListener('click', () => {
  paintLog();
  $('log').showModal();
});
$('open-sails').addEventListener('click', () => {
  paintSails();
  $('sails').showModal();
});
for (const id of ['open-set', 'paused-set'])
  $(id).addEventListener('click', () => {
    paintSet();
    $('set').showModal();
  });

function paintLog() {
  const { best } = logbook.standing(today);
  const all = logbook.all().filter((f) => logbook.isMe(f.by));
  $('log-empty').hidden = !!best;
  $('log-best').hidden = !best;
  if (best) {
    figure($('log-far'), best.metres);
    $('log-when').textContent = `${dated(best.day, { day: 'numeric', month: 'long', year: 'numeric' })}, islands no. ${best.number.toLocaleString()}`;
  }
  const rows = logbook.table(today);
  $('log-shared').hidden = !logbook.shared || !rows.length;
  paintTable($('log-table'), rows);
  const days = [...new Set(all.filter((f) => f.mode === 'day').map((f) => f.day))].sort().reverse().slice(0, 14);
  $('log-week').hidden = !days.length;
  const most = Math.max(...days.map((d) => logbook.standing(d).today.metres));
  $('log-list').replaceChildren(
    ...days.map((d) => {
      const m = logbook.standing(d).today.metres;
      const li = make('li', {}, make('span', { textContent: called(d, today) }), make('b', { textContent: metres(m) }));
      li.style.setProperty('--part', `${(m / most) * 100}%`);
      return li;
    }),
  );
  const notes = [];
  if (logbook.waiting) notes.push('Some flights are only on this phone so far. They go to Handroll by themselves.');
  if (logbook.refused) notes.push(REFUSED());
  if (logbook.odd) notes.push(logbook.odd === 1 ? 'One record here holds no flight that can be read, so it is not counted.' : `${logbook.odd} records here hold no flight that can be read, so they are not counted.`);
  $('log-note').hidden = !notes.length;
  $('log-note').textContent = notes.join(' ');
}

const NUMBER_SAYS = $('number-says').textContent;
$('number-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const field = $('number');
  const n = Number(field.value.replace(/[\s,.’']/g, ''));
  const good = field.value.trim() !== '' && Number.isInteger(n) && n >= 1 && n <= NUMBERS;
  field.setAttribute('aria-invalid', String(!good));
  $('number-says').textContent = good ? NUMBER_SAYS : 'Enter a whole number from 1 to 999,999, like 284113.';
  if (!good) return field.focus();
  $('log').close();
  start('own', n);
});

/** A pair of wings from above, in the dye of a sail. */
function swatch(name) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '-52 -14 104 40');
  svg.setAttribute('aria-hidden', 'true');
  const shape = SHAPES.tern;
  const at = (t, c) => {
    const chord = shape.root + (shape.tip - shape.root) * t ** 1.3;
    return [2 + t * 48, -9 + (shape.back * t ** 1.5 - shape.bow * Math.sin(t * Math.PI) * 0.8 + c * chord) * 7.4];
  };
  const patch = (points, fill) => {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', `M${points.map((q) => q.map((v) => v.toFixed(1)).join(' ')).join('L')}Z`);
    p.setAttribute('fill', fill);
    p.setAttribute('stroke', fill);
    p.setAttribute('stroke-width', '0.6');
    svg.append(p);
  };
  for (const side of [-1, 1]) {
    for (let k = 0; k < 8; k++)
      for (let row = 0; row < 2; row++)
        patch([[k / 8, row / 2], [(k + 1) / 8, row / 2], [(k + 1) / 8, (row + 1) / 2], [k / 8, (row + 1) / 2]].map(([t, c]) => at(t, c)).map(([x, y]) => [x * side, y]), dye(name, k, row));
    patch([[0, 6], [side * 9, 22], [side * 1, 18]], dye(name, side < 0 ? 4 : 7, side < 0 ? 1 : 0));
  }
  return svg;
}
function paintSails() {
  const { marks } = logbook.standing(today);
  $('sail-list').replaceChildren(
    ...['plain', ...MARKS].map((name) => {
      const mine = name === 'plain' || marks.includes(name);
      const button = make('button', { type: 'button', disabled: !mine, className: mine ? '' : 'shut' });
      button.setAttribute('aria-pressed', String(PREFS.sail === name));
      button.append(swatch(name), make('span', {}, SAIL_WORDS[name][0], make('small', { textContent: mine && name !== 'plain' ? `Yours: ${SAIL_WORDS[name][1].toLowerCase()}` : SAIL_WORDS[name][1] })));
      button.addEventListener('click', () => {
        PREFS.sail = name;
        keepPrefs();
        scene.dress(shownFlight, name);
        paintSails();
        $('sail-list').querySelector('[aria-pressed="true"]')?.focus();
      });
      return make('li', {}, button);
    }),
  );
}

function paintSet() {
  $('set-effects').setAttribute('aria-checked', String(PREFS.effects));
  $('set-music').setAttribute('aria-checked', String(PREFS.music));
  $('set-up').setAttribute('aria-checked', String(PREFS.up));
}
for (const [id, name] of [['set-effects', 'effects'], ['set-music', 'music'], ['set-up', 'up']])
  $(id).addEventListener('click', () => {
    PREFS[name] = !PREFS[name];
    keepPrefs();
    paintSet();
    ears.wake();
  });

// ---- a picture to send ----

function poster() {
  const { data } = game;
  const view = $('view');
  const c = make('canvas', { width: 1080, height: 1350 });
  const g = c.getContext('2d');
  // Drawn and copied in one go: a picture in WebGL is gone once the page has shown it.
  scene.draw(was, game.flight, 1, 0);
  const k = Math.max(1080 / view.width, 1350 / view.height);
  // From lower down than its middle, so that the glider is over the number.
  g.drawImage(view, (1080 - view.width * k) / 2, (1350 - view.height * k) * 0.79, view.width * k, view.height * k);
  const fat = (words, x, y, size, fill) => {
    const font = (px) => (g.font = `400 ${px}px Shrikhand, "Arial Black", sans-serif`);
    font(size);
    // However many figures: as large as leaves the same edge on both sides.
    size *= Math.min(1, 940 / g.measureText(words).width);
    font(size);
    g.lineJoin = 'round';
    g.strokeStyle = '#24123f';
    g.lineWidth = size * 0.09;
    g.strokeText(words, x, y);
    g.strokeText(words, x, y + size * 0.06);
    g.fillStyle = fill;
    g.fillText(words, x, y);
  };
  fat('Westering', 60, 190, 170, '#fff3d6');
  fat(metres(data.metres).replace('\u00a0', ' '), 60, 1180, 210, '#ffd21f');
  g.fillStyle = '#24123f';
  g.fillRect(0, 1240, 1080, 110);
  g.font = '700 42px system-ui, sans-serif';
  g.fillStyle = '#fff3d6';
  g.fillText(`${dated(data.day, { day: 'numeric', month: 'long', year: 'numeric' })}  ·  islands no. ${data.number.toLocaleString()}`, 60, 1310, 960);
  const bytes = Uint8Array.from(atob(c.toDataURL('image/png').split(',')[1]), (ch) => ch.charCodeAt(0));
  return new File([bytes], `westering-${data.day}.png`, { type: 'image/png' });
}
$('share').addEventListener('click', async () => {
  const note = $('over-note');
  const tellNote = (words) => {
    note.hidden = !words;
    note.textContent = words;
  };
  try {
    const file = poster();
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file] });
      return;
    }
    const a = make('a', { href: URL.createObjectURL(file), download: file.name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    tellNote('The picture is in your downloads.');
  } catch (error) {
    if (error?.name !== 'AbortError') tellNote('The picture could not be shared. Try again.');
  }
});

// ---- the platform ----

$('view').addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  if (where === 'fly') pause();
  lost = setTimeout(noPicture, 3000);
});
$('view').addEventListener('webglcontextrestored', () => {
  clearTimeout(lost);
  lost = 0;
  if ($('nogl').hidden) return;
  $('nogl').hidden = true;
  show(where);
  loop.start();
});
/** The phone took the picture away and has not given it back: nobody is to fly blind. The flight is written down. */
function noPicture() {
  loop.stop();
  for (const id of SHOWN) $(id).hidden = true;
  $('nogl-text').textContent = game && !game.ended && !game.flight.over ? 'The phone stopped drawing. Your flight is kept: open the game again to fly on.' : 'The phone stopped drawing. Open the game again.';
  $('nogl').hidden = false;
}
$('redraw').addEventListener('click', () => location.reload());

// ---- start ----

function size() {
  scene.resize(stage.clientWidth, stage.clientHeight);
}

/** Home, or the flight that was left in the air. */
function arrive() {
  const kept = local.get(FLIGHT, null);
  // One that came down as the app was closed is counted now.
  if (kept?.ended && isSound({ ...kept.flight, over: null }) && typeof kept.id === 'string') {
    begin(kept.mode, kept.flight.number, kept);
    finish();
    if (where === 'over') loop.start();
    return;
  }
  const left = leftOver();
  if (!left) return home();
  begin(left.mode, left.flight.number, left);
  wrote = left;
  $('paused-title').textContent = 'Still in the air';
  paintPaused();
  show('paused');
  loop.start();
}

async function init() {
  new FontFace('Shrikhand', Uint8Array.from(atob(shrikhand), (c) => c.charCodeAt(0)))
    .load()
    .then((font) => document.fonts.add(font))
    .catch(() => {}); // the phone's own heavy letters serve
  try {
    if (!document.createElement('canvas').getContext('webgl2')) throw new Error('no WebGL 2');
    const { createScene } = await import('./scene.js');
    // Each visit tries one step better than the last one settled for.
    scene = createScene($('view'), { still: still.matches, level: Math.max(0, PREFS.level - 1) });
  } catch {
    $('home').hidden = true;
    $('nogl').hidden = false;
    return;
  }
  size();
  new ResizeObserver(size).observe(stage);
  arrive();
  $('loading').hidden = true;
  $('fly').disabled = false;
  if (await logbook.read()) $('signin').hidden = true;
}
void init();
