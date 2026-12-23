// Paper and scissors: the outlines a piece is cut from, and the colours of the paper. No page, no clock, no chance.
//
// An outline is a string in SVG's path language, with only M, L, C, Q and Z and only absolute points, so it can be moved and
// turned by moving its points. Up is up: y grows from the table to the sky. A hole follows its sheet after a `|`.
// A piece is a list of layers, back to front: { colour, z, d, glow }, where z counts thicknesses of paper from the back.

const n = (v) => Math.round(v * 1000) / 1000;
const pt = (x, y) => `${n(x)} ${n(y)}`;

/** An ellipse, turned by `rot` radians. */
export function el(x, y, rx, ry = rx, rot = 0) {
  const k = 0.5523;
  const at = (u, v) => pt(x + u * rx * Math.cos(rot) - v * ry * Math.sin(rot), y + u * rx * Math.sin(rot) + v * ry * Math.cos(rot));
  return `M${at(1, 0)} C${at(1, k)} ${at(k, 1)} ${at(0, 1)} C${at(-k, 1)} ${at(-1, k)} ${at(-1, 0)} C${at(-1, -k)} ${at(-k, -1)} ${at(0, -1)} C${at(k, -1)} ${at(1, -k)} ${at(1, 0)} Z`;
}

/** A box from its left and its foot, with corners of radius `r`. */
export function box(x, y, w, h, r = 0) {
  if (!r) return `M${pt(x, y)} L${pt(x + w, y)} L${pt(x + w, y + h)} L${pt(x, y + h)} Z`;
  const q = Math.min(r, w / 2, h / 2);
  return (
    `M${pt(x + q, y)} L${pt(x + w - q, y)} Q${pt(x + w, y)} ${pt(x + w, y + q)} L${pt(x + w, y + h - q)} Q${pt(x + w, y + h)} ${pt(x + w - q, y + h)} ` +
    `L${pt(x + q, y + h)} Q${pt(x, y + h)} ${pt(x, y + h - q)} L${pt(x, y + q)} Q${pt(x, y)} ${pt(x + q, y)} Z`
  );
}

/** A box whose top is an arch `r` high, as the head of a bed is. */
export const arcTop = (x, y, w, h, r) => `M${pt(x, y)} L${pt(x, y + h - r)} C${pt(x, y + h + r * 0.33)} ${pt(x + w, y + h + r * 0.33)} ${pt(x + w, y + h - r)} L${pt(x + w, y)} Z`;

/** Straight cuts through the points x, y, x, y... */
export function poly(...p) {
  let d = `M${pt(p[0], p[1])}`;
  for (let i = 2; i < p.length; i += 2) d += ` L${pt(p[i], p[i + 1])}`;
  return `${d} Z`;
}

/** A smooth cut through the points x, y, x, y..., round and back to the first. */
export function blob(...p) {
  const c = p.length / 2;
  const g = (i) => [p[((i + c) % c) * 2], p[((i + c) % c) * 2 + 1]];
  let d = `M${pt(...g(0))}`;
  for (let i = 0; i < c; i++) {
    const [a, b, e, f] = [g(i - 1), g(i), g(i + 1), g(i + 2)];
    d += ` C${pt(b[0] + (e[0] - a[0]) / 6, b[1] + (e[1] - a[1]) / 6)} ${pt(e[0] - (f[0] - b[0]) / 6, e[1] - (f[1] - b[1]) / 6)} ${pt(...e)}`;
  }
  return `${d} Z`;
}

/** A ribbon along the points, `w` wide at its start and `w2` at its end, with round ends. */
export function rib(w, w2, ...p) {
  const c = p.length / 2;
  const left = [];
  const right = [];
  for (let i = 0; i < c; i++) {
    const [ax, ay] = [p[Math.max(0, i - 1) * 2], p[Math.max(0, i - 1) * 2 + 1]];
    const [bx, by] = [p[Math.min(c - 1, i + 1) * 2], p[Math.min(c - 1, i + 1) * 2 + 1]];
    const l = Math.hypot(bx - ax, by - ay) || 1;
    const half = (w + ((w2 - w) * i) / (c - 1)) / 2;
    const [nx, ny] = [(-(by - ay) / l) * half, ((bx - ax) / l) * half];
    left.push(p[i * 2] + nx, p[i * 2 + 1] + ny);
    right.unshift(p[i * 2] - nx, p[i * 2 + 1] - ny);
  }
  return blob(...left, ...right);
}

/** A round sheet with a scalloped edge of `k` lobes: a treetop, a sheep, a head of curls. */
export function fluff(x, y, rx, k = 9, ry = rx, lobe = 0.24, rot = 0) {
  const p = [];
  for (let i = 0; i < k; i++) {
    const at = (t, s) => pt(x + Math.cos(rot + ((i + t) * 2 * Math.PI) / k) * rx * s, y + Math.sin(rot + ((i + t) * 2 * Math.PI) / k) * ry * s);
    if (!i) p.push(`M${at(0, 1)}`);
    p.push(`C${at(0.02, 1 + lobe * 1.15)} ${at(0.98, 1 + lobe * 1.15)} ${at(1, 1)}`);
  }
  return `${p.join(' ')} Z`;
}

/** A star with `k` points. */
export function star(x, y, r, k = 5, inner = 0.45, rot = 0) {
  const p = [];
  for (let i = 0; i < k * 2; i++) {
    const a = Math.PI / 2 + rot + (i * Math.PI) / k;
    const q = i % 2 ? r * inner : r;
    p.push(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  return poly(...p);
}

/** A sheet with holes cut in it. */
export const cut = (sheet, ...holes) => [sheet, ...holes].join('|');

/** An outline scaled by `s` (or `s` across and `sy` up), turned by `rot` and moved by dx, dy. */
export function move(d, dx, dy, s = 1, rot = 0, sy = s) {
  const [c, k] = [Math.cos(rot), Math.sin(rot)];
  return d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => {
    const [u, v] = [x * s, y * sy];
    return pt(u * c - v * k + dx, u * k + v * c + dy);
  });
}

/** Layers moved together, `dz` thicknesses nearer. */
export const shift = (layers, dx, dy, s = 1, rot = 0, dz = 0, sy = s) => layers.map((l) => ({ ...l, d: move(l.d, dx, dy, s, rot, sy), z: l.z + dz }));

/** An outline's box: [left, foot, right, top]. Curves are measured by their handles, a hair outside the cut. */
export function bounds(...ds) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const d of ds)
    for (const [, x, y] of d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)) {
      b[0] = Math.min(b[0], +x);
      b[1] = Math.min(b[1], +y);
      b[2] = Math.max(b[2], +x);
      b[3] = Math.max(b[3], +y);
    }
  return b;
}

/** The sheets of paper in the box. A story names one of these. */
export const PAPER = {
  red: '#d8432b',
  coral: '#ff7d59',
  orange: '#f2963a',
  yellow: '#ffc93c',
  lime: '#a9c94c',
  green: '#3f9a69',
  teal: '#1d8d94',
  sky: '#7fc6de',
  blue: '#2f70b5',
  navy: '#25427d',
  purple: '#7b5ba9',
  pink: '#f39cb1',
  brown: '#9a6540',
  sand: '#e7ca9b',
  grey: '#93a2ab',
  white: '#fdf8ec',
  black: '#2b2d38',
};

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
/** Two colours mixed: `t` of the second. */
export const mix = (a, b, t) => {
  const [p, q] = [rgb(a), rgb(b)];
  return `#${p.map((v, i) => Math.round(v + (q[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
};
export const dark = (h, t = 0.25) => mix(h, '#1c2348', t);
export const light = (h, t = 0.35) => mix(h, '#fff6e4', t);

export const INK = '#1b2238';
export const CREAM = '#fdf8ec';

/** A layer. */
export const lay = (colour, z, d, more) => ({ colour, z, d, ...more });

/** Numbers in [0, 1) that are the same each time for the same seed. */
export function stream(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** A seed from words. */
export const seedOf = (text) => [...String(text)].reduce((h, c) => (Math.imul(h, 31) + c.codePointAt(0)) >>> 0, 7);
