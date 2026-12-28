// Nothing on the screen may flash more than three times a second: it can bring on a seizure. An explosion on an explosion would,
// so the world is watched in tiles of 16 by 16 cells, and one that has begun to flash is drawn through a haze: its own light of
// the last second, evened out, as a camera with its shutter open sees it. It clears once the tile has calmed down.
import { HEIGHT, WIDTH } from './engine.js';

const TILE = 16;
export const ACROSS = WIDTH / TILE;
export const DOWN = HEIGHT / TILE;
const COUNT = ACROSS * DOWN;
/** A turn, from lighter to darker or back, counts from this much on; WCAG 2.3.1 has a tenth. */
const TURN = 0.08;
/** This many turns in a second, two flashes, and the haze comes. */
const TURNS = 4;
/** How much of the light's change may be left in the haze. */
const LEFT = 0.045;
/** How fast its colour follows, and how slowly it clears, in milliseconds. */
const FOLLOWS = 700;
const CLEARS = 1500;

const linear = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2.2);
/** What the light of a tile gives to those beside it, as screen.js spreads it. */
const SPREAD = [0.02, 0.23, 0.55, 0.23, 0.02];

export function createHaze() {
  /** A texel for each tile: the haze's colour, and how much of the picture is seen through it. */
  const texels = new Uint8Array(COUNT * 4);
  const mean = new Float32Array(COUNT * 3);
  const shine = new Float32Array(COUNT * 3);
  const across = new Float32Array(COUNT * 3);
  const slow = new Float32Array(COUNT * 3);
  const clear = new Float32Array(COUNT);
  /** The light at the last turn, the way it goes since, and the most and least of late. */
  const from = new Float32Array(COUNT);
  const way = new Int8Array(COUNT);
  const high = new Float32Array(COUNT);
  const low = new Float32Array(COUNT);
  const until = new Float64Array(COUNT);
  let turns = [];
  let last = 0;
  let fresh = true;

  /** Each tile's colour, its light on the air about it included: every other cell is enough. */
  function look(pixels) {
    for (let t = 0; t < COUNT; t++) {
      const start = ((t / ACROSS) | 0) * TILE * WIDTH + (t % ACROSS) * TILE;
      let r = 0, g = 0, b = 0, sr = 0, sg = 0, sb = 0;
      for (let y = 0; y < TILE; y++)
        for (let x = y & 1; x < TILE; x += 2) {
          const p = (start + y * WIDTH + x) * 4;
          r += linear[pixels[p]];
          g += linear[pixels[p + 1]];
          b += linear[pixels[p + 2]];
          const a = pixels[p + 3] & 127;
          if (!a) continue;
          sr += linear[pixels[p]] * a;
          sg += linear[pixels[p + 1]] * a;
          sb += linear[pixels[p + 2]] * a;
        }
      mean.set([r / 128, g / 128, b / 128], t * 3);
      shine.set([sr / 16256, sg / 16256, sb / 16256], t * 3);
    }
    for (const [to, of, step, size] of [[across, shine, 1, ACROSS], [null, across, ACROSS, DOWN]])
      for (let t = 0; t < COUNT; t++) {
        const at = step === 1 ? t % ACROSS : (t / ACROSS) | 0;
        for (let c = 0; c < 3; c++) {
          let sum = 0;
          for (let d = -2; d <= 2; d++) if (at + d >= 0 && at + d < size) sum += of[(t + d * step) * 3 + c] * SPREAD[d + 2];
          if (to) to[t * 3 + c] = sum;
          else mean[t * 3 + c] += sum;
        }
      }
  }

  return {
    texels,
    /** Looks at the picture of this moment, in milliseconds. True while there is haze anywhere. */
    update(pixels, now) {
      look(pixels);
      const passed = Math.min(100, now - last);
      last = now;
      let any = false;
      for (let t = 0; t < COUNT; t++) {
        const light = Math.min(1, 0.2126 * mean[t * 3] + 0.7152 * mean[t * 3 + 1] + 0.0722 * mean[t * 3 + 2]);
        if (fresh) {
          slow.set(mean.subarray(t * 3, t * 3 + 3), t * 3);
          from[t] = high[t] = low[t] = light;
          way[t] = 0;
          clear[t] = 1;
          until[t] = 0;
          turns[t] = [];
        }
        const change = light - from[t];
        if (change * way[t] > 0) from[t] = light;
        else if (Math.abs(change) >= TURN) {
          from[t] = light;
          way[t] = Math.sign(change);
          turns[t].push(now);
        }
        while (turns[t].length && turns[t][0] < now - 1000) turns[t].shift();
        const slack = passed / 1000;
        high[t] = Math.max(light, high[t] - (high[t] - light) * slack);
        low[t] = Math.min(light, low[t] + (light - low[t]) * slack);
        if (turns[t].length >= TURNS) until[t] = now + 1000;
        if (now < until[t]) clear[t] = Math.min(clear[t], LEFT / Math.max(LEFT, high[t] - low[t]));
        else clear[t] = Math.min(1, clear[t] + passed / CLEARS);
        any ||= clear[t] < 1;
        for (let c = t * 3; c < t * 3 + 3; c++) slow[c] += (mean[c] - slow[c]) * Math.min(1, passed / FOLLOWS);
      }
      fresh = false;
      // As thick as in the thickest beside it, so that it is nowhere thinner than it has to be where the tiles run together.
      for (let t = 0; t < COUNT; t++) {
        const [x, y] = [t % ACROSS, (t / ACROSS) | 0];
        let least = 1;
        for (let j = Math.max(0, y - 1); j <= Math.min(DOWN - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(ACROSS - 1, x + 1); i++) least = Math.min(least, clear[j * ACROSS + i]);
        for (let c = 0; c < 3; c++) texels[t * 4 + c] = Math.min(255, 255 * slow[t * 3 + c] ** (1 / 2.2));
        texels[t * 4 + 3] = 255 * least;
      }
      return any;
    },
    /** For another world, whose first picture is no flash. */
    reset() {
      fresh = true;
      turns = [];
    },
  };
}
