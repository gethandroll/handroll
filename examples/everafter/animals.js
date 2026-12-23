// The animals. The same shape as pieces.js. They look to the right unless they look at the reader.
import { CREAM, INK, blob, box, dark, el, fluff, lay, light, mix, move, poly, rib, shift } from './paper.js';

const thin = { thin: true };

/** An eye: white, dark and a glint; or shut, a lash that curves down. */
export const eye = (x, y, r, z, shut = false) =>
  shut
    ? [lay(INK, z, rib(r * 0.34, r * 0.34, x - r, y + r * 0.1, x, y - r * 0.55, x + r, y + r * 0.1), { thin: true })]
    : [lay('#ffffff', z, el(x, y, r), { thin: true }), lay(INK, z + 1, el(x + r * 0.16, y - r * 0.08, r * 0.6), { thin: true }), lay('#ffffff', z + 2, el(x + r * 0.36, y + r * 0.2, r * 0.2), { thin: true })];
/** A small dark eye with a glint, for an animal whose face is small. */
export const bead = (x, y, r, z, shut = false) =>
  shut ? eye(x, y, r * 1.5, z, true) : [lay(INK, z, el(x, y, r), { thin: true }), lay('#ffffff', z + 1, el(x + r * 0.3, y + r * 0.35, r * 0.32), { thin: true })];
export const cheek = (x, y, r, z, c = '#ff8d7d') => lay(c, z, el(x, y, r, r * 0.72), { thin: true });

/** An animal that sits and looks at the reader. `o` is its ears and the like, `more` what lies on the head. */
export function sitter(c, { z = 0, belly = light(c, 0.45), muzzle = belly, wide = 0.27, head = 0.27, ears = [], more = [], tail = [], paws = light(c, 0.12), nose = INK, eyes = 0.11, asleep = false } = {}) {
  return shift([
    ...tail, lay(c, 1, `M${-wide} 0 C${-wide - 0.08} .36 -.17 .56 0 .56 C.17 .56 ${wide + 0.08} .36 ${wide} 0 Z`), lay(belly, 2, el(0, 0.21, wide * 0.52, 0.19), thin), lay(paws, 3, el(-wide * 0.45, 0.05, 0.1, 0.065)), lay(paws, 3, el(wide * 0.45, 0.05, 0.1, 0.065)),
    ...ears, lay(c, 3, el(0, 0.74, head, 0.24)), lay(muzzle, 4, el(0, 0.65, head * 0.5, 0.115), thin), ...bead(-eyes, 0.77, 0.034, 5, asleep), ...bead(eyes, 0.77, 0.034, 5, asleep), lay(nose, 5, el(0, 0.695, 0.042, 0.03), thin), lay(INK, 5, 'M-.06 .635 Q-.03 .6 0 .635 Q.03 .6 .06 .635 Q.03 .57 0 .612 Q-.03 .57 -.06 .635 Z', thin), ...more,
  ], 0, 0, 1, 0, z);
}
const both = (make) => [-1, 1].flatMap(make);
/** Four legs, the far pair darker, for an animal seen from its side. */
const legs = (c, x0, x1, h, w = 0.14, hoof = dark(c, 0.45)) => [[x0 + w * 0.9, dark(c), 0], [x1 + w * 0.9, dark(c), 0], [x0, c, 2], [x1, c, 2]].flatMap(([x, p, z]) => [lay(p, z, box(x - w / 2, 0, w, h + 0.12)), lay(hoof, z + 1, box(x - w / 2, 0, w, 0.08), thin)]);

export const ANIMALS = {
  whale: {
    row: 'back', colour: 'coral', words: [], scale: 0.78, on: 'water', bobs: true, lampAt: [0.62, 1.86],
    make: ({ a, d, l }, o) => [
      ...[[-0.4, 0.95], [0, 1.2], [0.4, 0.95]].map(([r, s]) => lay('#c4ebf2', 0, move('M-.03 0 Q-.05 .4 -.11 .5 Q-.13 .7 0 .72 Q.13 .7 .11 .5 Q.05 .4 .03 0 Z', -0.42, 1.78, s, -r))),
      lay(a, 1, 'M-1.85 .1 C-1.88 1.42 -.8 1.92 .2 1.76 C1.08 1.62 1.52 1.12 1.86 .84 C2.06 .7 2.2 .86 2.16 1.2 C1.95 1.36 1.72 1.7 1.96 1.98 C2.24 1.98 2.4 1.76 2.46 1.54 C2.6 1.76 2.86 1.86 3.1 1.72 C3.12 1.36 2.82 1.18 2.6 1.12 C2.54 .5 2.1 .06 1.6 0 L-1.85 0 Z'),
      lay(l, 2, 'M-1.82 0 C-1.8 .5 -1.5 .72 -1 .7 C-.2 .68 .6 .56 1.42 0 Z'),
      ...[0, 1, 2, 3, 4].map((i) => lay(mix(l, d, 0.4), 3, rib(0.035, 0.02, -1.48 + i * 0.32, 0.56 - i * 0.01, -1.5 + i * 0.33, 0.04), { thin: true })),
      lay(d, 4, 'M-.22 .66 C-.12 .14 .34 -.12 .86 0 C.8 .42 .46 .74 .12 .84 C-.04 .86 -.2 .8 -.22 .66 Z'),
      ...eye(-1.06, 1.06, 0.17, 3, o.asleep),
      lay(d, 3, rib(0.055, 0.035, -1.24, 1.32, -1.06, 1.38, -0.88, 1.32), { thin: true }),
      cheek(-0.7, 0.84, 0.13, 3, mix(a, '#e0312c', 0.45)),
      lay(dark(a, 0.5), 3, rib(0.045, 0.045, -1.7, 0.82, -1.48, 0.76, -1.26, 0.86), { thin: true }),
    ],
  },
  fish: {
    row: 'front', colour: 'yellow', words: ['goldfish', 'trout', 'minnow'], on: 'water', leaps: true,
    make: ({ a, d, l }, o) => [
      lay(d, 0, 'M.3 .3 C.48 .42 .62 .62 .72 .58 C.7 .4 .66 .3 .72 .06 C.6 0 .46 .16 .3 .26 Z'),
      lay(a, 1, 'M-.52 .26 C-.4 .56 -.02 .62 .36 .3 C.02 -.04 -.4 0 -.52 .26 Z'),
      lay(l, 2, 'M-.26 .1 C-.12 .2 -.12 .38 -.22 .48 C-.02 .54 .1 .46 .2 .4 C.1 .28 .1 .22 .16 .16 C.02 .06 -.12 .05 -.26 .1 Z', { thin: true }),
      lay(d, 3, 'M-.06 .26 C.04 .34 .14 .34 .18 .26 C.12 .18 .04 .2 -.06 .26 Z', { thin: true }),
      ...bead(-0.36, 0.33, 0.045, 2, o.asleep),
    ],
  },
  octopus: {
    row: 'middle', colour: 'purple', words: ['squid', 'jellyfish'], on: 'water', bobs: true,
    make: ({ a, d, l }, o) => [...[-3, -2, -1, 0, 1, 2, 3].map((i) => lay(i % 2 ? a : d, i % 2 ? 1 : 0, rib(0.22, 0.09, i * 0.13, 0.6, i * 0.2, 0.26, i * 0.27, 0.08, i * 0.33 + Math.sign(i) * 0.1, 0.2))), lay(a, 2, 'M-.5 .5 C-.7 1.6 .7 1.6 .5 .5 Q0 .34 -.5 .5 Z'), ...[[-0.24, 1.14], [0.02, 1.24], [0.26, 1.1]].map(([x, y]) => lay(l, 3, el(x, y, 0.06), thin)), ...eye(-0.17, 0.82, 0.11, 3, o.asleep), ...eye(0.17, 0.82, 0.11, 3, o.asleep), lay(INK, 3, 'M-.09 .64 Q0 .54 .09 .64 Q0 .59 -.09 .64 Z', thin), cheek(-0.33, 0.68, 0.06, 3), cheek(0.33, 0.68, 0.06, 3)],
  },
  turtle: {
    row: 'front', colour: 'green', words: ['sea turtle', 'tortoise'], on: 'water',
    make: ({ a, d, l }, o) => [...[[-0.36, 0], [0.34, 0]].map(([x]) => lay(light(a, 0.25), 0, el(x, 0.1, 0.16, 0.1))), lay(light(a, 0.25), 0, rib(0.22, 0.24, 0.44, 0.22, 0.66, 0.36, 0.78, 0.46)), lay(light(a, 0.25), 0, poly(-0.5, 0.14, -0.74, 0.08, -0.52, 0.26)), lay(a, 1, 'M-.58 .14 C-.54 .82 .5 .82 .54 .14 Z'), ...[[-0.24, 0.36], [0.06, 0.44], [0.32, 0.32], [-0.08, 0.24]].map(([x, y]) => lay(d, 2, el(x, y, 0.1, 0.085), thin)), lay(l, 2, box(-0.6, 0.1, 1.18, 0.08, 0.04)), ...bead(0.84, 0.5, 0.032, 1, o.asleep)],
  },
  crab: {
    row: 'front', colour: 'red', words: ['lobster'], on: 'water',
    make: ({ a, d, l }, o) => [...both((s) => [...[0.3, 0.44].map((x) => lay(d, 0, rib(0.07, 0.04, s * x, 0.2, s * (x + 0.2), 0.16, s * (x + 0.24), 0))), lay(d, 0, rib(0.09, 0.09, s * 0.36, 0.3, s * 0.6, 0.42, s * 0.58, 0.56)), lay(a, 1, move('M0 0 C-.2 .06 -.2 .34 .02 .36 L0 .18 L.14 .32 C.24 .16 .16 .02 0 0 Z', s * 0.58, 0.52, s))]), ...both((s) => [lay(a, 0, box(s * 0.14 - 0.025, 0.4, 0.05, 0.22)), ...eye(s * 0.14, 0.66, 0.075, 2, o.asleep)]), lay(a, 1, el(0, 0.27, 0.46, 0.24)), lay(l, 2, el(-0.12, 0.38, 0.14, 0.05), thin), lay(INK, 2, 'M-.1 .22 Q0 .1 .1 .22 Q0 .17 -.1 .22 Z', thin)],
  },
  owl: {
    row: 'middle', colour: 'brown', words: ['owls'],
    make: ({ a, d, l }, o) => [...both((s) => [lay('#f2963a', 0, el(s * 0.14, 0.04, 0.12, 0.05)), lay(d, 2, move('M0 0 C.14 -.2 .1 -.6 -.06 -.68 C-.1 -.4 -.08 -.2 0 0 Z', s * 0.36, 0.78, s, 0, 1)), lay(d, 0, poly(s * 0.12, 1.04, s * 0.36, 1.26, s * 0.38, 0.9))]), lay(a, 1, 'M-.4 .5 C-.4 -.02 .4 -.02 .4 .5 L.4 .84 C.38 1.2 -.38 1.2 -.4 .84 Z'), lay(l, 2, el(0, 0.38, 0.24, 0.28), thin), ...[0.28, 0.44].flatMap((y) => [-0.1, 0.02, 0.14].map((x) => lay(a, 3, move('M-.04 .03 Q0 -.05 .04 .03 Z', x - 0.02, y), thin))), ...both((s) => [lay(l, 3, el(s * 0.17, 0.86, 0.18)), ...eye(s * 0.17, 0.86, 0.12, 4, o.asleep)]), lay('#f2963a', 7, poly(-0.05, 0.8, 0.05, 0.8, 0, 0.68))],
  },
  fox: {
    row: 'front', colour: 'orange', words: ['foxes', 'wolf'],
    make: ({ a, d }, o) => sitter(a, { asleep: o.asleep, belly: CREAM, eyes: 0.12, tail: [lay(a, 0, 'M.16 .02 C.5 -.02 .74 .2 .66 .56 C.5 .56 .3 .4 .16 .2 Z'), lay(CREAM, 0.5, 'M.66 .56 C.7 .4 .66 .3 .62 .24 Q.54 .34 .46 .45 Q.56 .56 .66 .56 Z', thin)], ears: both((s) => [lay(a, 2, poly(s * 0.26, 0.76, s * 0.27, 1.16, s * 0.04, 0.95)), lay(d, 3, poly(s * 0.22, 0.86, s * 0.23, 1.07, s * 0.1, 0.95), thin)]), more: both((s) => [lay(CREAM, 4, move('M0 0 C.16 .04 .2 .14 .2 .22 C.06 .2 0 .1 0 0 Z', s * 0.06, 0.55, s, 0, 1), thin)]) }),
  },
  bear: {
    row: 'middle', colour: 'brown', words: ['bears', 'polar bear', 'panda', 'koala'], scale: 1.35,
    make: ({ a, d, l }, o) => sitter(a, { asleep: o.asleep, wide: 0.33, head: 0.29, belly: l, ears: both((s) => [lay(a, 2, el(s * 0.21, 0.95, 0.1)), lay(l, 3, el(s * 0.21, 0.95, 0.055), thin)]), more: [], paws: d }),
  },
  rabbit: {
    row: 'front', colour: 'sand', words: ['bunny', 'hare'],
    make: ({ a, l }, o) => sitter(a, { asleep: o.asleep, belly: l, nose: '#e8706a', wide: 0.24, tail: [lay(CREAM, 0, fluff(0.3, 0.14, 0.1, 7))], ears: both((s) => [lay(a, 1, move(el(0, 0.24, 0.085, 0.28), s * 0.12, 0.9, 1, -s * 0.16)), lay('#f3b6ae', 2, move(el(0, 0.24, 0.045, 0.2), s * 0.12, 0.9, 1, -s * 0.16), thin)]) }),
  },
  mouse: {
    row: 'front', colour: 'grey', words: ['mice', 'rat', 'hamster'], scale: 0.8,
    make: ({ a }, o) => sitter(a, { asleep: o.asleep, nose: '#e8706a', wide: 0.22, head: 0.23, eyes: 0.09, tail: [lay('#e6a59c', 0, rib(0.06, 0.03, 0.16, 0.05, 0.42, 0.06, 0.52, 0.24, 0.42, 0.36))], ears: both((s) => [lay(a, 2, el(s * 0.24, 0.95, 0.16)), lay('#f3b6ae', 3, el(s * 0.24, 0.95, 0.095), thin)]) }),
  },
  squirrel: {
    row: 'front', colour: 'orange', words: ['chipmunk', 'acorn'],
    make: ({ a, d }, o) => sitter(mix(a, '#8a4a28', 0.3), { asleep: o.asleep, belly: CREAM, wide: 0.23, tail: [lay(d, 0, 'M.12 .02 C.6 0 .66 .5 .5 .8 C.44 1.06 .74 1.02 .74 .8 C.92 1.3 .22 1.3 .24 .8 C.28 .5 .3 .3 .12 .2 Z')], ears: both((s) => [lay(mix(a, '#8a4a28', 0.3), 2, poly(s * 0.22, 0.86, s * 0.21, 1.14, s * 0.07, 0.95))]), more: [lay('#8a5a34', 6, el(0, 0.36, 0.085, 0.1)), lay('#5d3b22', 7, 'M-.1 .4 C-.08 .5 .08 .5 .1 .4 Z')] }),
  },
  lion: {
    row: 'middle', colour: 'yellow', words: ['tiger', 'lions'], scale: 1.25,
    make: ({ a, d }, o) => sitter(mix(a, '#e9b557', 0.5), { asleep: o.asleep, wide: 0.29, tail: [lay(d, 0, rib(0.06, 0.05, 0.2, 0.06, 0.5, 0.1, 0.54, 0.4)), lay('#c4682e', 0, el(0.54, 0.45, 0.09, 0.11))], ears: [lay('#c4682e', 1, fluff(0, 0.74, 0.4, 13, 0.38)), ...both((s) => [lay(mix(a, '#e9b557', 0.5), 4, el(s * 0.22, 0.95, 0.08))])] }),
  },
  monkey: {
    row: 'front', colour: 'brown', words: ['ape', 'chimp'],
    make: ({ a, d }, o) => sitter(a, { asleep: o.asleep, belly: '#eac29a', wide: 0.23, tail: [lay(d, 0, rib(0.08, 0.05, 0.16, 0.08, 0.46, 0.1, 0.56, 0.4, 0.4, 0.52, 0.36, 0.38))], ears: both((s) => [lay(a, 2, el(s * 0.29, 0.76, 0.1)), lay('#eac29a', 3, el(s * 0.29, 0.76, 0.06), thin)]), more: [lay('#eac29a', 4, 'M-.2 .78 C-.2 .96 0 .94 0 .86 C0 .94 .2 .96 .2 .78 C.2 .6 -.2 .6 -.2 .78 Z', thin)] }),
  },
  penguin: {
    row: 'front', colour: 'navy', words: ['penguins', 'puffin'],
    make: ({ a, d }, o) => [...both((s) => [lay('#f2963a', 0, el(s * 0.13, 0.05, 0.13, 0.06)), lay(d, 0, move('M0 0 C.2 -.14 .22 -.36 .16 -.46 C.06 -.36 0 -.2 0 0 Z', s * 0.26, 0.66, s, 0, 1))]), lay(a, 1, 'M-.32 .3 C-.36 -.04 .36 -.04 .32 .3 C.32 .6 .26 1.06 0 1.06 C-.26 1.06 -.32 .6 -.32 .3 Z'), lay(CREAM, 2, 'M-.22 .28 C-.24 .02 .24 .02 .22 .28 C.24 .5 .2 .66 .18 .8 C.14 .9 .04 .88 0 .8 C-.04 .88 -.14 .9 -.18 .8 C-.2 .66 -.24 .5 -.22 .28 Z', thin), ...bead(-0.1, 0.78, 0.034, 3, o.asleep), ...bead(0.1, 0.78, 0.034, 3, o.asleep), lay('#f2963a', 4, poly(-0.055, 0.73, 0.055, 0.73, 0, 0.64)), cheek(-0.16, 0.68, 0.045, 3), cheek(0.16, 0.68, 0.045, 3)],
  },
  frog: {
    row: 'front', colour: 'lime', words: ['toad', 'frogs'],
    make: ({ a, d, l }, o) => [...both((s) => [lay(d, 0, el(s * 0.36, 0.16, 0.2, 0.17)), lay(d, 2, el(s * 0.36, 0.035, 0.18, 0.05)), lay(a, 1, el(s * 0.2, 0.62, 0.13)), ...eye(s * 0.2, 0.63, 0.085, 3, o.asleep)]), lay(a, 1, 'M-.4 .3 C-.44 -.04 .44 -.04 .4 .3 C.42 .68 -.42 .68 -.4 .3 Z'), lay(l, 2, el(0, 0.17, 0.22, 0.14), thin), lay(INK, 3, 'M-.22 .42 Q0 .26 .22 .42 Q0 .31 -.22 .42 Z', thin), cheek(-0.28, 0.36, 0.05, 3), cheek(0.28, 0.36, 0.05, 3)],
  },
  hedgehog: {
    row: 'front', colour: 'brown', words: ['porcupine', 'badger', 'mole'],
    make: ({ a, d }, o) => [lay(d, 0, fluff(-0.08, 0.3, 0.42, 15, 0.32, 0.4)), lay(a, 1, fluff(-0.1, 0.3, 0.3, 11, 0.22, 0.4)), lay('#f0d3ab', 2, 'M.16 .06 C.1 .36 .24 .52 .4 .44 C.5 .38 .6 .28 .74 .22 C.72 .08 .5 .02 .16 .06 Z'), lay(INK, 3, el(0.74, 0.23, 0.05)), ...bead(0.44, 0.31, 0.032, 3, o.asleep), cheek(0.36, 0.19, 0.045, 3), ...[-0.3, 0.02, 0.32].map((x) => lay('#d9b184', 0, el(x, 0.03, 0.08, 0.05)))],
  },
  duck: {
    row: 'front', colour: 'yellow', words: ['duckling', 'swan', 'goose', 'chick', 'hen', 'chicken', 'flamingo'], on: 'water', bobs: true,
    make: ({ a, d }, o) => [lay(a, 1, 'M-.62 .46 C-.5 .4 -.4 .44 -.2 .44 C0 .44 .06 .5 .1 .6 L.4 .6 C.56 .2 .3 0 0 0 C-.34 0 -.56 .16 -.62 .46 Z'), lay(d, 2, 'M-.36 .3 C-.1 .4 .06 .34 .1 .24 C0 .08 -.26 .08 -.36 .3 Z'), lay(a, 2, el(0.26, 0.74, 0.22)), lay('#f2843a', 1, 'M.42 .78 C.56 .8 .66 .74 .7 .68 C.6 .62 .5 .62 .42 .64 Z'), ...bead(0.32, 0.8, 0.034, 3, o.asleep), cheek(0.3, 0.67, 0.045, 3)],
  },
  bird: {
    row: 'sky', colour: 'blue', words: ['robin', 'sparrow', 'seagull', 'gull', 'parrot', 'bluebird', 'pigeon', 'crow'], high: 2.35, stick: true, drift: true,
    make: ({ a, d, l }, o) => [lay(d, 0, poly(-0.4, 0.1, -0.86, 0.26, -0.8, 0.02)), lay(a, 1, 'M-.5 .12 C-.3 .36 .06 .28 .2 .36 C.4 .46 .56 .3 .52 .1 C.44 -.2 -.2 -.24 -.5 .12 Z'), lay(l, 2, 'M-.2 -.08 C0 .04 .3 .02 .46 0 C.34 -.2 -.04 -.2 -.2 -.08 Z', thin), lay('#ffc93c', 0, poly(0.5, 0.22, 0.74, 0.14, 0.5, 0.08)), ...bead(0.34, 0.2, 0.034, 3, o.asleep), lay(d, 3, 'M.1 .12 C0 .5 -.3 .72 -.56 .74 C-.5 .5 -.42 .2 -.2 .04 Z')],
  },
  bee: {
    row: 'sky', colour: 'yellow', words: ['ladybird', 'beetle', 'bug', 'dragonfly'], high: 1.9, stick: true, drift: true,
    make: ({ a }, o) => [lay('#d9f0f5', 0, el(-0.12, 0.34, 0.14, 0.24, 0.3)), lay('#eef9fb', 0, el(0.08, 0.36, 0.14, 0.24, -0.3)), lay(a, 1, el(0, 0.06, 0.4, 0.26)), ...[-0.16, 0.04].map((x) => lay(INK, 2, box(x - 0.045, -0.17 + Math.abs(x) * 0.1, 0.09, 0.46 - Math.abs(x) * 0.2, 0.03), thin)), ...bead(0.25, 0.1, 0.034, 3, o.asleep), cheek(0.22, 0, 0.04, 3), lay(INK, 0, rib(0.025, 0.025, 0.3, 0.26, 0.4, 0.42, 0.48, 0.42))],
  },
  butterfly: {
    row: 'sky', colour: 'pink', words: ['moth', 'fairy', 'butterflies'], high: 2, stick: true, swing: false, drift: true,
    make: ({ a, d, l }) => [...both((s) => [lay(d, 0, move('M0 0 C.3 .04 .46 -.2 .34 -.4 C.16 -.48 .02 -.24 0 0 Z', 0, 0.04, s, 0, 1)), lay(a, 1, move('M0 0 C.1 .5 .5 .62 .62 .4 C.66 .1 .3 -.1 0 0 Z', 0, 0.02, s, 0, 1)), lay(l, 2, el(s * 0.38, 0.32, 0.1), thin), lay('#ffc93c', 1, el(s * 0.24, -0.22, 0.06), thin), lay(INK, 1, rib(0.02, 0.02, 0, 0.24, s * 0.08, 0.42, s * 0.16, 0.44))]), lay(INK, 3, box(-0.04, -0.28, 0.08, 0.56, 0.04))],
  },
  snail: {
    row: 'front', colour: 'pink', words: ['slug', 'worm', 'caterpillar'],
    make: ({ a, d, l }, o) => [lay('#e6cda0', 1, 'M-.6 0 C-.5 .16 .1 .1 .3 .2 C.34 .4 .3 .6 .42 .68 C.6 .74 .68 .56 .6 .4 C.58 .2 .56 0 .4 0 Z'), ...[0.42, 0.56].flatMap((x) => [lay('#e6cda0', 0, rib(0.035, 0.03, x, 0.62, x + 0.04, 0.84)), lay(INK, 1, el(x + 0.04, 0.86, 0.04))]), lay(a, 2, el(-0.08, 0.42, 0.36)), lay(l, 3, el(-0.06, 0.41, 0.24), thin), lay(a, 4, el(-0.05, 0.4, 0.15), thin), lay(d, 5, el(-0.05, 0.4, 0.06), thin), ...bead(0.5, 0.5, 0.026, 2, o.asleep), cheek(0.45, 0.4, 0.04, 2)],
  },
  sheep: {
    row: 'middle', colour: 'white', words: ['lamb', 'goat', 'llama'],
    make: ({ a }, o) => [...legs('#4a4450', -0.34, 0.24, 0.24, 0.1), lay(mix(a, '#b9c3cc', 0.35), 1, fluff(-0.04, 0.58, 0.52, 13, 0.34)), lay(a, 3, fluff(-0.1, 0.62, 0.38, 11, 0.24)), lay('#4a4450', 4, 'M.36 .84 C.36 .46 .5 .38 .6 .4 C.74 .42 .78 .62 .72 .86 Z'), lay('#4a4450', 3, el(0.3, 0.82, 0.13, 0.06, -0.3)), lay('#4a4450', 3, el(0.8, 0.82, 0.12, 0.055, 0.3)), lay(a, 5, fluff(0.54, 0.9, 0.16, 8, 0.1)), ...eye(0.5, 0.68, 0.05, 5, o.asleep), ...eye(0.64, 0.68, 0.05, 5, o.asleep)],
  },
  cow: {
    row: 'middle', colour: 'white', words: ['bull', 'calf', 'pig', 'piglet'], scale: 1.15,
    make: ({ a }, o) => [lay('#7a4a30', 0, rib(0.04, 0.04, -0.62, 0.8, -0.78, 0.6, -0.76, 0.34)), ...legs(a, -0.46, 0.3, 0.32, 0.15), lay(a, 1, box(-0.64, 0.3, 1.2, 0.62, 0.2)), lay('#7a4a30', 2, blob(-0.42, 0.9, -0.5, 0.66, -0.24, 0.56, -0.08, 0.74, -0.16, 0.92), thin), lay('#7a4a30', 2, blob(0.1, 0.5, 0.02, 0.36, 0.24, 0.32, 0.3, 0.46), thin), ...both((s) => [lay('#7a4a30', 3, el(0.62 + s * 0.28, 1.02, 0.13, 0.07, s * 0.3)), lay('#e7d3a8', 3, poly(0.62 + s * 0.1, 1.14, 0.62 + s * 0.22, 1.32, 0.62 + s * 0.2, 1.1))]), lay(a, 4, box(0.4, 0.66, 0.44, 0.52, 0.18)), lay('#f3b6ae', 5, el(0.62, 0.72, 0.25, 0.15)), ...[0.54, 0.7].map((x) => lay('#a85a55', 6, el(x, 0.74, 0.03), thin)), ...eye(0.53, 0.98, 0.055, 5, o.asleep), ...eye(0.71, 0.98, 0.055, 5, o.asleep)],
  },
  horse: {
    row: 'middle', colour: 'brown', words: ['pony', 'donkey', 'zebra'], split: 7, seats: [{ x: -0.06, y: 0.92, size: 0.74 }],
    make: ({ a, d }, o) => [lay(d, 0, 'M-.6 .92 C-.94 .9 -.86 .5 -.94 .3 C-.7 .36 -.62 .6 -.52 .76 Z'), ...legs(a, -0.46, 0.34, 0.5, 0.14), lay(a, 1, 'M-.62 .76 C-.62 .5 -.4 .46 0 .46 C.4 .46 .5 .5 .56 .74 C.62 1 .7 1.1 .72 1.26 L.4 1.3 C.36 1.1 .2 1.02 0 1 C-.4 1.02 -.62 1 -.62 .76 Z'), lay(d, 8, 'M.44 1.5 C.24 1.4 .2 1.1 .34 .92 C.4 1.1 .46 1.2 .56 1.26 Z'), lay(a, 8, 'M.4 1.24 C.42 1.5 .62 1.56 .74 1.46 L1 1.18 C1.06 1.06 .94 .98 .84 1.02 L.6 1.12 Z'), lay(a, 7, poly(0.48, 1.42, 0.5, 1.68, 0.64, 1.5)), lay(light(a, 0.4), 9, el(0.93, 1.1, 0.09, 0.075, -0.6), thin), ...bead(0.68, 1.33, 0.036, 9, o.asleep)],
  },
  unicorn: {
    row: 'middle', colour: 'white', words: ['magic horse'], split: 7, seats: [{ x: -0.06, y: 0.92, size: 0.74 }],
    make: ({ a }, o) => [lay('#f39cb1', 0, 'M-.6 .92 C-.94 .9 -.86 .5 -.94 .3 C-.7 .36 -.62 .6 -.52 .76 Z'), ...legs(a, -0.46, 0.34, 0.5, 0.14, '#c9a7d8'), lay(a, 1, 'M-.62 .76 C-.62 .5 -.4 .46 0 .46 C.4 .46 .5 .5 .56 .74 C.62 1 .7 1.1 .72 1.26 L.4 1.3 C.36 1.1 .2 1.02 0 1 C-.4 1.02 -.62 1 -.62 .76 Z'), lay('#f39cb1', 8, 'M.44 1.52 C.2 1.4 .16 1.1 .3 .92 C.4 1.1 .46 1.2 .56 1.26 Z'), lay('#ffc93c', 7, poly(0.6, 1.48, 0.86, 1.94, 0.74, 1.44), { glow: 0.3 }), lay(a, 8, 'M.4 1.24 C.42 1.5 .62 1.56 .74 1.46 L1 1.18 C1.06 1.06 .94 .98 .84 1.02 L.6 1.12 Z'), lay(a, 7, poly(0.48, 1.42, 0.5, 1.68, 0.64, 1.5)), ...bead(0.68, 1.33, 0.036, 9, o.asleep), cheek(0.72, 1.2, 0.05, 9)],
  },
  deer: {
    row: 'middle', colour: 'brown', words: ['reindeer', 'fawn', 'stag', 'moose', 'antelope'],
    make: ({ a, l }, o) => [...both((s) => [lay('#7a5638', 0, rib(0.06, 0.03, 0.56, 1.4, 0.56 + s * 0.2, 1.62, 0.56 + s * 0.24, 1.9)), lay('#7a5638', 0, rib(0.05, 0.03, 0.56 + s * 0.2, 1.62, 0.56 + s * 0.4, 1.78))]), ...legs(a, -0.38, 0.26, 0.5, 0.11), lay(CREAM, 0, el(-0.58, 0.84, 0.09)), lay(a, 1, 'M-.56 .74 C-.54 .5 -.3 .5 0 .5 C.36 .5 .44 .6 .46 .8 L.7 1.2 L.42 1.26 C.3 1.02 .1 .96 -.1 .96 C-.4 .98 -.56 .96 -.56 .74 Z'), ...[[-0.34, 0.82], [-0.14, 0.76], [0.06, 0.82], [-0.24, 0.66]].map(([x, y]) => lay(CREAM, 2, el(x, y, 0.04), thin)), ...both((s) => [lay(a, 2, el(0.56 + s * 0.28, 1.3, 0.13, 0.06, s * 0.4))]), lay(a, 3, 'M.34 1.32 C.36 1.5 .76 1.5 .78 1.32 C.76 1.1 .66 .98 .56 .98 C.46 .98 .36 1.1 .34 1.32 Z'), lay(l, 4, el(0.56, 1.07, 0.1, 0.08), thin), lay(INK, 5, el(0.56, 1.09, 0.045, 0.03), thin), ...bead(0.47, 1.27, 0.034, 4, o.asleep), ...bead(0.65, 1.27, 0.034, 4, o.asleep)],
  },
  elephant: {
    row: 'back', colour: 'grey', words: ['mammoth', 'hippo', 'rhino'], scale: 1.1, split: 7, seats: [{ x: -0.36, y: 1.36, size: 0.7 }],
    make: ({ a, d }, o) => [lay(d, 0, rib(0.06, 0.05, -0.92, 1, -1.08, 0.8, -1.04, 0.56)), ...legs(a, -0.64, 0.24, 0.5, 0.3, light(a, 0.3)), lay(a, 1, 'M-.96 .8 C-1 1.6 .3 1.6 .56 1.2 L.5 .44 L-.8 .4 C-.92 .5 -.96 .64 -.96 .8 Z'), lay(a, 7, 'M.2 1.2 C.2 1.76 .98 1.76 1.02 1.2 C1.06 .9 1.06 .6 1.2 .5 C1.3 .44 1.34 .54 1.3 .62 L1.42 .64 C1.48 .4 1.28 .26 1.08 .34 C.86 .44 .84 .66 .76 .8 C.5 .76 .24 .9 .2 1.2 Z'), lay(d, 8, 'M.3 1.44 C.06 1.7 -.34 1.5 -.32 1.12 C-.3 .8 -.04 .72 .14 .84 C.3 .96 .34 1.2 .3 1.44 Z'), lay('#e9b9b2', 9, 'M.2 1.36 C.04 1.5 -.2 1.4 -.2 1.12 C-.18 .92 -.02 .88 .08 .94 C.2 1.04 .22 1.2 .2 1.36 Z', thin), lay(CREAM, 6, 'M.76 .84 C.8 .68 .92 .6 1.04 .62 C.96 .7 .92 .8 .9 .9 Z'), ...bead(0.66, 1.26, 0.045, 8, o.asleep), cheek(0.56, 1.06, 0.07, 8)],
  },
  giraffe: {
    row: 'back', colour: 'yellow', words: ['camel'],
    make: ({ a, d }, o) => { const b = mix(a, '#c4762e', 0.6); return [lay(d, 0, rib(0.05, 0.04, -0.6, 1, -0.78, 0.76, -0.76, 0.5)), ...legs(a, -0.46, 0.2, 0.7, 0.14), lay(a, 1, 'M-.6 .84 C-.6 .66 -.4 .64 0 .64 C.3 .64 .4 .7 .42 .9 L.74 2.2 L.5 2.26 L.2 1.2 C0 1.12 -.6 1.14 -.6 .84 Z'), ...[[-0.36, 0.94, 0.12], [-0.08, 0.86, 0.11], [0.18, 1, 0.1], [0.34, 1.34, 0.08], [0.44, 1.62, 0.075], [0.52, 1.9, 0.07], [-0.24, 0.74, 0.06]].map(([x, y, q]) => lay(b, 2, blob(x - q, y, x, y + q, x + q, y + q * 0.3, x + q * 0.4, y - q), thin)), ...[0.56, 0.7].flatMap((x) => [lay(d, 2, box(x - 0.02, 2.36, 0.04, 0.2)), lay(b, 3, el(x, 2.58, 0.05))]), lay(a, 2, el(0.36, 2.34, 0.13, 0.06, -0.3)), lay(a, 3, 'M.44 2.2 C.44 2.46 .7 2.5 .82 2.38 L1.1 2.2 C1.16 2.06 1.04 1.98 .92 2.02 L.6 2.06 C.5 2.08 .44 2.12 .44 2.2 Z'), lay(light(a, 0.5), 4, el(1, 2.1, 0.12, 0.08), thin), ...bead(0.72, 2.27, 0.038, 4, o.asleep)]; },
  },
  dinosaur: {
    row: 'back', colour: 'lime', words: ['dino', 'diplodocus', 'brontosaurus', 'crocodile'], split: 7, seats: [{ x: -0.1, y: 1.0, size: 0.72 }],
    make: ({ a, d, l }, o) => [...[[-0.62, 0.92], [-0.3, 1.14], [0.02, 1.16], [0.36, 1.2], [0.6, 1.5]].map(([x, y]) => lay('#f2963a', 0, el(x, y, 0.13))), ...legs(a, -0.36, 0.26, 0.3, 0.24, light(a, 0.4)), lay(a, 1, 'M-1.6 .16 C-1.3 .2 -1 .5 -.8 .74 C-.5 1.2 .2 1.24 .44 1.12 C.6 1.3 .56 1.7 .7 1.9 L1.04 1.7 C.96 1.4 .96 .7 .56 .44 C.2 .2 -.4 .26 -.6 .3 C-.9 .1 -1.3 .04 -1.6 .16 Z'), lay(l, 2, 'M-.5 .34 C-.2 .28 .2 .26 .46 .44 C.7 .66 .8 .96 .86 1.24 C.6 .9 .3 .66 -.5 .34 Z', thin), lay(a, 8, 'M.6 1.78 C.6 2.12 1 2.16 1.16 2 C1.36 1.96 1.42 1.72 1.24 1.66 L.86 1.58 C.7 1.58 .6 1.66 .6 1.78 Z'), ...[[-0.3, 0.86], [0, 0.94], [0.2, 0.8], [-0.52, 0.66]].map(([x, y]) => lay(d, 2, el(x, y, 0.05), thin)), ...eye(0.9, 1.93, 0.075, 9, o.asleep), lay(INK, 9, 'M1 1.74 Q1.16 1.68 1.28 1.8 Q1.14 1.73 1 1.74 Z', thin), cheek(0.86, 1.74, 0.055, 9)],
  },
  dragon: {
    row: 'back', colour: 'teal', words: ['dragons'], split: 7, seats: [{ x: -0.16, y: 0.96, size: 0.72 }],
    make: ({ a, d, l }, o) => [lay(d, 0, 'M-.1 1 C-.2 1.7 -.7 2.1 -1.2 2.06 C-1.04 1.9 -1.1 1.74 -1.24 1.66 C-1 1.6 -.96 1.4 -1.04 1.24 C-.8 1.24 -.6 1.1 -.5 .9 Z'), lay('#f2963a', 0, poly(-1.52, 0.5, -1.86, 0.62, -1.62, 0.26)), ...legs(a, -0.34, 0.28, 0.28, 0.24, light(a, 0.4)), lay(a, 1, 'M-1.66 .44 C-1.3 .3 -1 .36 -.76 .7 C-.5 1.14 .1 1.12 .4 1.04 C.52 1.2 .5 1.44 .6 1.6 L.98 1.46 C.96 1.1 .9 .66 .5 .42 C.1 .2 -.4 .24 -.62 .3 C-1 .1 -1.4 .2 -1.66 .44 Z'), lay('#ffe0a0', 2, 'M-.4 .32 C-.1 .26 .2 .26 .42 .42 C.66 .6 .76 .9 .82 1.2 C.56 .9 .2 .6 -.4 .32 Z', thin), lay('#f2963a', 7, poly(0.56, 1.8, 0.4, 2.12, 0.74, 1.92)), lay(a, 8, 'M.5 1.54 C.48 1.94 .96 1.98 1.08 1.78 C1.36 1.78 1.46 1.56 1.3 1.46 L.84 1.36 C.62 1.36 .52 1.42 .5 1.54 Z'), lay(l, 9, el(1.2, 1.6, 0.03), thin), ...eye(0.82, 1.74, 0.085, 9, o.asleep), lay(INK, 9, 'M.94 1.5 Q1.12 1.42 1.28 1.54 Q1.12 1.48 .94 1.5 Z', thin), cheek(0.76, 1.52, 0.06, 9)],
  },
};
