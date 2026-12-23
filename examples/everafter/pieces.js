// The things a scene can hold: what hangs in the sky, what grows, what is built, what carries someone, and toys.
// Each is `{ row, colour, words, make({ a, d, l }) }`: `a` is its main paper, `d` and `l` that paper darker and lighter.
// Its foot is at y 0 and its middle at x 0. `seats` are where someone rides: x, y, a size, `whole` when their legs show, `lies` for a bed. They sit before layer `split`. `words` are other names for it.
import { CREAM, INK, arcTop, blob, box, cut, dark, el, fluff, lay, mix, move, poly, rib, star } from './paper.js';

const LIT = '#ffdf7a';
const WOOD = '#a9713f';
const thin = { thin: true };
/** A window with a light on behind it. */
const pane = (x, y, w, h, z, bars = CREAM) => [
  lay(LIT, z, box(x - w / 2, y, w, h, 0.03), { glow: 0.85, thin: true }),
  lay(bars, z + 1, box(x - 0.018, y, 0.036, h), thin),
  lay(bars, z + 1, box(x - w / 2, y + h / 2 - 0.018, w, 0.036), thin),
];
const arch = (x, y, w, h) => arcTop(x - w / 2, y, w, h, w / 2);
const wheel = (x, y, r, z) => [lay(INK, z, el(x, y, r)), lay('#c9cfd2', z + 1, el(x, y, r * 0.55), thin), lay(INK, z + 2, el(x, y, r * 0.16), thin)];

export const PIECES = {
  moon: {
    row: 'sky', colour: 'yellow', high: 3.05, thread: true, swing: true, lamp: [0, 0, 0.5],
    make: ({ a }) => [
      lay(a, 0, el(0, 0, 0.6), { glow: 0.75 }),
      lay(mix(a, '#d98a2b', 0.42), 1, el(-0.2, 0.17, 0.12), { glow: 0.75, thin: true }),
      lay(mix(a, '#d98a2b', 0.42), 1, el(0.2, -0.14, 0.15), { glow: 0.75, thin: true }),
      lay(mix(a, '#d98a2b', 0.42), 1, el(0.16, 0.27, 0.07), { glow: 0.75, thin: true }),
      lay(mix(a, '#d98a2b', 0.42), 1, el(-0.2, -0.26, 0.06), { glow: 0.75, thin: true }),
    ],
  },
  cloud: {
    row: 'sky', colour: 'white', high: 2.45, drift: true, stick: true,
    make: ({ a, d }) => [
      lay(mix(a, d, 0.3), 0, blob(-1.15, 0.02, -1.25, 0.3, -0.95, 0.52, -0.72, 0.5, -0.5, 0.86, -0.1, 0.8, 0.18, 1, 0.55, 0.82, 0.66, 0.56, 1.02, 0.56, 1.2, 0.26, 1.1, 0.02, 0, 0)),
      lay(a, 1, blob(-0.98, -0.1, -1.08, 0.16, -0.8, 0.36, -0.55, 0.32, -0.36, 0.62, 0, 0.55, 0.3, 0.72, 0.62, 0.5, 0.78, 0.3, 1.02, 0.24, 1.08, 0, 0.96, -0.12, 0, -0.13)),
    ],
  },
  headland: {
    row: 'back', colour: 'green', words: ['hill', 'hills', 'island', 'mountain', 'cliff'],
    make: ({ a, d, l }) => [
      lay(d, 0, 'M-1.9 0 C-1.7 .55 -1.2 .6 -.9 1 C-.5 1.36 .3 1.36 .75 1.14 C1.3 .95 1.7 .7 1.95 0 Z'),
      lay(a, 1, 'M-1.6 0 C-1.3 .32 -.9 .4 -.5 .72 C0 .95 .6 .86 1.05 .62 C1.45 .42 1.65 .2 1.75 0 Z'),
      lay(l, 2, 'M-1.2 0 C-.8 .16 -.4 .22 0 .4 C.5 .52 .9 .36 1.4 0 Z'),
    ],
  },
  lighthouse: {
    row: 'back', colour: 'red', lamp: [0, 2.95, 1],
    make: ({ a, d }) => {
      const at = (y) => 0.42 - 0.15 * ((y - 0.8) / 2);
      const band = (y0, y1) => poly(-at(y0), y0, -at(y1), y1, at(y1), y1, at(y0), y0);
      return [
        lay('#ffe9a8', -7, poly(-0.05, 3.05, -1.9, 3.5, -1.9, 2.6, -0.05, 2.88), { veil: true, thin: true }),
        lay('#54705c', 0, blob(-1, 0, -0.92, 0.42, -0.5, 0.74, 0, 0.9, 0.55, 0.74, 0.95, 0.4, 1.05, 0)),
        lay('#6f8b6d', 1, blob(-0.8, 0, -0.55, 0.32, -0.1, 0.52, 0.42, 0.4, 0.75, 0)),
        lay(CREAM, 2, poly(-at(0.6), 0.6, -at(2.8), 2.8, at(2.8), 2.8, at(0.6), 0.6)),
        lay(a, 3, band(0.95, 1.35), { thin: true }),
        lay(a, 3, band(1.75, 2.12), { thin: true }),
        lay(a, 3, band(2.45, 2.74), { thin: true }),
        lay(INK, 3, box(-0.4, 2.76, 0.8, 0.1, 0.03)),
        lay('#ffdf7a', 2, box(-0.2, 2.84, 0.4, 0.36), { glow: 1 }),
        lay(INK, 3, box(-0.03, 2.84, 0.05, 0.36), { thin: true }),
        lay(d, 3, 'M-.34 3.18 Q-.05 3.3 0 3.58 Q.05 3.3 .34 3.18 Z'),
        lay(INK, 4, cut('M-.11 .62 L-.11 .84 Q0 1 .11 .84 L.11 .62 Z'), { thin: true }),
        lay('#ffdf7a', 4, el(0, 1.56, 0.07), { glow: 0.8, thin: true }),
        lay('#ffdf7a', 4, el(0, 2.29, 0.06), { glow: 0.8, thin: true }),
      ];
    },
  },
  sun: {
    row: 'sky', colour: 'yellow', high: 3, thread: true, swing: true,
    make: ({ a, l }) => [lay(mix(a, '#f2963a', 0.55), 0, star(0, 0, 0.86, 14, 0.74), { glow: 0.6 }), lay(a, 1, el(0, 0, 0.56), { glow: 0.7 }), lay(l, 2, el(-0.06, 0.07, 0.4), { glow: 0.6, thin: true })],
  },
  star: {
    row: 'sky', colour: 'yellow', words: ['wishing star', 'shooting star', 'stars'], high: 2.9, thread: true, swing: true, lamp: [0, 0, 0.4],
    make: ({ a, l }) => [lay(a, 0, star(0, 0, 0.5, 5, 0.5), { glow: 0.85 }), lay(l, 1, star(0, 0, 0.27, 5, 0.5), { glow: 0.85, thin: true })],
  },
  planet: {
    row: 'sky', colour: 'purple', words: ['saturn', 'mars', 'world'], high: 2.8, thread: true, swing: true,
    make: ({ a, d, l }) => [
      lay('#ffd98a', 0, cut(el(0, 0, 1.02, 0.3, 0.32), el(0, 0, 0.8, 0.18, 0.32))), lay(a, 1, el(0, 0, 0.56)),
      lay(l, 2, 'M-.54 .1 C-.2 .02 .2 .16 .5 .24 L.42 .36 C.1 .26 -.2 .16 -.52 .22 Z', thin), lay(d, 2, 'M-.52 -.2 C-.2 -.26 .2 -.12 .54 -.1 L.5 -.24 C.2 -.26 -.1 -.38 -.42 -.36 Z', thin),
      lay('#ffd98a', 3, 'M-.97 -.32 C-.8 -.44 .2 -.3 .97 .32 C.7 .02 0 -.46 -.6 -.44 C-.8 -.44 -.9 -.4 -.97 -.32 Z'),
    ],
  },
  rainbow: {
    row: 'back', colour: 'red', words: [],
    make: ({ a }) => [a, '#f2963a', '#ffc93c', '#3f9a69', '#2f70b5', '#7b5ba9'].map((c, i) => {
      const [r, q] = [1.9 - i * 0.17, 1.7 - i * 0.17];
      return lay(c, i, `M${-r} 0 C${-r} ${r * 1.33} ${r} ${r * 1.33} ${r} 0 L${q} 0 C${q} ${q * 1.33} ${-q} ${q * 1.33} ${-q} 0 Z`);
    }),
  },
  kite: {
    row: 'sky', colour: 'red', high: 2.9, swing: true, words: [],
    make: ({ a, d, l }) => [
      lay(CREAM, 0, rib(0.025, 0.025, 0, -0.6, 0.16, -0.8, -0.06, -1, 0.1, -1.2), thin),
      ...[[0.12, -0.76, 0.4], [0, -0.96, -0.5], [0.08, -1.16, 0.3]].map(([x, y, r]) => lay('#ffc93c', 1, move(poly(0, 0, -0.17, 0.1, -0.17, -0.1, 0, 0, 0.17, 0.1, 0.17, -0.1), x, y, 1, r), thin)),
      lay(a, 1, poly(0, 0.7, 0.46, 0.14, 0, -0.62, -0.46, 0.14)), lay(l, 2, poly(0, 0.7, 0.46, 0.14, 0, 0.14), thin), lay(d, 2, poly(0, 0.14, -0.46, 0.14, 0, -0.62), thin),
    ],
  },
  balloon: {
    row: 'sky', colour: 'red', words: ['hot air balloon', 'hot-air balloon', 'airship'], high: 1.25, flies: true, stick: true, split: 6, seats: [{ x: -0.2, y: 0.16, size: 0.62 }, { x: 0.24, y: 0.14, size: 0.55 }],
    make: ({ a, d, l }) => [
      ...[-0.42, 0.42].map((x) => lay(WOOD, 0, rib(0.03, 0.03, x, 0.3, x * 1.3, 1.36))),
      lay(d, 1, 'M-.3 1.26 C-.62 1.44 -.98 1.7 -.98 2.12 C-.98 3.14 .98 3.14 .98 2.12 C.98 1.7 .62 1.44 .3 1.26 Z'), lay(a, 2, 'M-.2 1.26 C-.44 1.44 -.66 1.7 -.66 2.12 C-.66 3.14 .66 3.14 .66 2.12 C.66 1.7 .44 1.44 .2 1.26 Z'), lay('#ffc93c', 3, 'M-.08 1.26 C-.18 1.44 -.28 1.7 -.28 2.12 C-.28 3.14 .28 3.14 .28 2.12 C.28 1.7 .18 1.44 .08 1.26 Z'),
      lay(l, 4, 'M-.86 1.78 C-.4 1.6 .4 1.6 .86 1.78 L.94 1.94 C.4 1.76 -.4 1.76 -.94 1.94 Z', thin), lay(WOOD, 6, 'M-.5 .36 L.5 .36 L.4 -.16 Q0 -.24 -.4 -.16 Z'), lay('#c99358', 7, box(-0.54, 0.3, 1.08, 0.1, 0.05)), lay(dark(WOOD), 7, box(-0.44, 0.1, 0.88, 0.05), thin), lay(dark(WOOD), 7, box(-0.42, -0.04, 0.84, 0.05), thin),
    ],
  },
  rocket: {
    row: 'middle', colour: 'red', words: ['spaceship', 'space ship'], flies: true, high: 1, stick: true, split: 6, seats: [{ x: 0, y: 0.86, size: 0.62 }],
    make: ({ a, d }) => [
      lay('#ff9a3c', 0, 'M-.24 .3 C-.3 .06 -.1 .06 0 0 C.1 .06 .3 .06 .24 .3 Z', { glow: 0.8 }), lay(d, 1, 'M-.4 1 C-.8 .8 -.86 .4 -.8 .02 L-.36 .4 Z'), lay(d, 1, 'M.4 1 C.8 .8 .86 .4 .8 .02 L.36 .4 Z'), lay('#bfe3ee', 2, el(0, 1.36, 0.42)),
      lay(CREAM, 6, cut('M-.42 .3 C-.62 1 -.56 1.9 0 2.7 C.56 1.9 .62 1 .42 .3 Z', el(0, 1.36, 0.36))), lay(a, 7, 'M-.33 2.1 C-.22 2.36 -.12 2.54 0 2.7 C.12 2.54 .22 2.36 .33 2.1 C.1 2.02 -.1 2.02 -.33 2.1 Z'), lay(a, 7, cut(el(0, 1.36, 0.43), el(0, 1.36, 0.35))), lay(a, 7, 'M-.47 .5 L.47 .5 L.42 .3 L-.42 .3 Z'), lay('#ffc93c', 7, el(0, 0.72, 0.08), thin),
    ],
  },
  lights: {
    row: 'sky', colour: 'yellow', words: ['fairy lights', 'bunting', 'paper lanterns', 'string of lights'], high: 3, lamp: [0, -0.3, 0.5],
    make: ({ a }) => [
      lay('#e7eef2', 0, rib(0.03, 0.03, -1.5, 0.3, -0.75, -0.02, 0, -0.12, 0.75, -0.02, 1.5, 0.3), thin),
      ...[-1.2, -0.6, 0, 0.6, 1.2].flatMap((x, i) => { const y = -0.32 + x * x * 0.17; const c = [a, '#ff8d5c', '#8fd0c4', a, '#f39cb1'][i]; return [lay(c, 1, el(x, y, 0.17, 0.2), { glow: 0.7 }), lay(dark(c), 2, box(x - 0.08, y + 0.16, 0.16, 0.05), thin), lay(dark(c), 2, box(x - 0.08, y - 0.21, 0.16, 0.05), thin)]; }),
    ],
  },

  tree: {
    row: 'back', colour: 'green', words: ['oak', 'apple tree', 'orchard'],
    make: ({ a, d, l }) => [
      lay(dark(WOOD), 0, 'M-.24 0 C-.12 .3 -.14 .7 -.18 1.2 L.18 1.2 C.14 .7 .12 .3 .26 0 Z'), lay(d, 1, fluff(0, 1.62, 0.82, 11, 0.74)), lay(a, 2, fluff(-0.14, 1.72, 0.6, 10, 0.54, 0.24, 0.3)), lay(l, 3, fluff(-0.24, 1.86, 0.32, 8, 0.28, 0.24, 0.2)),
      ...[[0.42, 1.4], [-0.5, 1.4], [0.5, 1.84], [0.1, 1.5]].map(([x, y]) => lay('#e4533a', 3, el(x, y, 0.07), thin)),
    ],
  },
  pine: {
    row: 'back', colour: 'green', words: ['fir', 'fir tree', 'christmas tree', 'spruce'],
    make: ({ a, d, l }) => [lay(dark(WOOD), 0, box(-0.1, 0, 0.2, 0.5)), lay(d, 1, 'M0 1.5 C-.2 1 -.5 .6 -.86 .34 Q0 .2 .86 .34 C.5 .6 .2 1 0 1.5 Z'), lay(a, 2, 'M0 2.1 C-.16 1.6 -.4 1.2 -.68 .94 Q0 .8 .68 .94 C.4 1.2 .16 1.6 0 2.1 Z'), lay(l, 3, 'M0 2.6 C-.12 2.16 -.28 1.86 -.48 1.6 Q0 1.48 .48 1.6 C.28 1.86 .12 2.16 0 2.6 Z')],
  },
  palm: {
    row: 'back', colour: 'green', words: ['palm tree', 'coconut'],
    make: ({ a, d }) => [lay('#b98a55', 0, rib(0.26, 0.15, -0.12, 0, 0, 0.8, 0.22, 1.6, 0.34, 2)), ...[[2.6, d], [0.5, d], [3.4, a], [-0.25, a], [1.9, a], [1.15, d]].map(([r, c], i) => lay(c, 1 + (i >> 1), move('M0 -.04 C.3 .3 .7 .26 1.02 -.12 C.72 .04 .3 -.1 0 -.04 Z', 0.34, 2.02, r > 1.57 ? -1 : 1, r > 1.57 ? r - Math.PI : r, 1))), lay('#7a4d2c', 4, el(0.28, 1.92, 0.09)), lay('#7a4d2c', 4, el(0.44, 1.9, 0.09))],
  },
  bush: {
    row: 'front', colour: 'green', words: ['hedge', 'bushes', 'shrub'],
    make: ({ a, d, l }) => [lay(d, 0, 'M-.8 0 C-1 .4 -.7 .6 -.5 .54 C-.4 .84 0 .86 .14 .66 C.4 .8 .7 .6 .62 .38 C.86 .34 .86 .1 .8 0 Z'), lay(a, 1, 'M-.6 0 C-.74 .3 -.5 .42 -.34 .36 C-.24 .58 .04 .56 .12 .4 C.34 .48 .56 .3 .5 0 Z'), ...[[-0.3, 0.18], [0.16, 0.24], [0.36, 0.1]].map(([x, y]) => lay(l, 2, el(x, y, 0.05), thin))],
  },
  flower: {
    row: 'front', colour: 'pink', words: ['flowers', 'tulip', 'rose', 'daisy', 'sunflower', 'poppy', 'petal'],
    make: ({ a, l }) => [[-0.32, 0.62, 0.8], [0, 0.94, 1], [0.34, 0.7, 0.85]].flatMap(([x, y, s], i) => [
      lay('#3f8a5c', 0, rib(0.05, 0.04, x * 0.4, 0, x * 0.7, y * 0.5, x, y)), lay('#57a56f', 1, move('M0 0 C.06 .16 .2 .2 .3 .2 C.26 .06 .14 -.02 0 0 Z', x * 0.6, y * 0.35, i ? 0.8 : -0.8, 0, 0.8), thin),
      lay(i === 1 ? a : mix(a, '#ffc93c', i ? 0.55 : 0.25), 2 + i, fluff(x, y, 0.15 * s, 6, 0.15 * s, 0.55)), lay(i === 1 ? '#ffc93c' : l, 5, el(x, y, 0.075 * s), thin)]),
  },
  mushroom: {
    row: 'front', colour: 'red', words: ['toadstool', 'mushrooms', 'fairy ring'],
    make: ({ a }) => [
      lay('#e9d9bd', 0, 'M.3 0 Q.36 .2 .34 .36 L.52 .36 Q.52 .2 .58 0 Z'), lay(a, 1, 'M.14 .34 C.18 .68 .7 .68 .74 .34 Q.44 .26 .14 .34 Z'), lay('#f8eeda', 2, 'M-.2 0 Q-.12 .3 -.15 .56 L.15 .56 Q.12 .3 .22 0 Z'), lay(a, 3, 'M-.52 .5 C-.46 1.12 .46 1.12 .52 .5 Q0 .36 -.52 .5 Z'),
      ...[[-0.22, 0.66, 0.08], [0.08, 0.82, 0.09], [0.3, 0.6, 0.065], [0.02, 0.56, 0.05]].map(([x, y, r]) => lay(CREAM, 4, el(x, y, r), thin)),
    ],
  },
  rock: {
    row: 'front', colour: 'grey', words: ['stone', 'boulder', 'pebble', 'cave'],
    make: ({ a, d, l }) => [lay(d, 0, poly(-0.75, 0, -0.66, 0.36, -0.3, 0.62, 0.1, 0.56, 0.4, 0.7, 0.66, 0.4, 0.8, 0)), lay(a, 1, poly(-0.62, 0, -0.44, 0.34, -0.1, 0.4, 0.2, 0.3, 0.34, 0)), lay(l, 2, poly(-0.44, 0.34, -0.1, 0.4, -0.2, 0.22), thin)],
  },
  log: {
    row: 'front', colour: 'brown', words: ['stump', 'tree trunk', 'branch'], split: 3, seats: [{ x: -0.36, y: 0.38, whole: true, size: 0.9 }, { x: 0.42, y: 0.38, whole: true, size: 0.9 }],
    make: ({ a, d, l }) => [lay(a, 0, box(-0.95, 0, 1.8, 0.48, 0.16)), lay(d, 1, rib(0.035, 0.03, -0.8, 0.34, -0.2, 0.31, 0.4, 0.35), thin), lay(d, 1, rib(0.035, 0.03, -0.6, 0.16, 0, 0.18, 0.5, 0.14), thin), lay(l, 1, el(0.82, 0.24, 0.16, 0.24)), lay(d, 2, cut(el(0.82, 0.24, 0.1, 0.15), el(0.82, 0.24, 0.06, 0.1)), thin), lay('#57a56f', 1, 'M-.8 .48 C-.76 .62 -.6 .6 -.56 .52 C-.5 .62 -.36 .6 -.34 .48 Z')],
  },
  cactus: {
    row: 'middle', colour: 'green', words: [],
    make: ({ a, d, l }) => [lay(d, 0, rib(0.26, 0.24, -0.1, 0.62, -0.5, 0.7, -0.56, 1.14)), lay(d, 0, rib(0.24, 0.22, 0.1, 0.42, 0.48, 0.5, 0.54, 0.86)), lay(a, 1, box(-0.23, 0, 0.46, 1.6, 0.23)), ...[-0.1, 0.06].map((x) => lay(l, 2, box(x, 0.12, 0.03, 1.2), thin)), lay('#f39cb1', 2, fluff(0.04, 1.6, 0.1, 6, 0.1, 0.5))],
  },
  pumpkin: {
    row: 'front', colour: 'orange', words: ['squash'],
    make: ({ a, d, l }) => [lay('#5b7d3f', 0, rib(0.09, 0.07, 0, 0.6, 0.02, 0.76, 0.12, 0.84)), lay(d, 0, el(-0.3, 0.33, 0.3, 0.32)), lay(d, 0, el(0.3, 0.33, 0.3, 0.32)), lay(a, 1, el(0, 0.34, 0.34, 0.34)), lay(l, 2, el(-0.04, 0.38, 0.13, 0.24), thin)],
  },
  seaweed: {
    row: 'front', colour: 'teal', words: ['kelp'], on: 'water',
    make: ({ a, d, l }) => [lay(d, 0, rib(0.2, 0.05, -0.28, 0, -0.44, 0.4, -0.2, 0.7, -0.36, 1.1)), lay(a, 1, rib(0.22, 0.05, 0, 0, 0.16, 0.5, -0.06, 0.95, 0.12, 1.45)), lay(l, 2, rib(0.18, 0.04, 0.3, 0, 0.24, 0.3, 0.44, 0.6, 0.32, 0.9))],
  },
  reef: {
    row: 'middle', colour: 'pink', words: ['coral reef', 'corals', 'sponge'], on: 'water',
    make: ({ a, d, l }) => [
      lay(d, 0, rib(0.24, 0.16, 0, 0, -0.3, 0.55, -0.5, 1.1)), lay(a, 1, rib(0.24, 0.16, 0, 0, 0.02, 0.7, 0, 1.45)), lay(d, 0, rib(0.24, 0.16, 0, 0, 0.3, 0.5, 0.5, 1)), lay(d, 0, rib(0.16, 0.12, -0.3, 0.55, -0.62, 0.66, -0.8, 0.95)), lay(a, 1, rib(0.15, 0.12, 0.02, 0.8, 0.3, 1, 0.38, 1.35)), lay(a, 1, rib(0.13, 0.1, 0, 0.6, -0.2, 0.86, -0.24, 1.2)),
      lay('#ffc93c', 3, 'M.3 0 C.24 .3 .34 .5 .5 .54 C.7 .52 .8 .28 .74 0 Z'), ...[[0.44, 0.36], [0.58, 0.24], [0.42, 0.14]].map(([x, y]) => lay('#e39a2b', 4, el(x, y, 0.045), thin)), lay(l, 3, 'M-.8 0 C-.84 .24 -.66 .4 -.5 .34 C-.36 .4 -.24 .24 -.28 0 Z'),
    ],
  },
  shell: {
    row: 'front', colour: 'coral', words: ['seashell', 'pearl'],
    make: ({ a, d, l }) => [lay(d, 0, 'M-.18 0 L.18 0 L.12 .14 L-.12 .14 Z'), lay(a, 1, fluff(0, 0.36, 0.34, 9, 0.28, 0.2, -1.57)), ...[-0.5, -0.25, 0, 0.25, 0.5].map((r) => lay(l, 2, rib(0.02, 0.05, 0, 0.1, Math.sin(r * 1.6) * 0.32, 0.12 + Math.cos(r * 1.6) * 0.46), thin))],
  },
  snowman: {
    row: 'middle', colour: 'red', words: ['snow man', 'snowwoman', 'snowball'],
    make: ({ a, d }) => [
      lay('#7a5638', 0, rib(0.05, 0.03, -0.3, 0.82, -0.62, 1.04, -0.8, 1)), lay('#7a5638', 0, rib(0.05, 0.03, 0.3, 0.82, 0.62, 1.04, 0.8, 1.16)), lay('#e6eef4', 0, el(0, 0.42, 0.52, 0.46)), lay('#fbfdff', 1, el(0, 0.94, 0.38, 0.36)), lay('#fbfdff', 2, el(0, 1.4, 0.29)),
      ...[0.78, 0.98].map((y) => lay(INK, 2, el(0, y, 0.035), thin)), lay(a, 3, 'M-.3 1.2 Q0 1.06 .3 1.2 L.28 1.3 Q0 1.18 -.28 1.3 Z'), lay(d, 4, 'M.1 1.2 L.24 .86 L.36 .92 L.26 1.24 Z'), ...[-0.1, 0.1].map((x) => lay(INK, 3, el(x, 1.48, 0.032), thin)), lay('#f2963a', 4, poly(-0.02, 1.43, 0.24, 1.38, -0.02, 1.35)), lay(INK, 3, box(-0.32, 1.6, 0.64, 0.07, 0.03)), lay(INK, 3, box(-0.2, 1.62, 0.4, 0.32, 0.03)), lay(a, 4, box(-0.2, 1.67, 0.4, 0.07), thin),
    ],
  },
  igloo: {
    row: 'middle', colour: 'white', words: ['ice house'],
    make: ({ a }) => [
      lay('#8fbbd8', 0, 'M-1 0 C-1 1.5 1 1.5 1 0 Z'), ...[[0.32, 0.95], [0.64, 0.8]].map(([y, w]) => lay(a, 1, box(-w, y, 2 * w, 0.045), thin)), ...[[-0.6, 0], [0.1, 0.36], [-0.3, 0.36], [0.62, 0], [0.5, 0.36], [0, 0.68]].map(([x, y]) => lay(a, 1, box(x, y, 0.04, 0.3), thin)),
      lay('#c4deee', 2, 'M-.5 0 C-.5 .9 .3 .9 .3 0 Z'), lay('#23405f', 3, 'M-.36 0 C-.36 .68 .16 .68 .16 0 Z'), lay(LIT, 4, 'M-.24 0 C-.24 .4 .04 .4 .04 0 Z', { glow: 0.7, thin: true }),
    ],
  },

  house: {
    row: 'back', colour: 'coral', words: ['home', 'cottage', 'cabin', 'hut'],
    make: ({ a, d }) => [
      lay('#8a5a44', 0, box(0.34, 1.6, 0.24, 0.72)), lay(a, 1, poly(-0.78, 0, -0.78, 1.3, 0, 2.1, 0.78, 1.3, 0.78, 0)), lay(d, 2, 'M-1.02 1.2 L0 2.24 L1.02 1.2 L.86 1.1 L0 1.98 L-.86 1.1 Z'), ...pane(-0.4, 0.62, 0.36, 0.42, 2), ...pane(0.42, 0.62, 0.36, 0.42, 2), lay(LIT, 2, el(0, 1.52, 0.15), { glow: 0.85, thin: true }),
      lay('#2f6f7d', 2, arch(0, 0, 0.36, 0.72)), lay('#ffc93c', 3, el(0.1, 0.34, 0.03), thin), lay('#57a56f', 3, box(-0.62, 0.5, 0.44, 0.1, 0.04)), lay('#57a56f', 3, box(0.2, 0.5, 0.44, 0.1, 0.04)),
    ],
  },
  castle: {
    row: 'back', colour: 'purple', words: ['palace', 'fort', 'tower', 'sandcastle'],
    make: ({ a, d, l }) => {
      const spire = (x, y, w, z) => [lay('#ffc93c', z - 1, poly(x, y + 0.7, x, y + 1.1, x + 0.3, y + 1, x, y + 0.9)), lay('#d8432b', z, `M${x - w} ${y} Q${x - 0.06} ${y + 0.4} ${x} ${y + 0.9} Q${x + 0.06} ${y + 0.4} ${x + w} ${y} Z`)];
      return [
        lay(d, 0, box(-0.34, 0, 0.68, 2.1)), ...spire(0, 2.08, 0.46, 1), lay(l, 2, box(-1.24, 0, 0.56, 1.74)), lay(l, 2, box(0.68, 0, 0.56, 1.74)), ...spire(-0.96, 1.72, 0.4, 3), ...spire(0.96, 1.72, 0.4, 3),
        lay(a, 3, poly(-0.8, 0, -0.8, 1.24, -0.62, 1.24, -0.62, 1.06, -0.44, 1.06, -0.44, 1.24, -0.26, 1.24, -0.26, 1.06, -0.09, 1.06, -0.09, 1.24, 0.09, 1.24, 0.09, 1.06, 0.26, 1.06, 0.26, 1.24, 0.44, 1.24, 0.44, 1.06, 0.62, 1.06, 0.62, 1.24, 0.8, 1.24, 0.8, 0)), lay(dark(WOOD), 4, arch(0, 0, 0.56, 0.78)), ...[-0.12, 0.08].map((x) => lay(WOOD, 5, box(x, 0, 0.04, 0.6), thin)),
        ...[[-0.96, 1.34, 3], [0.96, 1.34, 3], [0, 1.5, 1], [-0.52, 0.52, 4], [0.52, 0.52, 4]].map(([x, y, z]) => lay(LIT, z, arch(x, y, 0.18, 0.32), { glow: 0.85, thin: true })),
      ];
    },
  },
  barn: {
    row: 'back', colour: 'red', words: ['stable', 'farmhouse', 'shed'],
    make: ({ a, d }) => [
      lay(a, 0, 'M-1 0 L-1 1.1 L-.7 1.66 L0 2 L.7 1.66 L1 1.1 L1 0 Z'), lay(d, 1, 'M-1.14 1.02 L-.8 1.74 L0 2.14 L.8 1.74 L1.14 1.02 L.98 .98 L.68 1.58 L0 1.92 L-.68 1.58 L-.98 .98 Z'),
      ...[-1, 1].flatMap((s) => { const x = s < 0 ? -0.46 : 0.01; return [lay(CREAM, 1, box(x, 0, 0.45, 0.86)), lay(d, 2, box(x + 0.05, 0.05, 0.35, 0.76), thin), lay(CREAM, 3, rib(0.05, 0.05, x + 0.05, 0.05, x + 0.4, 0.81), thin), lay(CREAM, 3, rib(0.05, 0.05, x + 0.4, 0.05, x + 0.05, 0.81), thin)]; }), ...pane(0, 1.2, 0.36, 0.36, 1),
    ],
  },
  shop: {
    row: 'back', colour: 'teal', words: ['bakery', 'cafe', 'store', 'market', 'library', 'school'],
    make: ({ a, d }) => [
      lay(a, 0, box(-0.9, 0, 1.8, 1.96)), lay(d, 1, box(-0.98, 1.9, 1.96, 0.14)), ...pane(-0.44, 1.34, 0.3, 0.4, 1), ...pane(0.44, 1.34, 0.3, 0.4, 1), lay(LIT, 1, box(-0.76, 0.24, 0.92, 0.62, 0.03), { glow: 0.85 }), lay('#8a5a3a', 2, box(-0.7, 0.24, 0.8, 0.1), thin),
      ...[-0.54, -0.3, -0.06].map((x, i) => lay(['#e58b3d', '#c9743a', '#f39cb1'][i], 2, move('M-.1 0 C-.12 .18 .12 .18 .1 0 Z', x, 0.34), thin)), lay(dark(WOOD), 1, box(0.32, 0, 0.42, 0.92, 0.03)), lay('#bfe3ee', 2, box(0.4, 0.44, 0.26, 0.38, 0.02), thin),
      ...[0, 1, 2, 3, 4, 5, 6].map((i) => lay(i % 2 ? CREAM : '#d8432b', 3, move('M0 1.22 L0 1.02 C0 .86 .28 .86 .28 1.02 L.28 1.22 Z', -0.98 + i * 0.28, 0))),
    ],
  },
  windmill: {
    row: 'back', colour: 'white', words: ['mill'],
    make: ({ a, d }) => [
      lay(a, 0, poly(-0.52, 0, -0.32, 1.7, 0.32, 1.7, 0.52, 0)), lay('#d8432b', 1, 'M-.42 1.64 C-.4 2.2 .4 2.2 .42 1.64 Z'), ...pane(0, 0.96, 0.22, 0.28, 1, d), lay('#2f6f7d', 1, arch(0, 0, 0.32, 0.6)),
      ...[0.4, 1.97, 3.54, 5.11].flatMap((r) => [lay(WOOD, 3, move(box(0, -0.025, 1.1, 0.05), 0, 1.76, 1, r)), lay('#f2e3c6', 4, move(cut(box(0.24, 0.02, 0.84, 0.25), box(0.3, 0.06, 0.2, 0.16), box(0.56, 0.06, 0.2, 0.16), box(0.82, 0.06, 0.2, 0.16)), 0, 1.76, 1, r))]), lay(INK, 5, el(0, 1.76, 0.08)),
    ],
  },
  bridge: {
    row: 'middle', colour: 'grey', split: 3, seats: [{ x: -0.4, y: 0.6, whole: true, size: 0.8 }, { x: 0.45, y: 0.6, whole: true, size: 0.8 }], words: [],
    make: ({ a, d, l }) => [
      lay(d, 0, 'M-1.6 0 L-1.6 .3 C-.8 .84 .8 .84 1.6 .3 L1.6 0 Z'), lay(a, 4, 'M-1.7 0 L-1.7 .5 C-.8 1.02 .8 1.02 1.7 .5 L1.7 0 L.8 0 C.8 .72 -.8 .72 -.8 0 Z'), lay(l, 5, 'M-1.76 .46 L-1.76 .6 C-.8 1.12 .8 1.12 1.76 .6 L1.76 .46 C.8 .98 -.8 .98 -1.76 .46 Z'),
      ...[[-1.3, 0.2], [-1.06, 0.42], [1.06, 0.36], [1.3, 0.14], [-1.56, 0.04]].map(([x, y]) => lay(d, 5, box(x, y, 0.22, 0.1, 0.04), thin)),
    ],
  },
  treehouse: {
    row: 'back', colour: 'yellow', words: ['tree house', 'den'],
    make: ({ a, d }) => [
      lay('#2f7d57', 0, fluff(0, 2.1, 0.94, 12, 0.7)), lay(dark(WOOD), 1, 'M-.34 0 C-.16 .4 -.2 1 -.26 1.6 L.26 1.6 C.2 1 .16 .4 .36 0 Z'), lay('#4fa873', 1, fluff(0.3, 2.44, 0.5, 9, 0.38)), lay(WOOD, 3, box(-0.84, 1.06, 1.68, 0.12, 0.03)), lay(a, 2, box(-0.56, 1.16, 1.12, 0.72)), lay('#d8432b', 3, poly(-0.76, 1.82, 0, 2.38, 0.76, 1.82)),
      ...pane(0.26, 1.38, 0.28, 0.3, 3), lay(d, 3, arch(-0.24, 1.16, 0.3, 0.52)), lay(WOOD, 3, box(-0.42, 0, 0.05, 1.1)), lay(WOOD, 3, box(-0.14, 0, 0.05, 1.1)), ...[0.16, 0.38, 0.6, 0.82].map((y) => lay(WOOD, 4, box(-0.44, y, 0.37, 0.05), thin)),
    ],
  },
  tent: {
    row: 'middle', colour: 'orange', words: ['teepee', 'camp', 'marquee'],
    make: ({ a, d, l }) => [lay(WOOD, 0, rib(0.05, 0.05, -0.12, 1.52, 0.1, 1.2)), lay(WOOD, 0, rib(0.05, 0.05, 0.12, 1.52, -0.1, 1.2)), lay(a, 1, 'M0 1.36 C-.3 .8 -.7 .3 -1.06 0 L1.06 0 C.7 .3 .3 .8 0 1.36 Z'), lay(LIT, 2, 'M0 .96 C-.12 .6 -.24 .3 -.4 0 L.4 0 C.24 .3 .12 .6 0 .96 Z', { glow: 0.75, thin: true }), lay(l, 3, 'M0 1.02 C-.12 .6 -.28 .3 -.48 0 L-.2 0 C-.22 .3 -.1 .6 0 1.02 Z'), lay(d, 3, 'M0 1.02 C.12 .6 .28 .3 .48 0 L.2 0 C.22 .3 .1 .6 0 1.02 Z')],
  },
  campfire: {
    row: 'front', colour: 'orange', words: ['fire', 'bonfire', 'marshmallow'], lamp: [0, 0.4, 0.9],
    make: ({ a }) => [lay(a, 1, 'M-.3 .12 C-.46 .5 -.14 .56 -.16 .86 C.06 .72 .02 .56 .12 .5 C.16 .62 .14 .7 .12 .76 C.4 .56 .42 .3 .3 .12 Z', { glow: 0.85 }), lay('#ffd45c', 2, 'M-.18 .12 C-.24 .34 -.04 .4 -.04 .6 C.12 .5 .22 .3 .16 .12 Z', { glow: 0.95, thin: true }), lay('#8a5a34', 3, rib(0.13, 0.11, -0.44, 0.06, 0.4, 0.2)), lay('#9c6a3e', 4, rib(0.13, 0.11, 0.44, 0.06, -0.4, 0.2))],
  },
  'lamp post': {
    row: 'middle', colour: 'black', words: ['street lamp', 'streetlight', 'lamppost', 'street light'], lamp: [0, 2.1, 0.9],
    make: ({ a, l }) => [lay(a, 0, box(-0.05, 0, 0.1, 1.84)), lay(a, 1, 'M-.2 0 L-.12 .2 L.12 .2 L.2 0 Z'), lay(a, 1, el(0, 1.2, 0.09, 0.05)), lay('#ffe28a', 1, poly(-0.14, 1.84, -0.2, 2.24, 0.2, 2.24, 0.14, 1.84), { glow: 1 }), lay(a, 2, poly(-0.27, 2.22, 0, 2.46, 0.27, 2.22)), lay(l, 2, box(-0.018, 1.84, 0.036, 0.4), thin), lay(a, 2, box(-0.17, 1.8, 0.34, 0.07, 0.03))],
  },
  fence: {
    row: 'middle', colour: 'white', words: ['gate'],
    make: ({ a, d }) => [lay(d, 0, box(-1.2, 0.2, 2.4, 0.1)), lay(d, 0, box(-1.2, 0.5, 2.4, 0.1)), ...[-1, -0.6, -0.2, 0.2, 0.6, 1].map((x) => lay(a, 1, poly(x - 0.1, 0, x - 0.1, 0.66, x, 0.8, x + 0.1, 0.66, x + 0.1, 0)))],
  },

  boat: {
    row: 'front', colour: 'red', words: ['rowing boat', 'canoe', 'rowboat', 'dinghy', 'ferry'], rocks: true, on: 'water',
    seats: [{ x: -0.42, y: 0.3, size: 0.92 }, { x: 0.5, y: 0.36, size: 0.92 }, { x: 0.02, y: 0.36, size: 0.8 }],
    make: ({ a, d, l }) => [
      lay(d, 0, 'M-1.16 .74 C-.9 .6 .9 .6 1.26 .76 L1.1 .4 L-1 .4 Z'),
      lay('#c58a4c', 6, rib(0.07, 0.07, 1.02, 1.5, 0.62, 0.55, 0.42, 0.05)),
      lay(a, 7, 'M-1.38 .7 C-1.2 .06 -.85 0 -.5 0 L.72 0 C1.05 0 1.32 .14 1.52 .72 Z'),
      lay(l, 8, 'M-1.24 .4 C-.6 .32 .7 .32 1.4 .42 L1.34 .28 C.7 .18 -.6 .18 -1.16 .27 Z', { thin: true }),
      lay(CREAM, 8, 'M-1.46 .68 L-1.44 .8 C-.6 .7 .7 .7 1.56 .82 L1.6 .7 C.7 .57 -.6 .57 -1.46 .68 Z'),
    ],
  },
  sailboat: {
    row: 'front', colour: 'blue', words: ['ship', 'yacht', 'pirate ship', 'sailing boat', 'raft'], rocks: true, on: 'water', split: 6, seats: [{ x: -0.62, y: 0.32, size: 0.82 }, { x: 0.68, y: 0.36, size: 0.82 }],
    make: ({ a, d, l }) => [
      lay(WOOD, 0, box(-0.04, 0.3, 0.08, 2.1)), lay('#fbf4e4', 1, 'M.1 2.3 C.7 1.9 .94 1.7 .98 1.34 L.1 1.34 Z'), lay('#ff9d7c', 1, 'M-.1 2.1 C-.5 1.8 -.72 1.6 -.78 1.34 L-.1 1.34 Z'), lay('#d8432b', 1, poly(0, 2.4, 0, 2.66, -0.36, 2.53)), lay('#ffc93c', 2, star(0.38, 1.64, 0.15), thin), lay(d, 0, 'M-1.2 .74 C-.9 .62 .9 .62 1.3 .76 L1.1 .4 L-1 .4 Z'),
      lay(a, 7, 'M-1.44 .74 C-1.24 .08 -.85 0 -.5 0 L.76 0 C1.1 0 1.36 .14 1.58 .76 Z'), lay(CREAM, 8, 'M-1.5 .7 L-1.48 .82 C-.6 .72 .7 .72 1.62 .85 L1.66 .72 C.7 .59 -.6 .59 -1.5 .7 Z'), lay(l, 8, 'M-1.28 .4 C-.6 .32 .7 .32 1.44 .42 L1.38 .28 C.7 .18 -.6 .18 -1.2 .27 Z', thin),
    ],
  },
  bus: {
    row: 'front', colour: 'red', words: ['school bus', 'coach', 'van', 'tram', 'lorry', 'truck'], split: 6, seats: [{ x: -0.78, y: 0.42, size: 0.66 }, { x: 0, y: 0.42, size: 0.66 }, { x: 0.76, y: 0.42, size: 0.6 }],
    make: ({ a, d }) => [
      lay('#ffe9ae', 0, box(-1.3, 0.3, 2.6, 1.3, 0.1), { glow: 0.55 }), lay(a, 6, cut('M-1.44 .22 L-1.44 1.56 Q-1.44 1.78 -1.2 1.78 L1.14 1.78 Q1.36 1.78 1.42 1.56 L1.56 .8 L1.56 .22 Z', box(-1.14, 0.84, 0.7, 0.66, 0.1), box(-0.35, 0.84, 0.7, 0.66, 0.1), 'M.44 .84 L.44 1.5 L1.16 1.5 L1.3 .84 Z')),
      lay(CREAM, 7, box(-1.44, 0.62, 3, 0.08), thin), lay(d, 7, box(-1.5, 0.2, 3.1, 0.1, 0.05)), lay(LIT, 7, el(1.46, 0.46, 0.08), { glow: 1, thin: true }), ...wheel(-0.86, 0.25, 0.25, 8), ...wheel(0.92, 0.25, 0.25, 8),
    ],
  },
  train: {
    row: 'front', colour: 'green', words: ['steam train', 'engine', 'railway', 'locomotive'], split: 6, seats: [{ x: -0.7, y: 0.5, size: 0.74 }],
    make: ({ a, d }) => [
      lay('#ffe9ae', 0, box(-1.3, 0.4, 1.26, 1.3), { glow: 0.55 }), lay('#eef3f4', 0, blob(0.86, 1.6, 0.78, 1.8, 1, 1.9, 0.86, 2.1, 1.2, 2.16, 1.42, 2, 1.3, 1.78, 1.12, 1.7)),
      lay(a, 6, cut(box(-1.4, 0.3, 1.42, 1.5, 0.05), box(-1.22, 0.86, 1.04, 0.72, 0.08))), lay(d, 7, box(-1.52, 1.72, 1.66, 0.14, 0.06)), lay(a, 6, 'M0 .36 L0 1.2 L1.1 1.2 C1.4 1.2 1.4 .36 1.1 .36 Z'), ...[0.3, 0.7].map((x) => lay('#ffc93c', 7, box(x, 0.36, 0.07, 0.84), thin)),
      lay(INK, 5, poly(0.86, 1.18, 0.78, 1.6, 1.14, 1.6, 1.06, 1.18)), lay('#ffc93c', 7, 'M.36 1.2 C.36 1.46 .64 1.46 .64 1.2 Z'), lay('#d8432b', 7, poly(1.2, 0.36, 1.6, 0.06, 1.2, 0.06)), lay('#d8432b', 7, box(-1.46, 0.24, 2.76, 0.13)), ...wheel(-1, 0.26, 0.26, 8), ...wheel(-0.4, 0.26, 0.26, 8), ...wheel(0.3, 0.2, 0.2, 8), ...wheel(0.84, 0.2, 0.2, 8),
    ],
  },
  car: {
    row: 'front', colour: 'yellow', words: ['taxi', 'racing car', 'jeep'], split: 6, seats: [{ x: -0.38, y: 0.42, size: 0.78 }, { x: 0.36, y: 0.42, size: 0.74 }],
    make: ({ a, d, l }) => [lay(INK, 0, box(-0.86, 0.4, 0.1, 0.62, 0.05)), lay('#bfe3ee', 1, 'M.78 .66 L.96 1.24 L1.04 1.24 L1.04 .66 Z'), lay(a, 6, 'M-1.24 .2 C-1.36 .7 -1.1 .82 -.8 .8 L.8 .78 C1.2 .76 1.4 .6 1.36 .2 Z'), lay(l, 7, 'M-1.18 .6 C-.6 .68 .7 .66 1.24 .56 L1.3 .48 C.7 .58 -.6 .6 -1.24 .5 Z', thin), lay(LIT, 7, el(1.22, 0.38, 0.09), { glow: 1, thin: true }), lay(d, 7, box(-1.34, 0.16, 2.76, 0.1, 0.05)), ...wheel(-0.74, 0.25, 0.25, 8), ...wheel(0.8, 0.25, 0.25, 8)],
  },
  digger: {
    row: 'front', colour: 'yellow', words: ['excavator', 'bulldozer', 'tractor', 'crane', 'dumper'], split: 6, seats: [{ x: -0.42, y: 0.66, size: 0.72 }],
    make: ({ a, d, l }) => [
      lay('#bfe3ee', 0, box(-0.86, 0.7, 0.92, 0.94, 0.06)), lay(d, 1, box(-0.94, 1.6, 1.08, 0.12, 0.05)), lay(a, 0, rib(0.13, 0.11, 0.1, 0.74, 0.5, 1.7, 1.1, 1.78, 1.42, 1.1)), lay(d, 1, el(0.98, 1.6, 0.09), thin),
      lay('#8b98a6', 2, 'M1.2 1.16 L1.6 1.16 C1.66 .8 1.5 .56 1.16 .54 L1.02 .68 C1.2 .72 1.26 .9 1.2 1.16 Z'), ...[1.04, 1.16].map((x) => lay(CREAM, 3, poly(x, 0.68, x + 0.1, 0.68, x, 0.5), thin)),
      lay(a, 6, 'M-1.16 .42 L-1.16 .92 C-1.12 1 -1 1 -.92 .98 L-.1 .98 C.3 .98 .44 .8 .46 .42 Z'), lay(l, 7, 'M-1.1 .86 L.3 .82 L.34 .74 L-1.1 .78 Z', thin), lay(d, 6, box(-0.92, 0.9, 0.08, 0.74)), lay(d, 6, box(0.04, 0.9, 0.08, 0.74)), lay(LIT, 7, el(0.32, 0.64, 0.07), { glow: 1, thin: true }),
      lay(INK, 8, box(-1.2, 0, 1.72, 0.44, 0.22)), lay('#5d6b7c', 9, box(-1.12, 0.07, 1.56, 0.3, 0.15), thin), ...[-0.9, -0.34, 0.22].map((x) => lay(INK, 10, el(x, 0.22, 0.12), thin)),
    ],
  },
  sledge: {
    row: 'front', colour: 'red', words: ['sled', 'sleigh', 'toboggan'], split: 4, seats: [{ x: -0.4, y: 0.34, size: 0.86 }, { x: 0.36, y: 0.34, size: 0.86 }],
    make: ({ a, d }) => [lay(d, 0, 'M-1 .66 L-.86 .26 L.8 .26 L.74 .5 L-.8 .5 Z'), lay(a, 5, 'M-1.12 .86 C-1.02 .8 -.98 .3 -.86 .26 L.86 .26 C1.1 .3 1.02 .62 1.2 .7 C1 .8 .9 .56 .7 .54 L-.7 .5 C-.86 .52 -.86 .86 -1.12 .86 Z'), lay('#ffc93c', 6, rib(0.07, 0.07, -1.06, 0.05, 0.8, 0.05, 1.16, 0.11, 1.3, 0.34)), ...[-0.6, 0.6].map((x) => lay('#ffc93c', 4, box(x, 0.06, 0.06, 0.22)))],
  },
  submarine: {
    row: 'middle', colour: 'yellow', words: ['sub'], bobs: true, on: 'water', split: 6, seats: [{ x: -0.48, y: 0.2, size: 0.66 }, { x: 0.44, y: 0.2, size: 0.66 }],
    make: ({ a, d, l }) => [
      lay('#cfeaf2', 0, box(-1.1, 0.3, 2.2, 0.9), { glow: 0.3 }), lay(d, 1, rib(0.09, 0.09, 0.16, 1.3, 0.16, 1.9, 0.5, 1.92)), lay(d, 5, box(-0.36, 1.2, 0.76, 0.42, 0.1)), lay(d, 5, 'M-1.24 .72 L-1.7 1.14 L-1.7 .3 Z'),
      lay(a, 6, cut(el(0, 0.72, 1.4, 0.66), el(-0.48, 0.76, 0.38), el(0.44, 0.76, 0.38))), ...[-0.48, 0.44].map((x) => lay(d, 7, cut(el(x, 0.76, 0.45), el(x, 0.76, 0.37)))), lay(l, 7, 'M-1.1 .3 C-.6 .04 .6 .04 1.1 .3 C.6 .18 -.6 .18 -1.1 .3 Z', thin), lay(LIT, 7, el(1.16, 0.74, 0.1), { glow: 1 }),
    ],
  },
  bicycle: {
    row: 'front', colour: 'teal', words: ['bike', 'tricycle', 'scooter'], split: 2, seats: [{ x: -0.22, y: 0.62, size: 0.8 }],
    make: ({ a, d }) => [...[-0.62, 0.62].flatMap((x) => [lay(INK, 0, cut(el(x, 0.4, 0.4), el(x, 0.4, 0.32))), ...[0, 1, 2].map((i) => lay('#c9cfd2', 0, move(box(-0.33, -0.012, 0.66, 0.024), x, 0.4, 1, i * 1.05 + 0.3), thin))]), lay(a, 3, rib(0.09, 0.09, -0.62, 0.4, -0.2, 0.84, 0.46, 0.9)), lay(a, 3, rib(0.09, 0.09, -0.62, 0.4, 0.04, 0.36, 0.46, 0.9)), lay(a, 3, rib(0.09, 0.08, 0.62, 0.4, 0.46, 0.96, 0.42, 1.16)), lay(INK, 4, rib(0.08, 0.08, 0.26, 1.24, 0.42, 1.18, 0.56, 1.22)), lay(d, 4, box(-0.46, 0.8, 0.44, 0.1, 0.05)), lay('#c99358', 4, 'M.5 1.06 L.98 1.06 L.9 .74 L.58 .74 Z')],
  },
};
