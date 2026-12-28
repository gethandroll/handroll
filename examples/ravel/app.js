// Ravel on the screen: where things are, the finger on the loop, what is found, and the end of a level. How a level is made
// is in weave.js, what a finger takes in trace.js, and the drawing in draw.js and stitch.js.
import { handroll } from '/_handroll/client.js';
import { createLoop } from '/_handroll/lib/loop@1.0.1/index.js';
import { drag } from '/_handroll/lib/pointer@1.1.0/index.js';
import { createSound } from '/_handroll/lib/sound@1.0.0/index.js';
import { createPatches, drawCloth, drawLetter, drawNeedle, drawRibbon, drawThread, loopPath } from './draw.js';
import { EXTRA } from './extra.js';
import { GIFT, PER_NEEDLE, addExtra, catchUp, finish, gift, keep, load, progress, readPatterns, sendFinished, turnToPlayer, useNeedle } from './keep.js';
import { levelAt } from './levels.js';
import { lookOf } from './looks.js';
import { drawSampler, motifAt, showSampler } from './sampler.js';
import { drawMotif, mix, motifStitches, sew } from './stitch.js';
import { createTrace } from './trace.js';
import { readsWell } from './unread.js';
import { PER_CLOTH, fitsInstead, makePattern, shuffled, tellLeft } from './weave.js';
import { COMMON, KNOWN } from './words.js';

const $ = (id) => document.getElementById(id);
const play = $('play');
const [groundCtx, airCtx] = [$('ground').getContext('2d'), $('air').getContext('2d')];
const root = document.documentElement;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const night = matchMedia('(prefers-color-scheme: dark)');
const number = new Intl.NumberFormat();
/** Room to leave at the foot of the screen, past the phone's own bar. */
const footRoom = () => 12 + (Number.parseFloat(getComputedStyle(root).getPropertyValue('--foot')) || 0);
const plural = (n, one, many) => `${number.format(n)} ${n === 1 ? one : many}`;
const REAL = new Set([...COMMON, ...KNOWN]);
const isWord = (word) => REAL.has(word) || EXTRA.has(word);

// ---- the game under way ----

/**
 * One level: `found` holds the words found, by their place in the level, `shown` the squares sewn, as row.col, `extra` the
 * other real words, `swaps` the words that took another's place because they fit as well, and `order` how the letters lie. `helped` is a letter given without a needle.
 * @typedef {{ number: number, pattern?: { id: string, title: string, words: string[] }, order: number[], found: number[],
 *   swaps: Record<number, string>, shown: string[], extra: string[], helped: boolean, done: boolean }} Game
 */
/** @type {Game} */
let game;
/** @type {ReturnType<typeof levelAt>} */
let level;

const fresh = (number, pattern) => ({ number, ...(pattern && { pattern }), order: [], found: [], swaps: {}, shown: [], extra: [], helped: false, done: false });
const save = () => keep(game.pattern ? `made.${game.pattern.id}` : 'game', game);
function levelOf(g) {
  const made = g.pattern ? makePattern(g.pattern.words).level : levelAt(g.number);
  return { ...made, words: made.words.map((w, i) => ({ ...w, text: g.swaps[i] ?? w.text })) };
}
const clothOf = () => (game.pattern ? game.pattern.words.join('').length : Math.floor(game.number / PER_CLOTH));

/** The game's own level under way, as it was left, or the next one. */
function ownGame() {
  const kept = load('game', null);
  // Another phone may have finished it since.
  return kept && kept.number >= progress.sewn.length - (kept.done ? 1 : 0) ? kept : fresh(progress.sewn.length);
}

const squaresOf = (word) =>
  [...word.text].map((letter, i) => {
    const [row, col] = word.across ? [word.row, word.col + i] : [word.row + i, word.col];
    return { letter, row, col, key: `${row}.${col}` };
  });

// ---- sound ----

const sound = createSound({
  back: { hz: 300, to: 220, s: 0.07, wave: 'triangle', gain: 0.16 },
  // A string plucked, higher with every letter.
  pluck: { hz: 392, s: 0.16, wave: 'triangle', gain: 0.26 },
  sewn: { hz: 1300, to: 900, s: 0.05, noise: 0.6, gain: 0.16 },
  found: { hz: [523, 659, 784], s: 0.34, wave: 'triangle', gain: 0.24, hold: 0.55 },
  long: { hz: [523, 659, 784, 1047, 1319], s: 0.52, wave: 'triangle', gain: 0.26, hold: 0.6 },
  extra: { hz: [880, 1175], s: 0.22, wave: 'sine', gain: 0.2, hold: 0.5 },
  needle: { hz: [880, 1109, 1319, 1760], s: 0.44, wave: 'sine', gain: 0.22, hold: 0.5 },
  miss: { hz: 190, to: 130, s: 0.18, wave: 'triangle', gain: 0.24 },
  hint: { hz: [660, 990], s: 0.2, wave: 'sine', gain: 0.2, hold: 0.4 },
  mix: { hz: 500, to: 1500, s: 0.16, noise: 0.85, gain: 0.18 },
  done: { hz: [523, 659, 784, 1047, 784, 1047, 1319, 1568], s: 1.1, wave: 'triangle', gain: 0.27, hold: 0.7 },
  cloth: { hz: [392, 523, 659, 784, 1047, 784, 1047, 1319, 1568, 2093], s: 1.7, wave: 'triangle', gain: 0.28, hold: 0.75 },
});
/** Steps of a five-note scale. */
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19].map((half) => 2 ** (half / 12));
let buzzOn = load('buzz', true);
const buzz = (pattern) => {
  // Refused with a message in the console before the first tap has ended.
  if (buzzOn && navigator.vibrate && navigator.userActivation?.hasBeenActive) navigator.vibrate(pattern);
};

// ---- the look and the layout ----

/** @type {ReturnType<typeof lookOf>} */
let look;
let scale = 1;
let cloth = document.createElement('canvas');
let patches = createPatches(1);
/** Where things are, in pixels of the window. */
const at = { wide: false, seam: 0, cell: 0, left: 0, top: 0, centre: { x: 0, y: 0 }, letter: 0, ribbon: { x: 0, y: 0, side: 0 } };
/** @type {{ x: number, y: number }[]} The middle of each place on the loop. */
let places = [];

function dress() {
  look = lookOf(clothOf(), night.matches);
  const colours = { board: look.board, 'on-board': look.onBoard, loop: look.loop, 'on-loop': look.onLoop, thread: look.thread, 'on-thread': look.onThread };
  for (const [name, colour] of Object.entries(colours)) root.style.setProperty(`--${name}`, colour);
  document.querySelector('meta[name="theme-color"]').content = look.board;
}

/** The letters' places, on a circle that is a little uneven, as thread lies. */
function placesFor(count, radius) {
  return Array.from({ length: count }, (_, i) => {
    const turn = -Math.PI / 2 + (i / count) * Math.PI * 2;
    const r = radius * (1 + 0.035 * Math.sin(i * 2.4 + count));
    return { x: at.centre.x + Math.cos(turn) * r, y: at.centre.y + Math.sin(turn) * r };
  });
}

function layout() {
  putDown();
  effects.finish();
  scale = Math.min(devicePixelRatio, 2);
  const [width, height] = [innerWidth, innerHeight];
  for (const canvas of [$('ground'), $('air')]) {
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    canvas.getContext('2d').setTransform(scale, 0, 0, scale, 0, 0);
  }
  const header = document.querySelector('header');
  const insets = getComputedStyle(header);
  const foot = footRoom();
  at.wide = width > height * 1.1;
  const count = level.letters.length;
  const lower = Math.min(Math.max(width * 0.92, 300), height * 0.47);
  at.seam = at.wide ? Math.round(width * 0.54) : Math.round(height - lower);
  header.style.width = at.wide ? `${at.seam}px` : '';
  const under = header.getBoundingClientRect().bottom + 8;

  // The loop: as large as its cloth allows, with room for the ribbon over it.
  const [zoneX, zoneW] = at.wide ? [at.seam, width - at.seam] : [0, width];
  const ribbonSide = Math.min(44, zoneW * 0.108);
  at.ribbon = { x: zoneX + zoneW / 2, y: at.wide ? ribbonSide : at.seam, side: ribbonSide };
  const zoneTop = at.ribbon.y + ribbonSide * 0.75;
  const zoneH = height - zoneTop - foot;
  const across = Math.min(zoneW, zoneH + 30, 460);
  const letter = Math.round(across * [0, 0, 0, 0.19, 0.185, 0.178, 0.168, 0.158, 0.146, 0.134][count]);
  let radius = Math.min(zoneW / 2 - letter / 2 - 16, zoneH / 2 - letter / 2 - 6, 200) * (count < 4 ? 0.8 : count < 5 ? 0.9 : 1);
  at.letter = letter;
  at.centre = { x: zoneX + zoneW / 2, y: zoneTop + zoneH / 2 };
  const side = 58;
  const corners = [
    { x: zoneX + 12 + (at.wide ? 8 : 0), y: height - foot - side },
    { x: width - 14 - side, y: height - foot - side },
  ];
  // On a small phone the loop draws in until no letter, held and so a little larger, lies under Mix or Hint.
  const half = letter * 0.55 + 3;
  const covered = (p) => corners.some((c) => p.x + half > c.x && p.x - half < c.x + side && p.y + half > c.y);
  places = placesFor(count, radius);
  while (radius > letter && places.some(covered)) places = placesFor(count, (radius -= 2));

  // The words: as large as fits between the header and the ribbon.
  const boardW = (at.wide ? at.seam : width) - 24 - (Number.parseFloat(insets.paddingLeft) - 12) * 2;
  const boardH = (at.wide ? height - 16 : at.seam - ribbonSide * 0.75) - under;
  const cell = Math.floor(Math.min(boardW / level.cols, boardH / level.rows, 58));
  at.cell = cell;
  at.left = Math.round((at.wide ? at.seam : width) / 2 - (level.cols * cell) / 2);
  at.top = Math.round(under + (boardH - level.rows * cell) / 2);

  cloth = drawCloth(width, height, scale, look, at.seam, at.wide);
  patches = createPatches(scale);

  const put = (el, x, y, w, h) => Object.assign(el.style, { left: `${x}px`, top: `${y}px`, ...(w && { width: `${w}px`, height: `${h}px` }) });
  put($('mix'), corners[0].x, corners[0].y);
  put($('hint'), corners[1].x, corners[1].y);
  put($('sew'), at.centre.x, at.centre.y);
  // Beside the cloth there is only the loop's own width for it, and it hangs from the top.
  put($('note'), at.ribbon.x, at.wide ? 8 : at.ribbon.y);
  $('note').style.maxWidth = `${zoneW - 16}px`;
  $('note').style.translate = at.wide ? '-50% 0' : '-50% -50%';
  put($('empty'), at.wide ? at.seam / 2 : width / 2, at.wide ? height - 40 : at.seam - ribbonSide * 1.7);
  placeLetters();
  placeEnd();
  paint();
  wake();
}

function placeLetters() {
  const buttons = $('letters').children;
  places.forEach((p, i) => {
    const button = buttons[i];
    const letter = level.letters[game.order[i]];
    Object.assign(button.style, { left: `${p.x - at.letter / 2}px`, top: `${p.y - at.letter / 2}px`, width: `${at.letter}px`, height: `${at.letter}px` });
    button.ariaLabel = letter;
    button.ariaPressed = String(typed.includes(i));
  });
}

// ---- drawing ----

/** Squares drawn by something that moves, not by the ground. */
const away = new Set();
const closedStyle = () => ({ fill: look.closed, edge: look.closedEdge });
const openStyle = () => ({ fill: look.patch, edge: mix(look.ink, look.patch, 0.55), ink: look.ink, lift: Math.max(2, at.cell * 0.07) });
const middle = ({ row, col }) => ({ x: at.left + (col + 0.5) * at.cell, y: at.top + (row + 0.5) * at.cell });

/** Every square of the level once, with its letter. */
let squares = [];
function listSquares() {
  squares = [...new Map(level.words.flatMap(squaresOf).map((s) => [s.key, s])).values()];
}

function drawSquare(ctx, square, open, grow = 1) {
  const { x, y } = middle(square);
  patches.draw(ctx, open ? square.letter : '', x, y, at.cell - 2, open ? openStyle() : closedStyle(), grow);
}

/** Draws what stays still: the cloths and the squares. */
function paint() {
  groundCtx.drawImage(cloth, 0, 0, innerWidth, innerHeight);
  if (opening) return;
  for (const square of squares) drawSquare(groundCtx, square, game.shown.includes(square.key) && !away.has(square.key));
}

/** Things that move for a while: `draw` gets how far along it is, from 0 to 1. */
const effects = {
  /** @type {{ from: number, wait: number, ms: number, draw: (t: number) => void, end?: () => void }[]} */
  list: [],
  add(ms, draw, end, wait = 0) {
    this.list.push({ from: now, wait, ms, draw, end });
    wake();
  },
  run() {
    const over = [];
    for (const e of this.list) {
      const t = (now - e.from - e.wait) / e.ms;
      if (t < 0) continue;
      e.draw(Math.min(1, t));
      if (t >= 1) over.push(e);
    }
    this.list = this.list.filter((e) => !over.includes(e));
    for (const e of over) e.end?.();
  },
  /** Ends all of them at once, as when the screen turns. */
  finish() {
    const all = this.list;
    this.list = [];
    for (const e of all) e.end?.();
  },
};
const ease = (t) => 1 - (1 - t) ** 3;
const spring = (t) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;

/** Milliseconds the loop has run: what everything that moves is timed by. */
let now = 0;
/** Whether the level's squares and letters are still coming on. */
let opening = false;
/** The letters are leaving at the end of a level: 0 there, 1 gone. */
let leaving = 0;
/** The letters' places before they were mixed, and how far they have come. @type {{ from: { x: number, y: number }[], t: number } | null} */
let mixing = null;
let ringIn = 1;

const loop = createLoop(
  () => void (now += 1000 / 120),
  () => {
    drawAir();
    if (!effects.list.length && !trace && !ghost) loop.stop();
  },
  { onHide: () => leave() },
);
const wake = () => loop.start();

/** Another app, a call, a lock: nothing is left half done. */
function leave() {
  putDown();
  effects.finish();
  paint();
  drawAir();
}

function spotOf(i) {
  const p = places[i];
  if (!mixing) return p;
  const from = mixing.from[i];
  return { x: from.x + (p.x - from.x) * mixing.t, y: from.y + (p.y - from.y) * mixing.t };
}

function drawAir() {
  airCtx.clearRect(0, 0, innerWidth, innerHeight);
  if (leaving < 1) drawLoop();
  effects.run();
}

function drawLoop() {
  const path = trace ? trace.taken : typed;
  const spots = places.map((_, i) => spotOf(i));
  airCtx.save();
  airCtx.globalAlpha = Math.min(1, ringIn * 1.5) * (1 - leaving);
  drawThread(airCtx, loopPath(places, at.centre), look.patch, Math.max(5, at.letter * 0.1));
  const rest = { fill: look.patch, edge: mix(look.ink, look.patch, 0.55), ink: look.ink, lift: 4 };
  const held = { fill: look.thread, edge: mix(look.thread, look.onThread, 0.5), ink: look.onThread, lift: 4 };
  const grow = (0.4 + 0.6 * ringIn) * (1 - leaving * 0.5);
  spots.forEach((s, i) => {
    if (!path.includes(i)) patches.draw(airCtx, level.letters[game.order[i]], s.x, s.y, at.letter, rest, grow);
  });
  if (path.length) {
    const line = new Path2D();
    path.forEach((i, n) => (n ? line.lineTo(spots[i].x, spots[i].y) : line.moveTo(spots[i].x, spots[i].y)));
    if (trace) line.lineTo(finger.x, finger.y);
    else if (path.length === 1) line.lineTo(spots[path[0]].x + 0.1, spots[path[0]].y);
    drawThread(airCtx, line, look.thread, Math.max(9, at.letter * 0.19));
    for (const i of path) patches.draw(airCtx, level.letters[game.order[i]], spots[i].x, spots[i].y, at.letter, held, 1.1);
    if (trace) drawNeedle(airCtx, finger.x, finger.y, finger.turn, Math.max(44, at.letter * 0.85));
  }
  airCtx.restore();
  if (path.length) drawRibbon(airCtx, patches, wordOf(path), at.ribbon.x, at.ribbon.y, at.ribbon.side, look, look.thread);
}

// ---- the first level shows how ----

/** A pale needle traces a word over and over, until the first touch. */
let ghost = 0;
function haunt() {
  clearTimeout(ghost);
  ghost = 0;
  const show = game.number === 0 && !game.pattern && !game.found.length && !game.done;
  $('empty').hidden = !show;
  if (!show || calm.matches) return;
  ghost = setTimeout(function again() {
    const way = tilesFor(level.words[0].text).map((i) => places[i]);
    ghost = setTimeout(again, 3400);
    effects.add(2400, (t) => {
      if (trace || typed.length || !ghost) return;
      const along = Math.min(1, t * 1.25) * (way.length - 1);
      const [i, part] = [Math.min(way.length - 2, Math.floor(along)), Math.min(1, along - Math.min(way.length - 2, Math.floor(along)))];
      const tip = { x: way[i].x + (way[i + 1].x - way[i].x) * part, y: way[i].y + (way[i + 1].y - way[i].y) * part };
      const line = new Path2D();
      way.slice(0, i + 1).forEach((p, n) => (n ? line.lineTo(p.x, p.y) : line.moveTo(p.x, p.y)));
      line.lineTo(tip.x, tip.y);
      airCtx.save();
      airCtx.globalAlpha = 0.6 * Math.min(1, (1 - t) * 5);
      drawThread(airCtx, line, look.thread, Math.max(9, at.letter * 0.19));
      drawNeedle(airCtx, tip.x, tip.y, -0.9, Math.max(44, at.letter * 0.85));
      airCtx.restore();
    });
  }, 1100);
}

/** Tiles of the loop that spell a word, or fewer when it cannot be spelt. */
function tilesFor(word) {
  const tiles = [];
  for (const letter of word) {
    const i = game.order.findIndex((o, n) => level.letters[o] === letter && !tiles.includes(n));
    if (i >= 0) tiles.push(i);
  }
  return tiles;
}

// ---- the finger ----

/** @type {ReturnType<typeof createTrace> | null} */
let trace = null;
const finger = { x: 0, y: 0, turn: -Math.PI / 2 };
/** Letters chosen by taps or keys, one at a time. @type {number[]} */
let typed = [];
/** A touch that moves less than this is a tap. */
const TAP = 10;
const wordOf = (tiles) => tiles.map((i) => level.letters[game.order[i]]).join('');

drag(play, {
  start(p) {
    if (game.done) return;
    hush();
    const next = createTrace(places, at.letter);
    if (!next.start(p.x, p.y)) return;
    trace = next;
    Object.assign(finger, { x: p.x, y: p.y, turn: -Math.PI / 2 });
    endGhost();
    pluck(typed.length + 1);
    wake();
  },
  move(p) {
    if (!trace) return;
    if (typed.length && Math.hypot(p.dx, p.dy) >= TAP) chooseTiles([]);
    const before = trace.taken.length;
    const top = trace.taken[before - 1];
    trace.move(p.x, p.y);
    const [dx, dy] = [p.x - finger.x, p.y - finger.y];
    // The needle turns with the thread, not with every tremble.
    if (Math.hypot(dx, dy) > 1.5) {
      const gap = Math.atan2(Math.sin(Math.atan2(dy, dx) - finger.turn), Math.cos(Math.atan2(dy, dx) - finger.turn));
      finger.turn += gap * 0.35;
    }
    Object.assign(finger, { x: p.x, y: p.y });
    const { length } = trace.taken;
    if (length > before || (length === before && trace.taken[length - 1] !== top)) pluck(length);
    else if (length < before) sound.play('back');
    wake();
  },
  end(p, cancelled) {
    if (!trace) {
      // A tap on the bare cloth lets go of the letters chosen.
      if (!game.done && Math.hypot(p.dx, p.dy) < TAP && typed.length) chooseTiles([]);
      return;
    }
    const tiles = [...trace.end()];
    trace = null;
    if (cancelled) chooseTiles([]);
    else if (tiles.length === 1 && Math.hypot(p.dx, p.dy) < TAP) return tapTile(tiles[0]);
    else {
      typed = [];
      if (tiles.length > 1) offer(tiles);
    }
    wake();
  },
});

function pluck(count) {
  sound.play('pluck', { pitch: SCALE[Math.min(count, SCALE.length) - 1] });
  buzz(7);
}

function putDown() {
  trace = null;
  typed = [];
  $('sew').hidden = true;
}

function endGhost() {
  clearTimeout(ghost);
  ghost = 0;
}

// ---- letters by taps and keys ----

function chooseTiles(tiles) {
  typed = tiles;
  $('sew').hidden = tiles.length < 3;
  placeLetters();
  wake();
}

function tapTile(i) {
  const last = typed[typed.length - 1];
  if (last === i) {
    sound.play('back');
    chooseTiles(typed.slice(0, -1));
  } else if (typed.includes(i)) {
    // Back to a letter chosen before.
    sound.play('back');
    chooseTiles(typed.slice(0, typed.indexOf(i) + 1));
  } else chooseTiles([...typed, i]);
  say(typed.length ? wordOf(typed) : 'No letters chosen');
}

function sewTyped() {
  const tiles = typed;
  chooseTiles([]);
  if (tiles.length) offer(tiles);
}
onPress($('sew'), sewTyped);

/** Whether the last thing pressed was a key: then the button that comes up takes the focus. */
let byKey = false;
/** Whether a word is being typed: then Enter is for it, and not for the button that happens to have the focus. */
let typing = false;
window.addEventListener('pointerdown', () => (byKey = typing = false), true);
window.addEventListener('keydown', (e) => {
  byKey = true;
  if (document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey || game.done) return;
  const onButton = e.target instanceof HTMLButtonElement;
  if (/^[a-z]$/i.test(e.key)) {
    const i = game.order.findIndex((o, n) => level.letters[o] === e.key.toUpperCase() && !typed.includes(n));
    if (i < 0) return;
    hush();
    endGhost();
    chooseTiles([...typed, i]);
    typing = true;
    pluck(typed.length);
  } else if (e.key === 'Tab') typing = false;
  else if (e.key === 'Backspace' && typed.length) {
    sound.play('back');
    chooseTiles(typed.slice(0, -1));
  } else if (e.key === 'Escape') chooseTiles([]);
  else if (e.key === 'Enter' && typed.length && (typing || !onButton)) {
    e.preventDefault();
    sewTyped();
  }
});

// ---- a word is offered ----

function offer(tiles) {
  const word = wordOf(tiles);
  const { x, y, side } = at.ribbon;
  /** Where each letter was on the ribbon, for it to fly from. */
  const spots = [...word].map((letter, i) => ({ letter, x: x + (i - (word.length - 1) / 2) * side * 0.78, y }));
  const i = level.words.findIndex((w) => w.text === word);
  if (i >= 0 && !game.found.includes(i)) return find(i, spots);
  if (i >= 0) {
    pulse(squaresOf(level.words[i]));
    sound.play('back');
    return tell(`${word} is sewn on already`);
  }
  if (word.length < 3) {
    sound.play('back');
    return tell('Three letters or more');
  }
  if (game.extra.includes(word)) {
    sound.play('back');
    return tell(`${word} is an extra word already`);
  }
  if (isWord(word)) {
    const instead = game.pattern ? -1 : fitsInstead(level, game.found, game.shown, word);
    if (instead < 0) return extraWord(word, spots);
    game.swaps[instead] = level.words[instead].text = word;
    listSquares();
    return find(instead, spots);
  }
  streak = 0;
  sound.play('miss');
  buzz([12, 40, 12]);
  say(`${word} is not a word Ravel knows`);
  effects.add(calm.matches ? 500 : 380, (t) => {
    if (trace || typed.length) return;
    airCtx.globalAlpha = 1 - t ** 3;
    drawRibbon(airCtx, patches, word, x, y, side, look, '#140a2e', calm.matches ? 0 : Math.sin(t * 22) * 9 * (1 - t));
    airCtx.globalAlpha = 1;
  });
}

/** Words found one after another with no miss between. */
let streak = 0;

function find(i, spots) {
  const word = level.words[i];
  const target = squaresOf(word);
  game.found.push(i);
  $('empty').hidden = true;
  const isNew = target.map((s) => !game.shown.includes(s.key));
  for (const s of target) if (!game.shown.includes(s.key)) game.shown.push(s.key);
  // Letters that fly are not on the cloth yet.
  target.forEach((s, n) => isNew[n] && away.add(s.key));
  settle();
  const still = calm.matches;
  target.forEach((square, n) => {
    const from = spots[n];
    effects.add(
      still ? 1 : 330,
      (t) => {
        const to = middle(square);
        const e = ease(t);
        const side = at.ribbon.side + (at.cell - at.ribbon.side) * e;
        drawLetter(airCtx, square.letter, from.x + (to.x - from.x) * e, from.y + (to.y - from.y) * e - Math.sin(t * Math.PI) * 34, side, look.patch);
      },
      () => {
        away.delete(square.key);
        paint();
        sound.play('sewn', { pitch: 1 + n * 0.06 });
        pulse([square]);
        burst(square, word.text.length);
      },
      still ? 0 : n * 46,
    );
  });
  paint();
  sound.play(word.text.length > 4 ? 'long' : 'found', { pitch: SCALE[Math.min(4, game.found.length - 1)] });
  buzz([14, 30, 22]);
  const left = level.words.length - game.found.length;
  say(`${word.text}. ${left ? `${plural(left, 'word', 'words')} left.` : 'Every word is found.'}`);
  streak++;
  const landed = still ? 0 : 330 + target.length * 46;
  const whole = word.text.length === level.letters.length && word.text.length > 3;
  if (whole) for (const s of squares) if (game.shown.includes(s.key)) pulse([s], landed + (s.row + s.col) * 30);
  if (!game.done && whole) cheer('The whole loop!');
  else if (!game.done && [3, 5, 8, 11].includes(streak)) cheer(`${streak} in a row`);
  if (game.done) complete(still ? 300 : 190 + landed);
}

/** Words whose every letter was sewn on by others are found too; and when all are, the level is done. Then it is saved. */
function settle() {
  level.words.forEach((w, i) => {
    if (!game.found.includes(i) && squaresOf(w).every((s) => game.shown.includes(s.key))) game.found.push(i);
  });
  if (game.found.length === level.words.length && !game.done) {
    game.done = true;
    if (wholeCloth()) gift();
    if (!game.pattern) finish(game.number, !game.helped, game.extra.length)?.catch(unsent);
  }
  save();
  showWords();
}

function pulse(list, wait = 0) {
  if (calm.matches) return;
  for (const square of list)
    effects.add(
      240,
      (t) => !away.has(square.key) && drawSquare(airCtx, square, game.shown.includes(square.key), 1 + 0.2 * Math.sin(t * Math.PI)),
      undefined,
      wait,
    );
}

/** Loose stitches that fly off a letter as it lands: the longer the word, the more. */
const burst = (square, long) => scatter(middle(square), Math.min(9, long + 1), at.cell * (0.9 + long * 0.13));

function scatter(from, count, far) {
  if (calm.matches) return;
  const colours = [look.thread, look.loop, look.patch, look.gold];
  const bits = Array.from({ length: count }, (_, i) => {
    const turn = Math.random() * Math.PI * 2;
    return { x: Math.cos(turn), y: Math.sin(turn) - 0.4, far: far * (0.45 + Math.random() * 0.55), colour: colours[i % colours.length] };
  });
  effects.add(520, (t) => {
    airCtx.globalAlpha = Math.min(1, (1 - t) * 2.5);
    for (const b of bits) {
      const e = ease(t) * b.far;
      sew(airCtx, [[0, 0]], from.x + b.x * e - 4, from.y + b.y * e + t * t * 26 - 4, 8, b.colour);
    }
    airCtx.globalAlpha = 1;
  });
}

function extraWord(word, spots) {
  game.extra.push(word);
  save();
  // Every one is welcome, and a level's first five count.
  const counts = game.extra.length <= PER_NEEDLE;
  const earned = counts && addExtra();
  say(`${word}: an extra word.${earned ? ' That makes a hint.' : ''}`);
  sound.play('extra');
  buzz(16);
  tell(earned ? `${word}: five extra words make a hint!` : `${word}: an extra word`);
  const box = $('extras-open').getBoundingClientRect();
  const to = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  spots.forEach((from, n) => {
    if (calm.matches) return;
    effects.add(
      420,
      (t) => {
        const e = t * t * (3 - 2 * t);
        drawLetter(airCtx, from.letter, from.x + (to.x - from.x) * e, from.y + (to.y - from.y) * e, at.ribbon.side * (1 - 0.55 * e), look.patch);
      },
      undefined,
      n * 40,
    );
  });
  setTimeout(
    () => {
      showCorners();
      if (!earned) return;
      sound.play('needle');
      buzz([16, 40, 16]);
      const { x, y, width } = $('hint').getBoundingClientRect();
      scatter({ x: x + width / 2, y: y + width / 2 }, 14, 90);
    },
    calm.matches ? 0 : 420 + spots.length * 40,
  );
}

// ---- help ----

/** Whether this level has said what a hint would cost. */
let asked = false;
/** Sews on one letter: of the shortest word that is left, its first that is not there. */
function hint() {
  if (game.done) return;
  hush();
  // The gold edge is not lost by surprise: the first press says so, and a second one gives the letter.
  if (!progress.needles && !game.helped && !asked) {
    asked = true;
    return tell('None in hand. Tap again for a hint, but no gold edge');
  }
  chooseTiles([]);
  endGhost();
  const left = level.words.filter((_, i) => !game.found.includes(i)).sort((a, b) => a.text.length - b.text.length);
  const square = squaresOf(left[0]).find((s) => !game.shown.includes(s.key));
  // Once a level has had a letter given it is in plain thread, and a needle would be wasted on it.
  const gold = !game.helped && useNeedle();
  if (!gold) game.helped = true;
  game.shown.push(square.key);
  settle();
  paint();
  pulse([square]);
  sound.play('hint');
  buzz(12);
  showCorners();
  say(`${square.letter} is sewn on.${game.done ? ' Every word is found.' : ''}`);
  if (game.done) complete(500);
}
onPress($('hint'), hint);

function mixLetters() {
  if (game.done || mixing) return;
  hush();
  endGhost();
  const before = game.order;
  let order = before;
  const read = (some) => some.map((o) => level.letters[o]).join('');
  for (let i = 0; i < 400 && (order === before || read(order) === read(before) || !readsWell(read(order))); i++) order = shuffled(before, Math.random);
  if (!readsWell(read(order))) return;
  const from = order.map((o) => places[before.indexOf(o)]);
  // Letters chosen by taps stay chosen, wherever they go.
  typed = typed.map((i) => order.indexOf(before[i]));
  game.order = order;
  save();
  placeLetters();
  sound.play('mix');
  if (calm.matches) return wake();
  mixing = { from, t: 0 };
  effects.add(
    260,
    (t) => void (mixing && (mixing.t = ease(t))),
    () => (mixing = null),
  );
}
onPress($('mix'), mixLetters);

// ---- words beside the drawing ----

/** Says something to a screen reader. */
const say = (words) => void ($('say').textContent = words);
let telling = 0;
/** Shows a few words where the ribbon was, and says them. */
function tell(words) {
  say(words);
  cheer(words);
}
/** Shows them only: what is said already says more. */
function cheer(words) {
  $('note').textContent = words;
  $('note').dataset.on = '';
  clearTimeout(telling);
  telling = setTimeout(hush, 1500);
}
function hush() {
  clearTimeout(telling);
  delete $('note').dataset.on;
}

function showWords() {
  $('words').replaceChildren(
    ...level.words.map((w, i) => {
      const item = document.createElement('li');
      const seen = squaresOf(w).map((s) => (game.shown.includes(s.key) ? s.letter : 'blank'));
      item.textContent = game.found.includes(i)
        ? `${w.text}, found`
        : `${plural(w.text.length, 'letter', 'letters')}, ${w.across ? 'across' : 'down'}${seen.some((s) => s !== 'blank') ? `: ${seen.join(' ')}` : ''}`;
      return item;
    }),
  );
}

function showCorners() {
  const { needles, extra } = progress;
  $('needles').textContent = needles ? number.format(needles) : '';
  $('hint').ariaLabel = needles ? `Hint ${number.format(needles)}: sew on one letter` : 'Hint: sew on one letter';
  $('extras-open').ariaLabel = `Extra words: ${extra} of ${PER_NEEDLE} towards a hint`;
  $('pips').replaceChildren(
    ...Array.from({ length: PER_NEEDLE }, (_, i) => {
      const pip = document.createElement('i');
      pip.toggleAttribute('data-on', i < extra);
      return pip;
    }),
  );
}

function showPlace() {
  $('where').textContent = game.pattern ? game.pattern.title : `Level ${number.format(game.number + 1)}`;
  $('cloth-name').textContent = game.pattern ? 'Sewn for you' : `${look.name}, ${(game.number % PER_CLOTH) + 1} of ${PER_CLOTH}`;
}

/**
 * Does what a button by the loop is for. Chromium makes no click of a tap that comes soon after a flick, so a finger's lift
 * is acted on itself, and `preventDefault` keeps a click from following it. A mouse, a key and a screen reader still click.
 */
function onPress(button, act) {
  button.addEventListener('click', act);
  button.addEventListener('touchend', (e) => {
    const [{ clientX, clientY }] = e.changedTouches;
    if (!e.cancelable || button.disabled) return;
    e.preventDefault();
    if (button.contains(document.elementFromPoint(clientX, clientY))) act(e);
  });
}

// ---- the end of a level ----

const PRAISE = ['Sewn up', 'Neat work', 'Every word', 'All in place', 'Well threaded', 'Not a loose end'];
let ending = 0;
/** When the button to the next level may be pressed, and whether the press under way began after that. */
let armed = false;
let pressed = false;
const ARM_MS = 700;

/** The last word is found: its letters land, the cloth ripples, and only then does the picture come up over the loop. */
function complete(wait) {
  $('corners').hidden = true;
  $('empty').hidden = true;
  putDown();
  const gone = calm.matches ? 1 : 340;
  effects.add(
    gone,
    (t) => void (leaving = ease(t)),
    () => (leaving = 1),
    wait,
  );
  const reach = Math.max(...squares.map((s) => s.row + s.col), 1);
  for (const s of squares) pulse([s], wait + ((s.row + s.col) / reach) * 420);
  clearTimeout(ending);
  ending = setTimeout(
    () => {
      sound.play(!game.pattern && (game.number + 1) % PER_CLOTH === 0 ? 'cloth' : 'done');
      buzz([20, 50, 20, 50, 40]);
      ending = setTimeout(showEnd, calm.matches ? 200 : 620);
    },
    calm.matches ? 100 : wait,
  );
}

const wholeCloth = () => !game.pattern && (game.number + 1) % PER_CLOTH === 0;

function placeEnd() {
  const end = $('end');
  if (end.hidden) return;
  const foot = footRoom();
  const wide = Math.min(at.wide ? innerWidth - at.seam - 40 : innerWidth - 24, 460);
  const middleX = wholeCloth() ? innerWidth / 2 : at.centre.x;
  const box = wholeCloth()
    ? { top: 12, bottom: foot, width: Math.min(innerWidth - 24, 460) }
    : { top: at.wide ? 20 : at.seam + 16, bottom: foot, width: wide };
  Object.assign(end.style, { left: `${middleX - box.width / 2}px`, top: `${box.top}px`, bottom: `${box.bottom}px`, width: `${box.width}px` });
}

function showEnd() {
  const end = $('end');
  const whole = wholeCloth();
  const gold = !game.helped;
  const golden = [...progress.sewn].slice(game.number + 1 - PER_CLOTH, game.number + 1).filter((mark) => mark === 'g').length;
  leaving = 1;
  $('corners').hidden = true;
  // The whole cloth takes the whole screen.
  document.querySelector('header').hidden = whole;
  const { name, title } = motifAt(game.pattern ? clothOf() : game.number);
  end.toggleAttribute('data-cloth', whole);
  $('end-title').textContent = whole ? `The ${look.name} cloth is finished` : PRAISE[(game.number + level.words.length) % PRAISE.length];
  $('end-note').textContent = whole
    ? golden === PER_CLOTH
      ? 'Every one of its pictures is edged in gold'
      : `${number.format(golden)} of its ${PER_CLOTH} pictures ${golden === 1 ? 'is' : 'are'} edged in gold`
    : `${title} for your ${game.pattern ? 'pattern' : 'cloth'}, ${gold ? 'edged in gold' : 'in plain thread'}`;
  $('end-dots').replaceChildren(
    ...Array.from({ length: whole || game.pattern ? 0 : PER_CLOTH }, (_, i) => {
      const dot = document.createElement('i');
      const mark = progress.sewn[Math.floor(game.number / PER_CLOTH) * PER_CLOTH + i];
      if (mark) dot.dataset.on = mark;
      return dot;
    }),
  );
  $('end-extras').textContent = whole
    ? `Your gift: ${GIFT} hints`
    : game.extra.length
      ? `${plural(game.extra.length, 'extra word', 'extra words')}: ${game.extra.map((w) => w.toLowerCase()).join(', ')}`
      : '';
  $('next').textContent = game.pattern ? 'Back to the levels' : whole ? `Start the ${lookOf(clothOf() + 1, false).name} cloth` : 'Next level';
  end.hidden = false;
  placeEnd();
  armed = pressed = false;
  $('next').ariaDisabled = 'true';
  clearTimeout(ending);
  ending = setTimeout(() => {
    armed = true;
    $('next').ariaDisabled = 'false';
    if (byKey) $('next').focus({ preventScroll: true });
  }, ARM_MS);

  const canvas = $('end-picture');
  // What the words and the button leave: the button is never pushed off the screen.
  const room = end.clientHeight - 104 - (whole ? document.querySelector('.end-words').offsetHeight + 12 : 0);
  const side = Math.max(60, Math.min(180, room, end.clientWidth * 0.46));
  const box = { w: side, h: side };
  if (whole) box.w = Math.max(60, Math.min(end.clientWidth - 32, room * 0.75));
  if (whole) box.h = box.w / 0.75;
  canvas.width = box.w * scale;
  canvas.height = box.h * scale;
  Object.assign(canvas.style, { width: `${box.w}px`, height: `${box.h}px` });
  const ctx = canvas.getContext('2d');
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  if (whole) {
    const all = (upTo) => drawSampler(ctx, box.w, box.h, clothOf(), progress.sewn.slice(0, game.number + 1 - PER_CLOTH + upTo));
    if (calm.matches || document.hidden) return all(PER_CLOTH);
    all(0);
    let shownOf = 0;
    // The twelve come on one by one.
    return effects.add(1300, (t) => {
      const upTo = Math.min(PER_CLOTH, Math.floor(t * 1.05 * PER_CLOTH));
      if (upTo === shownOf) return;
      all((shownOf = upTo));
      sound.play('pluck', { pitch: SCALE[Math.min(8, upTo - 1)] });
    });
  }
  const total = motifStitches(name).length;
  const draw = (t) => {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(0, 0, side, side, 8);
    ctx.fill();
    drawMotif(ctx, name, 0, 0, side, { gold: gold ? look.gold : '', upTo: t < 1 ? Math.floor(total * t) : Infinity });
  };
  if (calm.matches || document.hidden) return draw(1);
  draw(0);
  let ticks = 0;
  effects.add(900, (t) => {
    draw(t);
    if (t * 9 > ticks && t < 1) sound.play('sewn', { pitch: 0.8 + ticks++ * 0.07 });
  });
}

/** On to the next level: only by a press that began once the button was ready, so that no tap meant for the game does it. */
function goOn(e) {
  const byFinger = e.type === 'touchend' || e.detail > 0;
  if (!armed || (byFinger && !pressed)) return;
  armed = false;
  if (game.pattern) {
    keep('playing', null);
    begin(ownGame());
    // Another phone may have gone on meanwhile.
  } else begin(fresh(Math.max(game.number + 1, progress.sewn.length)));
}
$('next').addEventListener('pointerdown', () => (pressed = armed));
onPress($('next'), goOn);

// ---- a level begins ----

function begin(next) {
  clearTimeout(ending);
  effects.finish();
  putDown();
  hush();
  away.clear();
  game = next;
  level = levelOf(game);
  if (game.order.length !== level.letters.length) game.order = [...level.letters].map((_, i) => i);
  listSquares();
  // Words are made again from their list, so a letter kept from a cloth that has changed since is let go.
  game.shown = game.shown.filter((key) => squares.some((s) => s.key === key));
  $('letters').replaceChildren(
    ...game.order.map((_, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      // A finger's tap is the trace's; this is a key, or a screen reader.
      button.addEventListener('click', (e) => !e.detail && !game.done && tapTile(i));
      return button;
    }),
  );
  leaving = 0;
  asked = false;
  mixing = null;
  $('end').hidden = true;
  document.querySelector('header').hidden = false;
  $('corners').hidden = false;
  save();
  dress();
  layout();
  showPlace();
  showCorners();
  showWords();
  if (game.done) {
    showEnd();
    return drawAir();
  }
  haunt();
  if (calm.matches) return;
  // The squares are sewn on one after another and the letters drop onto the loop. A finger may trace before they are done.
  opening = true;
  ringIn = 0;
  paint();
  const mine = game;
  effects.add(
    560,
    (t) => {
      ringIn = Math.min(1, spring(Math.min(1, t * 1.5)));
      for (const s of squares) {
        const own = Math.min(1, Math.max(0, t * 2.4 - (s.row + s.col) * 0.09));
        if (own) drawSquare(airCtx, s, game.shown.includes(s.key) && !away.has(s.key), 0.3 + 0.7 * spring(own));
      }
    },
    () => {
      if (game === mine) opening = false;
      ringIn = 1;
      opening = false;
      paint();
    },
  );
}

// ---- the menu ----

const [menu, extras] = [$('menu'), $('extras')];
for (const dialog of [menu, extras]) {
  dialog.querySelector('.close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => e.target === dialog && dialog.close());
}
onPress($('menu-open'), () => {
  putDown();
  showSampler($('cloths'), progress.sewn, night.matches);
  const gold = [...progress.sewn].filter((mark) => mark === 'g').length;
  $('cloths-note').textContent = progress.sewn.length
    ? `${plural(progress.sewn.length, 'picture', 'pictures')} sewn, ${number.format(gold)} in gold`
    : 'Each level you finish sews on a picture. Twelve make a cloth.';
  menu.showModal();
  menu.scrollTop = 0;
  void showMade();
});
onPress($('extras-open'), () => {
  putDown();
  $('extras-list').textContent = game.extra.length ? game.extra.map((w) => w.toLowerCase()).join(', ') : 'None on this level yet.';
  $('extras-count').textContent = `${plural(PER_NEEDLE - progress.extra, 'more makes', 'more make')} a hint. You have ${progress.needles || 'none'} in hand.`;
  extras.showModal();
});

/** The patterns an agent has made, each with how it stands. */
async function showMade() {
  let list;
  try {
    list = await readPatterns();
  } catch {
    return; // Offline with nothing read yet: the words on how to ask for one stay.
  }
  $('made').replaceChildren(
    ...list.map(({ id, data }) => {
      const item = document.createElement('li');
      const { level: made, left } = makePattern(data.words);
      const button = document.createElement('button');
      button.type = 'button';
      const [title, state] = [document.createElement('b'), document.createElement('span')];
      title.textContent = data.title;
      const kept = load(`made.${id}`, null);
      state.textContent = !made ? 'Its words do not fit' : kept?.done ? 'Finished' : plural(made.words.length, 'word', 'words');
      button.disabled = !made;
      button.append(title, state);
      button.addEventListener('click', () => {
        menu.close();
        keep('playing', id);
        const pattern = { id, title: data.title, words: data.words };
        // The words may have been changed since it was begun.
        const same = kept && !kept.done && kept.pattern.words.join() === data.words.join();
        begin(same ? { ...kept, pattern } : fresh(0, pattern));
      });
      item.append(button);
      if (left.length) {
        const note = document.createElement('small');
        note.textContent = `Left out: ${left.map(tellLeft).join('; ')}`;
        item.append(note);
      }
      return item;
    }),
  );
  if (game.pattern) {
    const back = document.createElement('button');
    back.type = 'button';
    back.textContent = `Back to level ${number.format(ownGame().number + 1)}`;
    back.addEventListener('click', () => {
      menu.close();
      keep('playing', null);
      begin(ownGame());
    });
    const item = document.createElement('li');
    item.append(back);
    $('made').prepend(item);
  }
}

$('sound').checked = sound.effectsOn;
$('sound').addEventListener('change', () => {
  sound.effectsOn = $('sound').checked;
  sound.play('found');
});
$('buzz-row').hidden = !navigator.vibrate;
$('buzz').checked = buzzOn;
$('buzz').addEventListener('change', () => {
  keep('buzz', (buzzOn = $('buzz').checked));
  buzz(20);
});

/** Says that something is not saved, on the screen itself, where it is seen without opening the menu. */
function warn(words) {
  $('notice').hidden = false;
  $('notice-text').textContent = words;
}
$('notice-close').addEventListener('click', () => void ($('notice').hidden = true));
function refused(error) {
  if (error.status !== 401) warn('A finished level could not be saved to Handroll. It is still kept on this device.');
}
/** Of one that got no answer nothing is said: it may well be there, and it is sent again. */
const unsent = (error) => error.status && refused(error);
handroll.on('write-failed', refused);
handroll.on('auth-required', () => {
  warn('This device is signed out. Finished levels wait here until you sign in again: ');
  const link = document.createElement('a');
  link.href = '/install';
  link.textContent = 'Sign in';
  $('notice-text').append(link);
});

/** Another phone may be further on. An own level that it has finished is left for the one after. */
async function sync() {
  try {
    if (await turnToPlayer()) begin(start());
  } catch {
    return; // Offline, and nobody known yet: whoever played here last goes on, and what they finish is sent another time.
  }
  sendFinished().catch(unsent);
  try {
    if (!(await catchUp())) return;
  } catch {
    return; // Offline with nothing read yet: this device's own progress stands.
  }
  if (!game.pattern && !game.done && game.number < progress.sewn.length) begin(fresh(progress.sewn.length));
}
handroll.on('change', sync);

// ---- start ----

night.addEventListener('change', () => {
  dress();
  layout();
});
document.addEventListener('visibilitychange', () => (document.hidden ? leave() : wake()));
let size = '';
new ResizeObserver(() => {
  const next = `${innerWidth} ${innerHeight}`;
  if (next !== size && size) {
    layout();
    // The picture is drawn for the room there is.
    if (!$('end').hidden) showEnd();
  }
  size = next;
}).observe(root);

/** What this person was playing: a pattern, or a level of their own. */
function start() {
  const playing = load('playing', null);
  const kept = playing && load(`made.${playing}`, null);
  return kept && !kept.done && makePattern(kept.pattern.words).level ? kept : ownGame();
}
begin(start());
void sync();
