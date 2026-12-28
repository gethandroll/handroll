// Marmalanche's shapes: every fruit, stall, house and lorry, put together from three.js's plain solids and painted by
// vertex. Each comes out as one geometry, so that hundreds of one kind are drawn in one go.
import * as THREE from '/_handroll/lib/three@0.187.0/index.js';

export const PAINT = {
  cobalt: 0x1d3fe0, navy: 0x0d1c74, white: 0xffffff, sky: 0x9fdcff, fuchsia: 0xf019c4, rose: 0xff5fa8, sun: 0xffc800, lemon: 0xffe01a,
  orange: 0xff7a00, tangerine: 0xff5416, red: 0xf0202d, wine: 0xa30f3c, leaf: 0x1fa83c, lime: 0x7fe01c, moss: 0x0c6e34, mint: 0x3fe0b0, turquoise: 0x00bfc4,
  steel: 0xd3e2f4, copper: 0xff8a4a, violet: 0x8a2be2, gold: 0xffb300, coco: 0x8a4b22, cocoDark: 0x5c2c10, ochre: 0xf29a1f,
};
/** The colour of each fruit's juice: its splash, and the stain it leaves. */
export const JUICE = {
  orange: 0xff8a00, lemon: 0xffe21a, cherry: 0xe3092f, grape: 0x8f24d6, coconut: 0xc08a55, pineapple: 0xffc21a, banana: 0xf0b800, melon: 0xff2f4a, lime: 0x8ce61c,
  pomegranate: 0xd80f4c, pumpkin: 0xff6a10, jackfruit: 0xc4d62a,
};

const colour = new THREE.Color();
const matrix = new THREE.Matrix4();
const turn = new THREE.Euler();
const quaternion = new THREE.Quaternion();
const place = new THREE.Vector3();
const size = new THREE.Vector3();

/** One part: a solid, its colour, where it is, how it is turned and scaled. `shade` darkens its foot, for depth without a light. */
export function part(geometry, paint, [x, y, z] = [0, 0, 0], [rx, ry, rz] = [0, 0, 0], scale = 1, shade = 0) {
  const [sx, sy, sz] = Array.isArray(scale) ? scale : [scale, scale, scale];
  return { geometry, paint, at: [x, y, z], turned: [rx, ry, rz], scale: [sx, sy, sz], shade };
}

/** Parts as one geometry with a colour at each corner. */
export function weld(parts) {
  const pieces = parts.map(({ geometry, paint, at, turned, scale, shade }) => {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    matrix.compose(place.set(...at), quaternion.setFromEuler(turn.set(...turned)), size.set(...scale));
    g.applyMatrix4(matrix);
    g.computeBoundingBox();
    return { g, paint, shade, low: g.boundingBox.min.y, high: g.boundingBox.max.y };
  });
  const count = pieces.reduce((n, { g }) => n + g.attributes.position.count, 0);
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const colours = new Float32Array(count * 3);
  let at = 0;
  for (const { g, paint, shade, low, high } of pieces) {
    const { position: p, normal: n } = g.attributes;
    position.set(p.array, at * 3);
    normal.set(n.array, at * 3);
    for (let i = 0; i < p.count; i++) {
      colour.set(typeof paint === 'function' ? paint(p.getX(i), p.getY(i), p.getZ(i), i) : paint);
      if (shade) colour.multiplyScalar(1 - shade * (1 - (p.getY(i) - low) / (high - low || 1)));
      colours.set([colour.r, colour.g, colour.b], (at + i) * 3);
    }
    at += p.count;
    g.dispose();
  }
  const whole = new THREE.BufferGeometry();
  whole.setAttribute('position', new THREE.BufferAttribute(position, 3));
  whole.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  whole.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  return whole;
}

export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
export const tube = (top, foot, h, sides = 14, open = false) => new THREE.CylinderGeometry(top, foot, h, sides, 1, open);
export const ball = (r, detail = 14) => new THREE.SphereGeometry(r, detail, Math.round(detail * 0.7));
const cone = (r, h, sides = 12) => new THREE.ConeGeometry(r, h, sides);
const ring = (r, thick, sides = 18) => new THREE.TorusGeometry(r, thick, 8, sides);
const P = PAINT;

/** A round thing whose surface is pushed in and out, for a pumpkin's ribs or a coconut's lumps. */
function ribbed(r, sides, deep, flat = 1, detail = 22) {
  const g = new THREE.SphereGeometry(r, detail, 14);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i));
    const k = 1 - deep * (0.5 + 0.5 * Math.cos(a * sides + Math.PI));
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * flat, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return g;
}

/** Points spread evenly over a ball. */
function over(n, r, visit) {
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n;
    const a = i * 2.39996;
    const q = Math.sqrt(1 - y * y);
    visit([Math.cos(a) * q * r, y * r, Math.sin(a) * q * r], [0, -a, Math.acos(y) === 0 ? 0 : -Math.acos(y)], i);
  }
}

/** The fruit, each about one across, to be scaled to its size: 1 is its radius. */
export function fruitShapes() {
  const leaf = (x, y, z, ry, s = 1) => part(ball(0.32, 7), P.leaf, [x, y, z], [0, ry, 0.35], [1.25 * s, 0.22 * s, 0.6 * s]);
  const thorns = (n, r, long, paint) => {
    const all = [];
    over(n, r, (at, turned) => all.push(part(cone(0.13, long, 5), paint, at, turned)));
    return all;
  };
  return {
    orange: weld([part(ball(1, 16), P.orange, undefined, undefined, 1, 0.12), part(ball(0.13, 6), P.moss, [0, 0.98, 0]), leaf(0.34, 1.04, 0, 0)]),
    lemon: weld([part(ball(0.92, 14), P.lemon, undefined, undefined, [1.12, 0.95, 0.95], 0.1), part(ball(0.34, 8), P.lemon, [1, 0, 0]), part(ball(0.28, 8), P.sun, [-1.02, 0, 0]), part(ball(0.12, 6), P.moss, [1.3, 0, 0])]),
    lime: weld([part(ball(0.95, 12), P.lime, undefined, undefined, [1.08, 0.95, 0.95], 0.14), part(ball(0.24, 6), P.leaf, [1, 0, 0])]),
    cherry: weld([part(ball(1, 10), P.red, undefined, undefined, 1, 0.2), part(tube(0.07, 0.07, 1.3, 5), P.leaf, [0.2, 1.45, 0], [0, 0, -0.3]), part(ball(0.2, 6), P.white, [-0.45, 0.6, 0.55])]),
    grape: weld([part(ball(1, 11), 0xa63cf0, undefined, undefined, [0.95, 1.05, 0.95], 0.25), part(ball(0.22, 6), P.white, [-0.42, 0.62, 0.5]), part(tube(0.1, 0.1, 0.4, 5), P.lime, [0, 1.15, 0])]),
    coconut: weld([part(ribbed(1, 5, 0.06, 1, 14), P.coco, undefined, undefined, 1, 0.25), part(ball(0.17, 6), P.cocoDark, [0.28, 0.8, 0.45]), part(ball(0.17, 6), P.cocoDark, [-0.28, 0.8, 0.45]), part(ball(0.2, 6), P.cocoDark, [0, 0.55, 0.78]), part(ring(0.98, 0.07, 16), P.white, undefined, [Math.PI / 2, 0, 0])]),
    pineapple: weld([
      part(ball(0.92, 12), P.sun, undefined, undefined, [0.92, 1.12, 0.92], 0.2),
      ...thorns(34, 0.92, 0.2, P.tangerine),
      ...[0, 1, 2, 3, 4, 5].map((i) => part(cone(0.2, 0.95, 4), i % 2 ? P.leaf : P.moss, [Math.cos(i * 1.05) * 0.24, 1.4, Math.sin(i * 1.05) * 0.24], [Math.sin(i * 1.05) * 0.5, 0, -Math.cos(i * 1.05) * 0.5])),
    ]),
    banana: weld([part(new THREE.TorusGeometry(0.95, 0.34, 8, 14, Math.PI * 0.95), P.lemon, [0, -0.45, 0], undefined, 1, 0), part(cone(0.3, 0.4, 7), P.cocoDark, [-0.95, -0.6, 0], [Math.PI, 0, 0]), part(cone(0.28, 0.45, 7), P.leaf, [0.95, -0.55, 0], [Math.PI, 0, 0])]),
    melon: weld([part(ball(1, 28), (x, y, z) => (Math.sin(Math.atan2(z, x) * 9) > 0.1 ? P.moss : 0x35c94a), undefined, undefined, [1, 1.08, 1], 0.1), part(tube(0.07, 0.1, 0.3, 6), P.leaf, [0, 1.18, 0])]),
    pomegranate: weld([part(ball(1, 14), 0xe0174f, undefined, undefined, 1, 0.25), ...[0, 1, 2, 3, 4].map((i) => part(cone(0.16, 0.5, 4), P.wine, [Math.cos(i * 1.257) * 0.2, 1.12, Math.sin(i * 1.257) * 0.2], [Math.sin(i * 1.257) * 0.4, 0, -Math.cos(i * 1.257) * 0.4]))]),
    pumpkin: weld([part(ribbed(1, 9, 0.16, 0.8, 44), P.tangerine, undefined, undefined, 1, 0.25), part(tube(0.1, 0.17, 0.5, 7), P.moss, [0, 0.9, 0], [0, 0, 0.2]), part(new THREE.CircleGeometry(0.3, 14), P.sun, [0, 0.2, 0.93], [-0.2, 0, 0]), part(new THREE.CircleGeometry(0.17, 14), P.white, [0, 0.21, 0.95], [-0.2, 0, 0])]),
    jackfruit: weld([part(ball(0.9, 14), 0xa8c81e, undefined, undefined, [0.92, 1.1, 0.92], 0.3), ...thorns(80, 0.93, 0.24, 0xd9ee3a), part(tube(0.1, 0.15, 0.4, 6), P.moss, [0, 1.2, 0])]),
  };
}

const stripes = (a, b, n, r = 0) => (x, y, z) => (Math.floor(((Math.atan2(z, x) + r) / Math.PI / 2 + 1) * n) % 2 ? a : b);
/** A round awning, striped. */
const awning = (r, y, a, b, h = 0.16) => part(new THREE.ConeGeometry(r, h, 20, 1), stripes(a, b, 10), [0, y, 0]);
const wheels = (paint, spread = 0.26, z = 0.22) => [-1, 1].map((k) => part(tube(0.11, 0.11, 0.05, 12), paint, [k * spread, 0.11, z], [Math.PI / 2, 0, 0]));

/**
 * The stalls: `foot` stands still, `head` works, turned about `pivot`. A step is one across. Each has its own outline and
 * its own colour, so that eight of them are told apart at 45 pixels and without colour.
 */
export function stallShapes() {
  return {
    mallet: {
      pivot: [0, 0.34, 0],
      foot: weld([part(tube(0.36, 0.42, 0.2, 18), P.red, [0, 0.1, 0]), part(tube(0.3, 0.36, 0.06, 18), P.white, [0, 0.23, 0]), part(tube(0.09, 0.12, 0.2, 10), P.sun, [0, 0.32, 0])]),
      head: weld([part(tube(0.045, 0.055, 0.62, 8), P.sun, [0, 0.3, 0]), part(tube(0.21, 0.21, 0.5, 16), P.red, [0, 0.62, 0], [Math.PI / 2, 0, 0]), part(tube(0.225, 0.225, 0.08, 16), P.white, [0, 0.62, 0.17], [Math.PI / 2, 0, 0]), part(tube(0.225, 0.225, 0.08, 16), P.white, [0, 0.62, -0.17], [Math.PI / 2, 0, 0])]),
    },
    slicer: {
      pivot: [0, 0.4, 0],
      foot: weld([part(box(0.66, 0.3, 0.6), P.turquoise, [0, 0.17, 0]), part(box(0.72, 0.06, 0.66), P.white, [0, 0.35, 0]), part(box(0.68, 0.05, 0.02), P.white, [0, 0.17, 0.31])]),
      head: weld([
        part(tube(0.07, 0.09, 0.2, 8), P.navy, [0, 0.08, 0]),
        ...[0, 1, 2].flatMap((i) => {
          const a = (i * Math.PI * 2) / 3;
          const [c, s] = [Math.cos(a), Math.sin(a)];
          return [part(box(0.36, 0.035, 0.15), P.steel, [c * 0.3, 0.2, s * 0.3], [0, -a, 0]), part(new THREE.CylinderGeometry(0.075, 0.075, 0.035, 3), P.white, [c * 0.5, 0.2, s * 0.5], [0, -a, 0]), part(box(0.16, 0.07, 0.09), P.fuchsia, [c * 0.1, 0.2, s * 0.1], [0, -a, 0])];
        }),
      ]),
    },
    gelato: {
      pivot: [0, 0.48, 0],
      foot: weld([part(box(0.68, 0.3, 0.44), P.rose, [0, 0.27, 0]), part(box(0.74, 0.06, 0.5), P.white, [0, 0.45, 0]), ...wheels(P.navy), part(box(0.69, 0.06, 0.02), P.white, [0, 0.27, 0.23])]),
      head: weld([part(cone(0.19, 0.36, 14), P.ochre, [0, 0.14, 0], [Math.PI, 0, 0]), part(ball(0.2, 12), P.mint, [0, 0.36, 0]), part(ball(0.17, 12), P.white, [0.02, 0.56, 0]), part(ball(0.14, 12), P.rose, [-0.01, 0.73, 0]), part(ball(0.05, 7), P.red, [0, 0.88, 0])]),
    },
    pan: {
      pivot: [0, 0.42, 0],
      foot: weld([
        ...[0, 1, 2].map((i) => part(tube(0.035, 0.05, 0.34, 6), P.navy, [Math.cos(i * 2.094 + 0.5) * 0.28, 0.17, Math.sin(i * 2.094 + 0.5) * 0.28])),
        ...[0, 1, 2, 3, 4].map((i) => part(cone(0.1, 0.3, 6), i % 2 ? P.sun : P.tangerine, [Math.cos(i * 1.257) * 0.13, 0.15, Math.sin(i * 1.257) * 0.13])),
      ]),
      head: weld([part(tube(0.42, 0.3, 0.24, 20), P.copper, [0, 0.04, 0], undefined, 1, 0.25), part(tube(0.38, 0.38, 0.02, 20), P.wine, [0, 0.165, 0]), part(ring(0.41, 0.035, 20), P.gold, [0, 0.16, 0], [Math.PI / 2, 0, 0]), part(ball(0.08, 7), P.red, [0.14, 0.18, 0.08]), part(ball(0.06, 7), P.red, [-0.16, 0.18, -0.05]), part(ball(0.05, 7), P.rose, [-0.03, 0.18, 0.18]), part(tube(0.025, 0.025, 0.5, 6), P.white, [0.06, 0.38, -0.06], [0.3, 0, -0.35])]),
    },
    corks: {
      pivot: [0, 0.42, 0],
      foot: weld([part(tube(0.34, 0.25, 0.36, 18), P.gold, [0, 0.2, 0], undefined, 1, 0.2), part(ring(0.33, 0.035, 18), P.white, [0, 0.38, 0], [Math.PI / 2, 0, 0]), ...[0, 1, 2, 3, 4].map((i) => part(box(0.12, 0.12, 0.12), P.sky, [Math.cos(i * 1.257) * 0.2, 0.38, Math.sin(i * 1.257) * 0.2], [0.4, i, 0.3]))]),
      // It points along +x, tipped up.
      head: weld([part(tube(0.17, 0.17, 0.42, 14), P.moss, [0.04, 0.16, 0], [0, 0, -1.05]), part(tube(0.07, 0.17, 0.18, 14), P.moss, [0.3, 0.31, 0], [0, 0, -1.05]), part(tube(0.065, 0.07, 0.2, 10), P.gold, [0.45, 0.4, 0], [0, 0, -1.05]), part(tube(0.085, 0.07, 0.08, 10), P.ochre, [0.55, 0.455, 0], [0, 0, -1.05]), part(tube(0.176, 0.176, 0.18, 14), P.white, [0.06, 0.17, 0], [0, 0, -1.05])]),
    },
    sugar: {
      pivot: [0, 0.74, 0.2],
      foot: weld([part(tube(0.24, 0.35, 0.62, 12), P.white, [0, 0.31, 0]), part(tube(0.352, 0.36, 0.1, 12), P.fuchsia, [0, 0.08, 0]), part(cone(0.31, 0.3, 12), P.fuchsia, [0, 0.77, 0]), part(box(0.13, 0.22, 0.05), P.cobalt, [0, 0.14, 0.33])]),
      // Sails that turn about z.
      head: weld([part(ball(0.06, 8), P.sun, [0, 0, 0.03]), ...[0, 1, 2, 3].flatMap((i) => [part(box(0.44, 0.03, 0.02), P.navy, [Math.cos(i * 1.571) * 0.22, Math.sin(i * 1.571) * 0.22, 0], [0, 0, i * 1.571]), part(box(0.34, 0.14, 0.015), i % 2 ? P.rose : P.sun, [Math.cos(i * 1.571) * 0.27 - Math.sin(i * 1.571) * 0.08, Math.sin(i * 1.571) * 0.27 + Math.cos(i * 1.571) * 0.08, 0], [0, 0, i * 1.571])])]),
    },
    fan: {
      pivot: [0, 0.52, 0.06],
      foot: weld([part(tube(0.24, 0.32, 0.1, 16), P.cobalt, [0, 0.05, 0]), part(tube(0.06, 0.08, 0.36, 8), P.cobalt, [0, 0.2, -0.06]), part(ring(0.4, 0.045, 24), P.sun, [0, 0.52, 0]), part(tube(0.1, 0.1, 0.2, 10), P.cobalt, [0, 0.52, -0.08], [Math.PI / 2, 0, 0])]),
      head: weld([part(ball(0.09, 8), P.red), ...[0, 1, 2, 3].map((i) => part(box(0.3, 0.16, 0.025), P.white, [Math.cos(i * 1.571) * 0.2, Math.sin(i * 1.571) * 0.2, 0], [0.5, 0, i * 1.571]))]),
    },
    crate: {
      pivot: [0, 0.5, 0],
      foot: weld([
        ...[[0, 0.14, 0], [0, 0.4, 0]].flatMap(([x, y, z], k) => [part(box(0.68 - k * 0.12, 0.05, 0.6 - k * 0.1), P.ochre, [x, y - 0.1, z]), ...[-0.055, 0.035, 0.1].map((dy, i) => part(box(0.7 - k * 0.12, 0.07, 0.62 - k * 0.1), i % 2 ? P.sun : P.ochre, [x, y + dy, z]))]),
        part(box(0.3, 0.12, 0.01), P.fuchsia, [0, 0.14, 0.32]),
      ]),
      head: weld([[-0.16, 0.08, 0.1], [0.12, 0.09, 0.12], [0, 0.11, -0.1], [-0.2, 0.06, -0.14], [0.2, 0.06, -0.08]].map((at, i) => part(ball(0.12, 9), [P.orange, P.tangerine, P.orange, P.lemon, P.orange][i], at))),
    },
  };
}

/** What shows a stall's improvements: a pennant for each, on the side it belongs to. */
export const pennant = () => weld([part(tube(0.016, 0.016, 0.5, 5), P.white, [0, 0.25, 0]), part(new THREE.CylinderGeometry(0.1, 0.1, 0.02, 3), P.white, [0.1, 0.42, 0], [Math.PI / 2, -Math.PI / 2, 0])]);
/** What stands over a stall that has all three improvements of a side: a gold star. */
export const crown = () => weld([...[0, 1, 2, 3, 4].map((i) => part(new THREE.ConeGeometry(0.065, 0.17, 4), P.gold, [Math.sin(i * 1.2566) * 0.12, Math.cos(i * 1.2566) * 0.12, 0], [0, 0, -i * 1.2566])), part(new THREE.CylinderGeometry(0.09, 0.09, 0.06, 10), P.gold, [0, 0, 0], [Math.PI / 2, 0, 0])]);
/** What a stack of crates carries once it is a band, and once it is a shop. */
export const accordion = () => weld([part(box(0.1, 0.32, 0.26), P.red, [-0.2, 0.2, 0]), part(box(0.1, 0.32, 0.26), P.red, [0.2, 0.2, 0]), ...[-0.1, -0.03, 0.04, 0.11].map((x, i) => part(box(0.045, 0.27, 0.22), i % 2 ? P.white : P.navy, [x, 0.2, 0])), part(box(0.03, 0.28, 0.06), P.white, [0.26, 0.2, 0.06])]);
export const shop = () => weld([...[-0.3, 0.3].map((x) => part(tube(0.02, 0.02, 0.5, 5), P.white, [x, 0.2, 0.2])), awning(0.5, 0.5, P.mint, P.white, 0.2), part(tube(0.09, 0.06, 0.2, 10), P.orange, [0, 0.16, 0.05]), part(tube(0.012, 0.012, 0.2, 5), P.fuchsia, [0.03, 0.3, 0.05], [0, 0, -0.3])]);

/** One house of the street: walls, a roof, a door and windows with their shutters. */
export function house(walls, roof, trim, h, w = 0.94, d = 0.94) {
  const parts = [part(box(w, h, d), walls, [0, h / 2, 0], undefined, 1, 0.1), part(box(w + 0.02, 0.08, d + 0.02), trim, [0, 0.04, 0])];
  parts.push(part(new THREE.CylinderGeometry(0.02, w * 0.78, 0.26, 4), roof, [0, h + 0.13, 0], [0, Math.PI / 4, 0], [1, 1, d / w]));
  const rows = Math.max(1, Math.floor(h / 0.5));
  for (let r = 0; r < rows; r++)
    for (const x of [-0.24, 0.24]) {
      const y = 0.3 + r * 0.45;
      if (r === 0 && x < 0) parts.push(part(box(0.2, 0.36, 0.03), trim, [x, 0.2, d / 2]));
      else parts.push(part(box(0.17, 0.22, 0.03), P.navy, [x, y, d / 2]), part(box(0.07, 0.24, 0.05), trim, [x - 0.12, y, d / 2]), part(box(0.07, 0.24, 0.05), trim, [x + 0.12, y, d / 2]));
    }
  return parts;
}

export function fountain() {
  return weld([part(tube(0.44, 0.47, 0.22, 20), P.white, [0, 0.11, 0]), part(tube(0.39, 0.39, 0.02, 20), P.turquoise, [0, 0.215, 0]), part(tube(0.06, 0.09, 0.42, 8), P.white, [0, 0.36, 0]), part(tube(0.22, 0.07, 0.1, 14), P.white, [0, 0.55, 0]), part(tube(0.19, 0.19, 0.02, 14), P.turquoise, [0, 0.6, 0]), part(cone(0.06, 0.26, 7), P.sky, [0, 0.72, 0])]);
}

/** The lorry on its side at the top of the street, its doors open. */
export function lorry() {
  return weld([
    part(box(1.5, 0.86, 1), P.fuchsia, [0, 0.5, -0.75], [0, 0, 0.06]),
    part(box(1.52, 0.12, 1.02), P.white, [0, 0.52, -0.75], [0, 0, 0.06]),
    part(box(1.3, 0.66, 0.04), P.navy, [0, 0.48, -0.24], [0, 0, 0.06]),
    part(box(0.62, 0.7, 0.04), P.rose, [-0.98, 0.42, -0.06], [0, 0.7, 0.06]),
    part(box(0.62, 0.7, 0.04), P.rose, [0.98, 0.54, -0.06], [0, -0.7, 0.06]),
    part(tube(0.3, 0.3, 0.02, 20), P.orange, [0, 0.95, -0.75], [0, 0, 0.06]),
    part(box(0.8, 0.7, 0.6), P.sun, [0.3, 0.42, -1.6], [0, 0.3, 0.06]),
    ...[-0.5, 0.1, 0.55].map((x) => part(tube(0.2, 0.2, 0.14, 14), P.navy, [x, 0.95 + x * 0.06, -1.28], [Math.PI / 2, 0, 0])),
  ]);
}

/** A round tree with oranges in it. */
export const tree = (scale = 1) => [part(tube(0.06, 0.08, 0.5, 7), P.white, [0, 0.25 * scale, 0], undefined, scale), part(ball(0.36, 10), P.leaf, [0, 0.72 * scale, 0], undefined, scale, 0.35), ...[[0.22, 0.8, 0.24], [-0.24, 0.68, 0.24], [0.02, 0.58, 0.34], [-0.08, 0.95, 0.24], [0.3, 0.62, 0.05]].map((at) => part(ball(0.075, 7), P.orange, at.map((v) => v * scale), undefined, scale))];
/** Bougainvillea, spilling over a wall. */
export const flowers = (seed, scale = 1) => [0, 1, 2, 3, 4, 5].map((i) => part(new THREE.IcosahedronGeometry(0.15, 0), i % 3 ? P.fuchsia : 0xff4fd8, [Math.sin(seed + i * 2.4) * 0.25 * scale, 0.1 + ((i * 0.37) % 0.3) * scale, Math.cos(seed * 2 + i * 1.9) * 0.14 * scale], [i, seed, 0], scale));
