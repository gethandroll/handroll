import { handroll } from '/_handroll/client.js';
import { createSound } from '/_handroll/lib/sound@1.0.0/index.js';
import { BARE, LEVELS, OPEN, STITCHED, clueOf, lineName, lineSquares, nextStep } from './logic.js';
import { THREADS, cut, look, verdict } from './check.js';
import { PICTURES } from './pictures.js';
import { begun, patch, sew } from './stitch.js';
import { makeBoard } from './board.js';
import { all, hooks, kept, read, refresh, save, send, spell, workOf } from './keep.js';

const $ = (id) => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const night = matchMedia('(prefers-color-scheme: dark)');
const YOURS = LEVELS.length;
const LINES = [
  'Small pictures and big hints. Start here.',
  'A little to and fro between rows and columns.',
  'You will need both ends of a line.',
  'Fewer ways in. Look for the one that is there.',
  'Long ones, and lines you must try every way.',
  'Your own cat, your own street.',
];
const LOUD = ['#12f5b4', '#ffd21f', '#b8f000', '#ff8fc7', '#ff9640', '#c7a0ff'];

const sound = createSound({
  stitch: { hz: 330, to: 420, s: 0.06, wave: 'triangle', gain: 0.22 },
  bare: { hz: 1500, s: 0.025, noise: 0.8, gain: 0.08 },
  line: { hz: [659, 988], s: 0.18, wave: 'triangle', gain: 0.14 },
  slip: { hz: 190, to: 120, s: 0.16, wave: 'triangle', gain: 0.24 },
  undo: { hz: 420, to: 300, s: 0.07, wave: 'triangle', gain: 0.14 },
  done: { hz: [392, 523, 659, 784, 1047, 1319], s: 1.5, wave: 'triangle', gain: 0.2, hold: 0.5 },
});
const buzz = (ms) => kept.set.buzz && navigator.vibrate?.(ms);
const count = (n, one, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

// ---------- The pictures ----------

const SHIPPED = PICTURES.map((p, i) => ({ ...cut({ ...p, ground: THREADS[p.cloth] }), key: p.id, number: i + 1 }));
let drawn = []; // the owner's, that passed
let refused = []; // the owner's, that did not: { name, why }
const everyPicture = () => [...SHIPPED, ...drawn];
const onShelf = (level) => (level === YOURS ? drawn : SHIPPED.filter((p) => p.level === level));
const isDone = (p) => Boolean(workOf(p.key)?.done);
const underWay = (p) => /[xo]/.test(workOf(p.key)?.cells ?? '');

/** A drawn picture's key changes with its stitched squares, so that one with other numbers is a new cloth, and one in other threads is not. */
function keyOf(id, rows) {
  let hash = 0;
  for (const letter of rows.join('/').replace(/[a-z]/g, '.').replace(/[A-Z]/g, 'x')) hash = (Math.imul(hash, 31) + letter.charCodeAt(0)) | 0;
  return `${id}:${(hash >>> 0).toString(36)}`;
}

const looked = new Map();
/** Reads the pictures drawn for the owner, looks at each, and writes on its record what was found. */
async function readDrawn() {
  const records = (await all('picture')).sort((a, b) => a.created - b.created);
  const good = [];
  const bad = [];
  for (const { id, data, version } of records) {
    const seen = JSON.stringify([data.name, data.rows, data.cloth, data.threads, data.by]);
    let found = looked.get(id);
    if (found?.seen !== seen) {
      found = { seen, ...look({ ...data, id }) };
      looked.set(id, found);
    }
    if (found.picture) good.push({ ...found.picture, key: keyOf(id, data.rows), number: good.length + 1, yours: true });
    else bad.push({ name: data.name, why: found.why });
    const check = verdict(found);
    // Written only when it says something new. A record changed meanwhile is looked at again on the next read.
    if (data.check !== check) void handroll.records.update(id, { ...data, check }, version).catch(() => {});
  }
  drawn = good;
  refused = bad;
}

// ---------- The quilt ----------

const sizeOf = (p) => `${p.w}×${p.h}`;

const colourOf = (name) => getComputedStyle(document.body).getPropertyValue(name).trim();

function drawPatch(p) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'patch';
  const work = workOf(p.key);
  const called = p.yours ? `Your picture ${p.number}` : `Picture ${p.number}`;
  const canvas = document.createElement('canvas');
  const side = 240;
  if (isDone(p)) {
    el.classList.add('sewn');
    el.setAttribute('aria-label', `${p.name}, finished`);
    Object.assign(canvas, { width: side, height: side });
    patch(canvas.getContext('2d'), p, side, 12);
    el.append(canvas);
  } else {
    const [number, size] = [document.createElement('b'), document.createElement('span')];
    number.textContent = p.number;
    size.textContent = sizeOf(p);
    if (underWay(p)) {
      el.classList.add('begun');
      Object.assign(canvas, { width: side, height: side });
      begun(canvas.getContext('2d'), p.w, p.h, read(work.cells).map((s) => s === STITCHED), colourOf('--thread'), side, 30);
      el.append(canvas);
      // With mistakes left in, there can be more stitches than the picture has.
      const part = Math.min(99, Math.floor(([...work.cells].filter((c) => c === 'x').length / p.stitches) * 100));
      size.textContent = `${part}%`;
      el.setAttribute('aria-label', `${called}, ${sizeOf(p)}, ${part}% stitched`);
    } else el.setAttribute('aria-label', `${called} ${sizeOf(p)}`);
    el.append(number, ' ', size);
  }
  el.addEventListener('click', () => go(p.key));
  return el;
}

/** What fills the last row of the quilt: plain patches, each with a small heart in ink. */
function plain() {
  const el = document.createElement('div');
  el.className = 'patch plain';
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width: 240, height: 240 });
  begun(canvas.getContext('2d'), 5, 5, [...'.x.x.xxxxxxxxxx.xxx...x..'].map((c) => c === 'x'), colourOf('--ink'), 240, 78);
  el.append(canvas);
  return el;
}

function drawQuilt() {
  const { level } = kept;
  document.body.dataset.level = level;
  const list = onShelf(level);
  $('shelf').textContent = level === YOURS ? 'Yours' : LEVELS[level].name;
  const sewn = list.filter(isDone).length;
  $('shelf-count').textContent = list.length ? (sewn === list.length ? 'All sewn' : `${sewn} of ${list.length} sewn`) : '';
  $('shelf-line').textContent = LINES[level];
  const across = matchMedia('(min-width: 700px)').matches ? 5 : 3;
  $('patches').replaceChildren(...list.map(drawPatch), ...Array.from({ length: (across - (list.length % across)) % across }, plain));
  $('empty').hidden = level > 0 || Object.values(kept.works).some((w) => w.at);
  $('yours').hidden = level !== YOURS || list.length + refused.length > 0;
  $('refused').hidden = level !== YOURS || !refused.length;
  $('refused').replaceChildren(
    ...refused.map(({ name, why }) => {
      const el = document.createElement('article');
      const [title, words, button] = ['h3', 'p', 'button'].map((tag) => document.createElement(tag));
      title.textContent = `${name || 'A picture'} cannot be stitched yet`;
      words.textContent = why;
      button.type = 'button';
      button.textContent = 'Copy the message';
      button.addEventListener('click', () => copy(`The picture “${name}” in my Cross Stitch app in Handroll cannot be stitched yet. ${why} Please put its rows right.`, button));
      el.append(title, words, button);
      return el;
    }),
  );
  $('shelves').replaceChildren(
    ...[...LEVELS.map((l) => l.name), 'Yours'].map((name, i) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.style.setProperty('--own', LOUD[i]);
      const shelf = onShelf(i);
      const small = document.createElement('small');
      small.textContent = shelf.length ? `${shelf.filter(isDone).length}/${shelf.length}` : '+';
      el.append(name, small);
      el.setAttribute('aria-current', String(i === level));
      el.addEventListener('click', () => {
        kept.level = i;
        save();
        drawQuilt();
        $('scroll').scrollTop = 0;
        $('shelves').children[i].focus({ preventScroll: true });
      });
      return el;
    }),
  );
  const next = nextOf(null);
  $('next').hidden = !next;
  if (next) $('next').textContent = underWay(next) ? `Carry on with ${next.yours ? 'yours' : 'no.'} ${next.number}` : `Stitch ${next.yours ? 'yours' : 'no.'} ${next.number}`;
}

/** What to stitch after `from`: the next unfinished one on its shelf, then on the shelves after it, then any at all. */
function nextOf(from) {
  const open = (list) => list.find((p) => !isDone(p) && p !== from);
  if (from) {
    const list = from.yours ? drawn : SHIPPED;
    return open(list.slice(list.indexOf(from) + 1)) ?? open(everyPicture());
  }
  const shelf = onShelf(kept.level);
  return shelf.find((p) => !isDone(p) && underWay(p)) ?? open(shelf) ?? open(everyPicture());
}

async function copy(text, button) {
  const was = button.textContent;
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = 'Copied';
  } catch {
    button.textContent = 'Not copied: select the words instead';
  }
  setTimeout(() => (button.textContent = was), 2500);
}

// ---------- The cloth being stitched ----------

let now = null; // the picture on the frame
let cells = []; // what is marked by hand
let past = []; // the marks before each step, for undo
let hinted = null;
let over = false;
let coached = false; // the first picture of all explains itself, a step at a time
let touched = 0;

const work = () => kept.works[now.key];

/** The marks, with the rest of each finished line left bare. */
function shown() {
  if (!kept.set.bares) return cells;
  const out = cells.slice();
  for (const [line, clue] of now.clues.entries()) {
    const at = lineSquares(now.w, now.h, line);
    if (String(clueOf(at.map((i) => cells[i]))) === String(clue)) for (const i of at) if (out[i] === OPEN) out[i] = BARE;
  }
  return out;
}
const finishedLines = () => now.clues.filter((clue, line) => clue.length && String(clueOf(lineSquares(now.w, now.h, line).map((i) => cells[i]))) === String(clue)).length;
const slips = () => cells.flatMap((s, i) => (s !== OPEN && s !== now.squares[i] ? [i] : []));

const board = makeBoard($('cloth'), {
  run,
  square(n, to) {
    touched = Date.now();
    sound.play(to === STITCHED ? 'stitch' : 'bare', to === STITCHED ? { pitch: 1 + Math.min(n - 1, 14) / 14 } : {});
    buzz(6);
  },
  view({ loose, small, tight }) {
    if (over) return;
    $('hand').hidden = !loose;
    if (!loose) choose(tool === 'hand' ? 'stitch' : tool);
    $('zoom').hidden = !small && !tight;
    $('zoom').textContent = small ? 'Smaller' : 'Bigger';
  },
  at({ x, y }) {
    const what = ['Open', 'Stitched', 'Bare'][shown()[y * now.w + x]];
    const clue = (line) => now.clues[line].join(' ') || '0';
    say(`${what}, row ${y + 1}, column ${x + 1}. Row ${clue(y)}. Column ${clue(now.h + x)}.`);
  },
});

let tool = 'stitch';
function choose(id) {
  tool = id;
  for (const name of ['stitch', 'bare', 'hand']) $(name).setAttribute('aria-pressed', String(name === id));
  board.hand(id === 'hand');
  if (id !== 'hand') board.tool(id === 'stitch' ? STITCHED : BARE);
}

/** A run was drawn, or a mark tapped: `list` of squares, in the order the finger went. */
function run(list, to) {
  if (over) return;
  touched = Date.now();
  const at = list.map(({ x, y }) => y * now.w + x);
  const before = cells.slice();
  const seen = shown();
  const lines = finishedLines();
  let slip = -1;
  if (to === OPEN) {
    // With mistakes put right, a mark is known to be true, and a stray tap does not take it out.
    if (!kept.set.catch || cells[at[0]] !== now.squares[at[0]]) cells[at[0]] = OPEN;
  } else {
    // Where mistakes are not put right, a finished line may be a wrong one, so a run can begin on the bare squares filled in.
    const through = !kept.set.catch && seen[at[0]] !== OPEN && cells[at[0]] === OPEN;
    for (const i of at) {
      if (cells[i] !== OPEN || (seen[i] !== OPEN && !through)) continue;
      cells[i] = kept.set.catch ? now.squares[i] : to;
      if (cells[i] !== to) {
        slip = i;
        break;
      }
    }
  }
  if (String(before) === String(cells)) return void board.show(shown());
  past.push(before);
  clearHint();
  if (!coached) note('');
  if (slip >= 0) {
    if (!coached) work().slips++;
    sound.play('slip');
    buzz(30);
  } else if (finishedLines() > lines) sound.play('line');
  changed();
  if (slip < 0 || over) return;
  board.slip(slip, calm.matches);
  const where = `Row ${Math.floor(slip / now.w) + 1}, column ${(slip % now.w) + 1}`;
  const said = to === STITCHED ? `${where} has no stitch, so it is marked bare for you.` : `${where} does have a stitch, so it is sewn for you.`;
  if (coached) say(said);
  else note(said, null, null, true);
}

function changed() {
  Object.assign(work(), { cells: spell(cells), at: Date.now() });
  if (!save() && !warned) note('This browser keeps nothing for the app, so your stitches go when you close it.');
  board.show(shown());
  $('undo').disabled = !past.length;
  if (cells.every((s, i) => (s === STITCHED) === (now.squares[i] === STITCHED))) return finish();
  if (coached) coach();
}
let warned = false;

function undo() {
  if (over || !past.length) return;
  cells = past.pop();
  clearHint();
  note('');
  sound.play('undo');
  changed();
  say('Undone.');
}

// ---------- Hints, and the words under the cloth ----------

let noteTimer = 0;
function note(text, action, act, stays) {
  clearTimeout(noteTimer);
  $('note-text').textContent = text;
  $('note-do').hidden = !action;
  $('note-do').textContent = action ?? '';
  $('note-do').onclick = act ?? null;
  say(text);
  if (text && !stays) noteTimer = setTimeout(() => (coached ? coach() : note('')), 6000);
}
function clearHint() {
  if (!hinted) return;
  hinted = null;
  board.mark(null);
  note('');
}
const say = (text) => ($('say').textContent = text);

function put(set) {
  past.push(cells.slice());
  for (const [i, to] of set) cells[i] = to;
  clearHint();
  sound.play('stitch');
  changed();
}

function hint() {
  if (over) return;
  const wrong = slips();
  if (wrong.length) {
    hinted = { set: wrong.map((i) => [i, OPEN]) };
    board.mark({ line: -1, set: wrong.map((i) => [i, OPEN]) });
    return note(`${count(wrong.length, 'square')} ${wrong.length === 1 ? 'is' : 'are'} not right. ${wrong.length === 1 ? 'It is' : 'They are'} framed in white.`, 'Take out', () => {
      work().slips += wrong.length;
      put(wrong.map((i) => [i, OPEN]));
    }, true);
  }
  if (coached) return coach();
  const step = nextStep(now.w, now.h, now.clues, shown());
  if (!step) return;
  // Asked for twice, it is still the one hint.
  if (step.line !== hinted?.line || String(step.set) !== String(hinted.set)) work().hints++;
  hinted = step;
  board.mark(step);
  note(step.why, 'Do it', () => put(step.set), true);
  say(`${lineName(now.h, step.line)}. ${step.why}`);
}

/** The first picture: the next step is always lit, for one tool at a time, and the words say which and what to do with it. */
function coach() {
  if (slips().length) return hint(); // the lesson cannot go on from a mistake
  const step = nextStep(now.w, now.h, now.clues, shown());
  if (!step) return;
  const to = step.set.some(([, mark]) => mark === STITCHED) ? STITCHED : BARE;
  const set = step.set.filter(([, mark]) => mark === to);
  hinted = { ...step, set };
  board.mark(hinted);
  const id = to === STITCHED ? 'stitch' : 'bare';
  const press = tool === id ? '' : `Press ${to === STITCHED ? 'Stitch' : 'Bare'}, then `;
  const what = set.length === 1 ? 'tap the lit square.' : 'drag across the lit squares.';
  note(`${past.length ? '' : 'Numbers count stitches in a row. '}${step.why} ${press ? press + what : what[0].toUpperCase() + what.slice(1)}`, null, null, true);
}

// ---------- The end ----------

/**
 * The picture is whole. The cloth and the tools stop listening at once, the colours are sewn in, and only then do the
 * buttons come, deaf until the hands have been still for a moment: a tap meant for the cloth cannot leave.
 */
function finish() {
  if (over) return;
  over = true;
  coached = false;
  clearHint();
  note('');
  $('work').inert = true;
  $('frame').classList.add('over');
  $('zoom').hidden = true;
  const w = work();
  const first = !w.done;
  Object.assign(w, { done: true, at: Date.now(), finished: w.finished ?? new Date().toISOString() });
  save();
  void send(now.key);
  sound.play('done');
  buzz([20, 40, 60]);
  say(`Finished: ${now.name}.`);
  const p = now;
  board.finish(() => setTimeout(() => now === p && over && reveal({ first, fresh: true }), calm.matches ? 900 : 0), calm.matches);
}

/** When a finger last did anything at all, on whatever it was. */
let lastTouch = 0;
for (const type of ['pointerdown', 'pointermove', 'pointerup', 'keydown']) addEventListener(type, () => (lastTouch = performance.now()), true);
const QUIET = 600;

function reveal({ first = false, fresh = false }) {
  const p = now;
  const w = work();
  $('done-name').textContent = now.name;
  const minutes = Math.round(w.seconds / 60);
  const care = [w.slips ? count(w.slips, 'mistake') : 'no mistakes', w.hints ? count(w.hints, 'hint') : 'no hints'].join(', ');
  const list = now.yours ? drawn : onShelf(now.level);
  const whole = first && list.every(isDone);
  $('done-how').textContent = whole
    ? `That was the last of ${now.yours ? 'yours' : LEVELS[now.level].name}. The whole patch of quilt is sewn.`
    : fresh
      ? `${count(now.stitches, 'stitch', 'stitches')} in ${minutes ? count(minutes, 'minute') : 'under a minute'}, ${care}.`
      : `${count(now.stitches, 'stitch', 'stitches')}${now.by ? `, drawn by ${now.by}` : ''}.`;
  const next = nextOf(now);
  $('done-next').textContent = next ? 'Next picture' : 'See the quilt';
  $('done-next').onclick = () => (next ? go(next.key) : go(''));
  $('work').hidden = true;
  $('done').hidden = false;
  $('done').inert = fresh;
  $('frame').classList.add('over');
  if (!fresh) return;
  const shownAt = performance.now();
  const open = () => {
    if (!over || now !== p) return;
    const wait = Math.max(shownAt, lastTouch) + QUIET - performance.now();
    if (wait > 0) return void setTimeout(open, wait);
    $('done').inert = false;
    $('done-name').focus({ preventScroll: true });
  };
  open();
}

/** The time a cloth is started again, later than the start before it whatever the clock says. */
const startedNow = () => Math.max(Date.now(), work().restarted + 1);

function again() {
  Object.assign(work(), { cells: '.'.repeat(now.w * now.h), seconds: 0, slips: 0, hints: 0, restarted: startedNow(), at: Date.now() });
  save();
  lay(now);
}

async function sendPicture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1200;
  patch(canvas.getContext('2d'), now, 1200, 75);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  const file = new File([blob], `${now.name.replace(/[^\p{L}\p{N}]+/gu, '-')}.png`, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file], title: now.name }).catch(() => {});
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  $('send').textContent = 'Saved as a file';
  setTimeout(() => ($('send').textContent = 'Send the picture'), 2500);
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

// ---------- Going from one to the other ----------

const TIPS = {
  2: 'Bare is for squares you know stay empty. It is there to help you, and you can finish without it.',
  3: 'Stuck? Hint shows the next step and the reason for it.',
};

/** Puts a picture on the frame as it was left. */
function lay(p) {
  now = p;
  over = false;
  past = [];
  hinted = null;
  const pressed = document.activeElement !== document.body;
  const n = p.w * p.h;
  const w = (kept.works[p.key] ??= { picture: p.key, cells: '.'.repeat(n), done: false, seconds: 0, slips: 0, hints: 0, restarted: 0, at: 0 });
  cells = w.cells.length === n ? read(w.cells) : Array.from({ length: n }, () => OPEN);
  kept.open = p.key;
  save();
  document.body.dataset.level = p.yours ? YOURS : p.level;
  $('quilt').hidden = true;
  $('frame').hidden = false;
  $('frame').classList.remove('over');
  $('done').hidden = $('done').inert = true;
  $('work').hidden = $('work').inert = false;
  $('done').inert = false;
  $('which').textContent = `${p.yours ? `Yours, no.\u00a0${p.number}` : `${LEVELS[p.level].name}, no.\u00a0${p.number}`}`;
  $('undo').disabled = true;
  note('');
  const whole = cells.every((s, i) => (s === STITCHED) === (p.squares[i] === STITCHED));
  coached = !whole && p === SHIPPED[0] && !SHIPPED.some(isDone);
  over = whole;
  board.set(p, shown());
  choose('stitch');
  if (whole) {
    $('zoom').hidden = true;
    board.finish(null, true);
    reveal({});
    if (pressed) $('done-name').focus({ preventScroll: true });
    return;
  }
  // What was pressed is hidden now, and would leave the keys nowhere.
  if (pressed) $('cloth').focus({ preventScroll: true });
  if (coached) coach();
  else if (TIPS[p.number] && !p.yours && !w.done && !underWay(p)) note(TIPS[p.number], null, null, true);
}

function leave() {
  if (now) {
    const { key } = now;
    if (work()?.at) void send(key);
    else if (!work().base) delete kept.works[key]; // looked at and not touched
  }
  const from = document.activeElement !== document.body && now;
  now = null;
  kept.open = null;
  save();
  $('frame').hidden = true;
  $('quilt').hidden = false;
  drawQuilt();
  if (from) ($('patches').children[onShelf(kept.level).indexOf(from)] ?? $('next')).focus({ preventScroll: true });
  sew($('sign'), ['CROSS STITCH'], night.matches ? [THREADS.P, THREADS.Y, THREADS.A, THREADS.O, THREADS.L] : [THREADS.M, THREADS.B, THREADS.R, THREADS.V, THREADS.N], Math.min(560, innerWidth - 28));
}

const go = (key) => (location.hash = key ? `#${key}` : '#');
function route() {
  const key = decodeURIComponent(location.hash.slice(1));
  const p = key && everyPicture().find((q) => q.key === key);
  if (p === now && p) return;
  if (now && work()?.at) void send(now.key);
  if (!p) return leave();
  if (!p.yours) kept.level = p.level;
  else kept.level = YOURS;
  lay(p);
}
addEventListener('hashchange', route);

// ---------- Buttons, keys and what the platform says ----------

const on = (id, act) => $(id).addEventListener('click', act);
on('next', () => go(nextOf(null).key));
on('back', () => go(''));
for (const id of ['stitch', 'bare'])
  on(id, () => {
    choose(id);
    if (coached) coach();
  });
on('hand', () => choose(tool === 'hand' ? 'stitch' : 'hand'));
on('undo', undo);
on('hint', hint);
on('zoom', () => board.zoom());
on('again', again);
on('send', () => void sendPicture());
on('copy-ask', () => void copy($('ask').textContent, $('copy-ask')));
on('open-menu', () => {
  for (const el of document.querySelectorAll('[data-set]')) el.checked = kept.set[el.dataset.set];
  $('sound').checked = sound.effectsOn;
  $('buzz').hidden = !('vibrate' in navigator);
  $('clear').disabled = over || !cells.some(Boolean);
  $('menu').showModal();
  $('menu').scrollTop = 0;
});
$('menu').addEventListener('click', (e) => (e.target === $('menu') || e.target.closest('.close')) && $('menu').close());
on('sound', () => (sound.effectsOn = $('sound').checked));
for (const el of document.querySelectorAll('[data-set]'))
  el.addEventListener('click', () => {
    kept.set[el.dataset.set] = el.checked;
    // From here on every mark is known to be true, so the ones that are not come out, are counted, and can be put back.
    const wrong = el.dataset.set === 'catch' && el.checked ? slips() : [];
    if (!wrong.length) {
      clearHint();
      return changed();
    }
    past.push(cells.slice());
    for (const i of wrong) cells[i] = OPEN;
    clearHint();
    changed();
    note(`${count(wrong.length, 'wrong square')} came out.`, 'Put back', () => {
      kept.set.catch = false;
      undo();
    }, true);
  });
on('clear', () => {
  $('menu').close();
  const before = cells;
  past.push(cells.slice());
  cells = cells.map(() => OPEN);
  work().restarted = startedNow();
  clearHint();
  changed();
  note('The cloth is empty again.', 'Put it back', () => {
    past.push(cells);
    cells = before;
    changed();
    note('');
  });
});

addEventListener('keydown', (e) => {
  if (!now || document.querySelector('dialog[open]')) return;
  const key = e.key.toLowerCase();
  if (key === 'u' || ((e.ctrlKey || e.metaKey) && key === 'z')) {
    e.preventDefault();
    undo();
  } else if (e.ctrlKey || e.metaKey || e.altKey) return;
  else if (key === 'h') hint();
  else if (key === 'escape') clearHint();
});

// The clock runs while somebody is stitching: not with the app away, nor a minute after the last touch.
setInterval(() => {
  if (now && !over && !document.hidden && Date.now() - touched < 60_000 && !document.querySelector('dialog[open]')) work().seconds++;
}, 1000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden || !now) return;
  save();
  if (work().at) void send(now.key);
});
night.addEventListener('change', () => (now ? board.recolour() : leave()));

/** Reads the records again, and draws the quilt anew when it is the quilt that is seen. */
async function renew() {
  try {
    // The drawn pictures first: a record is read by the size of its picture.
    await readDrawn();
    await refresh(() => now?.key);
  } catch {
    return; // offline before anything was cached: what this device keeps is on the page already
  }
  if (!now) {
    if (location.hash.length > 1) route();
    if (!now) drawQuilt();
  }
}
handroll.on('change', () => void renew());
// A record another device changed first: both works are joined, and sent again.
handroll.on('write-failed', (error) => {
  if (error.status !== 409) hooks.saved(error);
  void renew();
});
const signIn = () => location.assign('/install');
handroll.on('auth-required', () => {
  $('sign-in').hidden = false;
  if (now) note('Sign in again to keep your quilt in Handroll.', 'Sign in', signIn, true);
});
on('sign-in', signIn);

hooks.size = (key) => {
  const p = everyPicture().find((q) => q.key === key);
  return p && p.w * p.h;
};

hooks.told = () => !now && drawQuilt();

/** A refused save is said wherever the person is, until one goes through. No connection is no refusal, and a sign-in says so itself. */
hooks.saved = (error) => {
  if (error && (error.status === 0 || error.status === 401)) return;
  $('unsaved').hidden = !error;
  if (!error) return;
  const text = `Kept on this device, but not in Handroll: ${error.message}`;
  $('unsaved').textContent = text;
  if (now && !over) note(text);
  else say(text);
};

/** Marks from another device have come in for the picture on the frame: they join the ones here, and undo leaves them be. */
hooks.joined = (key, before) => {
  if (now?.key !== key || over) return;
  const next = read(work().cells);
  const came = next.flatMap((to, i) => (to === cells[i] ? [] : [[i, to]]));
  past = past.map((before) => {
    const out = before.slice();
    for (const [i, to] of came) out[i] = to;
    return out;
  });
  const were = cells;
  const { restarted } = work();
  cells = next;
  clearHint();
  board.show(shown());
  // The cloth empties under the finger: that is said, and what was on it is a tap away.
  if (restarted > before.restarted && were.some((mark, i) => mark !== OPEN && next[i] === OPEN))
    note('This cloth was started again elsewhere. What you stitched since is still here.', 'Put all back', () => {
      past.push(cells.slice());
      cells = cells.map((mark, i) => mark || were[i]);
      note('');
      changed();
    }, true);
  if (cells.every((s, i) => (s === STITCHED) === (now.squares[i] === STITCHED))) finish();
  else if (coached) coach();
};

if (location.hash.length < 2 && kept.open && kept.works[kept.open]) history.replaceState(null, '', `#${kept.open}`);
route();
void renew();
