// The simulation as the rest of the app sees it: sim.ts, compiled, with the tables of substances.js in its memory. No page and
// no clock in here: the tests run it in Node as the app runs it on a phone.
import { MEETINGS, NUMBER, SUBSTANCES } from './substances.js';
import { WASM } from './sim.wasm.js';

export const WIDTH = 208;
export const HEIGHT = 288;
/** Ticks a second. */
export const HZ = 60;

export const SOUNDS = ['hiss', 'fizz', 'crack', 'glop', 'bang', 'burn', 'splash', 'zap', 'grow'];

/** °C as the simulation holds it: eighths of a degree from 20. */
export const heat = (celsius) => Math.round((celsius - 20) * 8);
export const celsius = (t) => t / 8 + 20;

/** How much pressure one unit of `breaks` in substances.js is. */
const CRUSH = 16;
const NEVER = 32000;

/** Compiles the module. It takes a few milliseconds, once. */
export async function loadEngine() {
  const { instance } = await WebAssembly.instantiate(Uint8Array.from(atob(WASM), (c) => c.charCodeAt(0)), {});
  return createEngine(instance.exports);
}

/** @param {any} sim What sim.ts exports. */
export function createEngine(sim) {
  /** An exported constant: a WebAssembly.Global. */
  const at = (name) => sim[name].value ?? sim[name];
  const { buffer } = sim.memory;
  const i32 = (name, length) => new Int32Array(buffer, at(name), length);
  const u8 = (name, length) => new Uint8Array(buffer, at(name), length);

  // ---- the tables ----
  const props = i32('PROPS', 32 * 64);
  const PROPS = ['form', 'heavy', 'flow', 'hot', 'hotTo', 'hotMark', 'cold', 'coldTo', 'coldMark', 'ignite', 'flame', 'lasts', 'ashes', 'burnMark', 'break', 'breakTo', 'breakMark', 'start', 'fill', 'wire', 'social'];
  const set = (name, k, value) => (props[PROPS.indexOf(name) * 64 + k] = value);
  const carry = u8('CARRY', 64);
  const colors = u8('COLORS', 64 * 16 * 4);
  // What the book has a line for when it melts, sets, burns or breaks: the numbers of EVENTS in substances.js.
  const MARKS = {
    hotMark: { stone: 160, metal: 161, sand: 162, limestone: 163, water: 168 },
    coldMark: { steam: 164, water: 165, 'molten-glass': 166, lava: 167 },
    burnMark: { wood: 170, coal: 171, oil: 172, thermite: 173, plant: 174, bloom: 174, ant: 174, bee: 174, fish: 174, slime: 174, seed: 174 },
    breakMark: { glass: 175, stone: 176, limestone: 176, ice: 177 },
  };
  SUBSTANCES.forEach((s, k) => {
    set('form', k, s.form);
    set('heavy', k, s.heavy ?? 100);
    set('flow', k, s.flow ?? 0);
    set('hot', k, s.hot ? heat(s.hot[0]) : NEVER);
    set('hotTo', k, s.hot ? NUMBER[s.hot[1]] : 0);
    set('cold', k, s.cold ? heat(s.cold[0]) : -NEVER);
    set('coldTo', k, s.cold ? NUMBER[s.cold[1]] : 0);
    set('ignite', k, s.burns ? heat(s.burns.at) : 0);
    set('flame', k, s.burns ? heat(s.burns.heat) : 0);
    set('lasts', k, s.burns?.lasts ?? 0);
    set('ashes', k, s.burns?.ash ? NUMBER[s.burns.ash] : 0);
    set('break', k, s.breaks ? s.breaks[0] * CRUSH : 0);
    set('breakTo', k, s.breaks ? NUMBER[s.breaks[1]] : 0);
    set('start', k, heat(s.at ?? 20));
    set('fill', k, s.pour ?? 255);
    set('wire', k, s.wire ? 1 : 0);
    for (const [name, marks] of Object.entries(MARKS)) set(name, k, marks[s.id] ?? 0);
    carry[k] = (s.carries ?? 10) | (k === 0 ? 128 : 0);
    const [a, b] = s.colors.map((c) => [1, 3, 5].map((n) => parseInt(c.slice(n, n + 2), 16)));
    for (let shade = 0; shade < 16; shade++) {
      const pixel = (k * 16 + shade) * 4;
      for (let c = 0; c < 3; c++) colors[pixel + c] = Math.round(a[c] + ((b[c] - a[c]) * shade) / 15);
      colors[pixel + 3] = (s.glow ?? 0) | (s.form === 3 ? 128 : 0);
    }
  });

  const matrix = u8('MATRIX', 64 * 64);
  const rules = i32('RULES', 128 * 8);
  MEETINGS.forEach((m, n) => {
    const [a, b] = [NUMBER[m.a], NUMBER[m.b]];
    const sound = m.sound ? SOUNDS.indexOf(m.sound) : -1;
    const become = (to, from) => (to === null ? from : NUMBER[to]);
    const above = m.above === undefined ? -NEVER : heat(m.above);
    rules.set([Math.round(m.often * 65.536), become(m.toA, a), become(m.toB, b), (m.heat ?? 0) * 8, (m.push ?? 0) * CRUSH, above, sound, 0], (n + 1) * 8);
    if (!m.often) return;
    matrix[a * 64 + b] = n + 1;
    matrix[b * 64 + a] = (n + 1) | 128;
    set('social', a, 1);
    set('social', b, 1);
  });
  // A grain's shade as a built world starts with it: the same for the same place, and no pattern to the eye.
  u8('SHADES', 256).forEach((_, i, shades) => (shades[i] = (Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(i + 7, 0x85ebca6b)) >>> 24));

  // ---- what the app reads and keeps ----
  const seen = u8('SEEN', 256);
  const noises = i32('NOISE', 16);
  const mask = u8('MASK', 256 * 320);
  const state = u8('STATE', at('STATE_END') - at('STATE'));
  const herd = i32('HERD', 512);
  /** The picture: four bytes a cell, of which the last is its light, not how solid it is. */
  const pixels = u8('PIXELS', WIDTH * HEIGHT * 4);

  return {
    pixels,
    /** Runs a sixtieth of a second. Gives 0 when nothing in the world can change by itself any more. @type {() => number} */
    step: sim.step,
    /** Draws what has changed into `pixels`, and gives how many chunks that was. @type {() => number} */
    paint: sim.paint,
    /** Draws the heat of everything into `pixels` instead. `repaint` has the next `paint` draw all of it again. @type {() => void} */
    paintHeat: sim.paintHeat,
    repaint: () => sim.resume(),
    /** The pressure at a place, as `breaks` in substances.js has it. */
    pressureAt: (x, y) => Math.round(sim.pressAt(x, y) / CRUSH),
    /** @type {() => number} */
    hash: sim.hash,
    clear(seed = 1) {
      sim.clear(seed);
      seen.fill(0);
      noises.fill(0);
      mask.fill(0);
    },
    put: (x, y, k, data = 0, t = sim.startOf(k)) => sim.put(x, y, k, data, t),
    born: (k) => sim.dataOf(k),
    kindAt: (x, y) => sim.kindAt(x, y),
    dataAt: (x, y) => sim.dataAt(x, y),
    celsiusAt: (x, y) => celsius(sim.tempAt(x, y)),
    /** Fills along a line, and gives how many cells were filled: at most `most`. Air takes away. @type {(k: number, x0: number, y0: number, x1: number, y1: number, r: number, most: number) => number} */
    pour: (k, x0, y0, x1, y1, r, most = 1e9) => sim.pour(k, x0, y0, x1, y1, r, most),
    count: (k, [x, y, w, h] = [0, 0, WIDTH, HEIGHT]) => sim.count(k, x, y, w, h),
    mean: ([x, y, w, h], k = 0) => celsius(sim.mean(k, x, y, w, h)),
    /** Closes a rectangle to the brush, or opens it. */
    shut([x, y, w, h], closed = true) {
      for (let row = y; row < y + h; row++) mask.fill(closed ? 1 : 0, ((row + 16) << 8) + x + 16, ((row + 16) << 8) + x + 16 + w);
    },
    isShut: (x, y) => mask[((y + 16) << 8) + x + 16] === 1,
    /** Every ant, bee and fish: where it is, what it is, and its data, from which a picture knows which way it looks. */
    herd: () => Array.from({ length: sim.herd() }, (_, n) => ({ x: herd[n * 2] & 0xffff, y: herd[n * 2 + 1], k: (herd[n * 2] >> 16) & 255, data: herd[n * 2] >>> 24 })),
    /** How many bytes a snapshot is. */
    size: state.length,
    /** The whole state, to go back to with `restore`. */
    snapshot: () => state.slice(),
    restore(kept) {
      state.set(kept);
      sim.resume();
    },
    /** The numbers of what has happened since the last call, for the book. */
    finds() {
      const found = [];
      for (let n = 0; n < 256; n++) if (seen[n]) found.push(n);
      seen.fill(0);
      return found;
    },
    /** How often each of SOUNDS was made since the last call. */
    noises() {
      const made = noises.slice(0, SOUNDS.length);
      noises.fill(0);
      return made;
    },
  };
}
