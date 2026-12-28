// The frame: the cloth with its numbers on a canvas, and every way of touching it. It knows no rules but which squares a
// drag runs over; what a run does is up to `hooks.run`, and it is asked only once the finger has lifted.
//
// It listens for pointers itself, as a second finger must take back what the first one began, and the served pointer
// module follows one finger alone.
import { BARE, OPEN, STITCHED, clueOf, lineSquares } from './logic.js';
import { fit, stitch } from './stitch.js';

/** The narrowest square a finger is given, and the width a cloth starts at when all of it would be narrower than SNUG. */
const NARROWEST = 15;
/** On a cloth that is moved about anyway, wide enough for two figures over a square. */
const LEGIBLE = 17;
const SNUG = 18;
const ROOMY = 26;
const WIDEST = 62;
/** How near the side of the window a run pulls the cloth along, how long the finger rests there first, and how fast it goes. */
const EDGE = 11;
const REST = 450;
const PULL = 190;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/**
 * Which numbers of a clue are finished, read from both ends as far as the squares are settled. A line whose stitches make
 * the whole clue is finished all over.
 */
export function finished(clue, line) {
  const all = clue.length > 0 && String(clueOf(line)) === String(clue);
  const out = clue.map(() => all);
  if (all) return out;
  for (const flip of [false, true]) {
    const at = (i) => line[flip ? line.length - 1 - i : i];
    let i = 0;
    for (let k = 0; k < clue.length; k++) {
      while (i < line.length && at(i) === BARE) i++;
      let run = 0;
      while (i < line.length && at(i) === STITCHED) {
        run++;
        i++;
      }
      const n = flip ? clue.length - 1 - k : k;
      if (run !== clue[n] || (i < line.length && at(i) !== BARE)) break;
      out[n] = true;
    }
  }
  return out;
}

/** The squares from one to another in a straight line, along the way that is further. */
export function runBetween(from, to) {
  const across = Math.abs(to.x - from.x) >= Math.abs(to.y - from.y);
  const n = across ? to.x - from.x : to.y - from.y;
  return Array.from({ length: Math.abs(n) + 1 }, (_, i) => (across ? { x: from.x + i * Math.sign(n), y: from.y } : { x: from.x, y: from.y + i * Math.sign(n) }));
}

export function makeBoard(canvas, hooks) {
  let picture = null;
  let squares = []; // as shown: those marked, and those left bare by a finished line
  let view = { cell: 20, x: 0, y: 0 };
  let box = { w: 0, h: 0 };
  let look = {}; // colours, read from the style sheet
  let least = 20;
  let tool = STITCHED;
  let hand = false; // whether a finger on the cloth moves it
  let stroke = null;
  let glide = null; // a pan or a pinch under way
  let cursor = null; // the square the keys are on
  let marked = null; // the hint: { line, set }
  let wrong = null; // the square a mistake was made on, and when
  let still = false; // whether things may move
  let end = null; // the sewing in of the colours: { from, start, done }
  const fingers = new Map();

  // ---------- Where things are ----------

  const fontOf = (cell) => clamp(cell * 0.62, 12.5, 23);
  /** The room the numbers take, for squares `cell` wide. */
  function gutters(cell) {
    const f = fontOf(cell);
    const wide = (clue) => (clue.length ? clue.reduce((n, run) => n + String(run).length * f * 0.62, 0) + (clue.length - 1) * f * 0.42 : f * 0.62);
    const { h, clues } = picture;
    return {
      f,
      left: Math.ceil(Math.max(...clues.slice(0, h).map(wide)) + 13),
      top: Math.ceil(Math.max(...clues.slice(h).map((clue) => clue.length || 1)) * f * 1.16 + 11),
    };
  }
  /** The widest square at which the whole cloth is seen. */
  function whole() {
    for (let cell = WIDEST; cell > 6; cell -= 0.25) {
      const g = gutters(cell);
      if (g.left + cell * picture.w <= box.w && g.top + cell * picture.h <= box.h) return cell;
    }
    return 6;
  }
  /** What is on the screen now: the numbers' room, the window on the cloth, and where the cloth begins in it. */
  function place() {
    const g = gutters(view.cell);
    const [cw, ch] = [view.cell * picture.w, view.cell * picture.h];
    const wide = Math.min(cw, box.w - g.left);
    const high = Math.min(ch, box.h - g.top);
    const x = Math.round((box.w - g.left - wide) / 2);
    // Nearer the thumb than the top of the screen.
    const y = Math.round((box.h - g.top - high) * 0.62);
    return { ...g, x, y, wide, high, cx: x + g.left, cy: y + g.top, most: { x: cw - wide, y: ch - high } };
  }
  const loose = () => {
    const { most } = place();
    return most.x > 1 || most.y > 1;
  };
  function settleView() {
    view.cell = clamp(view.cell, least, Math.max(WIDEST, least));
    const { most } = place();
    view.x = clamp(view.x, 0, Math.max(0, most.x));
    view.y = clamp(view.y, 0, Math.max(0, most.y));
  }
  function zoomTo(cell, at = null) {
    const p = place();
    const focus = at ?? { x: p.cx + p.wide / 2, y: p.cy + p.high / 2 };
    const on = { x: (focus.x - p.cx + view.x) / view.cell, y: (focus.y - p.cy + view.y) / view.cell };
    view.cell = clamp(cell, least, Math.max(WIDEST, least));
    const q = place();
    view.x = on.x * view.cell - (focus.x - q.cx);
    view.y = on.y * view.cell - (focus.y - q.cy);
    settleView();
    changed();
  }

  // ---------- Drawing ----------

  let asked = 0;
  function draw() {
    if (!asked) asked = requestAnimationFrame(paint);
  }
  function changed() {
    draw();
    hooks.view?.({ loose: loose(), small: view.cell > least + 0.5, tight: least < ROOMY });
  }

  function paint(now) {
    asked = 0;
    if (!picture || !box.w || !box.h) return;
    const { c, dpr } = fit(canvas, box.w, box.h);
    c.scale(dpr, dpr);
    if (end) return paintEnd(c, now);
    const p = place();
    // Where the first square's corner is and how wide a square is, for whoever plays by reading the page.
    canvas.dataset.cloth = [p.cx - view.x, p.cy - view.y, view.cell].map((v) => v.toFixed(2)).join(' ');
    const { w, h, clues } = picture;
    const { cell } = view;
    const sx = (x) => p.cx + x * cell - view.x;
    const sy = (y) => p.cy + y * cell - view.y;
    const run = stroke ? new Map(stroke.squares.map(({ x, y }) => [y * w + x, true])) : null;
    const at = stroke ? stroke.squares.at(-1) : cursor;

    // The numbers, with a band for every other line so that the eye keeps to one.
    c.font = `800 ${p.f}px ${look.font}`;
    c.textBaseline = 'middle';
    c.textAlign = 'center';
    const lines = (from, to, isRow) => {
      for (let line = from; line < to; line++) {
        const n = isRow ? line : line - h;
        const lit = marked?.line === line || (at && (isRow ? at.y === n : at.x === n));
        c.fillStyle = lit ? look.ink : n % 2 ? look.band : look.band2;
        const start = isRow ? sy(n) : sx(n);
        if (isRow) c.fillRect(p.x, start, p.left, cell);
        else c.fillRect(start, p.y, cell, p.top);
        const done = finished(
          clues[line],
          lineSquares(w, h, line).map((i) => squares[i]),
        );
        const clue = clues[line].length ? clues[line] : [0];
        const zero = !clues[line].length;
        let x = p.x + p.left - 7;
        clue
          .map((run, i) => [run, i])
          .reverse()
          .forEach(([run, i], back) => {
            c.fillStyle = lit ? look.onInk : look.ink;
            c.globalAlpha = zero || done[i] ? 0.4 : 1;
            const wide = String(run).length * p.f * 0.62;
            // Two figures over a narrow square stand closer, so that they are not read with the next column's.
            if (!isRow) c.letterSpacing = cell < 20 && run > 9 ? '-1px' : '0px';
            if (isRow) {
              c.fillText(run, x - wide / 2, start + cell / 2 + p.f * 0.06);
              x -= wide + p.f * 0.42;
            } else c.fillText(run, start + cell / 2, p.y + p.top - 5 - p.f * 1.16 * (back + 0.5));
            c.globalAlpha = 1;
          });
      }
    };
    c.save();
    c.beginPath();
    c.rect(p.x, p.cy, p.left, p.high);
    c.clip();
    lines(0, h, true);
    c.restore();
    c.save();
    c.beginPath();
    c.rect(p.cx, p.y, p.wide, p.top);
    c.clip();
    lines(h, h + w, false);
    c.letterSpacing = '0px';
    c.restore();

    // The cloth.
    c.save();
    c.beginPath();
    c.rect(p.cx, p.cy, p.wide, p.high);
    c.clip();
    c.fillStyle = look.cloth;
    c.fillRect(p.cx, p.cy, p.wide, p.high);
    if (at) {
      c.fillStyle = look.lane;
      c.fillRect(p.cx, sy(at.y), p.wide, cell);
      c.fillRect(sx(at.x), p.cy, cell, p.high);
    }
    if (marked) {
      c.fillStyle = look.lane;
      if (marked.line < h) c.fillRect(p.cx, sy(marked.line), p.wide, cell);
      else c.fillRect(sx(marked.line - h), p.cy, cell, p.high);
    }
    c.fillStyle = look.grid;
    for (let x = 0; x <= w; x++) c.fillRect(Math.round(sx(x)), p.cy, 1, p.high);
    for (let y = 0; y <= h; y++) c.fillRect(p.cx, Math.round(sy(y)), p.wide, 1);
    c.fillStyle = look.ink;
    for (let x = 5; x < w; x += 5) c.fillRect(Math.round(sx(x)) - 0.5, p.cy, 2, p.high);
    for (let y = 5; y < h; y += 5) c.fillRect(p.cx, Math.round(sy(y)) - 0.5, p.wide, 2);

    for (let i = 0; i < w * h; i++) {
      const [x, y] = [sx(i % w), sy(Math.floor(i / w))];
      if (x > p.cx + p.wide || y > p.cy + p.high || x + cell < p.cx || y + cell < p.cy) continue;
      const to = run?.has(i) && (squares[i] === OPEN || stroke.clears) ? (stroke.clears ? OPEN : stroke.to) : squares[i];
      if (to === STITCHED) stitchAt(c, look.thread, x + 1, y + 1, cell - 1, dpr);
      else if (to === BARE) dot(c, x, y, cell, look.ink, 0.5);
    }
    if (marked)
      for (const [i, to] of marked.set) {
        const [x, y] = [sx(i % w), sy(Math.floor(i / w))];
        if (to === OPEN) {
          // A mistake: framed in white on ink, which stands off every thread and cloth.
          for (const [colour, wide] of [['#120c40', 7], ['#fff', 3]]) {
            c.strokeStyle = colour;
            c.lineWidth = wide;
            c.strokeRect(x + 4, y + 4, cell - 7, cell - 7);
          }
          continue;
        }
        if (to === BARE) dot(c, x, y, cell, look.thread, 1);
        c.strokeStyle = look.thread;
        c.lineWidth = cell < 22 ? 2 : 3;
        if (cell >= 22) c.setLineDash([cell / 4, cell / 6]);
        c.strokeRect(x + 3, y + 3, cell - 5, cell - 5);
        c.setLineDash([]);
      }
    if (cursor) {
      c.strokeStyle = look.thread;
      c.lineWidth = 3;
      c.strokeRect(sx(cursor.x) + 1.5, sy(cursor.y) + 1.5, cell - 2, cell - 2);
    }
    if (wrong) {
      // It lands from outside, and stays until the next touch.
      const out = still ? 0 : 1 - clamp((now - wrong.at) / 260, 0, 1);
      c.strokeStyle = look.wrong;
      c.lineWidth = 4;
      c.strokeRect(sx(wrong.x) + 2 - out * 14, sy(wrong.y) + 2 - out * 14, cell - 3 + out * 28, cell - 3 + out * 28);
      if (out) draw();
    }
    c.restore();
    c.strokeStyle = look.ink;
    c.lineWidth = 2;
    c.strokeRect(p.cx, p.cy, p.wide, p.high);
    if (loose()) bars(c, p);
    if (stroke && stroke.squares.length > 1) count(c, p, sx, sy);
  }

  const stitchAt = (c, colour, x, y, size, dpr) => {
    c.save();
    c.scale(1 / dpr, 1 / dpr);
    stitch(c, colour, x * dpr, y * dpr, size * dpr);
    c.restore();
  };
  function dot(c, x, y, cell, colour, alpha) {
    c.fillStyle = colour;
    c.globalAlpha = alpha;
    c.beginPath();
    c.arc(x + cell / 2 + 0.5, y + cell / 2 + 0.5, Math.max(1.6, cell * 0.11), 0, 7);
    c.fill();
    c.globalAlpha = 1;
  }
  /** Where the window is on a cloth larger than it. */
  function bars(c, p) {
    c.fillStyle = look.thread;
    const { x, y } = p.most;
    if (x > 1) c.fillRect(p.cx + (view.x / (x + p.wide)) * p.wide, p.cy + p.high - 4, (p.wide / (x + p.wide)) * p.wide, 4);
    if (y > 1) c.fillRect(p.cx + p.wide - 4, p.cy + (view.y / (y + p.high)) * p.high, 4, (p.high / (y + p.high)) * p.high);
  }
  /** How long the run is, stitches it joins on to included, beside the finger and not under it. */
  function count(c, p, sx, sy) {
    const { squares: list } = stroke;
    const { w, h } = picture;
    const across = list[0].y === list[1].y;
    const line = lineSquares(w, h, across ? list[0].y : h + list[0].x);
    const now = new Set(list.map(({ x, y }) => y * w + x));
    const on = (n) => n >= 0 && n < line.length && (now.has(line[n]) || (stroke.to === STITCHED && squares[line[n]] === STITCHED));
    let [a, b] = [across ? list[0].x : list[0].y, across ? list[0].x : list[0].y];
    while (on(a - 1)) a--;
    while (on(b + 1)) b++;
    const text = String(b - a + 1);
    const tip = list.at(-1);
    const x = clamp(sx(tip.x) + view.cell / 2 + (across ? 0 : 52), 24, box.w - 24);
    const above = sy(tip.y) - (across ? 46 : 0);
    const y = above < 20 ? sy(tip.y) + view.cell + 46 : above;
    c.fillStyle = look.ink;
    c.beginPath();
    c.roundRect(x - 21, y - 17, 42, 34, 8);
    c.fill();
    c.fillStyle = look.onInk;
    c.font = `900 21px ${look.font}`;
    c.fillText(text, x, y + 1);
  }

  /** The end: the numbers go, the cloth takes its colour, and each stitch turns from the working thread into its own. */
  function paintEnd(c, now) {
    const { w, h, letters, colours, ground } = picture;
    end.start ??= now;
    const passed = end.still ? Infinity : now - end.start;
    const move = clamp(passed / 520, 0, 1);
    const ease = 1 - (1 - move) ** 3;
    const size = Math.min(box.w / w, box.h / h, 60);
    const to = { cell: size, x: (box.w - size * w) / 2, y: (box.h - size * h) / 2 };
    const cell = end.from.cell + (to.cell - end.from.cell) * ease;
    const left = end.from.x + (to.x - end.from.x) * ease;
    const top = end.from.y + (to.y - end.from.y) * ease;
    c.fillStyle = look.cloth;
    c.fillRect(left, top, cell * w, cell * h);
    c.globalAlpha = ease;
    c.fillStyle = ground;
    c.fillRect(left, top, cell * w, cell * h);
    c.globalAlpha = 1;
    const wave = 1100 / (w + h);
    letters.forEach((letter, i) => {
      if (letter === '.') return;
      const [x, y] = [i % w, Math.floor(i / w)];
      const trim = letter !== letter.toUpperCase();
      const part = clamp((passed - (trim ? 1750 : 420) - (x + y) * wave * (trim ? 0.35 : 1)) / 190, 0, 1);
      if (trim && !part) return;
      const colour = part ? colours[letter.toUpperCase()] : look.thread;
      // A stitch swells as it turns, and is its own size before and after.
      const grown = part < 1 ? cell * (trim ? part : 1 + Math.sin(part * Math.PI) * 0.35) : cell;
      stitchAt(c, colour, left + (x + 0.5) * cell - grown / 2, top + (y + 0.5) * cell - grown / 2, grown, Math.min(devicePixelRatio || 1, 2));
    });
    c.strokeStyle = look.ink;
    c.lineWidth = 3;
    c.strokeRect(left + 1.5, top + 1.5, cell * w - 3, cell * h - 3);
    if (passed < 2500) draw();
    else if (end.done) {
      const { done } = end;
      end.done = null;
      done();
    }
  }

  // ---------- Fingers, mouse and keys ----------

  const spot = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  /** The square under a place, held to the cloth. */
  function squareAt({ x, y }) {
    const p = place();
    return { x: clamp(Math.floor((x - p.cx + view.x) / view.cell), 0, picture.w - 1), y: clamp(Math.floor((y - p.cy + view.y) / view.cell), 0, picture.h - 1) };
  }
  const onCloth = ({ x, y }) => {
    const p = place();
    return x >= p.cx && y >= p.cy && x < p.cx + p.wide && y < p.cy + p.high;
  };

  function begin(at, to) {
    const from = squareAt(at);
    const was = squares[from.y * picture.w + from.x];
    stroke = { from, to, at, squares: [from], was, clears: was !== OPEN };
    hooks.square?.(1, to);
  }
  function extend(at) {
    stroke.at = at;
    const next = runBetween(stroke.from, squareAt(at));
    const [was, now] = [stroke.squares, next];
    if (was.length === now.length && was.at(-1).x === now.at(-1).x && was.at(-1).y === now.at(-1).y) return;
    if (now.length > was.length) hooks.square?.(now.length, stroke.to);
    stroke.squares = next;
    // A tap on a mark takes it out; a drag that starts on one only passes over it.
    stroke.clears = next.length === 1 && stroke.was !== OPEN;
    draw();
  }
  function drop() {
    stroke = null;
    clearInterval(edge);
    edge = rested = 0;
    draw();
  }

  let edge = 0;
  let rested = 0; // since when the finger has been at the side
  /** A run that reaches the side of the window goes on: the cloth moves under the finger. */
  function pull() {
    if (!stroke) return;
    const p = place();
    const { x, y } = stroke.at;
    const across = stroke.squares.length < 2 || stroke.squares[0].y === stroke.squares[1].y;
    const down = stroke.squares.length < 2 || !across;
    const dx = !across ? 0 : x > p.cx + p.wide - EDGE ? 1 : x < p.cx + EDGE && view.x > 0 ? -1 : 0;
    const dy = !down ? 0 : y > p.cy + p.high - EDGE ? 1 : y < p.cy + EDGE && view.y > 0 ? -1 : 0;
    if (!dx && !dy) return void (rested = 0);
    rested ||= performance.now();
    if (performance.now() - rested < REST) return;
    const before = `${view.x} ${view.y}`;
    view.x += dx * view.cell;
    view.y += dy * view.cell;
    settleView();
    if (before !== `${view.x} ${view.y}`) {
      extend(stroke.at);
      changed();
    }
  }

  const middle = () => {
    const [a, b = a] = [...fingers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, apart: Math.hypot(a.x - b.x, a.y - b.y) };
  };

  canvas.addEventListener('pointerdown', (e) => {
    if (!picture || end) return;
    if (e.pointerType === 'mouse' && e.button === 1) return;
    e.preventDefault();
    // A browser takes a focus given by script for one given by keys; the ring is for those.
    canvas.dataset.touched = '';
    canvas.focus({ preventScroll: true });
    cursor = wrong = null;
    const at = spot(e);
    canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, at);
    if (fingers.size > 1) {
      // The first finger was on its way to moving the cloth, not to a stitch.
      drop();
      glide = { ...middle(), cell: view.cell };
      return;
    }
    if (hand || !onCloth(at)) {
      glide = { ...middle(), cell: view.cell };
      return;
    }
    begin(at, e.button === 2 ? (tool === STITCHED ? BARE : STITCHED) : tool);
    if (loose()) edge = setInterval(pull, PULL);
    draw();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, spot(e));
    if (stroke) return extend(spot(e));
    if (!glide) return;
    const now = middle();
    if (fingers.size > 1 && glide.apart > 20) {
      const cell = view.cell;
      zoomTo((glide.cell * now.apart) / glide.apart, now);
      if (cell !== view.cell) hooks.moved?.();
    }
    view.x -= now.x - glide.x;
    view.y -= now.y - glide.y;
    settleView();
    Object.assign(glide, { x: now.x, y: now.y });
    changed();
  });
  const lift = (e, cancelled) => {
    if (!fingers.delete(e.pointerId)) return;
    if (stroke) {
      const { squares: list, to, clears } = stroke;
      drop();
      if (!cancelled) hooks.run(list, clears ? OPEN : to);
      return;
    }
    // The finger that stays on after a pinch goes on moving the cloth, and never stitches.
    glide = fingers.size ? { ...middle(), cell: view.cell } : null;
  };
  canvas.addEventListener('pointerup', (e) => lift(e, false));
  canvas.addEventListener('pointercancel', (e) => lift(e, true));
  canvas.addEventListener('lostpointercapture', (e) => lift(e, true));
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (!picture || end || stroke || (!e.ctrlKey && !loose())) return;
      e.preventDefault();
      if (e.ctrlKey) return zoomTo(view.cell * Math.exp(-e.deltaY / 200), spot(e));
      view.x += e.deltaX;
      view.y += e.deltaY;
      settleView();
      changed();
    },
    { passive: false },
  );
  canvas.addEventListener('keydown', (e) => {
    delete canvas.dataset.touched;
    if (!picture || end || e.ctrlKey || e.metaKey || e.altKey) return;
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (step) {
      e.preventDefault();
      cursor = cursor ? { x: clamp(cursor.x + step[0], 0, picture.w - 1), y: clamp(cursor.y + step[1], 0, picture.h - 1) } : { x: 0, y: 0 };
      const p = place();
      const { cell } = view;
      view.x = clamp(view.x, (cursor.x + 1) * cell - p.wide, cursor.x * cell);
      view.y = clamp(view.y, (cursor.y + 1) * cell - p.high, cursor.y * cell);
      settleView();
      changed();
      hooks.at?.(cursor);
    } else if (cursor && (e.key === ' ' || e.key === 'Enter' || e.key.toLowerCase() === 'x')) {
      e.preventDefault();
      const was = squares[cursor.y * picture.w + cursor.x];
      hooks.run([cursor], was !== OPEN ? OPEN : e.key.toLowerCase() === 'x' ? BARE : tool);
    }
  });
  canvas.addEventListener('blur', () => {
    delete canvas.dataset.touched;
    cursor = null;
    draw();
  });

  function measure() {
    const r = canvas.getBoundingClientRect();
    box = { w: r.width, h: r.height };
    if (!picture || !box.w || !box.h) return;
    const all = whole();
    const stayed = Math.abs(view.cell - least) < 0.5;
    least = Math.max(all, Math.max(picture.w, picture.h) > 15 ? LEGIBLE : NARROWEST);
    if (stayed) view.cell = least;
    settleView();
    changed();
  }
  new ResizeObserver(measure).observe(canvas);

  return {
    /** Puts a picture on the frame. A cloth whose squares would be too narrow starts nearer, at its top left. */
    set(next, shown) {
      picture = next;
      squares = shown;
      end = marked = cursor = wrong = null;
      drop();
      fingers.clear();
      glide = null;
      hand = false;
      const s = getComputedStyle(canvas);
      const read = (name) => s.getPropertyValue(name).trim();
      look = { font: s.fontFamily, ink: read('--ink'), onInk: read('--on-ink'), band: read('--band'), band2: read('--band-2'), cloth: read('--cloth'), lane: read('--lane'), grid: read('--grid'), thread: read('--thread'), wrong: read('--wrong') };
      const r = canvas.getBoundingClientRect();
      box = { w: r.width, h: r.height };
      const all = whole();
      least = Math.max(all, Math.max(picture.w, picture.h) > 15 ? LEGIBLE : NARROWEST);
      view = { cell: all < SNUG && Math.max(next.w, next.h) > 15 ? ROOMY : least, x: 0, y: 0 };
      settleView();
      changed();
    },
    show(shown) {
      squares = shown;
      wrong = null;
      draw();
    },
    tool: (to) => (tool = to),
    hand: (on) => (hand = on),
    /** All of the cloth, or near enough to work on. */
    zoom() {
      zoomTo(view.cell > least + 0.5 ? least : Math.min(WIDEST, Math.max(ROOMY, least * 1.6)));
    },
    /** Lights a hint and brings it into the window; null puts it out. */
    mark(hint) {
      marked = hint;
      if (hint) {
        const p = place();
        const { cell } = view;
        const xs = hint.set.map(([i]) => i % picture.w);
        const ys = hint.set.map(([i]) => Math.floor(i / picture.w));
        if (Math.min(...xs) * cell < view.x || (Math.max(...xs) + 1) * cell > view.x + p.wide) view.x = Math.min(...xs) * cell - cell;
        if (Math.min(...ys) * cell < view.y || (Math.max(...ys) + 1) * cell > view.y + p.high) view.y = Math.min(...ys) * cell - cell;
        settleView();
        changed();
      } else draw();
    },
    /** Rings a square that was put right. */
    slip(i, calm) {
      still = calm;
      wrong = { x: i % picture.w, y: Math.floor(i / picture.w), at: performance.now() };
      draw();
    },
    /** Sews in the colours, then calls `done`. `still` shows the picture finished at once. */
    finish(done, still) {
      const p = place();
      stroke = glide = marked = cursor = null;
      fingers.clear();
      end = { from: { cell: view.cell, x: p.cx - view.x, y: p.cy - view.y }, done, still };
      draw();
    },
    recolour() {
      if (picture && !end) this.set(picture, squares);
    },
  };
}
