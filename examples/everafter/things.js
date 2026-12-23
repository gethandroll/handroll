// Things for indoors, and the small things a story turns on: a tooth, a key, a cake. The same shape as pieces.js. Small
// things are cut larger than life, so a child sees them.
import { CREAM, INK, arcTop, blob, box, cut, dark, el, fluff, lay, mix, move, poly, rib, star } from './paper.js';
import { bead } from './animals.js';

const LIT = '#ffdf7a';
const WOOD = '#a9713f';
const thin = { thin: true };

export const THINGS = {
  bed: {
    row: 'front', scale: 1.3, colour: 'blue', words: ['cot', 'bunk', 'bunk bed', 'hammock', 'pillow'], split: 6, seats: [{ x: -0.66, y: 0.3, size: 0.8, lies: true }, { x: 0.04, y: 0.36, size: 0.68, lies: true }, { x: 0.68, y: 0.36, size: 0.64, lies: true }],
    make: ({ a, d, l }) => [
      lay(dark(WOOD), 0, arcTop(-1.36, 0, 2.72, 1.5, 0.5)), lay(WOOD, 1, arcTop(-1.22, 0.1, 2.44, 1.26, 0.42), thin), ...[-0.66, 0.02, 0.66].map((x) => lay('#fffaf0', 2, blob(x - 0.36, 0.7, x - 0.38, 1.12, x, 1.22, x + 0.38, 1.12, x + 0.36, 0.7))),
      lay('#fffaf0', 6, box(-1.28, 0.5, 2.56, 0.24, 0.06)), lay(a, 7, 'M-1.32 .12 L-1.32 .58 Q0 .66 1.32 .58 L1.32 .12 Z'), ...[-1.04, -0.62, -0.2, 0.22, 0.64, 1.06].map((x, i) => lay(i % 2 ? l : d, 8, i % 2 ? el(x, 0.36, 0.09) : star(x, 0.36, 0.13), thin)), lay(WOOD, 8, box(-1.42, 0, 0.16, 0.86, 0.07)), lay(WOOD, 8, box(1.26, 0, 0.16, 0.86, 0.07)), lay(WOOD, 7, box(-1.36, 0.04, 2.72, 0.14)),
    ],
  },
  window: {
    row: 'back', colour: 'red', words: ['curtain', 'windowsill'],
    make: ({ a, d }, { hour }) => [
      // The sky outside is the page's own.
      lay(WOOD, 0, box(-0.72, 0.9, 1.44, 1.56, 0.04)), lay({ day: '#8ed2ec', dusk: '#e58a7c', dawn: '#f6c9a8' }[hour] ?? '#22408a', 1, box(-0.62, 1, 1.24, 1.36), { glow: 0.25 }), lay('#ffe28a', 2, el(0.24, 1.96, 0.17), { glow: 1, thin: true }),
      ...(hour === 'day' || hour === 'dawn' ? [] : [lay('#ffe28a', 2, star(-0.3, 2.08, 0.07), { glow: 1, thin: true }), lay('#ffe28a', 2, star(-0.14, 1.42, 0.05), { glow: 1, thin: true })]), lay(hour === 'day' ? '#7cc07f' : '#3b6b8f', 2, 'M-.62 1 L-.62 1.24 C-.3 1.42 .1 1.14 .62 1.32 L.62 1 Z', thin),
      lay(CREAM, 3, box(-0.03, 1, 0.06, 1.36)), lay(CREAM, 3, box(-0.62, 1.66, 1.24, 0.06)), lay(a, 4, 'M-.88 2.5 L-.3 2.5 C-.34 2 -.56 1.7 -.7 1.5 C-.66 1.2 -.64 1 -.62 .8 L-.92 .8 Z'), lay(a, 4, 'M.88 2.5 L.3 2.5 C.34 2 .56 1.7 .7 1.5 C.66 1.2 .64 1 .62 .8 L.92 .8 Z'),
      ...[-1, 1].map((s) => lay('#ffc93c', 5, box(s * 0.78 - 0.14, 1.46, 0.28, 0.07, 0.03), thin)), lay(d, 5, box(-1, 2.46, 2, 0.1, 0.05)), lay(CREAM, 4, box(-0.82, 0.8, 1.64, 0.11, 0.03)),
    ],
  },
  door: {
    row: 'back', colour: 'teal', words: ['doorway', 'cupboard', 'wardrobe'],
    make: ({ a, d }) => [lay(CREAM, 0, box(-0.6, 0, 1.2, 2.16, 0.04)), lay(a, 1, box(-0.48, 0, 0.96, 2.04)), ...[[-0.36, 1.1], [0.05, 1.1], [-0.36, 0.2], [0.05, 0.2]].map(([x, y]) => lay(d, 2, box(x, y, 0.31, 0.74, 0.03), thin)), lay('#ffc93c', 3, el(0.38, 1, 0.055))],
  },
  lamp: {
    row: 'middle', colour: 'yellow', words: ['night light', 'nightlight', 'night-light', 'bedside lamp', 'light'], lamp: [0, 1.36, 1],
    make: ({ a, l }) => [lay(WOOD, 0, el(0, 0.07, 0.3, 0.07)), lay(WOOD, 0, box(-0.04, 0.04, 0.08, 1.1)), lay(a, 1, 'M-.48 1.02 L-.26 1.64 L.26 1.64 L.48 1.02 Q0 .9 -.48 1.02 Z', { glow: 1 }), lay(l, 2, 'M-.48 1.02 L-.46 1.1 Q0 .98 .46 1.1 L.48 1.02 Q0 .9 -.48 1.02 Z', { glow: 1, thin: true })],
  },
  lantern: {
    row: 'front', colour: 'yellow', words: ['torch', 'candle', 'flashlight'], lamp: [0, 0.36, 0.8],
    make: ({ a }) => [lay(INK, 0, cut(el(0, 0.8, 0.2, 0.18), el(0, 0.8, 0.14, 0.13))), lay(a, 0, box(-0.22, 0.08, 0.44, 0.54, 0.04), { glow: 0.95 }), lay('#ff9a3c', 1, 'M-.08 .14 C-.12 .3 0 .34 0 .48 C.08 .36 .12 .26 .08 .14 Z', { glow: 1, thin: true }), lay(INK, 2, box(-0.28, 0, 0.56, 0.1, 0.03)), lay(INK, 2, poly(-0.28, 0.6, -0.12, 0.76, 0.12, 0.76, 0.28, 0.6)), ...[-0.22, 0.18].map((x) => lay(INK, 2, box(x, 0.08, 0.04, 0.54), thin))],
  },
  armchair: {
    row: 'middle', colour: 'green', words: ['chair', 'sofa', 'couch', 'rocking chair'], split: 3, seats: [{ x: 0, y: 0.56, size: 0.86 }],
    make: ({ a, d, l }) => [lay(d, 0, arcTop(-0.66, 0.1, 1.32, 1.56, 0.4)), lay(a, 1, arcTop(-0.5, 0.4, 1, 1.1, 0.32), thin), ...[-0.68, 0.58].map((x) => lay(WOOD, 3, box(x, 0, 0.1, 0.14))), lay(a, 4, box(-0.6, 0.1, 1.2, 0.26)), lay(l, 5, box(-0.54, 0.3, 1.08, 0.3, 0.12)), lay(a, 6, box(-0.84, 0.1, 0.36, 0.84, 0.17)), lay(a, 6, box(0.48, 0.1, 0.36, 0.84, 0.17))],
  },
  table: {
    row: 'middle', colour: 'brown', words: ['desk', 'picnic', 'stove', 'counter'],
    make: ({ a, d }) => [...[-0.8, 0.66].map((x) => lay(d, 0, box(x, 0, 0.14, 0.72))), lay(a, 1, box(-0.98, 0.68, 1.96, 0.14, 0.05)), lay('#fbf4e4', 2, 'M-.56 .84 L.56 .84 L.56 .6 C.42 .5 .42 .66 .28 .6 C.14 .5 .14 .66 0 .6 C-.14 .5 -.14 .66 -.28 .6 C-.42 .5 -.42 .66 -.56 .6 Z'), lay('#e4533a', 1, el(-0.26, 1.13, 0.09)), lay('#ffc93c', 1, el(-0.12, 1.13, 0.09)), lay('#2f70b5', 2, 'M-.36 1.14 C-.36 .84 -.02 .84 -.02 1.14 Z'), lay('#f39cb1', 1, cut(el(0.48, 0.95, 0.08), el(0.48, 0.95, 0.045))), lay('#f39cb1', 2, box(0.26, 0.84, 0.2, 0.22, 0.04))],
  },
  bookshelf: {
    row: 'back', colour: 'brown', words: ['shelf', 'shelves', 'bookcase'],
    make: ({ a, d }) => [lay(d, 0, box(-0.7, 0, 1.4, 2, 0.04)), ...[0.1, 0.72, 1.34].flatMap((y, r) => [lay('#5a3a25', 1, box(-0.6, y, 1.2, 0.52), thin), ...[0, 1, 2, 3, 4, 5].map((i) => lay(['#d8432b', '#ffc93c', '#2f70b5', '#3f9a69', '#f39cb1', '#fdf8ec', '#7fc6de'][(i * 3 + r * 2) % 7], 2, box(-0.56 + i * 0.16, y, 0.13, 0.32 + ((i * 7 + r * 5) % 4) * 0.045)))]), lay(a, 2, box(-0.78, 1.94, 1.56, 0.12, 0.03))],
  },
  clock: {
    row: 'back', colour: 'brown', words: ['grandfather clock', 'alarm clock', 'watch'],
    make: ({ a, d }) => [lay(a, 0, box(-0.34, 0, 0.68, 1.6)), lay(d, 1, box(-0.2, 0.24, 0.4, 1, 0.05)), lay('#ffc93c', 2, rib(0.03, 0.03, 0, 1.2, 0.05, 0.56), thin), lay('#ffc93c', 3, el(0.06, 0.5, 0.11)), lay(a, 1, 'M-.46 1.4 L-.46 2.06 L0 2.42 L.46 2.06 L.46 1.4 Z'), lay(CREAM, 2, el(0, 1.8, 0.32)), lay(INK, 3, rib(0.04, 0.03, 0, 1.8, 0, 2.02), thin), lay(INK, 3, rib(0.05, 0.04, 0, 1.8, -0.13, 1.88), thin), lay(d, 1, box(-0.42, 0, 0.84, 0.14))],
  },
  chest: {
    row: 'front', colour: 'brown', words: ['toy box', 'treasure', 'treasure chest', 'suitcase'],
    make: ({ a, d }) => [lay(a, 0, 'M-.7 .56 L-.62 1.02 C-.4 1.2 .4 1.2 .62 1.02 L.7 .56 Z'), lay('#5a3a25', 1, 'M-.6 .56 L-.52 .9 L.52 .9 L.6 .56 Z', thin), ...[[-0.3, 0.6, '#ffc93c'], [0, 0.66, '#ffe28a'], [0.3, 0.6, '#ff8d5c']].map(([x, y, c]) => lay(c, 2, el(x, y, 0.18), { glow: 0.5 })), lay(d, 3, box(-0.72, 0, 1.44, 0.58, 0.05)), ...[-0.52, 0.4].map((x) => lay('#ffc93c', 4, box(x, 0, 0.12, 0.58), thin)), lay('#ffc93c', 4, box(-0.12, 0.32, 0.24, 0.26, 0.05))],
  },
  bath: {
    row: 'front', colour: 'white', words: ['bathtub', 'tub', 'bubble bath'], split: 5, seats: [{ x: -0.36, y: 0.46, size: 0.8 }, { x: 0.4, y: 0.46, size: 0.74 }],
    make: ({ a, d }) => [lay('#93a2ab', 0, rib(0.09, 0.09, 1, 0.6, 1.02, 1.3, 0.8, 1.32, 0.78, 1.2)), lay(d, 0, 'M-1.1 .84 L1.1 .84 L1 .5 L-1 .5 Z'), ...[[-0.9, 0.82, 0.16], [0.02, 0.86, 0.17], [0.84, 0.84, 0.15], [-0.74, 0.98, 0.11]].map(([x, y, r]) => lay('#cdeaf3', 6, el(x, y, r))), ...[-0.62, 0.62].map((x) => lay('#ffc93c', 6, el(x, 0.1, 0.12, 0.1))), lay(a, 7, 'M-1.16 .8 C-1.14 .3 -.94 .12 -.6 .12 L.6 .12 C.94 .12 1.14 .3 1.16 .8 Z'), lay('#c3d6dd', 8, box(-1.26, 0.74, 2.52, 0.12, 0.06))],
  },

  teddy: {
    row: 'front', colour: 'brown', words: ['teddy bear', 'soft toy', 'toy bear', 'cuddly toy', 'toy', 'doll'],
    make: ({ a, d, l }) => [...[-1, 1].flatMap((s) => [lay(d, 0, rib(0.18, 0.16, s * 0.2, 0.5, s * 0.42, 0.34)), lay(a, 0, el(s * 0.21, 0.98, 0.1)), lay(l, 1, el(s * 0.21, 0.98, 0.055), thin), lay(d, 3, el(s * 0.26, 0.13, 0.15, 0.13)), lay(l, 4, el(s * 0.27, 0.12, 0.08, 0.07), thin)]), lay(a, 1, el(0, 0.34, 0.28, 0.32)), lay(l, 2, el(0, 0.32, 0.17, 0.2), thin), lay(a, 3, el(0, 0.8, 0.27, 0.24)), lay(l, 4, el(0, 0.73, 0.12, 0.09), thin), ...bead(-0.1, 0.84, 0.032, 5), ...bead(0.1, 0.84, 0.032, 5), lay(INK, 5, el(0, 0.77, 0.04, 0.028), thin), lay('#d8432b', 5, poly(0, 0.55, -0.16, 0.63, -0.16, 0.47)), lay('#d8432b', 5, poly(0, 0.55, 0.16, 0.63, 0.16, 0.47))],
  },
  robot: {
    row: 'front', colour: 'teal', words: ['toy robot', 'machine'],
    make: ({ a, d, l }) => [...[-1, 1].flatMap((s) => [lay(INK, 0, box(s * 0.18 - 0.08, 0, 0.16, 0.3)), lay(d, 1, box(s * 0.2 - 0.14, 0, 0.28, 0.12, 0.04)), lay('#93a2ab', 0, rib(0.1, 0.09, s * 0.3, 0.72, s * 0.5, 0.56, s * 0.48, 0.38)), lay('#ffc93c', 1, el(s * 0.48, 0.34, 0.09))]), lay(a, 1, box(-0.34, 0.24, 0.68, 0.64, 0.08)), lay(l, 2, box(-0.2, 0.36, 0.4, 0.3, 0.04), thin), ...['#d8432b', '#ffc93c', '#3f9a69'].map((c, i) => lay(c, 3, el(-0.11 + i * 0.11, 0.51, 0.04), { glow: 0.6, thin: true })), lay(d, 1, box(-0.27, 0.94, 0.54, 0.44, 0.08)), ...[-0.12, 0.12].flatMap((x) => [lay(LIT, 2, el(x, 1.18, 0.08), { glow: 0.9, thin: true }), lay(INK, 3, el(x, 1.18, 0.035), thin)]), lay(CREAM, 2, box(-0.13, 1, 0.26, 0.06, 0.02), thin), lay('#93a2ab', 0, box(-0.02, 1.36, 0.04, 0.2)), lay('#d8432b', 1, el(0, 1.58, 0.07), { glow: 0.6 })],
  },
  ball: {
    row: 'front', colour: 'red', words: ['football', 'beach ball', 'marble'],
    make: ({ a, l }) => [lay(a, 0, el(0, 0.32, 0.32)), lay(CREAM, 1, 'M-.06 .63 C-.22 .44 -.22 .2 -.06 .01 L.08 .01 C.24 .2 .24 .44 .08 .63 Z', thin), lay('#2f70b5', 1, 'M-.31 .26 C-.2 .2 -.2 .44 -.3 .4 Z', thin), lay('#ffc93c', 1, 'M.31 .22 C.2 .16 .2 .46 .3 .42 Z', thin), lay(l, 2, el(-0.12, 0.5, 0.05), thin)],
  },
  umbrella: {
    row: 'front', colour: 'yellow', words: ['parasol', 'brolly'],
    make: ({ a, d, l }) => [lay(WOOD, 0, rib(0.06, 0.06, 0, 1.3, 0, 0.6, 0, 0.14, 0.08, 0.04, 0.18, 0.06, 0.2, 0.18)), lay(a, 1, 'M-.8 1 C-.7 1.84 .7 1.84 .8 1 C.68 1.1 .62 1.1 .52 1 C.4 1.1 .3 1.1 .2 1 C.1 1.1 -.1 1.1 -.2 1 C-.3 1.1 -.4 1.1 -.52 1 C-.62 1.1 -.68 1.1 -.8 1 Z'), lay(l, 2, 'M-.2 1 C-.18 1.4 -.08 1.6 0 1.63 C.08 1.6 .18 1.4 .2 1 C.1 1.1 -.1 1.1 -.2 1 Z', thin), lay(d, 2, box(-0.025, 1.6, 0.05, 0.14))],
  },
  cake: {
    row: 'front', colour: 'pink', words: ['birthday cake', 'pie', 'pudding', 'pancake', 'biscuit', 'cookie'], lamp: [0, 1, 0.45],
    make: ({ a }) => [lay('#e9c08a', 0, box(-0.32, 0.38, 0.64, 0.26, 0.04)), lay(CREAM, 1, 'M-.34 .66 L-.34 .54 C-.26 .46 -.2 .56 -.12 .52 C-.04 .44 .04 .56 .12 .52 C.2 .44 .28 .54 .34 .52 L.34 .66 Z'), lay('#c5d6da', 0, el(0, 0.06, 0.62, 0.06)), lay('#e9c08a', 1, box(-0.48, 0.06, 0.96, 0.34, 0.05)), lay(a, 2, 'M-.5 .42 L-.5 .26 C-.42 .14 -.36 .28 -.28 .24 C-.2 .12 -.12 .26 -.04 .22 C.04 .12 .12 .28 .2 .22 C.28 .12 .36 .28 .5 .24 L.5 .42 Z'), ...[-0.2, 0, 0.2].flatMap((x, i) => [lay(['#2f70b5', '#d8432b', '#3f9a69'][i], 0, box(x - 0.03, 0.62, 0.06, 0.2)), lay('#ffd45c', 1, move('M-.05 .04 Q-.02 .16 0 .2 Q.02 .16 .05 .04 Q0 -.02 -.05 .04 Z', x, 0.83), { glow: 1, thin: true })])],
  },
  gift: {
    row: 'front', colour: 'teal', words: ['present', 'parcel', 'box', 'package'],
    make: ({ a, d }) => [lay(a, 0, box(-0.4, 0, 0.8, 0.56, 0.02)), lay(d, 1, box(-0.46, 0.5, 0.92, 0.17, 0.03)), lay('#ffc93c', 2, box(-0.07, 0, 0.14, 0.67), thin), lay('#ffc93c', 2, 'M0 .66 C-.1 .94 -.38 .92 -.34 .76 C-.3 .66 -.12 .66 0 .66 Z'), lay('#ffc93c', 2, 'M0 .66 C.1 .94 .38 .92 .34 .76 C.3 .66 .12 .66 0 .66 Z')],
  },
  letter: {
    row: 'front', colour: 'white', words: ['envelope', 'postcard', 'map', 'mail', 'invitation'],
    make: ({ a }) => [lay(a, 0, box(-0.48, 0, 0.96, 0.62, 0.03)), lay(mix(a, '#c9b48a', 0.4), 1, poly(-0.46, 0.61, 0, 0.2, 0.46, 0.61), thin), lay('#d8432b', 2, 'M0 .18 C-.16 .3 -.14 .42 -.06 .42 C-.02 .42 0 .38 0 .35 C0 .38 .02 .42 .06 .42 C.14 .42 .16 .3 0 .18 Z', thin)],
  },
  book: {
    row: 'front', colour: 'blue', words: ['storybook', 'picture book', 'diary'],
    make: ({ a }) => [lay(a, 0, 'M-.64 .06 L-.62 .72 L0 .62 L.62 .72 L.64 .06 L0 0 Z'), lay(CREAM, 1, 'M0 .08 C-.2 .2 -.42 .2 -.56 .14 L-.54 .76 C-.4 .8 -.18 .8 0 .68 Z'), lay(CREAM, 1, 'M0 .08 C.2 .2 .42 .2 .56 .14 L.54 .76 C.4 .8 .18 .8 0 .68 Z'), ...[0.3, 0.42, 0.54].map((y) => lay('#9aa7b0', 2, box(0.12, y, 0.32, 0.03), thin)), lay('#ffc93c', 2, star(-0.28, 0.46, 0.15), thin)],
  },
  key: {
    row: 'front', colour: 'yellow', words: ['golden key', 'lock'],
    make: ({ a, l }) => [lay(a, 0, cut(el(0, 0.84, 0.24), el(0, 0.86, 0.12)), { glow: 0.25 }), lay(a, 0, box(-0.055, 0, 0.11, 0.64), { glow: 0.25 }), lay(a, 0, box(0.04, 0.04, 0.2, 0.09), { glow: 0.25 }), lay(a, 0, box(0.04, 0.2, 0.15, 0.09), { glow: 0.25 }), lay(l, 1, el(-0.15, 0.96, 0.03), thin)],
  },
  tooth: {
    row: 'front', colour: 'white', words: ['milk tooth', 'baby tooth', 'teeth'],
    make: ({ a }) => [lay(mix(a, '#9fc4d4', 0.35), 0, 'M-.34 .6 C-.4 .98 -.12 1 0 .9 C.14 1 .42 .96 .36 .58 C.34 .34 .28 .02 .18 .02 C.08 .02 .1 .36 0 .36 C-.1 .36 -.06 .02 -.18 .02 C-.28 .02 -.32 .34 -.34 .6 Z', { glow: 0.2 }), lay(a, 1, 'M-.29 .6 C-.34 .9 -.12 .93 0 .83 C.12 .92 .33 .88 .29 .6 C.27 .44 .23 .4 0 .44 C-.22 .4 -.27 .42 -.29 .6 Z', { glow: 0.3, thin: true }), ...bead(-0.1, 0.66, 0.03, 2), ...bead(0.1, 0.66, 0.03, 2), lay(INK, 2, 'M-.06 .58 Q0 .49 .06 .58 Q0 .54 -.06 .58 Z', thin)],
  },
  crown: {
    row: 'front', colour: 'yellow', words: ['tiara', 'necklace', 'ring'],
    make: ({ a, d }) => [lay(a, 0, poly(-0.42, 0, -0.5, 0.6, -0.24, 0.34, 0, 0.72, 0.24, 0.34, 0.5, 0.6, 0.42, 0), { glow: 0.2 }), lay(d, 1, box(-0.42, 0, 0.84, 0.13), thin), ...[[-0.5, 0.62], [0, 0.74], [0.5, 0.62]].map(([x, y]) => lay('#e4533a', 1, el(x, y, 0.06))), ...[-0.2, 0, 0.2].map((x, i) => lay(['#2f70b5', '#d8432b', '#3f9a69'][i], 2, el(x, 0.22, 0.05), thin))],
  },
  hat: {
    row: 'front', colour: 'red', words: ['cap', 'woolly hat', 'scarf', 'mitten', 'glove', 'coat'],
    make: ({ a, l }) => [lay(a, 0, 'M-.42 .16 C-.44 .86 .44 .86 .42 .16 Z'), ...[-0.2, 0.06].map((x) => lay(l, 1, rib(0.09, 0.06, x, 0.18, x * 0.7 + 0.05, 0.64), thin)), lay(CREAM, 2, box(-0.48, 0, 0.96, 0.22, 0.1)), lay(CREAM, 1, fluff(0, 0.74, 0.12, 8))],
  },
  boots: {
    row: 'front', colour: 'red', words: ['boot', 'shoe', 'welly', 'wellies', 'slipper'],
    make: ({ a, d, l }) => [[-0.2, 0, d], [0.14, 2, a]].flatMap(([x, z, c]) => [lay(c, z, move('M-.24 .1 L-.24 .72 L.1 .72 L.1 .4 C.3 .38 .44 .3 .44 .1 Z', x, 0)), lay(INK, z + 1, move(box(-0.26, 0, 0.72, 0.11, 0.04), x, 0)), lay(l, z + 1, move(box(-0.26, 0.64, 0.38, 0.1, 0.03), x, 0), thin)]),
  },
  sock: {
    row: 'front', colour: 'pink', words: ['stocking'],
    make: ({ a, d, l }) => [lay(a, 0, 'M-.3 1.06 L.14 1.06 L.14 .5 C.3 .42 .52 .4 .54 .2 C.54 .02 .4 0 .2 0 C-.1 0 -.3 .1 -.3 .4 Z'), lay(l, 1, box(-0.33, 0.94, 0.5, 0.16, 0.05)), ...[0.74, 0.54].map((y) => lay(d, 1, box(-0.3, y, 0.44, 0.09), thin)), lay(d, 1, 'M.32 .4 C.46 .36 .54 .3 .54 .2 C.54 .02 .4 0 .28 0 Z', thin)],
  },
  jar: {
    row: 'front', colour: 'red', words: ['jam', 'jam jar', 'honey', 'marmalade', 'biscuit tin'],
    make: ({ a, d, l }) => [lay('#d5ebef', 0, 'M-.38 .1 C-.38 0 -.3 0 -.2 0 L.2 0 C.3 0 .38 0 .38 .1 L.38 .62 C.38 .74 .28 .76 .26 .84 L-.26 .84 C-.28 .76 -.38 .74 -.38 .62 Z'), lay(a, 1, 'M-.31 .08 L.31 .08 L.31 .58 Q0 .66 -.31 .58 Z'), lay(CREAM, 2, box(-0.2, 0.2, 0.4, 0.26, 0.03)), lay(d, 3, el(0, 0.33, 0.07), thin), lay(l, 1, box(-0.33, 0.8, 0.66, 0.17, 0.05)), lay(d, 2, box(-0.33, 0.8, 0.66, 0.05), thin)],
  },
  drum: {
    row: 'front', colour: 'red', words: ['music', 'trumpet', 'guitar', 'bell', 'piano'],
    make: ({ a }) => [lay(a, 0, box(-0.4, 0.06, 0.8, 0.5)), ...[-0.3, -0.1, 0.1, 0.3].map((x, i) => lay('#ffc93c', 1, rib(0.03, 0.03, x + (i % 2 ? 0.1 : -0.1), 0.1, x - (i % 2 ? 0.1 : -0.1), 0.52), thin)), lay(CREAM, 2, el(0, 0.56, 0.44, 0.1)), lay('#ffc93c', 2, box(-0.44, 0, 0.88, 0.1, 0.05)), lay(WOOD, 3, rib(0.05, 0.05, -0.34, 0.86, 0.06, 0.6)), lay(WOOD, 3, rib(0.05, 0.05, 0.36, 0.9, 0, 0.62)), lay('#d8432b', 4, el(0.07, 0.6, 0.06)), lay('#d8432b', 4, el(-0.02, 0.63, 0.06))],
  },
  teapot: {
    row: 'front', colour: 'teal', words: ['tea', 'kettle', 'cup', 'mug', 'cocoa', 'jug', 'milk', 'tea party'],
    make: ({ a, d, l }) => [lay(a, 0, cut(el(-0.4, 0.4, 0.2, 0.22), el(-0.4, 0.4, 0.12, 0.14))), lay(a, 0, 'M.28 .22 C.5 .3 .5 .56 .68 .68 L.56 .72 C.38 .64 .34 .5 .26 .5 Z'), lay(a, 1, 'M-.36 .1 C-.5 .4 -.34 .7 0 .7 C.34 .7 .5 .4 .36 .1 Z'), lay(d, 2, box(-0.26, 0.02, 0.52, 0.1, 0.04)), lay(d, 2, 'M-.24 .66 C-.2 .8 .2 .8 .24 .66 Z'), lay('#ffc93c', 3, el(0, 0.82, 0.07)), ...[-0.2, 0, 0.2].map((x) => lay(l, 2, el(x, 0.4, 0.06), thin))],
  },
  basket: {
    row: 'front', colour: 'sand', words: ['apple', 'fruit', 'berry', 'strawberry', 'bread', 'egg', 'food', 'sandwich', 'carrot', 'blanket'],
    make: ({ a, d }) => [lay(d, 0, 'M-.44 .3 C-.44 1.1 .44 1.1 .44 .3 L.36 .3 C.36 .98 -.36 .98 -.36 .3 Z'), ...[[-0.26, 0.46, '#e4533a'], [0, 0.52, '#8fbf4d'], [0.26, 0.46, '#e4533a']].map(([x, y, c]) => lay(c, 1, el(x, y, 0.16))), lay(a, 3, 'M-.52 .42 L.52 .42 L.42 0 L-.42 0 Z'), ...[0.1, 0.24].map((y) => lay(d, 4, box(-0.44 - y * 0.2, y, 0.88 + y * 0.4, 0.045), thin)), lay(d, 4, box(-0.55, 0.36, 1.1, 0.09, 0.04))],
  },
  ladder: {
    row: 'middle', colour: 'yellow', words: ['steps', 'stairs', 'staircase'],
    make: ({ a, d }) => [...[0.3, 0.62, 0.94, 1.26, 1.58, 1.9].map((y) => lay(d, 0, box(-0.3, y, 0.6, 0.08))), lay(a, 1, box(-0.36, 0, 0.1, 2.2, 0.03)), lay(a, 1, box(0.26, 0, 0.1, 2.2, 0.03))],
  },
};
