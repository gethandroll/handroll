// The map under the finger: it draws on a canvas, moves with one finger or two, and says where it was tapped.
//
// The canvas is larger than what is seen of it. While the map moves, the browser moves the picture it has, which costs a phone
// next to nothing, and it is drawn afresh when it comes to rest or when its edge would show.
import { CLOSEST, isSmall, mostFor, ringsAt, standing } from './geo.js';

export const INK = '#0a0a0a';
export const SEA = '#00dcc3';
export const PALE = '#008f80';
export const RIGHT = '#ffe600';
export const WRONG = '#ff4b33';
const PAPER = '#ffffff';
/** How much of the stage is drawn beyond each of its edges. */
const SPARE = 0.3;
/** A finger that moved less than this, in pixels, tapped. */
const STILL = 9;
/** Two taps within this time, in milliseconds, are a double tap. */
export const DOUBLE = 280;

/** The points of a line on a grid, so that two neighbours' copies of a border still meet, without those that fall together. */
function coarse(line, grid) {
  const out = [];
  for (let i = 0; i < line.length; i += 2) {
    const [x, y] = [Math.round(line[i] / grid) * grid, Math.round(line[i + 1] / grid) * grid];
    if (x !== out[out.length - 2] || y !== out[out.length - 1]) out.push(x, y);
  }
  return out;
}
function trace(path, line, close) {
  path.moveTo(line[0], line[1]);
  for (let i = 2; i < line.length; i += 2) path.lineTo(line[i], line[i + 1]);
  if (close) path.closePath();
}

/** Tiles for the fills, so that no answer is told by its colour alone: plain, stripes, dots, and crosses for one that was missed. */
function tiles(ctx) {
  const tile = (colour, draw) => {
    const c = document.createElement('canvas');
    c.width = c.height = 16;
    const g = c.getContext('2d');
    g.fillStyle = colour;
    g.fillRect(0, 0, 16, 16);
    g.fillStyle = g.strokeStyle = INK;
    draw(g);
    return ctx.createPattern(c, 'repeat');
  };
  const lines = (g, list, width) => {
    g.lineWidth = width;
    g.beginPath();
    for (const [a, b, c, d] of list) {
      g.moveTo(a, b);
      g.lineTo(c, d);
    }
    g.stroke();
  };
  return {
    2: tile(RIGHT, (g) => lines(g, [[-4, 12, 12, -4], [4, 20, 20, 4]], 4)),
    3: tile(RIGHT, (g) => [[4, 4], [12, 12]].forEach(([x, y]) => (g.beginPath(), g.arc(x, y, 3.4, 0, 7), g.fill()))),
    0: tile(WRONG, (g) => lines(g, [[4, 4, 12, 12], [12, 4, 4, 12]], 2.6)),
    open: tile(PALE, (g) => lines(g, [[-4, 12, 12, -4], [4, 20, 20, 4]], 5)),
  };
}

/**
 * @param {HTMLElement} stage What the map fills.
 * @param {{ tap: (x: number, y: number, how: { scale: number }) => void, again: () => 'zoom' | 'drop' | null, moved: () => void }} on `tap`: at a point in kilometres.
 *   `again`: a second tap came at once on the same spot: it is to zoom, to be dropped, or it is a tap like any other. `moved`: the person moved the map.
 */
export function createMap(stage, on) {
  const canvas = stage.querySelector('canvas');
  const ctx = canvas.getContext('2d', { alpha: false });
  const tile = tiles(ctx);
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let laid = null; // the map laid flat, from geo.js
  let show = null; // what the start must show
  let scene = null; // what is drawn on it: see `paint`
  let size = { w: 0, h: 0, top: 0, bottom: 0, left: 0, dpr: 1 };
  let cam = { x: 0, y: 0, s: 0.01 }; // the middle of the stage, in kilometres, and pixels a kilometre
  let drawn = null; // the camera the canvas was drawn with
  let home = cam;
  let levels = new Map();
  let waiting = 0; // the timer for drawing afresh
  let flight = 0;
  let cost = 0; // how long the last drawing took

  // ---- drawing ----

  /** The shapes at a coarseness that suits the scale. */
  function level(scale) {
    const step = Math.max(0, Math.ceil(Math.log2(scale / home.s)));
    if (levels.has(step)) return levels.get(step);
    const grid = 0.55 / (home.s * 2 ** step);
    const paths = new Map();
    for (const p of [...laid.places, ...laid.open]) {
      const path = new Path2D();
      for (const q of p.polygons)
        for (const ring of q.rings) {
          const line = coarse(ring, grid);
          if (line.length > 5) trace(path, line, true);
        }
      paths.set(p.code, path);
    }
    const lakes = new Path2D();
    for (const l of laid.lakes) trace(lakes, coarse(l.points, grid), true);
    const borders = new Path2D();
    for (const l of laid.borders) trace(borders, coarse(l.points, grid), false);
    const rivers = new Map();
    for (const r of scene.rivers ?? []) {
      const path = new Path2D();
      for (const l of r.lines) trace(path, coarse(l.points, grid), false);
      rivers.set(r.code, path);
    }
    const made = { paths, lakes, borders, rivers };
    levels.set(step, made);
    if (levels.size > 3) levels.delete(levels.keys().next().value);
    return made;
  }

  const wide = () => size.w * (1 + 2 * SPARE);
  const tall = () => size.h * (1 + 2 * SPARE);

  /**
   * Draws the map as it stands. `scene`: `asked`, the codes in play, the rest being paler; `marks`, the try that found each thing, 0 for
   * none; `dots` and `rivers`, when those are asked and not places; `tags`, names in boxes; `goal`, the thing shown to be tapped;
   * `names`, whether each place is named; `cross`, where the keyboard points.
   */
  function paint() {
    clearTimeout(waiting);
    waiting = 0;
    if (!laid || !scene || !size.w) return;
    const start = performance.now();
    const { dpr } = size;
    const { s } = cam;
    const [w, h] = [Math.round(wide() * dpr), Math.round(tall() * dpr)];
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      Object.assign(canvas.style, { width: `${wide()}px`, height: `${tall()}px`, left: `${-SPARE * size.w}px`, top: `${-SPARE * size.h}px` });
    }
    const k = s * dpr;
    const [ox, oy] = [w / 2 - cam.x * k, h / 2 - cam.y * k];
    const seen = [-ox / k, -oy / k, (w - ox) / k, (h - oy) / k];
    // A map that goes round is drawn as often as it is seen, each time once round further on.
    const { turn } = laid;
    const turns = [];
    if (turn) for (let n = Math.floor(seen[0] / turn - 0.6); n <= Math.ceil(seen[2] / turn + 0.6); n++) turns.push(n * turn);
    else turns.push(0);
    const shapes = level(s);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = SEA;
    ctx.fillRect(0, 0, w, h);
    const back = new DOMMatrix().scale(1 / s / 2);
    const fillOf = (n) => {
      if (n === 1) return RIGHT;
      tile[n].setTransform(back);
      return tile[n];
    };
    for (const by of turns) {
    ctx.setTransform(k, 0, 0, k, ox + by * k, oy);
    const visible = ({ box }) => box[0] + by < seen[2] && box[2] + by > seen[0] && box[1] < seen[3] && box[3] > seen[1];
    const land = scene.dots || scene.rivers ? new Map() : scene.marks;
    for (const p of laid.places) {
      if (!visible(p)) continue;
      ctx.fillStyle = scene.names && !scene.dots && !scene.rivers && p.code === scene.goal ? PAPER : land.has(p.code) ? fillOf(land.get(p.code)) : scene.asked.has(p.code) ? INK : PALE;
      ctx.fill(shapes.paths.get(p.code), 'evenodd');
    }
    tile.open.setTransform(back);
    ctx.fillStyle = tile.open;
    for (const p of laid.open) if (visible(p)) ctx.fill(shapes.paths.get(p.code), 'evenodd');
    ctx.fillStyle = SEA;
    ctx.fill(shapes.lakes);
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.strokeStyle = SEA;
    ctx.lineWidth = (scene.dots || scene.rivers ? 0.7 : 1.1) / s;
    ctx.stroke(shapes.borders);

    for (const r of scene.rivers ?? []) {
      const path = shapes.rivers.get(r.code);
      const n = scene.marks.get(r.code);
      const goal = scene.goal === r.code;
      ctx.setLineDash([]);
      ctx.strokeStyle = INK;
      ctx.lineWidth = (n === undefined && !goal ? 5 : 8) / s;
      ctx.stroke(path);
      ctx.strokeStyle = goal ? WRONG : n === undefined ? PAPER : n ? RIGHT : WRONG;
      ctx.lineWidth = (n === undefined && !goal ? 2.6 : 5) / s;
      // Told apart without the colour too: whole, long dashes, short ones, and dots.
      ctx.setLineDash((goal ? [] : [[0.1, 8], [], [14, 8], [5, 8]][n ?? 1]).map((v) => v / s));
      ctx.stroke(path);
      ctx.setLineDash([]);
    }
    }

    // From here on in pixels of the canvas's own middle, so that sizes stay the same at every zoom.
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const dots = scene.dots && standing(scene.dots, s, mostFor(home.s));
    for (const by of turns) {
    const at = (x, y) => [((x + by) * k + ox) / dpr, (y * k + oy) / dpr];
    const off = ([x, y]) => x < -90 || y < -90 || x > wide() + 90 || y > tall() + 90;
    for (const ring of scene.rings ? scene.rings(s) : []) {
      const [x, y] = at(ring.x, ring.y);
      if (off([x, y])) continue;
      const n = scene.marks.get(ring.place.code);
      const r = ring.r * s;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 7);
      if (n !== undefined) {
        ctx.fillStyle = n ? RIGHT : WRONG;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = INK;
        ctx.stroke();
        if (r > 6) sign(x, y, n, Math.min(r, 11));
        continue;
      }
      ctx.lineWidth = r > 7 ? 5 : 3;
      ctx.strokeStyle = INK;
      ctx.stroke();
      ctx.lineWidth = r > 7 ? 2.4 : 1.4;
      ctx.strokeStyle = PAPER;
      ctx.stroke();
    }
    // Towns too near each other for a thumb stand apart, each with a line to its true spot.
    for (const [colour, width] of [[INK, 5], [PAPER, 2]]) {
      ctx.strokeStyle = colour;
      ctx.fillStyle = colour;
      ctx.lineWidth = width;
      for (const dot of dots ?? []) {
        if (!dot.from || off(at(...dot.from))) continue;
        ctx.beginPath();
        ctx.moveTo(...at(...dot.from));
        ctx.lineTo(...at(...dot.at));
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(...at(...dot.from), width / 2 + 0.6, 0, 7);
        ctx.fill();
      }
    }
    for (const dot of dots ?? []) {
      const [x, y] = at(...dot.at);
      if (off([x, y])) continue;
      const n = scene.marks.get(dot.code);
      const half = n === undefined ? 4.5 : 7;
      ctx.fillStyle = INK;
      ctx.fillRect(x - half - 2, y - half - 2, half * 2 + 4, half * 2 + 4);
      ctx.fillStyle = n === undefined ? PAPER : n ? RIGHT : WRONG;
      ctx.fillRect(x - half, y - half, half * 2, half * 2);
      if (n !== undefined) sign(x, y, n, 8);
    }
    if (scene.names) nameAll(at, dots);
    if (scene.goal && !scene.rivers) aim(at, dots);
    for (const tag of scene.tags ?? []) if (!off(at(...tag.at))) label(tag, at);
    }
    drawn = { ...cam };
    place();
    cost = performance.now() - start;
  }

  /** The try that found it, as a sign: a bar for each try, or a cross for none. */
  function sign(x, y, n, r) {
    ctx.strokeStyle = ctx.fillStyle = INK;
    ctx.lineWidth = 2.2;
    const d = r * 0.4;
    if (n) {
      for (let i = 0; i < n; i++) ctx.fillRect(x - 1 + (i - (n - 1) / 2) * r * 0.42, y - r * 0.45, 2, r * 0.9);
      return;
    }
    ctx.beginPath();
    ctx.moveTo(x - d, y - d);
    ctx.lineTo(x + d, y + d);
    ctx.moveTo(x + d, y - d);
    ctx.lineTo(x - d, y + d);
    ctx.stroke();
  }

  /** Four corners round the thing that is to be tapped now. */
  function aim(at, dots) {
    const thing = dots?.find((d) => d.code === scene.goal) ?? laid.places.find((p) => p.code === scene.goal);
    // One that is large enough to see is filled when it is looked at, and needs no more.
    if (!thing || (scene.names && !dots && thing.r * cam.s > 9)) return;
    const [x, y] = at(...thing.at);
    const r = Math.max(24, Math.min(90, (thing.r ?? 0) * cam.s * 1.5));
    for (const [width, colour] of [[11, INK], [6, WRONG]]) {
      ctx.lineWidth = width;
      ctx.strokeStyle = colour;
      ctx.lineCap = 'square';
      ctx.beginPath();
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        ctx.moveTo(x + a * r, y + b * r * 0.55);
        ctx.lineTo(x + a * r, y + b * r);
        ctx.lineTo(x + a * r * 0.55, y + b * r);
      }
      ctx.stroke();
    }
    ctx.lineCap = 'round';
  }

  const FACE = '900 {}px "Archivo Black", "Arial Black", system-ui, sans-serif';
  const face = (px) => (ctx.font = FACE.replace('{}', px));
  /** A name in a box beside its place, kept on the stage. */
  function label({ text, at: spot, colour }, at) {
    const [x, y] = at(...spot);
    const px = 15 * size.text;
    face(px);
    const width = Math.min(ctx.measureText(text).width, size.w - 32);
    const [left, top] = [SPARE * size.w, SPARE * size.h];
    const bx = Math.max(left + size.left + 8, Math.min(left + size.w - width - 24, x - width / 2 - 8));
    const by = Math.max(top + size.top + 8, Math.min(top + size.h - size.bottom - px * 2, y - px * 2.6));
    ctx.fillStyle = INK;
    ctx.fillRect(bx - 3, by - 3, width + 22, px * 1.6 + 6);
    ctx.fillStyle = colour;
    ctx.fillRect(bx, by, width + 16, px * 1.6);
    ctx.fillStyle = INK;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(text, bx + 8, by + px * 0.84, width);
  }

  /** Every name there is room for, the largest places first. */
  function nameAll(at, dots) {
    const taken = [];
    const things = dots
      ? dots.map((d) => ({ code: d.code, name: d.name, at: d.at, r: 0, dot: true }))
      : scene.rivers
        ? scene.rivers.map((r) => ({ code: r.code, name: r.name, at: middleOf(r), r: 0 }))
        : laid.places.filter((p) => scene.asked.has(p.code)).sort((a, b) => b.r - a.r);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (const t of things) {
      const [x, y] = at(...t.at);
      // The one that was tapped has its name above the map.
      if (t.code === scene.goal) continue;
      if (x < 0 || y < 0 || x > wide() || y > tall()) continue;
      const small = !t.dot && t.r !== 0 && isSmall(t, cam.s);
      const px = Math.max(11, Math.min(26, t.r * cam.s * 0.34)) * size.text;
      face(px);
      const lines = split(t.name, 13);
      const width = Math.max(...lines.map((l) => ctx.measureText(l).width));
      const cy = y + (t.dot || small ? px * 0.6 + 12 : 0) + (t.dot || small ? ((lines.length - 1) * px) / 2 : 0);
      const box = [x - width / 2 - 3, cy - (lines.length * px) / 2 - 2, x + width / 2 + 3, cy + (lines.length * px) / 2 + 2];
      if (taken.some((b) => b[0] < box[2] && b[2] > box[0] && b[1] < box[3] && b[3] > box[1])) continue;
      taken.push(box);
      lines.forEach((l, i) => {
        const ly = cy + (i - (lines.length - 1) / 2) * px;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 4;
        ctx.strokeText(l, x, ly);
        ctx.fillStyle = PAPER;
        ctx.fillText(l, x, ly);
      });
    }
  }
  const middleOf = (river) => {
    const { points } = river.lines.reduce((a, b) => (b.points.length > a.points.length ? b : a));
    const i = (points.length >> 2) << 1;
    return [points[i], points[i + 1]];
  };
  function split(name, length) {
    const lines = [''];
    for (const word of name.split(' ')) {
      const last = lines[lines.length - 1];
      if (last && last.length + word.length >= length) lines.push(word);
      else lines[lines.length - 1] = last ? `${last} ${word}` : word;
    }
    return lines;
  }

  // ---- the camera ----

  /** Puts the picture there is where the camera now looks, and has a new one drawn when it is at rest or runs out. */
  function place() {
    const f = cam.s / drawn.s;
    const [dx, dy] = [(drawn.x - cam.x) * cam.s, (drawn.y - cam.y) * cam.s];
    canvas.style.transform = f === 1 && !dx && !dy ? 'none' : `translate(${dx}px, ${dy}px) scale(${f})`;
    const cross = stage.querySelector('.cross');
    if (cross && scene?.cross) {
      const [x, y] = toScreen(scene.cross.x, scene.cross.y);
      cross.style.transform = `translate(${x}px, ${y}px)`;
    }
    return f > 1.8 || Math.abs(dx) + (size.w / 2) * (1 - f) > size.w * SPARE * f || Math.abs(dy) + (size.h / 2) * (1 - f) > size.h * SPARE * f;
  }
  const toScreen = (x, y) => [size.w / 2 + (x - cam.x) * cam.s, size.h / 2 + (y - cam.y) * cam.s];
  const toMap = (px, py) => [cam.x + (px - size.w / 2) / cam.s, cam.y + (py - size.h / 2) / cam.s];

  let due = 0;
  function move(next) {
    const s = Math.max(home.s * 0.8, Math.min(CLOSEST, next.s));
    // The start's map never leaves the middle of the stage.
    const pad = 0.1 * Math.min(show[2] - show[0], show[3] - show[1]);
    cam = { s, x: laid.turn ? next.x : Math.max(show[0] - pad, Math.min(show[2] + pad, next.x)), y: Math.max(show[1] - pad, Math.min(show[3] + pad, next.y)) };
    due ||= requestAnimationFrame(() => {
      due = 0;
      if (!drawn) return paint();
      const out = place();
      clearTimeout(waiting);
      // Where a drawing takes long, the edge may show for a moment rather than the finger wait.
      waiting = setTimeout(paint, out ? Math.min(cost, 40) : 110);
      if (out && cost < 9) paint();
    });
  }
  /** Stops a flight, and says whether there was one to stop. */
  function land() {
    cancelAnimationFrame(flight);
    const flew = coasting;
    coasting = false;
    flight = 0;
    return flew;
  }
  let coasting = false;
  /** A map let go on the move runs on a little. */
  function coast(vx, vy) {
    if (calm.matches || Math.hypot(vx, vy) < 0.25) return;
    coasting = true;
    let before = performance.now();
    const step = (now) => {
      const ms = Math.min(40, Math.max(0, now - before));
      before = now;
      move({ s: cam.s, x: cam.x - (vx * ms) / cam.s, y: cam.y - (vy * ms) / cam.s });
      const slower = Math.exp(-ms / 260);
      vx *= slower;
      vy *= slower;
      coasting = Math.hypot(vx, vy) > 0.03;
      flight = coasting ? requestAnimationFrame(step) : 0;
    };
    flight = requestAnimationFrame(step);
  }
  function fly(to, ms = 380) {
    land();
    if (calm.matches || document.hidden) {
      move(to);
      return;
    }
    const from = { ...cam };
    const start = performance.now();
    const step = (now) => {
      const t = Math.min(1, Math.max(0, now - start) / ms);
      const e = 1 - (1 - t) ** 3;
      const s = from.s * (to.s / from.s) ** e;
      // The middle moves as the scale does, so that the spot flown to keeps coming nearer.
      const m = Math.abs(to.s - from.s) < 1e-9 ? e : (1 / from.s - 1 / s) / (1 / from.s - 1 / to.s);
      move({ s, x: from.x + (to.x - from.x) * m, y: from.y + (to.y - from.y) * m });
      flight = t < 1 ? requestAnimationFrame(step) : 0;
    };
    flight = requestAnimationFrame(step);
  }
  /** Zooms so that the spot under px, py stays there. */
  function zoomed(factor, px, py) {
    const [x, y] = toMap(px, py);
    const s = Math.max(home.s * 0.8, Math.min(CLOSEST, cam.s * factor));
    return { s, x: x - (px - size.w / 2) / s, y: y - (py - size.h / 2) / s };
  }

  function measure() {
    const [w, h] = [stage.clientWidth, stage.clientHeight];
    const css = getComputedStyle(stage);
    const [top, bottom] = [parseFloat(css.scrollPaddingTop) || 0, parseFloat(css.scrollPaddingBottom) || 0];
    const text = Math.min(1.6, parseFloat(getComputedStyle(document.documentElement).fontSize) / 16);
    const left = parseFloat(css.scrollPaddingLeft) || 0;
    const changed = w !== size.w || h !== size.h || top !== size.top || bottom !== size.bottom || left !== size.left;
    size = { w, h, top, bottom, left, text, dpr: Math.min(devicePixelRatio || 1, 2) };
    return changed;
  }
  /** Where the camera stands for a spot to be in the middle of what is free of the bars. */
  const from = (x, y, s) => ({ x: x - size.left / 2 / s, y: y - (size.top - size.bottom) / 2 / s });
  function start() {
    const [w, h] = [Math.max(80, size.w - size.left - 24), Math.max(80, size.h - size.top - size.bottom - 24)];
    // A map that goes round fills the height, and the rest of it is a swipe away.
    const s = laid.turn ? (h + 24) / (show[3] - show[1]) : Math.min(w / (show[2] - show[0]), h / (show[3] - show[1]));
    home = { s, ...from((show[0] + show[2]) / 2, (show[1] + show[3]) / 2, s) };
  }
  new ResizeObserver(() => {
    if (!measure() || !show) return;
    const was = home;
    const atHome = Math.abs(cam.s - was.s) < 1e-6 && Math.abs(cam.x - was.x) < 1e-3;
    start();
    levels = new Map();
    if (atHome) cam = { ...home };
    paint();
  }).observe(stage);

  // ---- fingers ----
  // pointer@1.1.0 follows one pointer and leaves a second out, and here two fingers pinch and either may stay when the other lifts, so
  // the pointers are followed here.

  const fingers = new Map();
  let gesture = null; // { moved, zooming, x, y }
  let last = { at: -Infinity, x: 0, y: 0 };
  const place2 = (e) => {
    const box = stage.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };
  const grip = () => {
    const [a, b = a] = [...fingers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
  };
  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    // Capture keeps the move and the lift coming when the finger leaves the map. A pointer already gone cannot be captured.
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {}
    const stopped = land();
    const p = place2(e);
    // A first finger has no other beside it: one whose lift was never told is forgotten.
    if (e.isPrimary) fingers.clear();
    fingers.set(e.pointerId, p);
    if (fingers.size === 1) {
      const apart = Math.hypot(p.x - last.x, p.y - last.y);
      const again = e.timeStamp - last.at < DOUBLE && apart < 36 ? on.again() : null;
      // A finger that bounced is on the same spot; a little beside it is the next answer.
      const second = again === 'drop' && apart > 14 ? null : again;
      // A touch that stops a map on the run is no answer.
      gesture = { moved: false, second: second === 'zoom', drop: second === 'drop' || stopped, trail: [], ...p, grip: grip() };
    } else {
      gesture.moved = true;
      gesture.pinched = true;
      gesture.grip = grip();
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!fingers.has(e.pointerId) || !gesture) return;
    fingers.set(e.pointerId, place2(e));
    const now = grip();
    const was = gesture.grip;
    gesture.trail = [...gesture.trail.filter((t) => e.timeStamp - t.at < 90), { at: e.timeStamp, x: now.x, y: now.y }];
    if (!gesture.moved) {
      if (Math.hypot(now.x - gesture.x, now.y - gesture.y) < STILL) return;
      gesture.moved = true;
      // The way it took to count as a move is not made up for: the map would jump.
      gesture.grip = now;
      return;
    }
    gesture.grip = now;
    // One thumb: a tap, then a touch that slides up or down.
    if (gesture.second) move(zoomed(Math.exp((now.y - was.y) / 110), gesture.x, gesture.y));
    else {
      const next = was.d > 0 && now.d > 0 ? zoomed(now.d / was.d, was.x, was.y) : { ...cam };
      move({ s: next.s, x: next.x - (now.x - was.x) / next.s, y: next.y - (now.y - was.y) / next.s });
    }
    on.moved();
  });
  const lift = (e) => {
    if (!fingers.delete(e.pointerId) || !gesture) return;
    if (fingers.size) return void (gesture.grip = grip());
    const { moved, second, drop, pinched, trail, x, y } = gesture;
    gesture = null;
    if (moved && !second && !pinched && e.type === 'pointerup' && trail.length > 2 && e.timeStamp - trail.at(-1).at < 50) {
      const [a, b] = [trail[0], trail.at(-1)];
      coast((b.x - a.x) / Math.max(16, b.at - a.at), (b.y - a.y) / Math.max(16, b.at - a.at));
    }
    if (moved || drop || e.type !== 'pointerup') return;
    if (second) {
      last = { at: -Infinity, x, y };
      on.moved();
      return fly(zoomed(2.4, x, y));
    }
    last = { at: e.timeStamp, x, y };
    on.tap(...toMap(x, y), { scale: cam.s });
  };
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(type, lift);
  stage.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      land();
      const p = place2(e);
      move(zoomed(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), p.x, p.y));
      on.moved();
    },
    { passive: false },
  );

  return {
    /** Lays out another map. `area`: the box the start shows, in kilometres. */
    set(map, area, what) {
      laid = map;
      show = area;
      scene = what;
      levels = new Map();
      land();
      measure();
      start();
      cam = { ...home };
      drawn = null;
      if (size.w) paint();
    },
    /** Changes what is drawn on it. */
    draw(what) {
      scene = { ...scene, ...what };
      paint();
    },
    home: () => fly(laid.turn ? { ...home, x: cam.x } : home),
    /** Back out to the start's size at once, where it is: a world stays turned as it was, so that the view says nothing of what comes next. */
    back: () => fly(laid.turn ? { ...home, x: cam.x } : home, 160),
    /** Moves by pixels, for the keys. */
    pan: (dx, dy) => move({ s: cam.s, x: cam.x + dx / cam.s, y: cam.y + dy / cam.s }),
    /** The scale the start is drawn at, and the closest the map moves by itself among dots. */
    most: () => mostFor(home.s),
    /** Zooms on the middle of what is seen. */
    zoom: (factor) => fly(zoomed(factor, (size.left + size.w) / 2, (size.top + size.h - size.bottom) / 2), 220),
    /** Flies to a spot, in kilometres, at a scale. */
    go(x, y, scale) {
      // The short way round.
      const near = laid.turn ? x + laid.turn * Math.round((cam.x - x) / laid.turn) : x;
      fly({ s: scale, ...from(near, y, scale) }, 260);
    },
    /** Zooms to a scale with a spot staying under the finger. */
    closer(x, y, scale) {
      const [px, py] = toScreen(x, y);
      fly(zoomed(scale / cam.s, px, py));
    },
    toScreen,
    /** Where a spot is seen, the nearest time round. */
    shown: (x, y) => toScreen(laid.turn ? x + laid.turn * Math.round((cam.x - x) / laid.turn) : x, y),
    toMap,
    camera: () => ({ ...cam, home: home.s }),
    size: () => ({ ...size }),
    cost: () => cost,
    /** The rings for some places at any scale; those under `least` pixels are left out, where a hundred would hide the map. */
    ringsFor: (places, least) => {
      let kept = { s: 0, rings: [] };
      return (s) => {
        if (kept.s !== s) kept = { s, rings: ringsAt(places, s).filter((r) => r.r * s >= least) };
        return kept.rings;
      };
    },
  };
}
