// The paper model: the country cut in terraces, and every house, tree, train and bridge, folded from flat coloured sheets.
// All of it is geometry with colours at its corners, made here from numbers.
import * as THREE from '/_handroll/lib/three@0.187.0/index.js';
import { INK } from './glyphs.js';
import { COLS, D, ROWS, STEP, TERRACE, W, groundAt, heightAt } from './land.js';

/** Six sets of paper. Land runs from low ground up; `back` is the table the model stands on, and `shade` its shadow there. */
export const PAPERS = {
  clover: { back: '#ff4f8b', shade: '#c80f56', deep: '#0077e6', sea: '#00aef0', shoal: '#5fe3f0', land: ['#ffe27a', '#8fe03a', '#57cc36', '#22b14c', '#0f9460', '#0b7a6b', '#e9fbff', '#ffffff'], trees: ['#0fa04a', '#078a55', '#3cc13b'], fall: ['#ff9a1f', '#ff5a36', '#ffd02e'], fields: ['#ffd23c', '#c4ee3e', '#ff9f5a'], roofs: ['#ff3b4e', '#ff7a1a', '#ffffff'] },
  saffron: { back: '#5b22d6', shade: '#3a12a0', deep: '#007f94', sea: '#00a7b5', shoal: '#63e0d2', land: ['#fff2ad', '#ffcb2e', '#ffa11f', '#fb7420', '#e34a26', '#bd2b38', '#8f1d4b', '#6d1450'], trees: ['#1f9d57', '#0f7f5c', '#5bb83a'], fall: ['#d9281e', '#ff6a13', '#a8174a'], fields: ['#a9d62e', '#ffe88a', '#ff7f4a'], roofs: ['#00a7b5', '#ffffff', '#7a2cff'] },
  heather: { back: '#ff8a1f', shade: '#e2431c', deep: '#1638c9', sea: '#2a62f2', shoal: '#74b8ff', land: ['#ffdf8f', '#63dca4', '#b98bff', '#9a5cf5', '#7736df', '#5a22b8', '#ff9be0', '#ffd6f3'], trees: ['#17a07b', '#0c8371', '#46c98a'], fall: ['#ff7ac0', '#ff4f7a', '#ffc247'], fields: ['#c99bff', '#f5e960', '#8df0bd'], roofs: ['#ff4f7a', '#ffd400', '#ffffff'] },
  fjord: { back: '#c42bf0', shade: '#7a0fa8', deep: '#0a2fa8', sea: '#1250d8', shoal: '#4a9bff', land: ['#d9f26b', '#25c48a', '#10a37c', '#0a8272', '#dff4ff', '#eefaff', '#ffffff', '#ffffff'], trees: ['#046b57', '#0a7f5a', '#0b5a5c'], fall: ['#ffb520', '#ff7b1c', '#0a7f5a'], fields: ['#ffe14d', '#7fe6a5', '#ffb25a'], roofs: ['#ff2f3f', '#ff2f3f', '#ffd400'] },
  lagoon: { back: '#ffc800', shade: '#ff8800', deep: '#00a5c8', sea: '#0fd0cf', shoal: '#8ff5dc', land: ['#fff4c2', '#4fdc7c', '#1fc47d', '#0ba382', '#ff8f7a', '#ff6b72', '#f04f78', '#d63a7c'], trees: ['#00996b', '#19b45f', '#7ad03a'], fall: ['#ff8a2b', '#ff5f8f', '#ffd23c'], fields: ['#ff9fc0', '#fff08a', '#8df08a'], roofs: ['#ff4f8b', '#ffffff', '#ff8a1f'] },
  maple: { back: '#1746c8', shade: '#0c2f96', deep: '#0a4fae', sea: '#1c7ff0', shoal: '#77c4ff', land: ['#ffe9a6', '#cfe63c', '#ff9b26', '#f7572a', '#d42a3f', '#a5184c', '#fff1dc', '#ffffff'], trees: ['#f0431f', '#ff7a1a', '#d42a3f'], fall: ['#ffc21f', '#ff4a2b', '#b5164f'], fields: ['#ffd23c', '#eef27a', '#ff9fc0'], roofs: ['#1746c8', '#ffffff', '#e01f5a'] },
};

const colour = new THREE.Color();
/** Gathers flat pieces into one geometry. `glow` marks a window, lit at night; `own` marks what takes a train's colour. */
export class Sheet {
  constructor() {
    this.p = [];
    this.n = [];
    this.c = [];
    this.m = [];
    this.ink = [1, 1, 1];
    this.mark = [0, 0];
  }
  paint(hex, { glow = 0, own = 0, shade = 1 } = {}) {
    colour.set(hex).multiplyScalar(shade);
    this.ink = [colour.r, colour.g, colour.b];
    this.mark = [glow, own];
    return this;
  }
  tri(a, b, c, na, nb = na, nc = na) {
    this.p.push(...a, ...b, ...c);
    if (!na) {
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const len = Math.hypot(...n) || 1;
      na = nb = nc = n.map((k) => k / len);
    }
    this.n.push(...na, ...nb, ...nc);
    for (let i = 0; i < 3; i++) {
      this.c.push(...this.ink);
      this.m.push(...this.mark);
    }
    return this;
  }
  quad(a, b, c, d, n) {
    return this.tri(a, b, c, n).tri(a, c, d, n);
  }
  /** A box from (x0, y0, z0) to (x1, y1, z1), without its underside. */
  box(x0, y0, z0, x1, y1, z1) {
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]);
    return this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
  }
  /** A roof with its ridge along x. */
  roof(x0, x1, z0, z1, y, high) {
    const m = (z0 + z1) / 2;
    this.quad([x0, y, z1], [x1, y, z1], [x1, y + high, m], [x0, y + high, m]);
    this.quad([x1, y, z0], [x0, y, z0], [x0, y + high, m], [x1, y + high, m]);
    this.tri([x1, y, z1], [x1, y, z0], [x1, y + high, m]);
    return this.tri([x0, y, z0], [x0, y, z1], [x0, y + high, m]);
  }
  /** An upright round thing, from radius r0 at y0 to r1 at y1. */
  tube(x, z, y0, y1, r0, r1, sides = 8, cap = true) {
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const b = ((i + 1) / sides) * Math.PI * 2;
      const at = (t, r, y) => [x + Math.cos(t) * r, y, z + Math.sin(t) * r];
      if (r1 > 0) this.quad(at(b, r0, y0), at(a, r0, y0), at(a, r1, y1), at(b, r1, y1));
      else this.tri(at(b, r0, y0), at(a, r0, y0), [x, y1, z]);
      if (cap && r1 > 0) this.tri(at(b, r1, y1), at(a, r1, y1), [x, y1, z]);
    }
    return this;
  }
  /** A round thing lying along x. */
  barrel(x0, x1, y, z, r, sides = 8) {
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const b = ((i + 1) / sides) * Math.PI * 2;
      const at = (t, x) => [x, y + Math.sin(t) * r, z + Math.cos(t) * r];
      this.quad(at(a, x0), at(a, x1), at(b, x1), at(b, x0));
      this.tri(at(a, x1), [x1, y, z], at(b, x1));
      this.tri(at(b, x0), [x0, y, z], at(a, x0));
    }
    return this;
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('mark', new THREE.Float32BufferAttribute(this.m, 2));
    return g;
  }
}

/** The country, cut out terrace by terrace along the lines where the ground passes each whole number. */
export function countryGeometry(land, papers) {
  const s = new Sheet();
  const g = land.ground;
  const X = (i) => i * STEP - W / 2;
  const Z = (j) => j * STEP - D / 2;
  const UP = [0, 1, 0];
  const FLOOR = -1.7;
  for (let level = 0; level < TERRACE.length; level++) {
    const y = TERRACE[level];
    const under = level ? TERRACE[level - 1] : -0.7;
    for (let j = 0; j < ROWS - 1; j++)
      for (let i = 0; i < COLS - 1; i++) {
        const f = [g[j * COLS + i], g[j * COLS + i + 1], g[(j + 1) * COLS + i + 1], g[(j + 1) * COLS + i]].map((v) => v - level);
        if (f.every((v) => v < 0) || f.every((v) => v >= 1)) continue;
        const at = [
          [X(i), Z(j)],
          [X(i + 1), Z(j)],
          [X(i + 1), Z(j + 1)],
          [X(i), Z(j + 1)],
        ];
        // The part of this square that is high enough, corner by corner round it.
        const ring = [];
        const cut = [];
        for (let k = 0; k < 4; k++) {
          const n = (k + 1) % 4;
          if (f[k] >= 0) ring.push(at[k]);
          if (f[k] >= 0 !== f[n] >= 0) {
            const t = f[k] / (f[k] - f[n]);
            const p = [at[k][0] + (at[n][0] - at[k][0]) * t, at[k][1] + (at[n][1] - at[k][1]) * t];
            ring.push(p);
            cut.push(p);
          }
        }
        s.paint(papers.land[level]);
        for (let k = 1; k + 1 < ring.length; k++) s.tri([ring[0][0], y, ring[0][1]], [ring[k + 1][0], y, ring[k + 1][1]], [ring[k][0], y, ring[k][1]], UP);
        if (!cut.length) continue;
        // The cut edge of the sheet, facing down the slope.
        const slope = [-(f[1] + f[2] - f[0] - f[3]), -(f[2] + f[3] - f[0] - f[1])];
        const len = Math.hypot(...slope) || 1;
        const n = [slope[0] / len, 0, slope[1] / len];
        s.paint(papers.land[level], { shade: 0.74 });
        for (let k = 0; k + 1 < cut.length; k += 2) {
          const [a, b] = [cut[k], cut[k + 1]];
          const out = (b[0] - a[0]) * n[2] - (b[1] - a[1]) * n[0];
          const [p, q] = out > 0 ? [a, b] : [b, a];
          s.quad([p[0], under, p[1]], [q[0], under, q[1]], [q[0], y, q[1]], [p[0], y, p[1]], n);
        }
      }
  }
  // The sides of the block: soil under land, and water where the sea is cut.
  const edge = (x0, z0, x1, z1, n) => {
    const h = [heightAt(land, x0, z0), heightAt(land, x1, z1)];
    const f = groundAt(land, (x0 + x1) / 2, (z0 + z1) / 2);
    const top = f < 0 ? -0.08 : Math.min(...h.map((v) => Math.max(v, 0.14)));
    s.paint(f < 0 ? papers.sea : papers.land[Math.max(0, Math.min(7, Math.floor(f)))], { shade: f < 0 ? 0.9 : 0.8 });
    s.quad([x0, -0.62, z0], [x1, -0.62, z1], [x1, top, z1], [x0, top, z0], n);
    s.paint(f < 0 ? papers.deep : papers.land[3], { shade: 0.62 });
    s.quad([x0, FLOOR, z0], [x1, FLOOR, z1], [x1, -0.62, z1], [x0, -0.62, z0], n);
  };
  for (let i = 0; i < COLS - 1; i++) {
    edge(X(i), D / 2, X(i + 1), D / 2, [0, 0, 1]);
    edge(X(i + 1), -D / 2, X(i), -D / 2, [0, 0, -1]);
  }
  for (let j = 0; j < ROWS - 1; j++) {
    edge(W / 2, Z(j + 1), W / 2, Z(j), [1, 0, 0]);
    edge(-W / 2, Z(j), -W / 2, Z(j + 1), [-1, 0, 0]);
  }
  return s.geometry();
}

const WALL = '#fff6e0';
const DARK = '#2a1a52';
const LIT = '#ffcf4a';

export function houseGeometry() {
  const s = new Sheet();
  s.paint(WALL).box(-0.3, 0, -0.22, 0.3, 0.36, 0.22);
  s.paint('#ffffff', { own: 1 }).roof(-0.35, 0.35, -0.28, 0.28, 0.34, 0.3);
  s.paint(WALL, { shade: 0.85 }).box(0.12, 0.4, -0.14, 0.22, 0.72, -0.04);
  s.paint(DARK, { glow: 1 });
  s.quad([-0.2, 0.12, 0.225], [-0.06, 0.12, 0.225], [-0.06, 0.27, 0.225], [-0.2, 0.27, 0.225]);
  s.quad([0.07, 0.12, 0.225], [0.21, 0.12, 0.225], [0.21, 0.27, 0.225], [0.07, 0.27, 0.225]);
  return s.geometry();
}

/** A tall house, for the middle of a town that has grown. */
export function towerGeometry() {
  const s = new Sheet();
  s.paint(WALL).box(-0.26, 0, -0.24, 0.26, 0.95, 0.24);
  s.paint('#ffffff', { own: 1 }).roof(-0.31, 0.31, -0.3, 0.3, 0.93, 0.34);
  s.paint(DARK, { glow: 1 });
  for (const y of [0.14, 0.4, 0.66])
    for (const x of [-0.17, 0.04]) s.quad([x, y, 0.245], [x + 0.13, y, 0.245], [x + 0.13, y + 0.15, 0.245], [x, y + 0.15, 0.245]);
  return s.geometry();
}

export function pineGeometry() {
  const s = new Sheet();
  s.paint('#ffffff', { own: 1, shade: 0.86 }).tube(0, 0, 0.08, 0.6, 0.3, 0, 6);
  return s.paint('#ffffff', { own: 1 }).tube(0, 0, 0.36, 0.95, 0.22, 0, 6).geometry();
}
export function bushGeometry() {
  const s = new Sheet();
  s.paint('#ffffff', { own: 1, shade: 0.82 }).tube(0, 0, 0.0, 0.3, 0.16, 0.34, 7, false);
  s.paint('#ffffff', { own: 1 }).tube(0, 0, 0.3, 0.56, 0.34, 0.2, 7, true);
  return s.geometry();
}

/** What each kind of place is known by. The parts that turn are apart: `spin` is `{ geometry, at, axis }`. */
export function landmark(kind) {
  const s = new Sheet();
  if (kind === 0) {
    s.paint(WALL).box(-0.34, 0, -0.24, 0.4, 0.5, 0.24);
    s.paint('#ff3b4e').roof(-0.36, 0.44, -0.32, 0.32, 0.48, 0.38);
    s.paint(WALL).box(-0.62, 0, -0.2, -0.24, 1.0, 0.2);
    s.paint('#ff3b4e').tube(-0.43, 0, 0.98, 1.7, 0.32, 0, 4);
    s.paint(DARK, { glow: 1 }).quad([-0.5, 0.55, 0.205], [-0.36, 0.55, 0.205], [-0.36, 0.8, 0.205], [-0.5, 0.8, 0.205]);
    s.quad([-0.04, 0.12, 0.245], [0.1, 0.12, 0.245], [0.1, 0.36, 0.245], [-0.04, 0.36, 0.245]);
    s.quad([0.18, 0.12, 0.245], [0.32, 0.12, 0.245], [0.32, 0.36, 0.245], [0.18, 0.36, 0.245]);
  } else if (kind === 1) {
    for (const [i, [x, z, c]] of [
      [-0.5, 0.05, '#ffcb1f'],
      [0.02, -0.12, '#ff2f6e'],
      [0.54, 0.08, '#12c2b0'],
    ].entries()) {
      s.paint('#ffffff').box(x - 0.2, 0, z - 0.2, x + 0.2, 0.34 + i * 0.02, z + 0.2);
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4;
        const b = a + Math.PI / 4;
        s.paint(k % 2 ? '#ffffff' : c).tri([x + Math.cos(b) * 0.36, 0.38, z + Math.sin(b) * 0.36], [x + Math.cos(a) * 0.36, 0.38, z + Math.sin(a) * 0.36], [x, 0.88, z]);
      }
    }
  } else if (kind === 2) {
    s.paint(WALL).tube(0, 0, 0, 1.05, 0.42, 0.26, 8);
    s.paint('#7a2cff').tube(0, 0, 1.03, 1.45, 0.34, 0, 8);
    s.paint(DARK, { glow: 1 }).box(-0.08, 0.3, 0.3, 0.08, 0.52, 0.4);
  } else if (kind === 3) {
    s.paint('#ffffff').tube(0, 0, 0, 0.45, 0.3, 0.27, 8).paint('#ff2f3f').tube(0, 0, 0.45, 0.85, 0.27, 0.22, 8).paint('#ffffff').tube(0, 0, 0.85, 1.25, 0.22, 0.18, 8);
    s.paint(LIT, { glow: 1 }).tube(0, 0, 1.25, 1.46, 0.14, 0.14, 6);
    s.paint('#ff2f3f').tube(0, 0, 1.46, 1.72, 0.24, 0, 8);
  } else if (kind === 4) {
    s.paint('#fff0f7').box(-0.5, 0, -0.3, 0.5, 0.55, 0.3);
    for (const x of [-0.55, 0.55]) {
      s.paint('#fff0f7').tube(x, 0.1, 0, 0.95, 0.24, 0.24, 7);
      s.paint('#ff4fae').tube(x, 0.1, 0.94, 1.5, 0.31, 0, 7);
    }
    s.paint('#fff0f7').tube(0, -0.1, 0.3, 1.25, 0.26, 0.26, 7);
    s.paint('#ff4fae').tube(0, -0.1, 1.24, 1.95, 0.34, 0, 7);
    s.paint(DARK, { glow: 1 }).quad([-0.13, 0, 0.305], [0.13, 0, 0.305], [0.13, 0.34, 0.305], [-0.13, 0.34, 0.305]);
  } else {
    s.paint('#ffffff');
    for (const z of [-0.12, 0.12]) {
      s.quad([-0.45, 0, z], [-0.36, 0, z], [0.05, 1.0, z], [-0.04, 1.0, z]).quad([-0.36, 0, z], [-0.45, 0, z], [-0.04, 1.0, z], [0.05, 1.0, z]);
      s.quad([0.36, 0, z], [0.45, 0, z], [0.04, 1.0, z], [-0.05, 1.0, z]).quad([0.45, 0, z], [0.36, 0, z], [-0.05, 1.0, z], [0.04, 1.0, z]);
    }
    s.paint('#ff7a1a').box(-0.6, 0, -0.3, 0.6, 0.1, 0.3);
  }
  return s.geometry();
}
export function sailsGeometry() {
  const s = new Sheet();
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    const [c, n] = [Math.cos(a), Math.sin(a)];
    const p = (u, v) => [u * c - v * n, u * n + v * c, 0];
    s.paint('#ffffff').quad(p(0.1, 0.02), p(0.85, 0.02), p(0.85, 0.24), p(0.1, 0.2), [0, 0, 1]);
    s.paint('#ff2f6e').quad(p(0, -0.035), p(0.88, -0.035), p(0.88, 0.035), p(0, 0.035), [0, 0, 1]);
  }
  return s.geometry();
}
export function wheelGeometry() {
  const s = new Sheet();
  const n = 12;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    const b = ((k + 1) / n) * Math.PI * 2;
    const p = (t, r) => [Math.cos(t) * r, Math.sin(t) * r, 0];
    s.paint('#ffffff').quad(p(a, 0.72), p(a, 0.8), p(b, 0.8), p(b, 0.72), [0, 0, 1]);
    if (k % 2) continue;
    s.quad(p(a - 0.03, 0.72), p(a + 0.03, 0.72), p(a + 0.4, 0.04), p(a - 0.4, 0.04), [0, 0, 1]);
    const [x, y] = p(a, 0.8);
    s.paint(['#ff2f3f', '#ffd400', '#2546ff', '#12c2b0', '#ff5ccf', '#ff7a1a'][k / 2], { glow: 0.5 }).box(x - 0.1, y - 0.1, -0.1, x + 0.1, y + 0.1, 0.1);
  }
  return s.geometry();
}

// Trains run along +x. The head is at 0 and a carriage's middle at 0.
export function engineGeometry() {
  const s = new Sheet();
  s.paint(DARK).box(-0.46, 0.05, -0.17, 0.44, 0.17, 0.17);
  s.paint('#ffffff', { own: 1 }).barrel(-0.12, 0.42, 0.34, 0, 0.165, 8);
  s.paint('#ffffff', { own: 1 }).box(-0.46, 0.15, -0.2, -0.1, 0.62, 0.2);
  s.paint('#ffffff').box(-0.51, 0.62, -0.25, -0.05, 0.69, 0.25);
  s.paint(DARK).tube(0.27, 0, 0.45, 0.72, 0.06, 0.1, 7);
  s.paint(LIT).tube(0.06, 0, 0.47, 0.6, 0.075, 0.05, 6);
  s.paint(LIT, { glow: 1 }).box(0.42, 0.28, -0.07, 0.47, 0.41, 0.07);
  s.paint(DARK, { glow: 1 }).box(-0.4, 0.38, 0.195, -0.18, 0.55, 0.21).box(-0.4, 0.38, -0.21, -0.18, 0.55, -0.195);
  return s.geometry();
}
export function carGeometry() {
  const s = new Sheet();
  s.paint(DARK).box(-0.44, 0.05, -0.16, 0.44, 0.15, 0.16);
  s.paint('#ffffff', { own: 1 }).box(-0.47, 0.13, -0.21, 0.47, 0.34, 0.21);
  s.paint('#ffffff').box(-0.5, 0.31, -0.25, 0.5, 0.38, 0.25);
  return s.paint(DARK).box(-0.41, 0.37, -0.155, 0.41, 0.386, 0.155).geometry();
}
/** A person: a peg with a head. */
export function pegGeometry() {
  const s = new Sheet();
  s.paint('#ffffff', { own: 1 }).tube(0, 0, 0, 0.17, 0.075, 0.045, 5, false);
  return s.paint('#ffd2a8').tube(0, 0, 0.15, 0.27, 0.06, 0.035, 5).geometry();
}
export function boatGeometry() {
  const s = new Sheet();
  s.paint('#ff2f3f').quad([-0.4, 0.18, 0.16], [0.3, 0.18, 0.16], [0.3, 0, 0.08], [-0.34, 0, 0.08]).quad([0.3, 0.18, -0.16], [-0.4, 0.18, -0.16], [-0.34, 0, -0.08], [0.3, 0, -0.08]);
  s.tri([0.3, 0.18, 0.16], [0.6, 0.2, 0], [0.3, 0, 0.08]).tri([0.6, 0.2, 0], [0.3, 0.18, -0.16], [0.3, 0, -0.08]);
  s.paint(WALL).quad([-0.4, 0.17, 0.16], [0.3, 0.17, 0.16], [0.3, 0.17, -0.16], [-0.4, 0.17, -0.16]).tri([0.3, 0.17, 0.16], [0.6, 0.19, 0], [0.3, 0.17, -0.16]);
  s.paint('#ffffff').tri([0.08, 0.25, 0], [0.08, 1.15, 0], [-0.42, 0.28, 0.03]).tri([0.08, 1.15, 0], [0.08, 0.25, 0], [-0.42, 0.28, 0.03]);
  return s.paint('#ffd400').tri([0.12, 0.28, 0], [0.5, 0.3, 0], [0.12, 0.98, 0]).tri([0.5, 0.3, 0], [0.12, 0.28, 0], [0.12, 0.98, 0]).geometry();
}
export function balloonGeometry() {
  const s = new Sheet();
  const rows = [
    [0.1, 0.0],
    [0.42, 0.4],
    [0.62, 0.85],
    [0.56, 1.25],
    [0.3, 1.52],
    [0, 1.6],
  ];
  for (let k = 0; k < 10; k++) {
    s.paint(['#ff1f7d', '#ffffff'][k % 2]);
    const a = (k / 10) * Math.PI * 2;
    const b = ((k + 1) / 10) * Math.PI * 2;
    for (let r = 0; r + 1 < rows.length; r++) {
      const p = (t, [w, y]) => [Math.cos(t) * w, y, Math.sin(t) * w];
      s.quad(p(b, rows[r]), p(a, rows[r]), p(a, rows[r + 1]), p(b, rows[r + 1]));
    }
  }
  s.paint('#ffb020').box(-0.12, -0.42, -0.12, 0.12, -0.2, 0.12);
  return s.geometry();
}
export function cloudGeometry() {
  const s = new Sheet();
  s.paint('#ffffff');
  for (const [x, z, r, h] of [
    [-0.75, 0.1, 0.62, 0.42],
    [0, 0, 0.95, 0.7],
    [0.85, 0.05, 0.6, 0.45],
    [0.3, 0.45, 0.6, 0.36],
  ])
    s.tube(x, z, 0, h * 0.5, r, r * 0.95, 10, false).tube(x, z, h * 0.5, h, r * 0.95, r * 0.55, 10);
  return s.geometry();
}
export function puffGeometry() {
  return new Sheet().paint('#ffffff').tube(0, 0, -0.5, 0, 0.25, 0.5, 6, false).tube(0, 0, 0, 0.5, 0.5, 0.2, 6).geometry();
}
export function fieldGeometry() {
  const s = new Sheet();
  for (let k = 0; k < 6; k++) s.paint('#ffffff', { own: 1, shade: k % 2 ? 1 : 0.8 }).box(-0.9 + k * 0.3, 0, -0.65, -0.6 + k * 0.3, 0.05 + (k % 2) * 0.03, 0.65);
  return s.geometry();
}

/** One stretch of line: the bank it lies on, its coloured bed with sleepers and rails, its bridges and its tunnel mouths. */
export function trackGeometry(s, way, hex, papers, land, lift = 0) {
  const n = way.n;
  const HALF = 0.5;
  const side = (k) => {
    const a = Math.max(0, k - 1);
    const b = Math.min(n - 1, k + 1);
    const dx = way.x[b] - way.x[a];
    const dz = way.z[b] - way.z[a];
    const len = Math.hypot(dx, dz) || 1;
    return [-dz / len, dx / len];
  };
  const at = (k, w, y = 0) => {
    const [nx, nz] = side(k);
    return [way.x[k] + nx * w, way.y[k] + 0.07 + lift + y, way.z[k] + nz * w];
  };
  const UP = [0, 1, 0];
  const inside = (k) => way.ground[k] === 16;
  const over = (k) => way.ground[k] === 8;
  for (let k = 0; k + 1 < n; k++) {
    const [a, b] = [k, k + 1];
    if (inside(a) && inside(b)) {
      // Dots over the mountain say where the line runs beneath it.
      if (k % 3 === 0) {
        const y = heightAt(land, way.x[k], way.z[k]) + 0.04;
        const [x, z] = [way.x[k], way.z[k]];
        s.paint(hex).quad([x - 0.17, y, z + 0.17], [x + 0.17, y, z + 0.17], [x + 0.17, y, z - 0.17], [x - 0.17, y, z - 0.17], UP);
      }
      continue;
    }
    // A dark edge outside the white one lifts every colour off every ground.
    s.paint(INK).quad(at(a, HALF + 0.09, -0.01), at(b, HALF + 0.09, -0.01), at(b, HALF), at(a, HALF), UP).quad(at(a, -HALF), at(b, -HALF), at(b, -HALF - 0.09, -0.01), at(a, -HALF - 0.09, -0.01), UP);
    s.paint('#ffffff').quad(at(a, HALF), at(b, HALF), at(b, 0.41), at(a, 0.41), UP).quad(at(a, -0.41), at(b, -0.41), at(b, -HALF), at(a, -HALF), UP);
    s.paint(hex).quad(at(a, 0.41), at(b, 0.41), at(b, -0.41), at(a, -0.41), UP);
    // Sleepers: a darker band across each of the two tracks.
    s.paint(hex, { shade: 0.62 });
    for (const w of [0.23, -0.23]) {
      const mid = (p, q) => p.map((v, i) => v + (q[i] - v) * 0.42);
      const [p, q] = [at(a, w + 0.14, 0.006), at(a, w - 0.14, 0.006)];
      s.quad(p, mid(p, at(b, w + 0.14, 0.006)), mid(q, at(b, w - 0.14, 0.006)), q, UP);
    }
    s.paint('#ffffff');
    for (const w of [0.32, 0.14, -0.14, -0.32]) s.quad(at(a, w + 0.018, 0.02), at(b, w + 0.018, 0.02), at(b, w - 0.018, 0.02), at(a, w - 0.018, 0.02), UP);
    if (over(a) || over(b)) continue;
    const drop = (k2, w, out) => {
      const p = at(k2, w);
      const [nx, nz] = side(k2);
      return [p[0] + nx * out, Math.min(p[1] - 0.05, heightAt(land, p[0] + nx * out, p[2] + nz * out) - 0.02), p[2] + nz * out];
    };
    s.paint('#fff1d6');
    s.quad(drop(a, HALF, 0.16), drop(b, HALF, 0.16), at(b, HALF + 0.09, -0.01), at(a, HALF + 0.09, -0.01)).quad(drop(b, -HALF, -0.16), drop(a, -HALF, -0.16), at(a, -HALF - 0.09, -0.01), at(b, -HALF - 0.09, -0.01));
  }
  for (const span of way.spans) {
    if (span.tunnel) {
      for (const [k, dir] of [
        [span.a, 1],
        [span.b, -1],
      ]) {
        const j = Math.max(1, Math.min(n - 2, k));
        const [nx, nz] = side(j);
        const [hx, hz] = [nz * dir, -nx * dir]; // the way in
        const p = (w, y, d) => [way.x[j] + nx * w - hx * d, way.y[j] + y, way.z[j] + nz * w - hz * d];
        const face = [-hx, 0, -hz];
        const arch = (r, d) => Array.from({ length: 9 }, (_, i) => p(Math.cos((i / 8) * Math.PI) * r, 0.35 + Math.sin((i / 8) * Math.PI) * r * 0.95, d));
        const [big, hole] = [arch(0.86, 0.3), arch(0.6, 0.31)];
        s.paint(hex);
        const both = (...q) => s.quad(...q, face).quad(...q.toReversed(), face);
        for (let i = 0; i < 8; i++) both(hole[i], big[i], big[i + 1], hole[i + 1]);
        both(p(0.6, 0, 0.3), p(0.86, 0, 0.3), p(0.86, 0.36, 0.3), p(0.6, 0.36, 0.3));
        both(p(-0.86, 0, 0.3), p(-0.6, 0, 0.3), p(-0.6, 0.36, 0.3), p(-0.86, 0.36, 0.3));
        const back = arch(0.86, -0.7);
        s.paint('#ffffff');
        for (let i = 0; i < 8; i++) s.quad(big[i], back[i], back[i + 1], big[i + 1]).quad(big[i + 1], back[i + 1], back[i], big[i]);
        s.paint('#12082b');
        for (let i = 0; i < 8; i++) both(p(0, 0.3, 0.28), hole[i], hole[i + 1], p(0, 0.3, 0.28));
        both(p(-0.6, 0, 0.28), p(0.6, 0, 0.28), p(0.6, 0.36, 0.28), p(-0.6, 0.36, 0.28));
      }
      continue;
    }
    // A bridge of arches: the wall under each edge reaches the water at every pier and lifts between them.
    const a = Math.max(0, span.a - 2);
    const b = Math.min(n - 1, span.b + 2);
    const bays = Math.max(1, Math.round(((b - a) * way.gap) / 1.5));
    const foot = (k, y) => {
      const u = (((k - a) / (b - a)) * bays) % 1;
      const rise = Math.sqrt(Math.max(0, 1 - ((2 * u - 1) / 0.8) ** 2));
      return Math.min(y - 0.14, -0.5 + rise * (y + 0.28));
    };
    const CUT = 5; // slices of each sample, for a round arch
    for (let k = a; k < b; k++)
      for (const w of [HALF, -HALF]) {
        const [p, q] = [at(k, w * 1.18), at(k + 1, w * 1.18)];
        const [nx, nz] = side(k);
        const out = [nx * Math.sign(w), 0, nz * Math.sign(w)];
        const on = (t) => p.map((v, i) => v + (q[i] - v) * t);
        s.paint('#fff1d6');
        for (let c = 0; c < CUT; c++) {
          const [f, g] = [on(c / CUT), on((c + 1) / CUT)];
          const [fl, gl] = [
            [f[0], foot(k + c / CUT, f[1]), f[2]],
            [g[0], foot(k + (c + 1) / CUT - 1e-6, g[1]), g[2]],
          ];
          s.quad(fl, gl, g, f, out).quad(gl, fl, f, g, out);
        }
        const rail = (v) => [v[0], v[1] + 0.13, v[2]];
        s.paint('#ffffff').quad(p, q, rail(q), rail(p), out).quad(q, p, rail(p), rail(q), out);
      }
  }
}
