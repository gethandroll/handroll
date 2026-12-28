// A die as a turned cube: which number lies on which side, and which is on top. One unit is the edge of a die, y is up, and
// a turn is a quaternion as [x, y, z, w]. The physics and the picture both read their sizes and numbers from here.

/** How round the edges are, for the eye and for the bounce. */
export const ROUND = 0.13;

/** Where each number's side faces on an unturned die. Opposite sides make seven, and 1, 2, 3 go round their corner as on a bought one. */
export const SIDES = { 1: [0, 1, 0], 2: [0, 0, 1], 3: [1, 0, 0], 4: [-1, 0, 0], 5: [0, 0, -1], 6: [0, -1, 0] };

/** The turn `b` and then the turn `a`. */
export const times = ([ax, ay, az, aw], [bx, by, bz, bw]) => [
  aw * bx + ax * bw + ay * bz - az * by,
  aw * by - ax * bz + ay * bw + az * bx,
  aw * bz + ax * by - ay * bx + az * bw,
  aw * bw - ax * bx - ay * by - az * bz,
];
const long = (q) => {
  const n = Math.hypot(...q);
  return q.map((x) => x / n);
};
/** How far up a side faces on a turned die: 1 is flat on top. */
const up = ([x, y, z, w], [a, b, c]) => 2 * (x * y + w * z) * a + (1 - 2 * (x * x + z * z)) * b + 2 * (y * z - w * x) * c;

/** The number on top, and how flat it lies: 1 is quite flat. */
export function topOf(turn) {
  const [value, flat] = Object.entries(SIDES).reduce((most, [n, side]) => (up(turn, side) > most[1] ? [Number(n), up(turn, side)] : most), [0, -1]);
  return { value, flat };
}

/** The shortest turn that brings one side of a die to where another is. */
function bring(from, to) {
  const [a, b] = [SIDES[from], SIDES[to]];
  const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  // Opposite sides: half a turn about any edge between them.
  if (dot === -1) return [a[1], a[2], a[0], 0];
  return long([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0], 1 + dot]);
}

/**
 * How to number a die that lands turned this way so that `value` is on top. A cube is the same from all its sides, so which
 * number is painted where changes nothing about how it flies, and the dice can be thrown first and numbered after.
 */
export const numbered = (landed, value) => bring(value, topOf(landed).value);

/** Part of the way from no turn to a turn. */
export const part = ([x, y, z, w], t) => long([x * t, y * t, z * t, 1 - t + w * t]);

/** A die flat on the table with `value` on top, turned round by `angle`. */
export const flat = (value, angle = 0) => times([0, Math.sin(angle / 2), 0, Math.cos(angle / 2)], bring(value, 1));
