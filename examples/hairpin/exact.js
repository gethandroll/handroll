// Sums that come out the same in every browser. `Math.sin`, `Math.exp`, `Math.hypot` and their kin may differ in the last
// digit from one engine to the next, and a run is thousands of steps long: that digit grows until a ghost leaves the road.
// The rules of the game use only what this file gives, `+ - * /`, `Math.sqrt`, and rounding, which the language fixes.

export const PI = Math.PI;
const TWO_PI = PI * 2;

/** The angle between -PI and PI that points the same way. */
export const wrap = (a) => a - TWO_PI * Math.round(a / TWO_PI);

export function sin(a) {
  let x = wrap(a);
  if (x > PI / 2) x = PI - x;
  else if (x < -PI / 2) x = -PI - x;
  const q = x * x;
  return x * (1 + q * (-1 / 6 + q * (1 / 120 + q * (-1 / 5040 + q * (1 / 362880 - q / 39916800)))));
}
export const cos = (a) => sin(a + PI / 2);

function atan01(t) {
  // Halved once, so that a short series is enough.
  const h = t / (1 + Math.sqrt(1 + t * t));
  const q = h * h;
  return 2 * h * (1 + q * (-1 / 3 + q * (1 / 5 + q * (-1 / 7 + q * (1 / 9 + q * (-1 / 11 + q * (1 / 13 - q / 15)))))));
}
export function atan2(y, x) {
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  if (ax === 0 && ay === 0) return 0;
  let a = ax >= ay ? atan01(ay / ax) : PI / 2 - atan01(ax / ay);
  if (x < 0) a = PI - a;
  return y < 0 ? -a : a;
}

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
};

/** Numbers between 0 and 1 from a seed: the same seed, the same numbers. */
export function chance(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A number for a text, such as a date. */
export function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}
