// What the player sees of a run: every frame it reads the state in sim.js and lays out the light, the ground's warnings and
// the pictures for gl.js. It changes nothing in the run. What happened since the last frame comes as events, and becomes
// sparks, petals and bolts that live only here.
import { sprites } from '/_handroll/lib/sprites@1.0.0/index.js';
import { PICTURES, drawGround } from './art.js';
import { blended, stat } from './core.js';
import { KINDS } from './data.js';
import { SQUARE, dice, standing } from './field.js';
import { MOST, createGL } from './gl.js';

const TURN = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** The colour of the dark through the night: violet dusk, blue, deep green, and the magenta of the small hours. */
const NIGHT = [
  [0, [0.5, 0.26, 0.86]],
  [200, [0.22, 0.27, 1]],
  [430, [0.1, 0.42, 0.78]],
  [600, [0.42, 0.13, 0.72]],
  [680, [0.26, 0.09, 0.66]],
];
const colourAt = (time) => {
  const i = Math.max(0, NIGHT.findLastIndex(([at]) => at <= time));
  const [a, b] = [NIGHT[i], NIGHT[Math.min(i + 1, NIGHT.length - 1)]];
  const t = a === b ? 0 : (time - a[0]) / (b[0] - a[0]);
  return a[1].map((v, k) => lerp(v, b[1][k], t));
};
/** The colours each creature comes apart in. */
const BITS = [[1, 0.3, 0.2], [1, 0.18, 0.6], [0, 0.82, 0.78], [1, 0.62, 0], [0.56, 0.27, 1], [0.06, 0.7, 0.46], [0.36, 0.2, 1], [1, 0.2, 0.5], [1, 0.72, 0], [0.4, 0.15, 0.95]];
/** What a burst looks like: a firework, a night bloom, thorns, a fox's bite. */
const POPS = [[1, 0.75, 0.2], [1, 0.3, 0.75], [0.78, 1, 0.1], [1, 0.45, 0.12]];
const PROPS = ['stone', 'tree', 'curl'];
const PLANTS = ['fern', 'bells', 'reeds', 'fern'];
const ROWS = 256;
/** The most things on their feet in one picture. */
const LOTS = 4000;

export async function createScene(canvas) {
  const art = await sprites(PICTURES, { scale: clamp(devicePixelRatio, 1, 2) * clamp(Math.sqrt((innerWidth * innerHeight) / 400000), 1, 1.5) });
  const gl = createGL(canvas, { sheet: art.sheet, ground: drawGround(1024) });
  if (!gl) return null;
  const cells = Object.fromEntries(Object.keys(PICTURES).map((name) => [name, Array.from({ length: PICTURES[name].svg.length }, (_, i) => art.cell(name, i))]));

  let [w, h, zoom, scale] = [1, 1, 1, 1];
  const half = [1, 1];
  const effects = [];
  const heads = new Int32Array(ROWS);
  const nexts = new Int32Array(LOTS);
  const sorts = new Uint8Array(LOTS);
  const places = new Float32Array(LOTS * 4);
  let queued = 0;
  let shake = 0;
  let clock = 0;
  let light = 1;

  function resize(pixels) {
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    scale = pixels;
    // As much of the night on any screen, whatever its shape.
    zoom = clamp(Math.sqrt((w * h) / (430 * 930)), 0.62, 2.2);
    half[0] = w / zoom / 2;
    half[1] = h / zoom / 2;
    gl.resize(w, h, pixels);
  }

  /** Draws a picture by its name. `size` 1 is as it was made. */
  function put(name, x, y, { frame = 0, size = 1, wide = size, turn = 0, foot = 0, glow = 0, add = 0, tint = [1, 1, 1], a = 1, flip = false } = {}) {
    const { w: pw, h: ph } = PICTURES[name];
    const all = cells[name];
    gl.picture(all[frame % all.length], x, y, pw * wide, ph * size, turn, foot, glow, add, tint[0], tint[1], tint[2], a, flip);
  }
  /** A picture stretched from one point to another. */
  function line(name, x0, y0, x1, y1, thick, how = {}) {
    const all = cells[name];
    const { frame = 0, glow = 1, add = 0, tint = [1, 1, 1], a = 1 } = how;
    gl.picture(all[frame % all.length], (x0 + x1) / 2, (y0 + y1) / 2, Math.hypot(x1 - x0, y1 - y0), thick, Math.atan2(y1 - y0, x1 - x0), 0, glow, add, tint[0], tint[1], tint[2], a);
  }
  function effect(name, x, y, life, more) {
    if (effects.length < 520) effects.push({ name, x, y, vx: 0, vy: 0, turn: 0, spin: 0, from: 1, to: 1, t: 0, life, tint: [1, 1, 1], a: 1, add: 0, glow: 1, drag: 1, ...more });
  }
  function scatter(x, y, n, colours, speed, life = 0.6, name = 'petal') {
    for (let i = 0; i < n; i++) {
      const [a, v] = [Math.random() * TURN, speed * (0.4 + Math.random())];
      effect(name, x, y, life * (0.6 + Math.random() * 0.7), { vx: Math.cos(a) * v, vy: Math.sin(a) * v, turn: a, spin: 9 * (Math.random() - 0.5), from: 1, to: 0.2, tint: colours[i % colours.length], drag: 0.94, glow: 0.55 });
    }
  }

  /** What happened, as something to see. */
  function see(events, calm, busy, px, py) {
    const few = busy > 250 ? 2 : 4;
    for (const { type, x, y, how, more } of events) {
      if (type === 'fell') scatter(x, y - 6, more ? 22 : few, [BITS[how], [1, 1, 1]], more ? 210 : 100, 0.5);
      else if (type === 'pop') {
        const tint = POPS[more];
        effect('burst', x, y, 0.24, { from: (how / 80) * 0.35, to: how / 80, tint, add: 0.35, a: calm ? 0.45 : 0.8, turn: Math.random() * 3, lamp: calm ? 0 : how * 2 });
        if (busy < 700) scatter(x, y, 4, [tint, [1, 1, 1]], 170, 0.4, 'chip');
      } else if (type === 'bolt') effect('zap', x, y, 0.17, { line: [how, more], tint: [0.65, 0.97, 1], frame: Math.random() < 0.5 ? 1 : 0 });
      else if (type === 'puff') effect('burst', x, y, 0.16, { from: 0.1, to: how / 80, tint: [1, 0.88, 0.3], a: 0.7, turn: x });
      else if (type === 'thread') effect('bar', x, y, 0.13, { line: [how, more], thick: 2, tint: [1, 0.35, 0.6], a: 0.5 });
      else if (type === 'coin') effect('glint', x, y - 14, 0.35, { from: 0.4, to: 1.5, tint: [1, 0.85, 0.1], spin: 4 });
      else if (type === 'bell') effect('ring', x, y, 0.3, { from: 0.05, to: 0.5, tint: [0.7, 0.5, 1], a: 0.4 * how });
      else if (type === 'drum') {
        effect('dashes', x, y, 0.32, { from: (more / 100) * 0.35, to: more / 100, tint: [1, 0.72, 0.1], a: how, spin: 1.5 });
        scatter(x, y + 10, 5, [[1, 0.7, 0.1], [1, 0.3, 0.3]], 170, 0.35, 'chip');
      } else if (type === 'breath') effect('cone', x + Math.cos(how) * more * 0.5, y + Math.sin(how) * more * 0.5, 0.34, { from: (more / 200) * 0.5, to: more / 185, turn: how, tint: [0.66, 0.97, 1], a: 0.75, along: [Math.cos(how) * more, Math.sin(how) * more, x, y] });
      else if (type === 'winter') {
        effect('ring', x, y, 0.4, { from: 0.2, to: more / 100, tint: [0.66, 0.97, 1] });
        for (let i = 0; i < 16; i++) effect('flake', x, y, 0.5, { vx: Math.cos(i * 0.393) * more * 2, vy: Math.sin(i * 0.393) * more * 2, tint: [0.75, 0.98, 1], spin: 3 });
      } else if (type === 'bite') scatter(x, y, 4, [[1, 0.45, 0.1], [1, 0.95, 0.6]], 130, 0.3, 'chip');
      else if (type === 'hurt') {
        shake = calm ? 0 : 7;
        // A line from what did it, and a ring round it.
        effect('zap', x, y, 0.4, { line: [px, py], tint: [1, 0.15, 0.35], thick: 26 });
        effect('ring', x, y, 0.45, { from: 0.1, to: 0.34, tint: [1, 0.15, 0.35] });
        scatter(x, y, 9, [[1, 0.12, 0.3], [1, 1, 1]], 190, 0.45, 'chip');
      } else if (type === 'mend') scatter(x, y, 10, [[0.78, 1, 0.1], [1, 1, 1]], 90, 0.8);
      else if (type === 'blend') {
        for (let i = 0; i < 4; i++) effect('ring', x, y, 0.7 + i * 0.25, { from: 0.1, to: 3.5 + i, tint: [[1, 0.35, 0.1], [0.78, 1, 0.1], [1, 0.18, 0.6], [0.16, 0.94, 1]][i] });
        effect('burst', x, y, 0.6, { from: 0.2, to: 3.4, tint: [1, 0.8, 0.2], a: calm ? 0.25 : 0.6, spin: 1 });
        scatter(x, y, 70, [[0.78, 1, 0.1], [1, 0.2, 0.6], [0.2, 0.95, 1], [1, 0.82, 0.1]], 520, 1.3);
        shake = calm ? 0 : 9;
      } else if (type === 'level' || type === 'gift') {
        effect('ring', x, y, 0.6, { from: 0.1, to: 2, tint: [0.78, 1, 0.1] });
        scatter(x, y, 18, [[0.78, 1, 0.1], [1, 0.2, 0.6], [0.2, 0.95, 1]], 240, 0.8);
      } else if (type === 'chime') effect('ring', x, y, 0.7, { from: 0.1, to: 4.5, tint: [0.2, 0.95, 1] });
      else if (type === 'flash') effect('ring', x, y, 0.4, { from: 0.4, to: 1.9, tint: [0.6, 1, 1], lamp: calm ? 0 : 420 });
      else if (type === 'slam' || type === 'struck') {
        shake = calm ? 0 : type === 'slam' ? 11 : 5;
        scatter(x, y, type === 'slam' ? 24 : 8, [[1, 0.72, 0.1], [1, 0.3, 0.3], [1, 1, 1]], 260, 0.6, 'chip');
      } else if (type === 'found') effect('ring', x, y, 0.5, { from: 0.9, to: 0.5, tint: [1, 0.15, 0.35] });
      else if (type === 'stared') shake = calm ? 0 : 9;
      else if (type === 'swoop') for (let i = 0; i < 8; i++) effect('glint', x, y, 0.4, { vx: (Math.random() - 0.5) * 200, vy: (Math.random() - 0.5) * 200, tint: [1, 0.7, 0.9] });
      else if (type === 'fallen' || type === 'dawn') {
        for (const colours of [[[1, 0.18, 0.6], [1, 0.85, 0.12]], [[0.2, 0.95, 1], [0.78, 1, 0.1]]]) scatter(x, y, 60, colours, 380, 1.8);
        effect('ring', x, y, 1, { from: 0.2, to: 6, tint: [1, 1, 1] });
        shake = calm ? 0 : 12;
      } else if (type === 'out') scatter(x, y, 40, [[1, 0.6, 0.1], [1, 0.95, 0.65]], 150, 1.6);
    }
  }

  /** Puts something in the row of the screen its feet are in, so that what is nearer is drawn over what is behind. */
  function stand(sort, x, y, a, b) {
    if (queued >= LOTS) return;
    const row = clamp(Math.floor(((y + half[1] + 30) / (half[1] * 2 + 90)) * ROWS), 0, ROWS - 1);
    const i = queued++;
    sorts[i] = sort;
    places.set([x, y, a, b], i * 4);
    nexts[i] = heads[row];
    heads[row] = i;
  }

  return {
    see,
    resize,
    get scale() {
      return scale;
    },
    finish: gl.finish,
    get count() {
      return gl.count;
    },
    forget() {
      effects.length = 0;
      shake = 0;
    },
    /** Draws the run `alpha` of the way into its next step, `dt` seconds after the last frame. */
    draw(s, alpha, dt, calm) {
      clock += dt;
      const { p, c } = s;
      const jolt = shake > 0.2 ? shake : 0;
      shake *= Math.exp(-dt * 9);
      const px = lerp(p.px, p.x, alpha);
      const py = lerp(p.py, p.y, alpha);
      const ex = px + jolt * Math.sin(clock * 71);
      const ey = py + jolt * Math.cos(clock * 83);
      const [ox, oy] = [px - ex, py - ey];
      const [W, H] = half;
      const seen = (x, y, room) => x > -W - room && x < W + room && y > -H - room && y < H + room;
      gl.clear();
      queued = 0;
      heads.fill(-1);

      // ---- light ----
      const dawn = s.dawn ? clamp((s.time + alpha / 60 - s.dawn) / 4, 0, 1) : 0;
      const dark = colourAt(s.time).map((v, i) => lerp(v, [1.16, 1.1, 1.12][i], dawn));
      const life = p.hp / p.max;
      if (dawn > 0.1 && dawn <= 1 && !s.over) for (let k = 0; k < 2; k++) effect('petal', ex + (Math.random() * 2 - 1) * half[0], ey + (Math.random() * 2 - 1.2) * half[1], 1.6, { vx: 20, vy: 60, spin: 3, tint: [[1, 0.2, 0.55], [1, 0.82, 0.1], [0.78, 1, 0.1], [0.2, 0.95, 1]][Math.floor(Math.random() * 4)], from: 0.3, to: 1.5, glow: 0.9 });
      light += ((s.over === 'out' ? 0 : 0.56 + 0.44 * life) - light) * Math.min(1, dt * 5);
      const flicker = calm ? 1 : 1 + 0.02 * Math.sin(clock * 11) + 0.015 * Math.sin(clock * 27);
      const far = 232 * s.m.light * light * flicker;
      const glow = lerp(1, 0.25, dawn);
      gl.lamp(0.42 * glow, ox, oy, far * 1.25, 0, 1.75 * glow, 1.22 * glow * (0.6 + 0.4 * life), 0.5 * glow, 1);
      gl.lamp(0, ox, oy, far * 0.6, 0, 0.3 * glow, 0.32 * glow, 0.2 * glow, 1);
      const shade = lerp(0.92, 0.25, dawn);
      /** The shadow of something `r` wide and `tall`, away from the lantern. */
      const shadow = (x, y, r, tall) => {
        const d = Math.hypot(x, y);
        if (d < far * 1.3 + 40 && d > 4) gl.lamp(1, x, y, tall * (0.5 + d / 90), r, dark[0], dark[1], dark[2], shade);
      };

      // ---- what stands: stones and trees, plants, creatures, foxes, the bearer ----
      for (let gy = Math.floor((ey - H - 20) / SQUARE); gy <= (ey + H + 90) / SQUARE; gy++)
        for (let gx = Math.floor((ex - W - 60) / SQUARE); gx <= (ex + W + 60) / SQUARE; gx++) {
          const it = standing(s.first, gx, gy);
          if (!it) continue;
          const [x, y] = [it.x - ex, it.y - ey];
          shadow(x, y, it.r, 105);
          stand(1, x, y, it.sort, it.flip ? 1 : 0);
        }
      for (const stone of s.stones) {
        if (stone.own) continue;
        shadow(stone.x - ex, stone.y - ey, stone.r * stone.up, 105);
        stand(5, stone.x - ex, stone.y - ey, stone.up, 0);
      }
      const plot = 104;
      for (let gy = Math.floor((ey - H) / plot); gy <= (ey + H + 20) / plot; gy++)
        for (let gx = Math.floor((ex - W - 20) / plot); gx <= (ex + W + 20) / plot; gx++) {
          const next = dice(s.first ^ 0x55aa, gx, gy);
          if (next() < 0.4) continue;
          const [x, y] = [(gx + next()) * plot - ex, (gy + next()) * plot - ey];
          put(PLANTS[Math.floor(next() * 4)], x, y - 12, { size: 0.8 + next() * 0.5, foot: 14, turn: Math.sin(clock * 1.3 + gx * 2 + gy) * 0.05 });
        }
      for (let i = 0; i < c.n; i++) {
        const x = lerp(c.px[i], c.x[i], alpha) - ex;
        const y = lerp(c.py[i], c.y[i], alpha) - ey;
        if (!seen(x, y, 90)) continue;
        const kind = KINDS[c.kind[i]];
        const big = c.crown[i] ? 1.8 : 1;
        if (kind.move !== 'great') shadow(x, y + kind.r * 0.4, kind.r * 0.85 * big, 26 * big);
        else if (s.great?.here && s.great.mode !== 'swoop') shadow(x, y + 20, kind.r * 0.8, 60);
        stand(0, x, y, i, 0);
      }
      for (let i = 0; i < s.foxes.n; i++) stand(3, lerp(s.foxes.px[i], s.foxes.x[i], alpha) - ex, lerp(s.foxes.py[i], s.foxes.y[i], alpha) - ey, i, 0);

      // ---- the ground's own: brambles, what there is to gather ----
      const { patches, sparks } = s;
      for (let i = 0; i < patches.n; i++) {
        const grown = Math.min(1, (patches.last[i] - patches.life[i]) * 4);
        const size = ((patches.size[i] * 2) / 128) * 1.08 * grown;
        put('briar', patches.x[i] - ex, patches.y[i] - ey, { size, turn: (patches.x[i] * 7) % 6, a: 0.78 * Math.min(1, patches.life[i] * 2.5), tint: patches.blend[i] ? [1.3, 0.8, 1.1] : undefined, glow: 0.15 });
      }
      const missed = [];
      const lying = [];
      for (let i = 0; i < sparks.n; i++) {
        const x = lerp(sparks.px[i], sparks.x[i], alpha) - ex;
        const y = lerp(sparks.py[i], sparks.y[i], alpha) - ey;
        const sort = sparks.sort[i];
        if (!seen(x, y, 10)) {
          if (sort) missed.push([sort, x, y]);
          continue;
        }
        const hover = Math.sin(clock * 4 + i) * 1.6;
        if (sort) lying.push([sort, x, y + hover]);
        else put(sparks.worth[i] >= 6 ? 'rich' : 'spark', x, y + hover, { glow: 0.5, size: 0.85 + Math.min(0.5, sparks.worth[i] * 0.03) });
      }
      const { rings } = s;
      for (let i = 0; i < rings.n; i++) put('ring', ox, oy, { size: rings.r[i] / 93, tint: [0.7, 0.5, 1], glow: 1, a: rings.back[i] ? 0.4 : 0.55 * (1 - (rings.r[i] / rings.size[i]) * 0.6) });
      put('ring', ox, oy + 13, { wide: 0.19, size: 0.11, tint: [0.78, 1, 0.1], glow: 1, a: 0.9 });

      // ---- everything on its feet, from the back to the front ----
      for (let row = 0; row < ROWS; row++)
        for (let k = heads[row]; k >= 0; k = nexts[k]) {
          const [x, y, a, b] = [places[k * 4], places[k * 4 + 1], places[k * 4 + 2], places[k * 4 + 3]];
          const sort = sorts[k];
          if (sort === 0) creature(s, a, x, y, calm);
          else if (sort === 1) {
            const { h: tall } = PICTURES[PROPS[a]];
            // What would hide the bearer, or a great creature, is seen through.
            const near = (at, room) => Math.abs(x - at.x + ex) < room && y > at.y - ey - 20 && y < at.y - ey + tall + 50;
            const hides = near({ x: px, y: py }, 95) || (s.great && near({ x: s.great.x, y: s.great.y - 60 }, 130));
            put(PROPS[a], x, y + 12 - tall / 2, { foot: tall / 2 - 8, flip: !!b, a: hides ? 0.42 : 1 });
          } else if (sort === 3) {
            const v = s.foxes.vx[a];
            put('fox', x, y - 10, { frame: Math.floor(clock * 9) % 2, flip: v < 0, glow: 0.8 });
          } else {
            const { h: tall } = PICTURES.stone;
            put('stone', x, y + 12 - (tall * a) / 2, { size: a, wide: 1, foot: 24, tint: [1.1, 1.1, 1.1] });
          }
        }

      // What is worth a walk is never hidden behind anything.
      for (const [sort, x, y] of lying) {
        gl.lamp(0, x, y, 90, 0, 1, 0.7, 0.9, 0.8);
        put('glint', x, y, { size: 2 + Math.sin(clock * 3) * 0.3, turn: clock, tint: [1, 0.95, 0.5], glow: 1, a: 0.45 });
        put(['', 'oil', 'gift', 'chime'][sort], x, y, { glow: 0.7 });
      }

      // ---- in the air: tools, shots, effects ----
      s.tools.forEach((tool) => tools(s, tool, ox, oy, ex, ey, alpha));
      const { bolts, shots } = s;
      for (let i = 0; i < bolts.n; i++) {
        const x = lerp(bolts.px[i], bolts.x[i], alpha) - ex;
        const y = lerp(bolts.py[i], bolts.y[i], alpha) - ey;
        if (!seen(x, y, 40)) continue;
        if (bolts.sort[i] === 0) {
          gl.lamp(0, x, y, 44, 0, 0.9, 0.75, 0.3, 0.9);
          put('fly', x, y, { glow: 1, turn: Math.sin(clock * 20 + i) * 0.2, tint: bolts.blend[i] ? [1.3, 0.7, 0.4] : undefined });
        } else if (bolts.sort[i] === 1) {
          gl.lamp(0, x, y, 90, 0, 0.7, 0.75, 1, 0.8);
          put('sickle', x, y, { size: (bolts.size[i] * 2) / 56, turn: clock * 17, glow: 1, a: 0.85 });
        } else {
          const t = 1 - bolts.life[i] / bolts.t[i];
          const lift = Math.sin(t * Math.PI) * 90;
          gl.lamp(0, x, y - lift, 70, 0, 1, 0.6, 0.3, 0.9);
          put('rocket', x, y - lift, { turn: Math.atan2(bolts.vy[i] - Math.cos(t * Math.PI) * 280, bolts.vx[i]) + Math.PI / 2, glow: 1 });
        }
      }
      for (let i = effects.length - 1; i >= 0; i--) {
        const e = effects[i];
        e.t += dt;
        if (e.t >= e.life) {
          effects[i] = effects[effects.length - 1];
          effects.pop();
          continue;
        }
        const t = e.t / e.life;
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        e.vx *= e.drag;
        e.vy *= e.drag;
        e.turn += e.spin * dt;
        const [x, y] = [e.x - ex, e.y - ey];
        if (e.lamp) gl.lamp(0, x, y, e.lamp, 0, ...e.tint, (1 - t) * 0.9);
        if (e.line) line(e.name, x, y, e.line[0] - ex, e.line[1] - ey, e.thick ?? 20 * (1 - t * 0.6), { tint: e.tint, frame: e.frame });
        else put(e.name, x, y, { size: lerp(e.from, e.to, e.name === 'petal' || e.name === 'chip' ? t : 1 - (1 - t) ** 2), turn: e.turn, tint: e.tint, a: e.a * Math.min(1, (1 - t) * 2), add: e.add, glow: e.glow });
      }
      for (const z of s.zones) if (z.hand && z.done) put('hand', z.x - ex, z.y - ey - 24, { glow: 0.9, size: 1.1 });
      // Over the crowd and over the tools' own show: you never lose sight of yourself, nor of what is shot at you.
      bearer(s, ox, oy, calm, life);
      for (let i = 0; i < shots.n; i++) {
        const x = lerp(shots.px[i], shots.x[i], alpha) - ex;
        const y = lerp(shots.py[i], shots.y[i], alpha) - ey;
        if (!seen(x, y, 20)) continue;
        put('shot', x, y, { glow: 1, turn: clock * 5, size: 1 + Math.sin(clock * 12 + i) * 0.08 });
      }
      // What waits to be gathered out of sight, at the edge of the screen towards it.
      if (s.great?.here && !seen(s.great.x - ex, s.great.y - ey, -20)) missed.push([4, s.great.x - ex, s.great.y - ey]);
      // One mark for each sort, for the nearest of it; oil only for who needs it.
      const near = missed.sort((a, b) => Math.hypot(a[1], a[2]) - Math.hypot(b[1], b[2])).filter(([sort], i) => (sort !== 1 || life < 0.7) && missed.findIndex((it) => it[0] === sort) === i);
      for (const [sort, x, y] of near) {
        const k = Math.min((W - 24) / Math.abs(x), (H - 96 / zoom) / Math.abs(y));
        put('dot', x * k, y * k, { size: 1.5, tint: [0.09, 0.02, 0.25], glow: 1 });
        put('ring', x * k, y * k, { size: 0.24, tint: sort > 3 ? [1, 0.18, 0.45] : [0.78, 1, 0.1], glow: 1 });
        put(['', 'oil', 'gift', 'chime', s.great?.id][sort], x * k, y * k, { size: sort > 3 ? 0.17 : 0.8 + Math.sin(clock * 5) * 0.06, glow: 1 });
      }

      gl.draw({ half, eye: [ex, ey], night: dark, dawn, zones: warnings(s, ex, ey, alpha), clock: calm ? 0 : clock * 0.6 });
    },
  };

  function warnings(s, ex, ey, alpha) {
    const out = [];
    for (const z of s.zones) {
      const t = z.t + alpha / 60;
      const it = { x: z.x - ex, y: z.y - ey, part: Math.min(1, t / z.dur), done: z.done && z.bite ? 1 - clamp((t - z.dur) / 0.28, 0, 1) : 0 };
      if (z.done && !z.bite) continue;
      if (z.shape === 'circle') out.push({ ...it, what: 0, a: z.r });
      if (z.shape === 'lane') out.push({ ...it, what: 1, a: z.a, b: z.length, c: z.w });
      if (z.shape === 'stare') out.push({ ...it, what: 2, stones: s.stones.map((stone) => [stone.x - ex, stone.y - ey, stone.r + 3]).sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1])) });
    }
    for (const wave of s.waves) if (wave.r > 0) out.push({ x: wave.x - ex, y: wave.y - ey, what: 3, a: wave.r + (wave.v * alpha) / 60, gaps: wave.gaps, half: wave.half });
    return out;
  }

  function creature(s, i, x, y, calm) {
    const { c } = s;
    const kind = KINDS[c.kind[i]];
    const flash = c.flash[i] > 0 && !calm ? 1 + c.flash[i] * 0.4 : 0;
    if (kind.move === 'great') return great(s, i, x, y, flash);
    const { h: tall } = PICTURES[kind.id];
    const big = c.crown[i] ? 1.8 : 1;
    const t = clock * (kind.speed / 14) + c.seed[i] * 9;
    const bob = Math.sin(t * 2) * 0.05;
    let [lift, size, wide, turn] = [0, big * (1 + bob), big * (1 - bob), Math.sin(t) * 0.07];
    if (kind.move === 'hop') {
      const k = c.t[i] % 0.95;
      lift = k < 0.48 ? Math.sin((k / 0.48) * Math.PI) * 14 : 0;
      size *= k < 0.48 ? 1.08 : 0.94;
    }
    if (kind.move === 'flutter') lift = 9 + Math.sin(t * 1.5) * 4;
    if (kind.move === 'charge') {
      if (c.mode[i] === 1) {
        x += Math.sin(clock * 60) * 1.6;
        for (let k = 1; k < 4; k++) put('glint', x + c.ax[i] * k * 26, y + c.ay[i] * k * 26, { size: 0.5, glow: 1, a: 0.95 });
      }
      turn = c.mode[i] === 2 ? clock * 16 : turn;
    }
    if (kind.move === 'spit' && c.mode[i] === 1) wide = size = big * (1 + c.t[i] * 0.4);
    let tint;
    if (c.freeze[i] > 0) tint = [0.5, 0.95, 1.6];
    else if (c.chill[i] > 0) tint = [0.62, 0.86, 1.35];
    else if (c.burnT[i] > 0) tint = [1.5, 0.95, 0.5];
    const frame = c.freeze[i] > 0 ? 0 : Math.floor(t) % 2;
    put(kind.id, x, y - lift - 4, { frame, size, wide, turn, foot: tall * 0.35 * big + lift, flip: s.p.x < c.x[i], glow: Math.max(flash, c.freeze[i] > 0 ? 0.4 : c.burnT[i] > 0 ? 0.3 : 0), tint });
    if (c.crown[i]) {
      put('crown', x, y - lift - tall * 0.95, { glow: 1, size: 1.1 });
      put('bar', x, y + tall * 0.85, { wide: 1.4, size: 0.9, tint: [0.09, 0.02, 0.25], glow: 1 });
      const left = clamp(c.hp[i] / c.max[i], 0, 1);
      put('bar', x - (1 - left) * 21, y + tall * 0.85, { wide: 1.32 * left, size: 0.55, tint: [1, 0.82, 0.12], glow: 1 });
    }
  }

  function great(s, i, x, y, flash) {
    const g = s.great;
    if (!g) return;
    const breath = 1 + Math.sin(clock * 2.4) * 0.025;
    const open = g.open > 1;
    if (open) {
      gl.lamp(0, x, y, 220, 0, 1.3, 0.9, 0.5, 1);
      for (let k = 0; k < 6; k++) put('glint', x + Math.cos(clock * 1.4 + k * 1.047) * 84, y + Math.sin(clock * 1.4 + k * 1.047) * 70, { size: 0.9, glow: 1, tint: [0.78, 1, 0.1] });
    } else gl.lamp(0, x, y, 190, 0, 0.9, 0.2, 0.7, 0.9);
    // A little of the light on it is always its own: it is seen wherever it is.
    const glow = flash ? 0.62 : 0.42;
    if (g.id === 'velvet') {
      const flying = g.mode === 'swoop' && g.t > g.dur;
      put('velvet', x, y - 10, { frame: open ? 2 : flying ? 1 : Math.floor(clock * 5) % 2, size: breath * (g.mode === 'dust' && g.t < 0.7 ? 1.1 : 1), turn: flying ? g.a + Math.PI / 2 : 0, foot: 30, glow });
    } else if (g.id === 'warden') {
      const hang = g.rage ? 0.75 : 0.95;
      let lift = 0;
      if (g.mode === 'leap' && g.t < hang + 0.7) lift = 900 * Math.min(1, g.t * 4) * Math.min(1, Math.max(0, (hang + 0.7 - g.t) * 5));
      if (g.mode === 'leap' && g.t < hang + 0.7) put('dot', x, y + 26, { wide: 3.4, size: 1.7, tint: [0.09, 0.02, 0.25], a: 0.75, glow: 1 });
      const squash = g.mode === 'leap' && g.t > hang + 0.7 ? 1 - 0.25 * Math.exp(-(g.t - hang - 0.7) * 9) : breath;
      put('warden', x, y - 24 - lift, { frame: open ? 1 : 0, size: squash, wide: 2 - squash, turn: open ? Math.sin(clock * 5) * 0.03 : 0, foot: 50, glow });
    } else {
      const wide = open || g.mode === 'stare' && g.count ? 2 : g.mode === 'stare' || g.mode === 'inhale' ? 1 : 0;
      put('dark', x, y - 10, { frame: wide, size: breath * 1.05, turn: Math.sin(clock * 0.7) * 0.08, foot: 40, glow });
    }
  }

  function bearer(s, x, y, calm, life) {
    const { p } = s;
    const step = p.moving ? Math.floor(clock * 8) % 2 : 0;
    const left = p.fx < -0.15;
    const back = p.fy < -0.5 && p.moving;
    const blink = p.hurt > 0 && p.hurt < 1 && !calm && Math.floor(clock * 6) % 2 === 0;
    const side = left ? -1 : 1;
    const bob = p.moving ? Math.abs(Math.sin(clock * 12.5)) * 2.5 : Math.sin(clock * 2.5) * 0.7;
    if (s.over === 'out') return put('bearer', x, y - 6, { turn: 1.4, foot: 10, glow: 0.2 });
    const lamp = () => {
      const swing = Math.sin(clock * (p.moving ? 9 : 2.4)) * (p.moving ? 0.22 : 0.08);
      line('bar', x + side * 6, y - 6 - bob, x + side * 19, y - 23 - bob, 3, { tint: [0.55, 0.2, 0.9] });
      put(`lantern-${s.lantern}`, x + side * 19, y - 12 - bob, { turn: swing, glow: 1, size: 0.92 + 0.12 * life });
    };
    if (back) lamp();
    put(back ? 'bearerBack' : 'bearer', x, y - 8 - bob, { frame: step, flip: left, glow: blink ? 1.7 : 0.75, foot: 12 });
    if (!back) lamp();
    if (life < 0.999) {
      put('bar', x, y + 24, { wide: 1.62, size: 1.5, tint: [1, 0.97, 0.87], glow: 1 });
      put('bar', x, y + 24, { wide: 1.5, size: 1.05, tint: [0.09, 0.02, 0.25], glow: 1 });
      put('bar', x - (1 - life) * 24, y + 24, { wide: 1.5 * life, size: 1.05, tint: life > 0.5 ? [0.78, 1, 0.1] : life > 0.28 ? [1, 0.7, 0.05] : [1, 0.25, 0.35], glow: 1 });
    }
  }

  function tools(s, tool, x, y, ex, ey, alpha) {
    const { m } = s;
    if (tool.id === 'kite' && tool.kite) {
      const t = tool.kite;
      const [kx, ky] = [lerp(t.px, t.x, alpha) - ex, lerp(t.py, t.y, alpha) - ey];
      const turn = Math.atan2(ky - y, kx - x) + Math.PI / 2;
      const size = (stat(tool, 'size') * s.reach) / 34;
      for (let k = t.tail.length - 2 - (t.tail.length % 4); k >= 4; k -= 4) put('tail', t.tail[k] - ex, t.tail[k + 1] - ey, { size: size * 0.8, glow: 0.9, turn: k + clock });
      line('bar', x, y - 8, kx, ky, 1.8, { tint: [1, 0.97, 0.85], a: 0.9 });
      put('kite', kx, ky, { size, turn, glow: 0.95 });
      if (m.echo) put('kite', 2 * x - kx, 2 * y - ky, { size: size * 0.8, turn: turn + Math.PI, glow: 1, a: 0.5 });
    }
    if (tool.id === 'carp') {
      const n = stat(tool, 'count');
      const size = (stat(tool, 'size') * s.reach) / 17;
      const out = 66 * s.reach;
      const ring = (many, r, turn, a) => {
        for (let i = 0; i < many; i++) {
          const at = turn + (i * TURN) / many;
          const ahead = tool.turn > 0 && turn >= 0 ? 1 : -1;
          put('carp', x + Math.cos(at) * r, y + Math.sin(at) * r, { size, frame: Math.floor(clock * 7 + i) % 2, turn: at + (ahead * Math.PI) / 2, glow: 1, a });
        }
      };
      const turn = tool.turn ?? 0;
      ring(n, out, turn, 1);
      if (blended(tool)) ring(n, out * 1.65, -turn * 0.8, 1);
      if (m.echo) ring(Math.ceil(n / 2), out * (blended(tool) ? 2.2 : 1.6), -turn, 0.5);
      gl.lamp(0, x, y, out * 1.8, 0, 0.5, 0.25, 0.05, 1);
    }
    if (tool.id === 'beam') {
      const long = stat(tool, 'length') * s.reach;
      const size = stat(tool, 'size') * s.reach;
      const beam = (a, k) => {
        gl.lamp(2, x, y, long, a, 1.5, 1.25, 0.45, k);
        for (const [thick, bright] of [[2, 0.1], [0.8, 0.2]]) line('bar', x, y, x + Math.cos(a) * long, y + Math.sin(a) * long, size * thick, { add: 1, a: bright * k, tint: [1, 0.85, 0.35] });
      };
      const n = blended(tool) ? 3 : 1;
      for (let i = 0; i < n; i++) beam((tool.turn ?? 0) + (i * TURN) / 3, 1);
      if (m.echo) beam((tool.turn ?? 0) + (n === 3 ? Math.PI / 3 : Math.PI), 0.5);
    }
  }
}
export { MOST };
