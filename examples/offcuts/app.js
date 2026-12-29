// Offcuts on the screen: the layout, the hand under the finger, what is drawn and heard, and what is kept. The rules are in
// game.js, which knows nothing of any of it.
import { handroll } from '/_handroll/client.js';
import { createLoop } from '/_handroll/lib/loop@1.0.1/index.js';
import { drag } from '/_handroll/lib/pointer@1.1.0/index.js';
import { settle } from '/_handroll/lib/settle@1.0.1/index.js';
import { createSound } from '/_handroll/lib/sound@1.0.0/index.js';
import { SHAPES, SIZE, fits, fullLines, sewn, spotsFor, squaresOf } from './board.js';
import { LOOKS, drawGround, drawMat, makePatches } from './cloth.js';
import { clearing, createEffects } from './effects.js';
import { RUN_PIECES, daySeed, newGame, over, place as sew, revive, times, undo, usable } from './game.js';

const $ = (id) => document.getElementById(id);
const stage = $('stage');
const play = $('play');
const ground = $('ground');
const air = $('air');
const [groundCtx, airCtx] = [ground.getContext('2d'), air.getContext('2d')];
const root = document.documentElement;

// ---- what this device keeps ----

const load = (key, otherwise) => {
  try {
    return JSON.parse(localStorage.getItem(`offcuts.${key}`)) ?? otherwise;
  } catch {
    return otherwise;
  }
};
const keep = (key, value) => {
  try {
    localStorage.setItem(`offcuts.${key}`, JSON.stringify(value));
  } catch {
    // No room, or not allowed: the game goes on and is not there next time.
  }
};

const today = () => {
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
};
const freshSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const darkPhone = matchMedia('(prefers-color-scheme: dark)');
const number = new Intl.NumberFormat();

/** @type {'endless' | 'day'} */
let mode = load('mode', 'endless') === 'day' ? 'day' : 'endless';
let game = open();
/** The best endless score, on this device or in the records, whichever is higher; and the score of the day's first try. */
let bests = { endless: load('best', 0), day: load('best-day', { date: '', score: 0 }) };
/** The best before this game began, so that a new one is known for what it is. */
let before = best();

/** The game under way in this mode, as it was left, or a new one. A cloth of an earlier day is put away. */
function open() {
  const kept = revive(load(mode, null));
  if (mode === 'day') return kept?.day === today() ? kept : newGame(daySeed(today()), today());
  return kept?.day === '' ? kept : newGame(freshSeed());
}
function best() {
  return mode === 'day' ? (bests.day.date === game.day ? bests.day.score : 0) : bests.endless;
}

// ---- sound ----

const sound = createSound({
  lift: { hz: 480, to: 640, s: 0.05, gain: 0.07 },
  // Two quick stitches of a machine.
  sew: { hz: [1500, 760], s: 0.09, wave: 'triangle', noise: 0.72, gain: 0.34 },
  back: { hz: 230, to: 140, s: 0.13, wave: 'triangle', gain: 0.24 },
  // Thread pulled through cloth, under every clear.
  pull: { hz: 700, to: 2600, s: 0.24, noise: 0.92, gain: 0.26 },
  one: { hz: [587, 880], s: 0.32, wave: 'triangle', gain: 0.22, hold: 0.45 },
  two: { hz: [587, 740, 880, 1175], s: 0.52, wave: 'triangle', gain: 0.27, hold: 0.55 },
  three: { hz: [587, 740, 880, 1175, 1480, 1760], s: 0.7, wave: 'triangle', gain: 0.3, hold: 0.6 },
  thump: { hz: 150, to: 62, s: 0.3, gain: 0.45 },
  end: { hz: [440, 370, 294], s: 0.75, wave: 'triangle', gain: 0.17, hold: 0.5 },
});
/** A run climbs a scale of five notes, one a clear. */
const CLIMB = [0, 2, 4, 7, 9].map((half) => 2 ** (half / 12));

let buzzOn = load('buzz', true);
const buzz = (pattern) => {
  // Refused with a message in the console before the first tap has ended.
  if (buzzOn && navigator.vibrate && navigator.userActivation?.hasBeenActive) navigator.vibrate(pattern);
};

// ---- the look and the layout ----

/** @type {(typeof LOOKS)['light']} */
let look;
function dress() {
  const chosen = load('look', 'auto');
  const name = chosen === 'light' || chosen === 'dark' ? chosen : darkPhone.matches ? 'dark' : 'light';
  look = LOOKS[name];
  root.dataset.look = name;
  document.querySelector('meta[name="theme-color"]').content = look.page;
}

/** Where things are, in pixels of the window: the cloth's squares, and the three places of the hand. */
const at = { left: 0, top: 0, cell: 0, hem: 0, slots: [{ x: 0, y: 0, w: 0, h: 0 }] };
let patches = makePatches(10, 1);
/** Patches for the hand, by size: drawn at the very size they are shown, so that no hairline shows between squares. */
let small = new Map();
let scale = 0;

function box(el, x, y, w, h) {
  const { left, top } = stage.getBoundingClientRect();
  Object.assign(el.style, { left: `${x - left}px`, top: `${y - top}px`, width: `${w}px`, height: `${h}px` });
}

/**
 * Whether text is so large that the window holds less of it across than the narrowest phone does at the usual size. The score
 * and the two round buttons then have the header to themselves, and which cloth and the best are in the menu. A phone on its
 * side has its header beside the cloth, and keeps it.
 */
const onItsSide = matchMedia('(orientation: landscape) and (max-height: 540px)');
let large = false;
function dressHeader() {
  const now = !onItsSide.matches && root.clientWidth < 20 * parseFloat(getComputedStyle(root).fontSize);
  if (now === large) return;
  large = now;
  root.toggleAttribute('data-large', large);
  const modes = document.querySelector('.modes');
  if (large) $('restart').before(modes, $('best-line'));
  else {
    $('menu-open').before(modes);
    $('undo').before($('best-line'));
  }
}

/** How tall an element is at a width, with `words` in it or its own. */
function tall(el, width, words = null) {
  const own = el.textContent;
  if (words) el.textContent = words;
  Object.assign(el.style, { width: `${width}px`, height: 'auto' });
  const { offsetHeight } = el;
  if (words) el.textContent = own;
  return offsetHeight;
}

function layout() {
  putBack();
  effects.finish();
  const { left, top, width, height } = stage.getBoundingClientRect();
  scale = Math.min(devicePixelRatio, 2);
  const wide = width > height * 1.15;
  // Twelve pixels or so of cloth past the squares, for the hem.
  const hem = Math.min(12, width * 0.03);
  // Large text is given the lines it takes, and the cloth what is left. At the end the panel needs more than the hand did, and scrolls
  // past two thirds of the room, so that some cloth is always left to look at.
  const roomy = large && !wide;
  const ended = roomy && !$('end').hidden;
  const line = ended ? 0 : roomy ? tall($('line'), width, TAP_WORDS) : 24;
  const [handW, handH] = wide ? [Math.min(170, width * 0.3), 0] : [0, ended ? Math.min(tall($('end'), width), (height * 2) / 3) : Math.min(190, Math.max(96, height * 0.23))];
  const room = Math.min(width - handW - hem * (wide ? 5 : 2), height - handH - (wide ? hem * 2 : hem * 2 + line), 600);
  const cell = Math.floor((room / SIZE) * scale) / scale;
  const side = cell * SIZE;
  at.cell = cell;
  at.hem = hem;
  if (wide) {
    at.left = Math.round(left + (width - handW - side - hem * 3) / 2 + hem);
    at.top = Math.round(top + (height - side) / 2);
    const x = at.left + side + hem * 3;
    // The line's words go over the hand here, on two lines.
    const y = at.top + line * 2;
    at.slots = [0, 1, 2].map((i) => ({ x, y: y + (i * (side - line * 2)) / 3, w: handW - hem, h: (side - line * 2) / 3 }));
  } else {
    // What is left over goes above the cloth and to the hand, so that both are near the thumb.
    const spare = height - side - hem * 2 - line - handH;
    at.left = Math.round(left + (width - side) / 2);
    at.top = Math.round(top + hem + spare * 0.4);
    const y = at.top + side + hem + line;
    const h = Math.min(top + height - y, handH + spare * 0.3);
    at.slots = [0, 1, 2].map((i) => ({ x: at.left + (i * side) / 3, y, w: side / 3, h }));
  }
  const [slot] = at.slots;

  for (const canvas of [ground, air]) {
    canvas.width = Math.round(innerWidth * scale);
    canvas.height = Math.round(innerHeight * scale);
    canvas.getContext('2d').setTransform(scale, 0, 0, scale, 0, 0);
  }
  patches = makePatches(cell, scale);
  small = new Map();
  box($('squares'), at.left, at.top, side, side);
  const last = at.slots[2];
  box($('tray'), slot.x, slot.y, last.x + last.w - slot.x, last.y + last.h - slot.y);
  $('tray').style.gridTemplate = wide ? 'repeat(3, 1fr) / 1fr' : '1fr / repeat(3, 1fr)';
  box($('empty'), at.left, at.top + side * 0.25, side, side * 0.5);
  if (wide) box($('line'), slot.x - hem, at.top - hem, slot.w + hem * 2, line * 2);
  else if (roomy) box($('line'), left, at.top + side + hem, width, line);
  else box($('line'), at.left, at.top + side + hem, side, line);
  if (wide) box($('end'), slot.x - hem, at.top, slot.w + hem * 2, side);
  else if (roomy) box($('end'), left, slot.y - line, width, slot.h + line);
  else box($('end'), at.left - hem, slot.y - line, side + hem * 2, slot.h + line);
  // Over a cloth with its hand beside it, the score is as wide as both.
  document.querySelector('header').style.maxWidth = wide && height > 480 ? `${side + handW + hem * 4}px` : '';
  $('stage').toggleAttribute('data-wide', wide);
  paint();
  wake();
}

// ---- drawing ----

/** Where the piece of a slot lies in the hand, and how wide its squares are there. */
function resting(slot) {
  const { width, height } = SHAPES[game.hand[slot] ?? 0];
  const { x, y, w, h } = at.slots[slot];
  const size = Math.floor(Math.min(at.cell * 0.6, (w - 12) / width, (h - 14) / height) * scale) / scale;
  return { x: sharp(x + (w - width * size) / 2), y: sharp(y + (h - height * size) / 2), size };
}

/** The nearest whole pixel of the screen, so that squares side by side meet. */
const sharp = (n) => Math.round(n * scale) / scale;

/** Slots whose piece is drawn by something moving, not in the hand. */
const away = new Set();

/** Draws what stays still: the cloth, what is sewn on it, and the hand. */
function paint() {
  groundCtx.clearRect(0, 0, innerWidth, innerHeight);
  drawGround(groundCtx, look, at);
  patches.cloth(groundCtx, game.cells, at.left, at.top);
  if ($('end').hidden) drawMat(groundCtx, look, at);
  const open = usable(game);
  game.hand.forEach((shape, slot) => {
    if (shape === null || away.has(slot) || held?.slot === slot || aim?.slot === slot) return;
    const { x, y, size } = resting(slot);
    // One that fits nowhere now is faint: it may fit again once another has cleared a line.
    groundCtx.globalAlpha = open[slot] ? 1 : look.dim;
    if (!small.has(size)) small.set(size, makePatches(size, scale));
    small.get(size).shape(groundCtx, shape, x, y);
    groundCtx.globalAlpha = 1;
  });
}

const effects = createEffects();
/** Milliseconds the loop has run: what everything that moves is timed by. */
let now = 0;
let shownScore = game.score;

const loop = createLoop(
  () => void (now += 1000 / 120),
  () => {
    airCtx.clearRect(0, 0, innerWidth, innerHeight);
    if (aim) drawAim();
    if (held) drawHeld();
    effects.draw(airCtx, now);
    if (shownScore !== game.score) {
      const gap = game.score - shownScore;
      shownScore = calm.matches || Math.abs(gap) < 2 ? game.score : shownScore + Math.trunc(gap * 0.16 + Math.sign(gap));
      $('score').textContent = number.format(shownScore);
    }
    // A piece at rest under the finger, or aimed, needs no more frames until it moves.
    if (!effects.busy && shownScore === game.score && !(held && now - held.from < LIFT_MS)) loop.stop();
  },
  {
    // Another app, a call, a lock: the piece goes back to the hand and nothing is left half done.
    onHide: () => leave(),
  },
);
const wake = () => loop.start();

function leave() {
  putBack();
  effects.finish();
  shownScore = game.score;
  $('score').textContent = number.format(shownScore);
  airCtx.clearRect(0, 0, innerWidth, innerHeight);
  paint();
}

/** The squares a piece would take, seen through, and the lines it would clear. */
function drawLanding({ shape, row, col, full }, faint) {
  const { left, top, cell } = at;
  if (full) {
    airCtx.save();
    airCtx.fillStyle = look.halo;
    airCtx.globalAlpha = 0.42;
    for (const i of squaresOf(full)) airCtx.fillRect(left + (i % SIZE) * cell, top + Math.floor(i / SIZE) * cell, cell, cell);
    airCtx.globalAlpha = 1;
    airCtx.strokeStyle = look.mark;
    airCtx.lineWidth = Math.max(2, cell * 0.07);
    airCtx.lineCap = 'round';
    airCtx.setLineDash([cell * 0.22, cell * 0.2]);
    const side = SIZE * cell;
    for (const r of full.rows) airCtx.strokeRect(left + 2, top + r * cell + 2, side - 4, cell - 4);
    for (const c of full.cols) airCtx.strokeRect(left + c * cell + 2, top + 2, cell - 4, side - 4);
    airCtx.restore();
  }
  if (!faint) return;
  airCtx.save();
  airCtx.globalAlpha = 0.5;
  patches.shape(airCtx, shape, left + col * cell, top + row * cell);
  airCtx.restore();
}

/** The full lines a piece would make at a spot, or null for none. */
function linesAt(shape, row, col) {
  const lines = fullLines(sewn(game.cells, shape, row, col, 8));
  return lines.rows.length + lines.cols.length ? lines : null;
}

// ---- a piece under the finger ----

/**
 * How far above the finger a piece floats. Where it lands may be up to 0.78 of a square lower than it floats, and that too
 * stays some 30 pixels clear of the middle of the thumb.
 */
const lift = () => 30 + at.cell * 0.9;
/** How much further a piece goes up than the finger does: the top row is within reach of a thumb. */
const REACH = 0.3;
const LIFT_MS = 110;
/** A touch that moves less than this is a tap. */
const TAP = 9;

/** @type {{ slot: number, shape: number, from: number, startX: number, startY: number, x: number, y: number, mouse: boolean, moved: boolean, spot: any } | null} */
let held = null;
let mouse = false;
play.addEventListener('pointerdown', (e) => void (mouse = e.pointerType === 'mouse'), true);

const slotAt = (x, y) => at.slots.findIndex((s) => x >= s.x && x < s.x + s.w && y >= s.y - 6 && y < s.y + s.h + 24);

/** Where the held piece's top left corner is meant to be, at full size. */
function floating() {
  const { width, height } = SHAPES[held.shape];
  const { cell } = at;
  const x = held.x - (width * cell) / 2;
  if (held.mouse) return { x, y: held.y - (height * cell) / 2 };
  // Where the cloth ends near the foot of the screen, as on a phone on its side, a finger cannot go that far below it. Over
  // the last stretch the piece swings from above the finger to its left, and down as far as the last row.
  const up = lift();
  const foot = innerHeight - 12;
  const short = Math.max(0, up - (foot - at.top - SIZE * cell));
  const swing = short && Math.min(1, Math.max(0, 1 - (foot - held.y) / 140));
  // Out to the side first, then down, so that it never passes under the finger.
  const aside = (width * cell) / 2 + lift();
  const out = Math.min(1, swing * 2) * aside;
  const down = Math.max(0, swing * 2 - 1) * short;
  return { x: x - out, y: held.y - up + down - height * cell - REACH * Math.max(0, held.startY - held.y) };
}

/** The spot the held piece would land on: the nearest where it fits, within reach. It holds on to the last one a little. */
function landing() {
  const { x, y } = floating();
  const { shape, spot } = held;
  const { width, height } = SHAPES[shape];
  // Past the edge by about half a square counts as at the edge.
  const pull = (n, most) => (n < 0 ? Math.min(0, n + 0.6) : n > most ? Math.max(most, n - 0.6) : n);
  const col = pull((x - at.left) / at.cell, SIZE - width);
  const row = pull((y - at.top) / at.cell, SIZE - height);
  const far = (s) => Math.hypot(s.row - row, s.col - col);
  if (spot && far(spot) < 0.72) return spot;
  let near = null;
  for (const s of spotsFor(game.cells, shape)) if (far(s) < 0.78 && (!near || far(s) < far(near))) near = s;
  return near && { shape, row: near.row, col: near.col, full: linesAt(shape, near.row, near.col) };
}

const ease = (t) => 1 - (1 - Math.min(1, t)) ** 3;

/** Where the held piece is drawn: on its way up from the hand at first, then with the finger. */
function heldBox() {
  const to = floating();
  const t = calm.matches ? 1 : ease((now - held.from) / LIFT_MS);
  if (t >= 1) return { x: sharp(to.x), y: sharp(to.y), size: at.cell };
  const home = resting(held.slot);
  return { x: home.x + (to.x - home.x) * t, y: home.y + (to.y - home.y) * t, size: home.size + (at.cell - home.size) * t };
}

function drawHeld() {
  if (held.spot) drawLanding(held.spot, true);
  const { x, y, size } = heldBox();
  airCtx.save();
  // Its shade on the table, softer and further off than a sewn patch's.
  airCtx.globalAlpha = 0.12;
  airCtx.fillStyle = '#1e0c18';
  for (const grow of [2, 6]) {
    airCtx.beginPath();
    for (const [r, c] of SHAPES[held.shape].cells) airCtx.roundRect(x + c * size - grow + 3, y + r * size - grow + 10, size + grow * 2, size + grow * 2, 8);
    airCtx.fill();
  }
  airCtx.restore();
  patches.shape(airCtx, held.shape, x, y, size);
}

function pickUp(slot, x, y) {
  held = { slot, shape: game.hand[slot], from: now, startX: x, startY: y, x, y, mouse, moved: false, spot: null };
  play.style.cursor = 'grabbing';
  sound.play('lift');
  $('empty').hidden = true;
  paint();
  wake();
}

/** The held or aimed piece goes back to its place in the hand: at once, and nothing else has changed. */
function putBack(from) {
  const slot = held?.slot ?? aim?.slot;
  held = aim = null;
  play.style.cursor = '';
  if (slot === undefined) return;
  showLine();
  showButtons();
  if (from && !calm.matches) {
    const shape = game.hand[slot];
    const home = resting(slot);
    away.add(slot);
    effects.add(
      now,
      130,
      (ctx, t) => {
        if (held?.slot === slot || aim?.slot === slot) return;
        const e = ease(t);
        patches.shape(ctx, shape, from.x + (home.x - from.x) * e, from.y + (home.y - from.y) * e, from.size + (home.size - from.size) * e);
      },
      () => {
        away.delete(slot);
        paint();
      },
    );
  }
  paint();
  wake();
}

let pressed = null;
drag(play, {
  start(p) {
    const { left, top } = stage.getBoundingClientRect();
    const [x, y] = [p.x + left, p.y + top];
    pressed = { x, y };
    if (over(game)) return;
    const slot = slotAt(x, y);
    if (slot < 0 || game.hand[slot] === null) return;
    if (aim?.slot === slot) {
      // Tapped or dragged again: a tap puts it down, which `end` sees.
      pressed.again = true;
    }
    aim = null;
    pickUp(slot, x, y);
  },
  move(p) {
    if (!held) return;
    held.x = held.startX + p.dx;
    held.y = held.startY + p.dy;
    held.moved ||= Math.hypot(p.dx, p.dy) >= TAP;
    if (!held.moved) return;
    const spot = landing();
    if (spot && spot !== held.spot) buzz(6);
    held.spot = spot;
    wake();
  },
  end(p, cancelled) {
    if (held) {
      const { slot, moved, spot } = held;
      // What was shown is what is sewn, though a finger rolls a little as it lifts.
      if (moved && spot && !cancelled) return sewOn(slot, spot.row, spot.col, false);
      const from = heldBox();
      if (moved || cancelled || pressed.again) {
        putBack(from);
        if (moved && !cancelled) sound.play('back');
        return;
      }
      held = null;
      play.style.cursor = '';
      return startAim(slot);
    }
    if (!cancelled && Math.hypot(p.dx, p.dy) < TAP * 2) tapCloth(pressed.x, pressed.y);
  },
});

// ---- a piece placed by taps or keys ----

/**
 * A piece chosen and shown on the cloth, waiting to be sewn on: `row` and `col` are its top left square.
 * @type {{ slot: number, shape: number, row: number, col: number, ok: boolean, full: any } | null}
 */
let aim = null;

function setAim(slot, row, col) {
  const shape = game.hand[slot];
  const { width, height } = SHAPES[shape];
  row = Math.min(SIZE - height, Math.max(0, row));
  col = Math.min(SIZE - width, Math.max(0, col));
  const ok = fits(game.cells, shape, row, col);
  aim = { slot, shape, row, col, ok, full: ok ? linesAt(shape, row, col) : null };
  showLine();
  showButtons();
  paint();
  wake();
}

function startAim(slot) {
  const shape = game.hand[slot];
  const spots = spotsFor(game.cells, shape);
  if (!spots.length) {
    putBackFrom(slot);
    return say('That piece fits nowhere yet.');
  }
  const { width, height } = SHAPES[shape];
  const far = (s) => Math.hypot(s.row + height / 2 - SIZE / 2, s.col + width / 2 - SIZE / 2);
  const near = spots.reduce((a, b) => (far(b) < far(a) ? b : a));
  $('empty').hidden = true;
  setAim(slot, near.row, near.col);
  sayAim(`${SHAPES[shape].name}. `);
}

function putBackFrom(slot) {
  aim = { slot, shape: game.hand[slot], row: 0, col: 0, ok: false, full: null };
  putBack();
  sound.play('back');
}

function drawAim() {
  const { left, top, cell } = at;
  const { shape, row, col, ok } = aim;
  if (ok) drawLanding(aim, false);
  airCtx.save();
  airCtx.globalAlpha = ok ? 0.88 : 0.4;
  patches.shape(airCtx, shape, left + col * cell, top + row * cell);
  airCtx.globalAlpha = 1;
  airCtx.strokeStyle = look.ink;
  airCtx.lineWidth = 2.5;
  if (!ok) airCtx.setLineDash([3, 6]);
  for (const [r, c] of SHAPES[shape].cells) {
    const [x, y] = [left + (col + c) * cell, top + (row + r) * cell];
    const other = (dr, dc) => SHAPES[shape].cells.some(([a, b]) => a === r + dr && b === c + dc);
    airCtx.beginPath();
    const edge = (x1, y1, x2, y2) => {
      airCtx.moveTo(x1, y1);
      airCtx.lineTo(x2, y2);
    };
    if (!other(-1, 0)) edge(x, y, x + cell, y);
    if (!other(1, 0)) edge(x, y + cell, x + cell, y + cell);
    if (!other(0, -1)) edge(x, y, x, y + cell);
    if (!other(0, 1)) edge(x + cell, y, x + cell, y + cell);
    airCtx.stroke();
  }
  airCtx.restore();
}

function commitAim() {
  if (!aim) return;
  if (aim.ok) return sewOn(aim.slot, aim.row, aim.col, true);
  sound.play('back');
  say('It does not fit there.');
}

/** A tap on the cloth with a piece chosen: on the piece it is sewn on, elsewhere it goes there. */
function tapCloth(x, y) {
  if (!aim) return;
  const col = Math.floor((x - at.left) / at.cell);
  const row = Math.floor((y - at.top) / at.cell);
  if (row < 0 || row >= SIZE || col < 0 || col >= SIZE) return void putBack();
  if (SHAPES[aim.shape].cells.some(([r, c]) => aim.row + r === row && aim.col + c === col)) return commitAim();
  const { width, height } = SHAPES[aim.shape];
  const [wantRow, wantCol] = [row + 0.5 - height / 2, col + 0.5 - width / 2];
  const far = (s) => Math.hypot(s.row - wantRow, s.col - wantCol);
  // The nearest place it fits, if that is close to the finger; else where it was pointed to, shown as not fitting.
  const near = spotsFor(game.cells, aim.shape).reduce((a, b) => (!a || far(b) < far(a) ? b : a), null);
  if (near && far(near) < 1.6) setAim(aim.slot, near.row, near.col);
  else setAim(aim.slot, Math.round(wantRow), Math.round(wantCol));
  sayAim('');
}

const plural = (n, one, many) => `${number.format(n)} ${n === 1 ? one : many}`;
const linesOf = (full) => (full ? full.rows.length + full.cols.length : 0);

function sayAim(first) {
  const clears = linesOf(aim.full) ? ` and clears ${plural(linesOf(aim.full), 'line', 'lines')}` : '';
  say(`${first}Row ${aim.row + 1}, column ${aim.col + 1}: ${aim.ok ? `fits${clears}` : 'does not fit'}.`);
}

// ---- a move ----

function sewOn(slot, row, col, byKey) {
  const from = held ? { ...heldBox() } : null;
  const done = sew(game, slot, row, col);
  held = aim = null;
  play.style.cursor = '';
  if (!done) return;
  const { did } = done;
  game = done.game;
  save();

  const { shape } = did;
  const still = calm.matches;
  if (did.count) clearing(effects, now, { did: { ...did, cells: SHAPES[shape].cells }, place: { ...at }, patches, look, still });
  else if (from && !still) {
    // It drops the last of the way, a little large, and lies flat.
    const [x, y] = [at.left + col * at.cell, at.top + row * at.cell];
    effects.add(now, 90, (ctx, t) => {
      const e = ease(t);
      const size = from.size * (1 + 0.05 * (1 - e));
      patches.shape(ctx, shape, from.x + (x - from.x) * e, from.y + (y - from.y) * e, size);
    });
  }
  if (did.dealt) deal(still);

  sound.play('sew');
  if (did.count) {
    const pitch = CLIMB[times(did.run) - 1];
    sound.play('pull', { pitch, gain: did.count > 1 ? 1.5 : 1 });
    sound.play(['one', 'two', 'three'][Math.min(did.count, 3) - 1], { pitch });
    if (did.count > 1 || did.bare) sound.play('thump');
  }
  buzz(did.count > 1 ? [18, 40, 18, 40, 34] : did.count ? [14, 40, 20] : 10);

  show();
  paint();
  wake();
  const cleared = did.count ? ` ${plural(did.count, 'line', 'lines')} cleared.` : '';
  say(`Sewn on.${cleared} ${plural(did.points, 'point', 'points')}.${did.dealt ? ' Three new pieces.' : ''}${did.over ? ' No room left: the game is over.' : ''}`);
  if (did.over) finish(did.count ? 1300 : 1000);
  else if (byKey) $('tray').querySelector('button:not(:disabled)')?.focus();
}

/** A new hand comes up into its places, one after another. It can be taken up at once: a piece on its way is no less there. */
function deal(still) {
  if (still) return;
  const mine = game;
  game.hand.forEach((shape, slot) => {
    away.add(slot);
    const wait = 60 + slot * 45;
    effects.add(
      now,
      wait + 170,
      (ctx, _t, ms) => {
        if (game !== mine || held?.slot === slot || aim?.slot === slot) return;
        const t = ease(Math.max(0, ms - wait) / 170);
        const { x, y, size } = resting(slot);
        const { width, height } = SHAPES[shape];
        const small = size * (0.6 + 0.4 * t);
        ctx.save();
        ctx.globalAlpha = t * (usable(game)[slot] ? 1 : look.dim);
        patches.shape(ctx, shape, x + ((size - small) * width) / 2, y + ((size - small) * height) / 2 + 14 * (1 - t), small);
        ctx.restore();
      },
      () => {
        away.delete(slot);
        paint();
      },
    );
  });
}

function save() {
  keep(mode, game);
}

/** Says something to a screen reader. */
const say = (words) => void ($('say').textContent = words);

/** Everything in HTML that follows from the game. */
function show() {
  $('mode-endless').ariaPressed = String(mode === 'endless');
  $('mode-day').ariaPressed = String(mode === 'day');
  $('undo').disabled = !canUndo();
  const beaten = mode === 'endless' && before > 0 && game.score > before;
  // Beside the first try's own score there is nothing to compare.
  $('best-line').hidden = before === 0 || game.counted;
  $('best-label').textContent = beaten ? 'New best' : mode === 'day' ? 'First try ' : 'Best ';
  $('best-line').toggleAttribute('data-new', beaten);
  $('best').textContent = beaten ? '' : number.format(before);
  showLine();
  showButtons();
}

const TAP_WORDS = 'Tap it to sew it on, or tap the cloth';

/** The one line under the cloth: what to do with a chosen piece, or how a run stands. */
function showLine() {
  const left = RUN_PIECES - game.since;
  $('line').textContent = aim
    ? aim.ok
      ? TAP_WORDS
      : 'It does not fit there'
    : game.run && !over(game)
      ? `Next clear ×${times(game.run + 1)} · ${plural(left, 'piece', 'pieces')} left`
      : '';
}

// ---- keys and screen readers ----

const squares = Array.from({ length: SIZE * SIZE }, (_, i) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.tabIndex = -1;
  button.addEventListener('click', (e) => {
    // A pointer's tap is the drag's; this is a key, or a screen reader.
    if (e.detail || !aim) return;
    const [row, col] = [Math.floor(i / SIZE), i % SIZE];
    if (aim.row === row && aim.col === col) return commitAim();
    setAim(aim.slot, row, col);
    sayAim('');
  });
  return button;
});
$('squares').append(...squares);
const pieces = [0, 1, 2].map((slot) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.addEventListener('click', (e) => !e.detail && choose(slot));
  return button;
});
$('tray').append(...pieces);

function showButtons() {
  const open = usable(game);
  const lost = over(game);
  squares.forEach((button, i) => {
    button.ariaLabel = `Row ${Math.floor(i / SIZE) + 1}, column ${(i % SIZE) + 1}, ${game.cells[i] ? 'sewn' : 'bare'}`;
    button.tabIndex = i === (aim ? aim.row * SIZE + aim.col : 0) ? 0 : -1;
  });
  pieces.forEach((button, slot) => {
    const shape = game.hand[slot];
    button.disabled = shape === null || lost;
    button.ariaLabel = shape === null ? `Piece ${slot + 1}, placed` : `Piece ${slot + 1}, ${SHAPES[shape].name}${open[slot] ? '' : ', fits nowhere yet'}`;
  });
}

function choose(slot) {
  if (game.hand[slot] === null || over(game)) return;
  putBack();
  startAim(slot);
  if (aim) squares[aim.row * SIZE + aim.col].focus();
}

window.addEventListener('keydown', (e) => {
  if ($('menu').open || e.ctrlKey || e.metaKey || e.altKey) return;
  if (['1', '2', '3'].includes(e.key)) return choose(Number(e.key) - 1);
  if (!aim) return;
  if (e.key === 'Escape') {
    const { slot } = aim;
    putBack();
    return pieces[slot].focus();
  }
  const step = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
  if (!step) return;
  e.preventDefault();
  setAim(aim.slot, aim.row + step[0], aim.col + step[1]);
  squares[aim.row * SIZE + aim.col].focus();
  sayAim('');
});

// ---- the end, and the next cloth ----

/**
 * Does what a button beside the cloth is for. Chromium makes no click of a tap for up to a second after a piece is flicked
 * off the finger, so a finger's lift is acted on itself, and `preventDefault` keeps a click from following it. A mouse, a
 * key and a screen reader's press still come as a click.
 */
function onPress(button, act) {
  button.addEventListener('click', act);
  button.addEventListener('touchend', (e) => {
    const [{ clientX, clientY }] = e.changedTouches;
    if (!e.cancelable || button.disabled) return;
    e.preventDefault();
    if (button.contains(document.elementFromPoint(clientX, clientY))) act();
  });
}

let ending = 0;
/** The game is lost. The full cloth and the pieces that did not fit are looked at first, then the score takes the hand's place. */
function finish(wait) {
  record();
  clearTimeout(ending);
  if (!wait) return showEnd();
  setTimeout(() => sound.play('end'), 350);
  ending = setTimeout(showEnd, wait);
}

function showEnd() {
  if (!over(game)) return;
  const high = mode === 'endless' && before > 0 && game.score > before;
  $('end-title').textContent = high ? 'A new best' : 'No room left';
  const points = plural(game.score, 'point', 'points');
  $('end-note').textContent =
    mode === 'endless'
      ? `${points} from ${plural(game.placed, 'piece', 'pieces')}`
      : game.counted
        ? `${points}, your first try of the day`
        : `${points} for practice. Your first try: ${number.format(before)}`;
  $('again').textContent = mode === 'endless' ? 'New cloth' : game.day === today() ? 'Practise it again' : 'Start today’s cloth';
  $('end-undo').hidden = !canUndo();
  $('end').hidden = false;
  if (large) layout();
  settle($('end')); // its buttons lie where the pieces did
  $('tray').hidden = true;
  // The pieces make way for the panel.
  for (const slot of [0, 1, 2]) away.add(slot);
  paint();
}

function begin(next) {
  clearTimeout(ending);
  putBack();
  effects.finish();
  away.clear();
  game = next;
  before = best();
  shownScore = game.score;
  $('score').textContent = number.format(shownScore);
  $('end').hidden = true;
  if (large) layout();
  $('tray').hidden = false;
  $('empty').hidden = !(game.placed === 0 && mode === 'endless' && !bests.endless && !load('played', false));
  save();
  show();
  if (over(game)) finish(0);
  else if (game.hand.every((s) => s !== null)) deal(calm.matches);
  paint();
  wake();
}

function fresh() {
  record(); // a game given up may still be the best
  begin(mode === 'day' ? newGame(daySeed(today()), today()) : newGame(freshSeed()));
}
onPress($('again'), fresh);

/** The one undo. It is part of a first try while that is under way; once lost or counted, a cloth of the day stays as it ended. */
const canUndo = () => !game.undone && !!game.before && !game.counted && !(mode === 'day' && over(game));

function takeBack() {
  const back = canUndo() && undo(game);
  if (!back) return;
  const kept = before;
  begin(back);
  before = kept;
  show();
  say('The last piece is back in your hand.');
}
onPress($('undo'), takeBack);
onPress($('end-undo'), takeBack);

function turnTo(next) {
  if (mode === next && (mode === 'endless' || game.day === today())) return;
  // Today's cloth under way is left as it is, not given up. An earlier day's will not be opened again.
  if (mode === 'endless' || game.day !== today()) record();
  mode = next;
  keep('mode', mode);
  begin(open());
}
for (const [id, next] of [['mode-endless', 'endless'], ['mode-day', 'day']])
  onPress($(id), () => {
    menu.close(); // where they are when text is large
    turnTo(next);
  });

// ---- bests, on this device and in the household ----

/**
 * Keeps this game's score if it counts: here at once, and as a record when a connection allows. An endless score counts when
 * it is a best; a day's when it is the first try, finished or given up for another, and it counts for the cloth's own day
 * though midnight has passed. Later tries are practice.
 */
function record() {
  if (game.placed) keep('played', true);
  const { score, placed, lines, day } = game;
  if (!placed || (mode === 'day' ? game.counted || before : score <= best())) return;
  if (mode === 'day') {
    game = { ...game, counted: true };
    save();
    if (day >= bests.day.date) keep('best-day', (bests.day = { date: day, score }));
  } else {
    bests.endless = score;
    keep('best', score);
  }
  const made = mode === 'day' ? handroll.records.create('day', { date: day, score, placed, lines }) : handroll.records.create('best', { score, placed, lines });
  made.then(readScores).catch(refused);
}

function refused(error) {
  if (error.status === 401) return;
  $('notice').textContent = 'A best score could not be saved to Handroll. It is still kept on this device.';
  $('notice').hidden = false;
}
handroll.on('write-failed', refused);
handroll.on('auth-required', () => {
  $('notice').textContent = 'This device is signed out. Scores wait here until you open Install in the browser and sign in again.';
  $('notice').hidden = false;
});

const { me: whoIsHere } = handroll;

/**
 * One score a person, highest first: their best or, with `first`, their earliest, should two of their phones each have sent
 * one. A record is only ever added, so two phones cannot lose one. One `made_here` is this person's, `me`, whose name the
 * server has yet to give; it comes after those the server has dated.
 */
function leaders(records, me, first = false) {
  const top = new Map();
  const inOrder = first ? records.toSorted((a, b) => Boolean(a.made_here) - Boolean(b.made_here) || a.created - b.created) : records;
  for (const { data, created_by, made_here } of inOrder) {
    const who = made_here ? me : (created_by ?? null);
    if (first ? !top.has(who) : data.score > (top.get(who) ?? 0)) top.set(who, data.score);
  }
  return [...top].map(([who, score]) => ({ who, score })).sort((a, b) => b.score - a.score);
}

async function allOf(kind, wanted = () => true) {
  const found = [];
  let cursor;
  do {
    const page = await handroll.records.list({ kind, limit: 100, cursor });
    const good = page.records.filter(wanted);
    found.push(...good);
    // Newest first: a page with none of today's has no more behind it.
    cursor = good.length ? page.cursor : null;
  } while (cursor);
  return found;
}

async function readScores() {
  let all, day, who;
  try {
    [who, all, day] = await Promise.all([whoIsHere(), allOf('best'), allOf('day', (r) => r.data.date === today())]);
  } catch {
    return; // Offline with nothing read yet: this device's own bests stand.
  }
  const me = who.me?.id ?? null;
  const nameOf = (id) => (id === me ? 'You' : (who.people?.find((p) => p.id === id)?.name ?? 'Someone who left'));
  const lists = { all: leaders(all, me), day: leaders(day, me, true) };
  const mine = (list) => list.find((l) => l.who === me)?.score ?? 0;
  if (mine(lists.all) > bests.endless) keep('best', (bests.endless = mine(lists.all)));
  if (mine(lists.day)) keep('best-day', (bests.day = { date: today(), score: mine(lists.day) }));
  // Past midnight the list is of a new day, and what is known of this game's own stays.
  if (!over(game)) before = best() || before;
  show();

  for (const [name, list] of Object.entries(lists)) {
    $(`best-${name}`).querySelector('ol').replaceChildren(
      ...(list.length ? list.slice(0, 6) : [{ who: undefined, score: 0 }]).map((l) => {
        const item = document.createElement('li');
        const [person, score] = [document.createElement('span'), document.createElement('span')];
        person.textContent = l.score ? nameOf(l.who) : 'None yet';
        score.textContent = l.score ? number.format(l.score) : '';
        item.append(person, score);
        return item;
      }),
    );
  }
  $('scores').hidden = !lists.all.length && !lists.day.length;
}
handroll.on('change', readScores);

const showUnsent = (count) => {
  $('unsent').hidden = !count;
  $('unsent').textContent = `${plural(count, 'score', 'scores')} not yet shared. ${count === 1 ? 'It goes' : 'They go'} when you are online.`;
};
handroll.on('queue', ({ count }) => showUnsent(count));

// ---- the menu ----

const menu = $('menu');
onPress($('menu-open'), () => {
  putBack();
  $('restart').textContent = 'Start a new cloth';
  $('restart').dataset.sure = '';
  menu.showModal();
  menu.scrollTop = 0;
});
$('menu-close').addEventListener('click', () => menu.close());
menu.addEventListener('click', (e) => e.target === menu && menu.close());
$('restart').addEventListener('click', () => {
  if (game.placed && !over(game) && !$('restart').dataset.sure) {
    $('restart').dataset.sure = 'yes';
    $('restart').textContent = 'Tap again to give up this one';
    return;
  }
  menu.close();
  fresh();
});
$('sound').checked = sound.effectsOn;
$('sound').addEventListener('change', () => {
  sound.effectsOn = $('sound').checked;
  sound.play('one');
});
$('buzz-row').hidden = !navigator.vibrate;
$('buzz').checked = buzzOn;
$('buzz').addEventListener('change', () => {
  keep('buzz', (buzzOn = $('buzz').checked));
  buzz(20);
});
$('look').value = load('look', 'auto');
$('look').addEventListener('change', () => {
  keep('look', $('look').value);
  dress();
  layout();
});

// ---- start ----

darkPhone.addEventListener('change', () => {
  dress();
  layout();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) leave();
  // Midnight has passed: an untouched cloth of yesterday gives way to today's. One under way can be finished.
  else if (mode === 'day' && game.day !== today() && (!game.placed || over(game))) begin(open());
  else wake();
});
window.addEventListener('blur', () => held && putBack());
// The header is dressed before the stage is measured, never while it is: it changes the stage's own height.
window.addEventListener('resize', dressHeader);
new ResizeObserver(layout).observe(stage);
new ResizeObserver(() =>
  requestAnimationFrame(() => {
    dressHeader();
    layout();
  }),
).observe($('text-size'));

dress();
dressHeader();
layout();
begin(game);
void readScores();
void handroll.queue.count().then(showUnsent);
