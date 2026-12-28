// The ground the night happens on: standing stones and trees, the same for the same run, wherever you walk. They stop
// feet, throw shadows, and are what you hide behind when the Last Dark looks at you.

/** Each square of this side has at most one, far enough from its edges that a body meets only its own square's. */
export const SQUARE = 230;
const EDGE = 52;

/** A few numbers from 0 to 1 that belong to a square. */
export function dice(seed, gx, gy) {
  let h = Math.imul(gx ^ 0x5bd1e995, 0x27d4eb2d) ^ Math.imul(gy ^ 0x1b873593, 0x165667b1) ^ seed;
  const next = () => {
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h = Math.imul(h ^ (h >>> 13), 0x297a2d39);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
  return next;
}

let [keptSeed, kept] = [NaN, new Map()];
/** What stands in a square: `{ x, y, r, sort }`, sort 0 a stone, 1 a tree, 2 a giant fern; or null. */
export function standing(seed, gx, gy) {
  if (seed !== keptSeed || kept.size > 4000) [keptSeed, kept] = [seed, new Map()];
  const key = gx * 65536 + gy;
  let it = kept.get(key);
  if (it !== undefined) return it;
  const next = dice(seed, gx, gy);
  // None where a run begins.
  it = (gx === 0 || gx === -1) && (gy === 0 || gy === -1) ? null : next() < 0.5 ? null : {};
  if (it) {
    it.x = gx * SQUARE + EDGE + next() * (SQUARE - 2 * EDGE);
    it.y = gy * SQUARE + EDGE + next() * (SQUARE - 2 * EDGE);
    it.sort = Math.floor(next() * 3);
    it.r = [21, 14, 13][it.sort];
    it.flip = next() < 0.5;
  }
  kept.set(key, it);
  return it;
}
export const at = (seed, x, y) => standing(seed, Math.floor(x / SQUARE), Math.floor(y / SQUARE));

/** Whether something round stands between an eye and a point, so that the point is in its shade. */
export function shaded(stones, ex, ey, x, y) {
  const [dx, dy] = [x - ex, y - ey];
  const far = Math.hypot(dx, dy) || 1;
  return stones.some((stone) => {
    const along = ((stone.x - ex) * dx + (stone.y - ey) * dy) / far;
    const off = Math.abs((stone.x - ex) * dy - (stone.y - ey) * dx) / far;
    return along > 0 && along < far && off < stone.r + 3;
  });
}
