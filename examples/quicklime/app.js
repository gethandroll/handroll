// Quicklime on the screen: the finger, the tools, what is heard, and what happens when a puzzle is solved. The simulation is in
// sim.ts, a puzzle's rules in game.js, the drawing in screen.js and the menu in hub.js.
import { createLoop } from '/_handroll/lib/loop@1.0.1/index.js';
import { drag, keys } from '/_handroll/lib/pointer@1.1.0/index.js';
import { createSound } from '/_handroll/lib/sound@1.0.0/index.js';
import { puzzleWrong } from './build.js';
import { pack, packGame, packGameNow, packNow, read, readGame, unpack } from './cells.js';
import { HEIGHT, HZ, SOUNDS, WIDTH, loadEngine } from './engine.js';
import { createGame, ends, replay, strokes } from './game.js';
import { createHub, paper } from './hub.js';
import { PUZZLES } from './puzzles.js';
import { createScreen } from './screen.js';
import { addSolve, dropWorld, find, keep, keepWorld, leftWorld, leftWorlds, load, solves } from './store.js';
import { FAMILIES, FINDS, GRAIN, LIQUID, NUMBER, SOLID, SUBSTANCES, TRAY } from './substances.js';
import { STARTERS } from './worlds.js';

const $ = (id) => document.getElementById(id);
const canvas = $('world');
const number = new Intl.NumberFormat();
const byId = (id) => SUBSTANCES[NUMBER[id]];

/** Says what this browser lacks, in place of a game that cannot start. */
function cannot(problem) {
  $('play').replaceChildren($('cannot'));
  $('cannot').hidden = false;
  throw problem;
}
const engine = await loadEngine().catch(cannot);
let screen;
try {
  screen = createScreen(canvas, engine);
} catch (problem) {
  cannot(problem);
}

// ---- what is being played ----

/** Lines of the book that have been found and not yet told, and the timer of the one on show. */
const news = [];
let telling = 0;

/** A puzzle, or a world: as its shapes, or as bytes. `first` is what starting a world again goes back to. @type {{ puzzle?: any, world?: any, bytes?: Uint8Array, first?: Uint8Array }} */
let now = {};
let game;
let picked = load('picked', 'sand');
let rubbing = false;
let paused = false;
let fast = false;
/** The states to go back to, one for each stroke. */
let past = [];
/** A recorded game being shown: the pen of each tick, and the tick it is over at. */
let shown = null;
/** Whether this puzzle's end has come, and whether the game takes no finger until its card has been answered. */
let ended = false;
let locked = false;
/** Whether a finger has been in this world: what it does before that is not the player's to find. */
let touched = false;
/** Whether a world is no longer as it was saved, or as it starts: then this device keeps it. */
let changed = false;
/** Whether this device had no room to keep what was changed. */
let unkept = false;
/** Counts what the player does, to tell whether a world is still the one that is being saved. */
let doings = 0;
/** A puzzle half done, put aside while an answer to it is shown. */
let aside = null;
/** Whether the heat is shown, and the finger reads instead of pouring. */
let looking = false;

const SIZES = [
  { r: 1, solid: 0, name: 'fine' },
  { r: 4, solid: 1, name: 'medium' },
  { r: 9, solid: 4, name: 'wide' },
];
let size = load('size', 1);

/** Opens a puzzle or a world. `watching`: only to show an answer, so what is kept of the puzzle half done stays kept. */
function open(next, watching = false) {
  now = next;
  shown = aside = null;
  ended = locked = paused = fast = touched = looking = false;
  changed = next.changed ?? false;
  unkept = false;
  doings++;
  hold = { id: next.world?.id, slot: next.slot ?? next.world?.id, stamp: next.stamp, from: 0, done: doings };
  past = [];
  news.length = 0;
  clearTimeout(telling);
  telling = 0;
  $('found').hidden = true;
  lift();
  clearTimeout(ending);
  clearTimeout(resting);
  clearTimeout(keeping);
  keeping = 0;
  $('end').hidden = $('stuck').hidden = $('reading').hidden = true;
  for (const id of ['tools', 'tray']) $(id).inert = false;
  $('play').dataset.of = now.puzzle ? 'puzzle' : 'world';
  if (now.bytes) unpack(engine, now.bytes);
  game = createGame(engine, now.puzzle ?? (now.bytes ? {} : { build: now.world.build }));
  screen.reset();
  engine.finds();
  engine.noises();
  const { puzzle, world } = now;
  $('name').textContent = puzzle ? puzzle.name : world.name;
  $('say').textContent = puzzle ? puzzle.say : (world.say ?? '');
  $('help').hidden = $('goals').hidden = !puzzle;
  $('save').hidden = $('rub').hidden = !!puzzle;
  canvas.setAttribute('aria-label', `${puzzle ? `${puzzle.name}. ${puzzle.say}` : world.name} Pour with a finger or the mouse. With keys, move with the arrows and hold Space to pour.`);
  rubbing = false;
  if (puzzle && !(picked in puzzle.give)) picked = Object.keys(puzzle.give)[0];
  if (!puzzle && !TRAY.includes(picked)) picked = 'sand';
  makeTray();
  showTools();
  layout();
  showGoals();
  $('watching').hidden = true;
  engine.repaint();
  // A puzzle of an agent's is in the records, which a reload does not wait for: it is kept whole.
  keep('open', puzzle ? { puzzle: puzzle.id, ...(!PUZZLES.includes(puzzle) && { own: puzzle }) } : { world: world.id });
  if (!watching) {
    keep('game', null);
    wiped++;
  }
  loop.start();
  void put();
}

// ---- the tray and the tools ----

const papers = new Map();
/** A substance's grain as a background, made once. */
export const grainOf = (id) => papers.get(id) ?? papers.set(id, paper(byId(id).colors)).get(id);
/** Black or white, whichever reads on both of a substance's colours. */
function inkOn([a, b]) {
  const light = [a, b].map((c) => [1, 3, 5].map((n) => (parseInt(c.slice(n, n + 2), 16) / 255) ** 2.2)).map(([r, g, b2]) => 0.2126 * r + 0.7152 * g + 0.0722 * b2);
  const dark = Math.min(...light.map((l) => (l + 0.05) / 0.055));
  const white = Math.min(...light.map((l) => 1.05 / (l + 0.05)));
  return dark > white ? '#0c0420' : '#ffffff';
}

let tiles = new Map();
function makeTray() {
  const ids = now.puzzle ? Object.keys(now.puzzle.give) : TRAY;
  tiles = new Map(
    ids.map((id) => {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.style.backgroundImage = `url(${grainOf(id)})`;
      tile.style.color = inkOn(byId(id).colors);
      const name = document.createElement('span');
      name.textContent = byId(id).name;
      tile.append(name);
      tile.dataset.id = id;
      if (now.puzzle) tile.append(document.createElement('small'), document.createElement('i'));
      tile.addEventListener('click', () => pick(id));
      return [id, tile];
    }),
  );
  $('tray').classList.toggle('few', !!now.puzzle);
  $('tray').replaceChildren(...tiles.values());
  showPicked();
  tiles.get(picked)?.scrollIntoView({ block: 'nearest', inline: 'center' });
  if (!now.puzzle) showFamily();
}
function pick(id) {
  picked = id;
  rubbing = false;
  if (!now.puzzle) keep('picked', id);
  sound.play('pick', { pitch: 0.8 + (NUMBER[id] % 7) / 10 });
  showPicked();
}
let leftShown = {};
function showPicked() {
  for (const [id, tile] of tiles) tile.setAttribute('aria-pressed', String(!rubbing && id === picked));
  $('rub').setAttribute('aria-pressed', String(rubbing));
  leftShown = {};
  showLeft();
}
function showLeft() {
  if (!now.puzzle) return;
  for (const [id, tile] of tiles) {
    const left = game.left[id];
    if (leftShown[id] === left) continue;
    leftShown[id] = left;
    tile.querySelector('small').textContent = left ? number.format(left) : 'none left';
    tile.querySelector('i').style.setProperty('--left', left / now.puzzle.give[id]);
    tile.classList.toggle('gone', !left);
  }
}

$('families').append(
  ...FAMILIES.map(({ name, ids }) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.textContent = name;
    // To its first column, wherever in the column the tile is.
    chip.addEventListener('click', () => $('tray').scrollTo({ left: tiles.get(ids[0]).offsetLeft - 8, behavior: calm.matches ? 'auto' : 'smooth' }));
    return chip;
  }),
);

/** Marks the family that is on show. */
function showFamily() {
  const { scrollLeft, clientWidth, scrollWidth } = $('tray');
  const end = scrollLeft + clientWidth >= scrollWidth - 4;
  const n = end && scrollLeft ? FAMILIES.length - 1 : FAMILIES.findLastIndex(({ ids }) => tiles.get(ids[0])?.offsetLeft <= scrollLeft + 60);
  [...$('families').children].forEach((chip, i) => chip.setAttribute('aria-pressed', String(i === n)));
}
$('tray').addEventListener('scroll', () => !now.puzzle && showFamily(), { passive: true });

function showTools() {
  $('undo').disabled = !past.length || !!shown;
  for (const id of ['again', 'brush', 'rub', 'look']) $(id).disabled = !!shown;
  $('look').setAttribute('aria-pressed', String(looking));
  $('pause').setAttribute('aria-pressed', String(paused));
  $('fast').setAttribute('aria-pressed', String(fast));
  $('brush').setAttribute('aria-label', `Brush: ${SIZES[size].name}. Change it`);
  const dot = $('brush').firstElementChild;
  dot.style.width = dot.style.height = `${[7, 15, 27][size]}px`;
}

const tools = {
  undo() {
    const last = past.pop();
    if (!last) return;
    game.restore(last);
    doings++;
    ended = false;
    // Back to how it was saved, or to a change that the round arrow took away.
    ({ changed } = last);
    touched = true;
    if (now.world && !changed) letGo(hold);
    if (last.before) takeBack(last.before);
    $('stuck').hidden = true;
    void put();
    loop.start();
  },
  again() {
    // A free world comes back with an undo; a puzzle starts from nothing.
    if (now.puzzle) return open(now);
    const { gone, latest } = now.world;
    // One that is only on this device begins again as it was opened, and stays kept. Any other goes back to what is saved.
    const before = (gone ? touched : changed) ? setAside() : undefined;
    const kept = [...past, { ...game.snapshot(), changed, before }];
    if (before !== null && !gone) letGo(hold);
    const { slot, stamp } = gone ? hold : {};
    open({ ...now, world: { ...now.world, version: latest ?? now.world.version }, bytes: now.first, changed: !!gone, slot, stamp });
    past = kept;
  },
  pause() {
    paused = !paused;
    if (!paused) loop.start();
  },
  fast: () => void (fast = !fast),
  look() {
    looking = !looking;
    $('reading').hidden = !looking;
    $('empty').hidden = true;
    $('reading').textContent = 'Touch the world to read it';
    engine.repaint();
    if (!loop.running) screen.draw(ticks, looking);
  },
  brush: () => keep('size', (size = (size + 1) % SIZES.length)),
  rub() {
    rubbing = !rubbing;
    showPicked();
  },
};
for (const [id, act] of Object.entries(tools))
  $(id).addEventListener('click', () => {
    act();
    sound.play('pick');
    showTools();
    showLeft();
    showGoals();
  });

// ---- the finger ----

/** Where the finger pours, in cells, or null when it is up. */
let pen = null;
/** Whether the pen has yet to pour, and whether its finger has gone already: a tap shorter than a frame pours once all the same. */
let unpoured = false;
let gone = false;
let touching = false;
let mouse = false;
/** For keys: the place they have moved to. */
let cursor = { x: WIDTH / 2, y: 60 };
let keyed = false;
const pressed = keys();
canvas.addEventListener('pointerdown', (e) => void (mouse = e.pointerType === 'mouse'), true);

/** How far above a finger it pours, in pixels, so that the thumb does not cover it. */
const ABOVE = 34;
function place(p) {
  const { clientWidth: w, clientHeight: h } = canvas;
  // Near the foot of the world there is no room for a finger below, and it closes up.
  const up = mouse ? 0 : ABOVE * Math.min(1, Math.max(0, (h - p.y) / 70));
  const keepIn = (n, most) => Math.min(most - 1, Math.max(0, Math.floor(n)));
  return { x: keepIn((p.x / w) * WIDTH, WIDTH), y: keepIn(((p.y - up) / h) * HEIGHT, HEIGHT) };
}

function press(at) {
  if (shown || locked) return;
  if (looking) return tell(at);
  touched = true;
  clearTimeout(resting);
  $('stuck').hidden = true;
  if (now.puzzle) paused = false;
  if (past.length === 12) past.shift();
  past.push({ ...game.snapshot(), changed });
  changed = true;
  doings++;
  pen = at;
  unpoured = true;
  gone = false;
  if (!load('poured', false)) keep('poured', true);
  $('empty').hidden = true;
  showTools();
  keepSoon();
  loop.start();
}
function lift() {
  pen = null;
  if (mouse || !touching) return;
  $('ring').hidden = true;
}
/** The brush: one that stays where it is put is drawn as a line, so its brush is finer. */
const reach = () => (rubbing ? SIZES[size].r : byId(picked).form === SOLID ? SIZES[size].solid : byId(picked).form === 5 ? Math.min(3, SIZES[size].r) : SIZES[size].r);
const penNow = () => pen && { with: rubbing ? 'air' : picked, r: reach(), ...pen };

/** Says what is at a place, and how hot it is. */
function tell({ x, y }) {
  const push = engine.pressureAt(x, y);
  $('reading').textContent = `${SUBSTANCES[engine.kindAt(x, y)].name}, ${number.format(Math.round(engine.celsiusAt(x, y)))} °C${push ? `, pressure ${number.format(push)}` : ''}`;
  tell.at = { x, y };
}

function showRing(at) {
  const cell = canvas.clientWidth / WIDTH;
  const across = (shown ? 5 : looking ? 1 : reach() * 2 + 1) * cell;
  const ring = $('ring');
  ring.hidden = false;
  ring.style.width = ring.style.height = `${Math.max(10, across)}px`;
  ring.style.transform = `translate(${(at.x + 0.5) * cell}px, ${(at.y + 0.5) * cell}px) translate(-50%, -50%)`;
}

drag(canvas, {
  start(p) {
    touching = true;
    keyed = false;
    const at = place(p);
    press(at);
    if (pen || looking) showRing(at);
  },
  move(p) {
    if (looking) {
      tell(place(p));
      return showRing(tell.at);
    }
    if (!pen) return;
    pen = place(p);
    showRing(pen);
  },
  end() {
    if (pen && unpoured) gone = true;
    else lift();
    touching = false;
    keepSoon();
    if (waiting) wakeEnd();
  },
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse' || touching) return;
  mouse = true;
  const box = canvas.getBoundingClientRect();
  const at = place({ x: e.clientX - box.left, y: e.clientY - box.top });
  showRing(at);
  if (looking) tell(at);
});
canvas.addEventListener('pointerleave', () => !touching && ($('ring').hidden = true));
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
// Or a quick stroke is a flick to Chrome, and it takes the next tap, on any button, for the end of that flick.
canvas.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });

const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
canvas.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' && !(e.code in ARROWS)) return;
  e.preventDefault();
  keyed = true;
  showRing(cursor);
  if (e.code === 'Space' && !e.repeat) press({ ...cursor });
  loop.start();
});
canvas.addEventListener('keyup', (e) => {
  if (e.code !== 'Space' || !keyed) return;
  if (pen && unpoured) gone = true;
  else lift();
  keepSoon();
});
canvas.addEventListener('blur', () => {
  if (!keyed) return;
  keyed = false;
  lift();
  $('ring').hidden = true;
});
function moveCursor() {
  for (const [code, [dx, dy]] of Object.entries(ARROWS)) {
    if (!pressed.held(code)) continue;
    cursor.x = Math.min(WIDTH - 1, Math.max(0, cursor.x + dx * 2));
    cursor.y = Math.min(HEIGHT - 1, Math.max(0, cursor.y + dy * 2));
  }
  showRing(cursor);
  if (looking) tell(cursor);
  if (pen) pen = { ...cursor };
}

// ---- sound ----

const sound = createSound({
  hiss: { hz: 3800, s: 0.28, noise: 1, gain: 0.1 },
  fizz: { hz: 6200, s: 0.14, noise: 1, gain: 0.07 },
  crack: { hz: 2600, to: 500, s: 0.12, noise: 0.75, gain: 0.22 },
  glop: { hz: 210, to: 90, s: 0.16, gain: 0.2 },
  bang: { hz: 150, to: 38, s: 0.7, noise: 0.55, gain: 0.5, hold: 0.1 },
  burn: { hz: 700, s: 0.12, noise: 1, gain: 0.05 },
  splash: { hz: 1100, to: 420, s: 0.14, noise: 0.85, gain: 0.12 },
  zap: { hz: 1900, to: 240, s: 0.07, wave: 'square', gain: 0.05 },
  grow: { hz: [520, 780], s: 0.12, wave: 'triangle', gain: 0.1 },
  grain: { hz: 5200, s: 0.07, noise: 1, gain: 0.045 },
  liquid: { hz: 620, to: 900, s: 0.07, noise: 0.3, gain: 0.05 },
  solid: { hz: 240, s: 0.04, wave: 'square', gain: 0.03 },
  pick: { hz: 620, s: 0.05, wave: 'triangle', gain: 0.12 },
  find: { hz: [784, 1175], s: 0.22, wave: 'triangle', gain: 0.16, hold: 0.4 },
  win: { hz: [523, 659, 784, 1047, 1319], s: 0.8, wave: 'triangle', gain: 0.26, hold: 0.6 },
});
/** The tick each sound may sound at again: a fire makes one a cell and a tick. */
const again = SOUNDS.map(() => 0);
const GAP = [9, 7, 4, 9, 12, 8, 8, 5, 10];
let clock = 0;
function hear() {
  engine.noises().forEach((made, n) => {
    if (!made || clock < again[n]) return;
    again[n] = clock + GAP[n];
    sound.play(SOUNDS[n], { gain: Math.min(1, 0.35 + made / 24), pitch: 0.9 + ((clock * 7) % 11) / 50 });
  });
  if (!pen || rubbing || clock % 5) return;
  const { form } = byId(picked);
  sound.play(form === GRAIN ? 'grain' : form === LIQUID ? 'liquid' : 'solid', { pitch: 0.85 + ((clock * 13) % 17) / 50 });
}
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const buzz = (pattern) => load('buzz', true) && navigator.userActivation?.hasBeenActive && navigator.vibrate?.(pattern);

// ---- the book ----

const marks = new Map(FINDS.map((f) => [f.mark, f]));
function learnMore() {
  for (const n of engine.finds()) {
    if (!touched && !shown) continue;
    const line = marks.get(n);
    if (line && find(line.key)) news.push(line.say);
  }
  if (!news.length || telling) return;
  const say = news.shift();
  if (!say) return;
  $('found').textContent = say;
  $('found').hidden = false;
  $('told').textContent = `New in the book: ${say}`;
  sound.play('find');
  telling = setTimeout(() => {
    $('found').hidden = true;
    telling = setTimeout(() => {
      telling = 0;
      learnMore();
    }, 250);
  }, 2600);
}

// ---- goals and the end ----

function showGoals() {
  if (!now.puzzle) return;
  const list = game.goals();
  // All met, and it has to stay so for a second.
  const holding = !ended && !shown && list.every((goal) => goal.part >= 1);
  if ($('say').classList.toggle('hold', holding)) $('say').textContent = 'That is it. Hold on…';
  else if ($('say').textContent !== now.puzzle.say) $('say').textContent = now.puzzle.say;
  if ($('goals').childElementCount !== list.length || $('goals').dataset.of !== now.puzzle.id) {
    $('goals').dataset.of = now.puzzle.id;
    $('goals').replaceChildren(
      ...list.map(() => {
        const item = document.createElement('li');
        item.append(document.createElement('span'), document.createElement('span'));
        return item;
      }),
    );
  }
  list.forEach((goal, i) => {
    const item = $('goals').children[i];
    const ids = [goal.of ?? []].flat();
    const what = ids.length ? ids.slice(0, list.length > 1 ? 1 : 2).map((id) => byId(id).name).join(' or ') : 'Heat';
    const heat = goal.hotter !== undefined || goal.colder !== undefined;
    const want = goal.least ?? goal.most ?? goal.hotter ?? goal.colder;
    const have = number.format(Math.round(goal.now));
    // What there should be more of, 200 / 400; and what there should be less of, 200 left, or 200 and the most there may be.
    const amount = goal.most === 0 ? `${have} left` : goal.most !== undefined ? `${have}, want ${number.format(want)} or less` : `${have} / ${number.format(want)}${heat ? ' °C' : ''}`;
    if (item.lastChild.textContent !== amount) item.lastChild.textContent = amount;
    if (item.firstChild.textContent !== what) item.firstChild.textContent = what;
    item.classList.toggle('met', goal.part >= 1);
    item.style.setProperty('--part', goal.part);
  });
}

let waiting = false;
let ending = 0;
/** How long the world is left to be looked at before the card covers its foot, in milliseconds. */
const LINGER = 1300;
/** Solved: the pouring stops, the world goes on behind, and the result waits for a finger that means it. */
function solve() {
  ended = locked = true;
  pen = null;
  $('ring').hidden = true;
  const spent = game.spent();
  const { id, par } = now.puzzle;
  const news2 = addSolve(id, spent, game.used(), game.log);
  const { least, ways } = solves(id);
  const lines = [
    [true, `${number.format(spent)} cells poured${news2.better && !news2.first ? ', your least yet' : ''}`],
    ...(par ? [[least <= par, `${number.format(par)} cells or fewer`]] : []),
    [ways.length > 1, news2.newWay && !news2.first ? 'Another way: found' : 'Another way, with something else'],
  ];
  $('end-marks').replaceChildren(
    ...lines.map(([got, text]) => {
      const line = document.createElement('li');
      line.className = got ? 'mark got' : 'mark';
      line.textContent = text;
      return line;
    }),
  );
  $('end-next').textContent = nextPuzzle() ? 'Next puzzle' : 'All puzzles';
  $('end').inert = true;
  for (const part of ['tools', 'tray']) $(part).inert = true;
  $('told').textContent = `Solved. ${lines[0][1]}.`;
  sound.play('win');
  buzz([30, 40, 60]);
  ending = setTimeout(() => {
    $('end').hidden = false;
    // With large text on a small screen its foot, where the buttons are, may be past the edge.
    $('end').scrollIntoView({ block: 'end' });
    waiting = true;
    // A finger still down belongs to the game, and so do taps that were on their way.
    if (!touching && !pressed.held('Space')) wakeEnd();
  }, LINGER);
}
/** Has the card take taps once no finger has come down anywhere for a moment. */
function wakeEnd() {
  waiting = false;
  clearTimeout(ending);
  ending = setTimeout(() => {
    if (touching) return void (waiting = true);
    if ($('end').hidden) return;
    $('end').inert = false;
    $('end-next').focus({ preventScroll: true });
  }, 900);
}
addEventListener('pointerdown', () => !$('end').hidden && $('end').inert && !waiting && wakeEnd(), true);
canvas.addEventListener('keyup', () => waiting && wakeEnd());
const nextPuzzle = () => PUZZLES[PUZZLES.findIndex((p) => p.id === now.puzzle?.id) + 1 || PUZZLES.length];
$('end-next').addEventListener('click', () => {
  const next = nextPuzzle();
  if (next) open({ puzzle: next });
  else hub.open('puzzles');
});
$('end-stay').addEventListener('click', () => {
  $('end').hidden = true;
  locked = false;
  for (const part of ['tools', 'tray']) $(part).inert = false;
});

/** Shows a recorded game from its start. `end` is the tick by which it has done all it does. */
function watch(puzzle, penAt, end) {
  const half = now.puzzle === puzzle && touched && !ended && !shown ? game.whole() : aside;
  open({ puzzle }, true);
  aside = half;
  shown = { penAt, end };
  $('watching').hidden = false;
  $('empty').hidden = true;
  $('watching').firstChild.data = 'Watching an answer ';
  $('watch-stop').textContent = 'Stop';
  $('tray').inert = true;
  showTools();
}
$('watch-stop').addEventListener('click', () => {
  const half = aside;
  open({ puzzle: now.puzzle });
  if (half) goOn(half);
});
/** Goes on with a puzzle half done, which is kept again at once: it may be left before it is touched. */
function goOn(half) {
  game.restore(half);
  touched = true;
  showGoals();
  showLeft();
  void put();
  loop.start();
}
$('stuck-again').addEventListener('click', () => open(now));

// ---- the loop ----

let ticks = 0;
/** Milliseconds this frame's ticks have taken. Past BUDGET the world goes slower instead of the picture stuttering. */
let taken = 0;
const BUDGET = 12;
function step() {
  if (taken > BUDGET) return;
  const from = performance.now();
  advance();
  taken += performance.now() - from;
}
function advance() {
  if (keyed) moveCursor();
  if (paused) {
    // A free world can be built while it stands still.
    const at = penNow();
    if (at && !now.puzzle) engine.pour(NUMBER[at.with], at.x, at.y, at.x, at.y, at.r);
    else if (!keyed && !screen.hazy) loop.stop();
    if (at) showNo(false);
    poured();
    return;
  }
  let awake = 0;
  for (let n = fast && taken < BUDGET / 2 ? 3 : 1; n > 0; n--) {
    const at = shown ? shown.penAt(game.ticks) : penNow();
    if (shown && at) {
      showRing(at);
      if (picked !== at.with) {
        picked = at.with;
        showPicked();
      }
    } else if (shown) $('ring').hidden = true;
    awake = game.tick(at);
    ticks++;
    if (pen) showNo(!game.filled && ++idle > 12);
    if (game.filled) idle = 0;
    if (game.solved && !ended) {
      if (shown) {
        ended = true;
        $('watching').firstChild.data = 'Solved ';
        $('watch-stop').textContent = 'Now try it yourself';
        shown.penAt = () => null;
      } else solve();
      break;
    }
  }
  clock++;
  poured();
  hear();
  if (looking && tell.at && clock % 10 === 0) tell(tell.at);
  if (clock % 6 === 0) {
    showGoals();
    showLeft();
  }
  if (clock % 15 === 0) learnMore();
  // Nothing in the world can change by itself: no more frames until it is touched, and the phone rests.
  if (!awake && !pen && !keyed && !screen.hazy && !(shown && game.ticks < shown.end)) {
    showGoals();
    showLeft();
    learnMore();
    loop.stop();
    // A puzzle that has come to rest unsolved says so: waiting would change nothing.
    clearTimeout(resting);
    if (now.puzzle && !shown && !ended && game.spent()) resting = setTimeout(() => ($('stuck').hidden = false), 5000);
    keepSoon();
  }
}
/** The pen has had its tick. */
function poured() {
  unpoured = false;
  if (!gone) return;
  gone = false;
  lift();
  $('ring').hidden = !mouse;
}
let resting = 0;
/** How many ticks the finger has poured nothing, and the ring that says so: it is over stone, in the stripes, or there is none left. */
let idle = 0;
const showNo = (no) => $('ring').classList.toggle('no', no);
const drawAll = () => {
  taken = 0;
  screen.draw(ticks, looking);
};
const loop = createLoop(step, drawAll, {
  hz: HZ,
  maxGap: 0.05,
  onHide() {
    lift();
    touching = false;
  },
});
/** Read by the tests: whether the loop runs, the world, and what is drawn. */
window.quicklime = { loop, engine, screen, get game() { return game; } };

/** What a puzzle half done belongs to: the same id may be another puzzle after an update, or after its agent wrote it again. */
const same = ({ id, build, give, goals, closed, open: only }) => JSON.stringify([id, build, give, goals, closed, only]);
/** How often the puzzle half done has been let go of: one that is still being packed then is not kept after all. */
let wiped = 0;
/** What is being written, one after another in the order it was asked for: packing takes a moment, and not always the same. */
let saving = Promise.resolve();
let asked = 0;
/** Its number when a page was last kept at once: what was asked for before that is out of date. */
let flushed = 0;
/**
 * The copy this device keeps of the world in play. Another window may play in the same world, and a world may be opened as it
 * was saved while changes to it are kept from before. So a copy has a stamp, new each time it is written, and a window writes
 * over or drops only one whose stamp it knows: the one it opened, or wrote last. What it finds there else it leaves, and keeps
 * its own beside it.
 * @type {{ id?: string, slot?: string, stamp?: string, from: number, done?: number }} `from`: what was asked for before is not to
 * be kept. `done`: what the player had done when it was written.
 */
let hold = { from: 0 };
const holds = (h, left) => !!h.stamp && left?.stamp === h.stamp;
/** False when there is no room. */
function keepHeld(h, { name, version }, cells, done = doings) {
  const left = leftWorld(h.slot);
  if (left && !holds(h, left) && h.stamp && done === h.done) return true; // another window went on with it, and this one did nothing
  if (left && !holds(h, left)) h.slot = `${h.id}~${crypto.randomUUID().slice(0, 8)}`;
  const stamp = crypto.randomUUID();
  if (!keepWorld(h.slot, { name, version, cells, stamp })) return false;
  Object.assign(h, { stamp, done });
  return true;
}
/**
 * The round arrow's: what is there now goes beside its world, in one place for each world. Gives that place, or null when
 * there is no room, and then what is kept of it stays where it is.
 */
function setAside() {
  const { id, name, version } = now.world;
  // The last one set aside gives way, unless it was opened since: then it is a world of its own.
  const slot = leftWorlds().find((other) => other.startsWith(`${id}~`) && leftWorld(other).before) ?? `${id}~${crypto.randomUUID().slice(0, 8)}`;
  const stamp = crypto.randomUUID();
  const packed = pack(engine);
  if (!keepWorld(slot, { name, version, cells: packNow(engine), stamp, before: true })) return null;
  saving = saving.then(async () => {
    const cells = await packed;
    if (leftWorld(slot)?.stamp === stamp) keepWorld(slot, { name, version, cells, stamp, before: true });
  });
  return { slot, stamp };
}
/** Undone: it is on the screen again, and is kept as the world itself before its place beside it is given up. */
function takeBack({ slot, stamp }) {
  putNow();
  if (leftWorld(slot)?.stamp === stamp && holds(hold, leftWorld(hold.slot))) dropWorld(slot);
}
/** Drops the copy of a world that is as it was saved again, or started again. */
function letGo(h) {
  h.from = ++asked;
  if (holds(h, leftWorld(h.slot))) dropWorld(h.slot);
  h.stamp = undefined;
}
const lastOf = (world, was, cells, { slot, stamp }) => ({ world, changed: was, cells, slot, stamp });
/** Keeps what is being played on this device, as it is at this moment, for the next opening. */
function put() {
  const { puzzle, world } = now;
  const at = ++asked;
  if (puzzle) {
    if (shown || !touched) return saving;
    const [era, packed] = [wiped, ended ? null : packGame(game.whole())];
    saving = saving.then(async () => {
      const kept = await packed;
      if (era === wiped && at > flushed) keep('game', kept && { ...kept, of: same(puzzle) });
    });
  } else {
    const [was, h, done, packed] = [changed, hold, doings, pack(engine)];
    saving = saving.then(async () => {
      const cells = await packed;
      if (at < h.from) return;
      // Every world is there again as it was left, a saved one too: the round arrow brings it back as it was saved.
      const left = !was || keepHeld(h, world, cells, done);
      const last = at < flushed || keep('last', lastOf(world, was, cells, h));
      if (now.world === world) tellRoom(last && left);
    });
  }
  return saving;
}
/** The same at once, for a page that is going away: nothing that takes a moment is done by then. */
function putNow() {
  const { puzzle, world } = now;
  if (puzzle) {
    const half = shown ? aside : touched && !ended ? game.whole() : null;
    if (half && keep('game', { ...packGameNow(half), of: same(puzzle) })) flushed = ++asked;
  } else if (world) {
    const cells = packNow(engine);
    if (changed && keepHeld(hold, world, cells)) hold.from = ++asked;
    if (keep('last', lastOf(world, changed, cells, hold))) flushed = ++asked;
  }
}
/** Says that a changed world cannot be kept here, for as long as that is so. */
function tellRoom(room) {
  if (unkept === !room) return;
  unkept = !room;
  $('say').textContent = unkept ? 'No room on this device to keep this. Tap Save' : (now.world.say ?? '');
  if (unkept) $('told').textContent = $('say').textContent;
}
let keeping = 0;
/** Keeps it in a moment, with whatever is poured until then: stroke after stroke does not put it off, nor does a long one. */
function keepSoon() {
  if (!touched || keeping) return;
  keeping = setTimeout(
    () => {
      keeping = 0;
      void put();
      if (pen) keepSoon();
    },
    pen ? 2000 : 800,
  );
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    putNow();
    void put();
  } else if ($('hub').hidden && !$('card').open) loop.start();
});
addEventListener('pagehide', putNow);

// ---- the layout ----

function layout() {
  // On a tall screen the tray gets the height the world has no use for: more substances, less scrolling.
  const row = Math.max(46, 2.6 * parseFloat(getComputedStyle(document.documentElement).fontSize)) + 5;
  const spare = $('play').clientHeight - $('play').querySelector('header').offsetHeight - (Math.min(innerWidth, 600) * HEIGHT) / WIDTH - 90;
  const rows = Math.min(5, Math.max(2, Math.floor(spare / row)));
  $('families').hidden = !!now.puzzle || rows < 3;
  $('tray').style.setProperty('--rows', String(rows < 3 ? 2 : rows - 1));
  screen.fit();
  const marksAt = $('marks');
  const scale = Math.min(devicePixelRatio, 2);
  const [w, h] = [canvas.clientWidth, canvas.clientHeight];
  Object.assign(marksAt, { width: Math.round(w * scale), height: Math.round(h * scale) });
  const ctx = marksAt.getContext('2d');
  if (now.puzzle) {
    const cell = (w * scale) / WIDTH;
    // Where nothing can be poured: stripes.
    ctx.save();
    ctx.beginPath();
    for (let y = 0; y < HEIGHT; y += 2) for (let x = 0; x < WIDTH; x += 2) if (engine.isShut(x, y)) ctx.rect(x * cell, y * cell, cell * 2 + 0.5, cell * 2 + 0.5);
    ctx.clip();
    ctx.strokeStyle = 'rgb(255 255 255 / 0.13)';
    ctx.lineWidth = cell * 2.4;
    ctx.beginPath();
    for (let x = -HEIGHT; x < WIDTH; x += 12) {
      ctx.moveTo(x * cell, 0);
      ctx.lineTo((x + HEIGHT) * cell, HEIGHT * cell);
    }
    ctx.stroke();
    ctx.restore();
    // Where a goal is looked for: a dashed frame.
    ctx.strokeStyle = '#c6ff00';
    ctx.lineWidth = 2 * scale;
    ctx.setLineDash([7 * scale, 5 * scale]);
    for (const { in: box } of now.puzzle.goals) if (box) ctx.strokeRect(box[0] * cell + scale, box[1] * cell + scale, box[2] * cell - 2 * scale, box[3] * cell - 2 * scale);
  }
  // A canvas that was made anew is empty until it is drawn.
  if (game && !loop.running) screen.draw(ticks, looking);
}

// ---- the menu ----

/** The ids of the worlds of which a save was refused, in the order it was heard. */
const refusals = [];
const hub = createHub({
  sound,
  grainOf,
  /** Opens a puzzle, a starter, or a world of the records. `yours`: as it was left here, though it has been saved again since. */
  async play({ puzzle, world, yours }) {
    if (puzzle) return open({ puzzle });
    // What is left there may still be on its way to being kept.
    await saving;
    const first = world.cells && (await read(world.cells));
    const left = await asLeft(world.id);
    const mine = left && (yours || left.version === world.version);
    open({ world: mine ? { ...world, version: left.version, latest: world.version } : world, first, bytes: mine ? left.bytes : first, changed: !!mine, stamp: mine ? left.stamp : undefined });
  },
  watch: (puzzle, answer) => watch(puzzle, strokes(answer), ends(answer)),
  watchLog: (puzzle, log) => watch(puzzle, replay(log), log.at(-1)?.[0] ?? 0),
  async cells() {
    return pack(engine);
  },
  /** What `saved` needs to know of the moment a world was taken for saving. */
  moment: () => ({ now, doings, hold, refusals: refusals.length }),
  /**
   * A world was saved as that record. On a slow line its player may be somewhere else by then, or have poured on: only the
   * world that was saved becomes the record's, and only what was not touched since is as it was saved.
   */
  async saved(record, then) {
    const first = await read(record.data.cells);
    await saving;
    const { world } = then.now;
    const own = world.record || world.gone;
    // Queued, and refused before this was reached: its number is not the record's.
    const version = record.pending && refusals.includes(record.id, then.refusals) ? 0 : record.version;
    if (now !== then.now && !(now.world?.id === record.id && now.world.version !== version)) {
      const left = leftWorld(then.hold.slot);
      if (!own || !holds(then.hold, left)) return;
      if (left.cells === record.data.cells) dropWorld(then.hold.slot);
      else if (world.id === record.id) keepWorld(then.hold.slot, { ...left, version });
      return;
    }
    if (own) letGo(hold);
    hold = { id: record.id, slot: record.id, from: 0, done: then.doings };
    changed = now !== then.now || doings !== then.doings;
    now = { world: { ...record.data, id: record.id, version, record: record.id }, first };
    // Whatever Undo goes back to is not what the record holds now.
    for (const before of past) before.changed = true;
    unkept = false;
    $('name').textContent = record.data.name;
    $('say').textContent = record.data.say ?? '';
    await put();
  },
  /** A save that a reload cut off had arrived: what is here was changed in the version it made. */
  async arrived(record, version) {
    const first = await read(record.data.cells);
    await saving;
    const left = leftWorld(record.id);
    if (left?.version === version) keepWorld(record.id, { ...left, version: record.version });
    if (now.world?.record !== record.id || now.world.version !== version) return;
    Object.assign(now, { first, world: { ...record.data, id: record.id, version: record.version, record: record.id } });
    for (const before of past) before.changed = true;
    $('name').textContent = record.data.name;
    await put();
  },
  /** A world was deleted. Whoever plays in it still has it, and can save it as a new one; what was changed in it stays too. */
  deleted(id) {
    if (now.world?.id !== id) return;
    now.world = { ...now.world, record: undefined, gone: { changed, doings } };
    changed = true;
    void put();
  },
  /** The same world is back, in another version of its record: what was changed here was changed in this one. */
  async restored(record, version) {
    await saving;
    const left = leftWorld(record.id);
    if (left?.version === version) keepWorld(record.id, { ...left, version: record.version });
    const { world } = now;
    if (world?.id !== record.id || !world.gone) return;
    changed = world.gone.changed || world.gone.doings !== doings;
    now.world = { ...world, version: record.version, record: record.id, gone: undefined };
    if (!changed) letGo(hold);
    await put();
  },
  /**
   * A save made offline was refused, or its world is gone: the versions counted from it here are not the record's. Without
   * this the next save could carry the number of another device's, and replace it unseen.
   */
  refused({ id, version, gone }) {
    refusals.push(id);
    const left = leftWorld(id);
    if (left && left.version > version) keepWorld(id, { ...left, version: 0 });
    if (now.world?.id !== id) return;
    if (gone) return void this.deleted(id);
    now.world = { ...now.world, version: 0 };
    void put();
  },
  get unkept() { return unkept; },
  opened() {
    lift();
    loop.stop();
    void put();
  },
  closed: () => loop.start(),
});
$('hub-open').addEventListener('click', () => hub.open(now.puzzle ? 'puzzles' : 'worlds'));
$('help').addEventListener('click', () => hub.about(now.puzzle));
$('save').addEventListener('click', () => hub.save());

// ---- start ----

new ResizeObserver(layout).observe(canvas);
/** A world as it was left on this device, or undefined for one that has not been changed. */
async function asLeft(id) {
  const left = leftWorld(id);
  try {
    return left && { version: left.version, stamp: left.stamp, bytes: await read(left.cells) };
  } catch {
    // Kept by another version: it opens as it was saved.
    return undefined;
  }
}

const last = load('last', null);
const left = load('open', null);
const half = load('game', null);
const own = left?.own && !puzzleWrong(left.own).length ? left.own : undefined;
const puzzle = PUZZLES.find((p) => p.id === left?.puzzle) ?? own;
const starter = await asLeft(STARTERS[0].id);
let first = { world: STARTERS[0], bytes: starter?.bytes, changed: !!starter, stamp: starter?.stamp };
if (puzzle) first = { puzzle };
else if (last?.world)
  try {
    const { changed: was, cells, slot, stamp } = last;
    const world = STARTERS.find((s) => s.id === last.world.id) ?? last.world;
    first = { world, bytes: await read(cells), first: world.cells && (await read(world.cells)), changed: was, slot, stamp };
  } catch {
    // Kept by another version: the first world instead.
  }
const goesOn = puzzle && half?.of === same(puzzle);
// What is kept of it stays until it is read: this page may be left again before that.
open(first, goesOn);
if (goesOn)
  try {
    goOn(await readGame(half, engine.size));
  } catch {
    // Kept by another version: the puzzle from its start.
    open({ puzzle });
  }
$('empty').hidden = load('poured', false);
hub.listen();
