// The people and pets a story stars, as paper figures. Every choice is a word in a `figure` record; a word that is not one
// of these falls back to the first, or to a look made from the name, so the same name always has the same face.
import { INK, PAPER, box, cut, dark, el, fluff, lay, light, mix, move, poly, rib, seedOf, shift, star } from './paper.js';
import { bead, cheek, sitter } from './animals.js';

export const SKIN = { porcelain: '#f9d9c0', peach: '#f2bf98', honey: '#dfa06d', tan: '#c08150', brown: '#96603c', deep: '#64402c' };
export const HAIR = { black: '#231d22', brown: '#5b3724', chestnut: '#8d4f2b', red: '#cf5c2c', blond: '#efc05f', grey: '#b9bcc0' };
export const STYLES = ['short', 'bob', 'long', 'buns', 'puffs', 'curly', 'plaits', 'bun', 'spiky', 'scarf', 'none'];
export const PEOPLE = ['child', 'baby', 'grown-up'];
export const PETS = ['cat', 'dog', 'rabbit', 'guinea pig', 'bird', 'tortoise', 'goldfish'];
export const COAT = { cream: '#f6e7cf', ginger: '#e58b3d', brown: '#94603f', grey: '#8e9aa5', black: '#34343f', white: '#fbf8f0', gold: '#e9b557', green: '#6fae6a', blue: '#5fa7d3' };
export const MARKS = ['patch', 'socks', 'stripes', 'plain'];
export const POSES = ['stand', 'wave', 'cheer', 'point', 'sit', 'sleep'];

const hands = (skin, x, y, z) => lay(skin, z, el(x, y, 0.075));

/** Hair in two sheets: what is behind the head, and what falls over the brow. The head is a circle of .36 round (0, 0). */
function hair(style, h) {
  const d = dark(h, 0.22);
  const cap = 'M-.38 -.02 C-.44 .5 .44 .5 .38 -.02 C.34 .1 .26 .16 .12 .18 C-.06 .2 -.26 .14 -.38 -.02 Z';
  const side = 'M-.38 -.02 C-.44 .5 .44 .5 .38 -.02 C.35 .08 .3 .14 .22 .19 C.02 .12 -.12 .1 -.2 .22 C-.3 .16 -.36 .08 -.38 -.02 Z';
  switch (style) {
    case 'none':
      return { back: [], front: [] };
    case 'bob':
      return { back: [lay(d, 0, 'M-.44 -.3 C-.54 .62 .54 .62 .44 -.3 C.3 -.38 -.3 -.38 -.44 -.3 Z')], front: [lay(h, 3, cap)] };
    case 'long':
      return { back: [lay(d, 0, 'M-.44 -.72 C-.56 .7 .56 .7 .44 -.72 C.3 -.8 .16 -.7 0 -.74 C-.16 -.7 -.3 -.8 -.44 -.72 Z')], front: [lay(h, 3, side)] };
    case 'buns':
      return { back: [lay(h, 0, el(-0.33, 0.34, 0.16)), lay(h, 0, el(0.33, 0.34, 0.16)), lay(d, 1, el(-0.33, 0.35, 0.08), { thin: true }), lay(d, 1, el(0.33, 0.35, 0.08), { thin: true })], front: [lay(h, 3, cap)] };
    case 'puffs': {
      const puff = (x) => fluff(x, 0.22, 0.2, 9);
      return { back: [lay(h, 0, puff(-0.46)), lay(h, 0, puff(0.46))], front: [lay(h, 3, cap), lay('#ffc93c', 4, el(-0.3, 0.22, 0.05), { thin: true }), lay('#ffc93c', 4, el(0.3, 0.22, 0.05), { thin: true })] };
    }
    case 'curly': {
      return { back: [lay(d, 0, fluff(0, 0.1, 0.45, 13, 0.43, 0.2))], front: [lay(h, 3, 'M-.38 0 C-.42 .5 .42 .5 .38 0 C.36 .14 .28 .14 .24 .2 C.16 .14 .1 .24 .02 .18 C-.08 .24 -.14 .16 -.22 .2 C-.28 .14 -.36 .14 -.38 0 Z')] };
    }
    case 'plaits': {
      const plait = (s) => [0, 1, 2, 3].map((i) => lay(i % 2 ? h : d, 4 + (i % 2), el(s * (0.38 + i * 0.012), -0.2 - i * 0.14, 0.085, 0.095)));
      return { back: [lay(d, 0, 'M-.42 -.1 C-.5 .58 .5 .58 .42 -.1 Z')], front: [lay(h, 3, side), ...plait(-1), ...plait(1), lay('#d8432b', 6, el(-0.42, -0.74, 0.05), { thin: true }), lay('#d8432b', 6, el(0.42, -0.74, 0.05), { thin: true })] };
    }
    case 'bun':
      return { back: [lay(h, 0, el(0, 0.46, 0.18)), lay(d, 1, el(0.02, 0.48, 0.09), { thin: true })], front: [lay(h, 3, side)] };
    case 'spiky':
      return { back: [lay(d, 0, poly(-0.4, 0, -0.5, 0.3, -0.34, 0.3, -0.3, 0.52, -0.12, 0.42, 0, 0.6, 0.12, 0.42, 0.32, 0.52, 0.34, 0.3, 0.5, 0.28, 0.4, 0))], front: [lay(h, 3, 'M-.38 0 C-.42 .46 .42 .46 .38 0 L.26 .2 L.16 .1 L.04 .2 L-.08 .1 L-.2 .2 Z')] };
    case 'scarf':
      return { back: [lay(d, 0, 'M-.44 -.5 C-.56 .64 .56 .64 .44 -.5 C.2 -.62 -.2 -.62 -.44 -.5 Z')], front: [lay(h, 3, cut('M-.42 -.2 C-.5 .56 .5 .56 .42 -.2 C.36 -.46 .16 -.5 0 -.5 C-.16 -.5 -.36 -.46 -.42 -.2 Z', el(0, -0.03, 0.29, 0.28)))] };
    default:
      return { back: [], front: [lay(h, 3, side), lay(d, 2, 'M-.4 -.08 C-.42 .1 -.38 .2 -.3 .2 L-.32 -.04 Z'), lay(d, 2, 'M.4 -.08 C.42 .1 .38 .2 .3 .2 L.32 -.04 Z')] };
  }
}

const face = (skin, asleep, glasses, z = 3) => [
  ...[-0.13, 0.13].flatMap((x) => bead(x, -0.02, 0.036, z, asleep)),
  cheek(-0.21, -0.12, 0.062, z, mix(skin, '#e8543f', 0.42)),
  cheek(0.21, -0.12, 0.062, z, mix(skin, '#e8543f', 0.42)),
  lay(mix(skin, '#8a2c1c', 0.75), z, asleep ? el(0, -0.15, 0.028) : 'M-.095 -.12 Q0 -.245 .095 -.12 Q0 -.17 -.095 -.12 Z', { thin: true }),
  lay(mix(skin, '#8a3a22', 0.28), z, el(0, -0.07, 0.024, 0.018), { thin: true }),
  ...(glasses ? [lay('#27508f', z + 2, cut(el(-0.135, -0.02, 0.115), el(-0.135, -0.02, 0.085)), { thin: true }), lay('#27508f', z + 2, cut(el(0.135, -0.02, 0.115), el(0.135, -0.02, 0.085)), { thin: true }), lay('#27508f', z + 2, box(-0.03, -0.01, 0.06, 0.024), { thin: true })] : []),
];

const head = (f, asleep) => {
  const h = hair(f.style, f.style === 'scarf' ? light(f.wear, 0.15) : f.hair);
  return [...h.back.map((l) => ({ ...l, z: l.z - 6 })), lay(dark(f.skin, 0.06), 1, el(-0.355, -0.05, 0.065)), lay(dark(f.skin, 0.06), 1, el(0.355, -0.05, 0.065)), lay(f.skin, 2, el(0, 0, 0.36, 0.35)), ...face(f.skin, asleep, f.glasses), ...h.front];
};

/** Clothes by the name's seed: buttons, stripes, a pocket or a star. */
const trim = (f, z) => {
  const pale = mix(f.wear, '#fff6e4', 0.62);
  return [
    [0.14, 0.32].map((y) => lay(INK, z, el(0, y, 0.032), { thin: true })),
    [0.08, 0.24].map((y) => lay(pale, z, `M${-0.31 + y * 0.2} ${y} L${-0.3 + y * 0.22} ${y + 0.085} L${0.3 - y * 0.22} ${y + 0.085} L${0.31 - y * 0.2} ${y} Z`, { thin: true })),
    [lay(pale, z, box(-0.12, 0.1, 0.24, 0.19, 0.05), { thin: true })],
    [lay(pale, z, star(0, 0.24, 0.12), { thin: true })],
  ][f.seed % 4];
};

function person(f, pose, riding) {
  const asleep = pose === 'sleep';
  // Someone asleep on foot has sat down.
  if (asleep && !riding) pose = 'sit';
  const tall = f.type === 'grown-up' ? 1.36 : f.type === 'baby' ? 0.74 : 1;
  const sleeve = dark(f.wear, 0.1);
  const foot = riding ? 0 : pose === 'sit' ? 0.12 : 0.34;
  const arm = (s, up) => {
    const [ex, ey, hx, hy] = { down: [0.36, 0.2, 0.36, 0.02], wave: [0.42, 0.52, 0.52, 0.86], cheer: [0.4, 0.6, 0.36, 0.98], point: [0.46, 0.42, 0.72, 0.52], lap: [0.34, 0.2, 0.14, 0.08] }[up];
    return [lay(sleeve, up === 'down' ? 1 : 4, rib(0.15, 0.12, s * 0.2, 0.46, s * ex, ey, s * hx, hy)), hands(f.skin, s * (hx + (up === 'point' ? 0.06 : 0)), hy + (up === 'wave' || up === 'cheer' ? 0.06 : -0.05), up === 'down' ? 0 : 5)];
  };
  const [left, right] = { wave: ['down', 'wave'], cheer: ['cheer', 'cheer'], point: ['down', 'point'], sit: ['lap', 'lap'] }[pose] ?? ['down', 'down'];
  const legs = riding ? [] : pose === 'sit'
    ? [lay(dark(f.wear, 0.35), 4, rib(0.17, 0.15, -0.1, 0.14, -0.3, 0.12, -0.42, 0.04)), lay(dark(f.wear, 0.35), 4, rib(0.17, 0.15, 0.1, 0.14, 0.3, 0.12, 0.42, 0.04)), lay(INK, 5, el(-0.45, 0.07, 0.09, 0.11)), lay(INK, 5, el(0.45, 0.07, 0.09, 0.11))]
    : [lay(dark(f.wear, 0.35), 0, box(-0.19, 0.08, 0.15, 0.4)), lay(dark(f.wear, 0.35), 0, box(0.04, 0.08, 0.15, 0.4)), lay(INK, 1, 'M-.26 0 Q-.28 .13 -.14 .13 L-.02 .13 L-.02 0 Z'), lay(INK, 1, 'M.26 0 Q.28 .13 .14 .13 L.02 .13 L.02 0 Z')];
  const body = [lay(f.wear, 2, 'M-.33 0 C-.35 .34 -.22 .55 -.12 .56 L.12 .56 C.22 .55 .35 .34 .33 0 C.2 -.05 -.2 -.05 -.33 0 Z'), lay(light(f.wear, 0.3), 3, 'M-.15 .56 Q0 .43 .15 .56 Q0 .6 -.15 .56 Z', { thin: true }), ...trim(f, 3)];
  const all = [...legs, ...shift([...arm(-1, left), ...arm(1, right), ...body], 0, foot, 1, 0, 0), ...shift(head(f, asleep), 0, foot + 0.86, 1, 0, 3)];
  // A grown-up is longer in the body with a head of the same size, a baby rounder: scaling the body and the head apart.
  if (tall === 1) return all;
  if (tall < 1) return shift(all, 0, 0, tall, 0, 0);
  const bodyTop = (foot + 0.52) * 1.5;
  return [...shift([...legs, ...shift([...arm(-1, left), ...arm(1, right), ...body], 0, foot)], 0, 0, 1.2, 0, 0, 1.5), ...shift(head(f, asleep), 0, bodyTop + 0.36, 1.06, 0, 3)];
}

const PET = {
  cat(f, asleep) {
    const [c, d] = [f.coat, dark(f.coat, 0.18)];
    const m = f.mark === 'plain' ? c : mix(f.coat2, c, 0.05);
    return [
      lay(d, 0, rib(0.1, 0.13, 0.18, 0.08, 0.42, 0.1, 0.46, 0.36, 0.36, 0.48)),
      lay(c, 1, 'M-.25 0 C-.32 .34 -.16 .54 0 .54 C.16 .54 .32 .34 .25 0 Z'),
      ...(f.mark === 'stripes' ? [0.14, 0.28].map((y) => lay(m, 2, rib(0.05, 0.03, -0.26 + y * 0.1, y, -0.12, y + 0.02), { thin: true })) : []),
      ...(f.mark === 'stripes' ? [0.14, 0.28].map((y) => lay(m, 2, rib(0.05, 0.03, 0.26 - y * 0.1, y, 0.12, y + 0.02), { thin: true })) : []),
      lay(light(c, 0.4), 2, el(0, 0.2, 0.12, 0.17), { thin: true }),
      lay(f.mark === 'socks' ? m : light(c, 0.15), 3, el(-0.11, 0.035, 0.09, 0.06)),
      lay(f.mark === 'socks' ? m : light(c, 0.15), 3, el(0.11, 0.035, 0.09, 0.06)),
      lay(c, 3, 'M-.27 .66 L-.26 1.02 Q-.2 1.02 -.1 .91 L.1 .91 Q.2 1.02 .26 1.02 L.27 .66 C.26 .42 -.26 .42 -.27 .66 Z'),
      ...(f.mark === 'patch' ? [lay(m, 4, 'M.04 .91 L.1 .91 Q.2 1.02 .26 1.02 L.27 .66 C.22 .6 .08 .62 .05 .74 Z', { thin: true })] : []),
      ...(f.mark === 'stripes' ? [-0.07, 0, 0.07].map((x) => lay(m, 4, rib(0.035, 0.02, x, 0.89, x, 0.79), { thin: true })) : []),
      lay('#f3a9a0', 4, poly(-0.22, 0.88, -0.215, 0.96, -0.15, 0.9), { thin: true }),
      lay('#f3a9a0', 4, poly(0.22, 0.88, 0.215, 0.96, 0.15, 0.9), { thin: true }),
      ...bead(-0.11, 0.7, 0.034, 5, asleep),
      ...bead(0.11, 0.7, 0.034, 5, asleep),
      lay('#d9574a', 5, poly(-0.03, 0.635, 0.03, 0.635, 0, 0.6), { thin: true }),
      lay(INK, 5, 'M-.06 .585 Q-.03 .555 0 .59 Q.03 .555 .06 .585 Q.03 .53 0 .565 Q-.03 .53 -.06 .585 Z', { thin: true }),
      ...[-1, 1].flatMap((s) => [0.02, -0.02].map((y) => lay(light(INK, 0.35), 5, rib(0.012, 0.008, s * 0.14, 0.61 + y * 0.6, s * 0.34, 0.62 + y * 2), { thin: true }))),
    ];
  },
  dog(f, asleep) {
    const [c, m] = [f.coat, f.mark === 'plain' ? dark(f.coat, 0.22) : f.coat2];
    return sitter(c, {
      asleep, wide: 0.27, paws: f.mark === 'socks' ? m : light(c, 0.2), tail: [lay(m, 0, rib(0.12, 0.07, 0.2, 0.1, 0.44, 0.2, 0.5, 0.44))],
      ears: [-1, 1].map((s) => lay(m, 4, move('M0 0 C.16 .06 .22 -.1 .2 -.3 C.12 -.42 0 -.36 -.02 -.2 Z', s * 0.2, 0.93, s, 0, 1))),
      more: [...(f.mark === 'patch' ? [lay(m, 4, el(0.11, 0.79, 0.095, 0.11), { thin: true }), ...bead(0.11, 0.77, 0.034, 5, asleep)] : f.mark === 'stripes' ? [lay(light(c, 0.7), 4, 'M-.045 .97 L.045 .97 L.03 .74 L-.03 .74 Z', { thin: true })] : []), lay('#f0887e', 5, 'M-.035 .6 C-.045 .52 .045 .52 .035 .6 Z', { thin: true }), lay('#d8432b', 3, box(-0.17, 0.485, 0.34, 0.06, 0.03)), lay('#ffc93c', 4, el(0, 0.47, 0.045), { thin: true })],
    });
  },
  rabbit(f, asleep) {
    const m = f.mark === 'plain' ? f.coat : f.coat2;
    return sitter(f.coat, {
      asleep, wide: 0.24, nose: '#e8706a', paws: f.mark === 'socks' ? m : light(f.coat, 0.2), tail: [lay('#fdf8ec', 0, fluff(0.3, 0.14, 0.1, 7))],
      ears: [-1, 1].flatMap((s) => [lay(s > 0 && f.mark === 'patch' ? m : f.coat, 1, move(el(0, 0.24, 0.085, 0.28), s * 0.12, 0.9, 1, -s * 0.18)), lay('#f3b6ae', 2, move(el(0, 0.24, 0.045, 0.2), s * 0.12, 0.9, 1, -s * 0.18), { thin: true })]),
    });
  },
  'guinea pig'(f, asleep) {
    const [c, m] = [f.coat, f.mark === 'plain' ? dark(f.coat, 0.14) : f.coat2];
    return [
      ...[-0.3, 0.28].map((x) => lay('#e9a79c', 0, el(x, 0.035, 0.09, 0.045))), lay(c, 1, 'M-.56 .28 C-.58 .04 -.4 .03 0 .03 C.42 .03 .58 .06 .58 .26 C.56 .62 .3 .6 .06 .58 C-.3 .6 -.54 .52 -.56 .28 Z'),
      lay(m, 2, f.mark === 'stripes' ? 'M-.16 .05 L-.12 .57 L.1 .57 L.08 .05 Z' : 'M-.56 .28 C-.58 .04 -.4 .04 -.2 .04 C-.1 .2 -.1 .4 -.2 .56 C-.4 .56 -.54 .46 -.56 .28 Z', { thin: true }), lay(dark(m, 0.15), 3, el(0.2, 0.5, 0.1, 0.085, -0.4)), ...bead(0.36, 0.34, 0.042, 3, asleep), lay('#e8706a', 3, el(0.56, 0.26, 0.04, 0.034), { thin: true }), cheek(0.4, 0.2, 0.05, 3),
    ];
  },
  bird(f, asleep) {
    const c = f.coat;
    return [
      ...[-0.07, 0.07].map((x) => lay('#f2963a', 0, box(x - 0.015, 0, 0.03, 0.16))), lay(dark(c), 0, 'M-.2 .26 L-.52 .06 L-.42 .3 Z'), lay(c, 1, 'M-.26 .36 C-.24 .06 .26 .06 .28 .36 C.3 .5 .3 .84 .06 .86 C-.2 .86 -.16 .62 -.26 .36 Z'),
      lay(light(c, 0.5), 2, el(0.1, 0.3, 0.13, 0.15), { thin: true }), lay(dark(c), 3, 'M-.24 .4 C-.08 .52 .06 .4 .02 .24 C-.1 .16 -.22 .22 -.24 .4 Z'), lay('#ffc93c', 0, poly(0.24, 0.74, 0.44, 0.66, 0.24, 0.6)), ...bead(0.14, 0.7, 0.036, 3, asleep), lay(c, 0, 'M0 .84 C-.06 .96 -.14 1 -.2 .98 C-.16 .9 -.12 .84 -.06 .8 Z'), cheek(0.08, 0.58, 0.045, 3),
    ];
  },
  tortoise(f, asleep) {
    const [c, s] = ['#a9b46a', f.coat];
    return [
      ...[-0.34, 0.26].map((x) => lay(c, 0, box(x - 0.09, 0, 0.18, 0.24, 0.07))), lay(c, 0, rib(0.2, 0.24, 0.4, 0.2, 0.6, 0.36, 0.7, 0.44)), lay(c, 0, poly(-0.5, 0.2, -0.68, 0.12, -0.5, 0.12)), lay(s, 1, 'M-.56 .16 C-.5 .86 .46 .86 .52 .16 Z'),
      ...[[-0.24, 0.38], [0.02, 0.48], [0.28, 0.36], [0.02, 0.27]].map(([x, y]) => lay(f.mark === 'plain' ? dark(s, 0.15) : f.coat2, 2, poly(...Array.from({ length: 6 }, (_, i) => [x + Math.cos(i * 1.047) * 0.105, y + Math.sin(i * 1.047) * 0.09]).flat()), { thin: true })), lay(light(s, 0.35), 2, box(-0.6, 0.12, 1.16, 0.09, 0.045)), ...bead(0.74, 0.48, 0.034, 1, asleep), cheek(0.68, 0.38, 0.04, 1),
    ];
  },
  goldfish(f, asleep) {
    const c = ['cream', 'grey', 'brown', 'black'].some((k) => COAT[k] === f.coat) ? COAT.ginger : f.coat;
    return [
      lay('#cfeaf2', 0, 'M-.3 .84 C-.62 .6 -.54 0 -.26 0 L.26 0 C.54 0 .62 .6 .3 .84 Z'), lay('#7cc8dc', 1, 'M-.45 .56 C-.5 .3 -.44 .05 -.24 .05 L.24 .05 C.44 .05 .5 .3 .45 .56 Q.22 .62 0 .56 Q-.22 .5 -.45 .56 Z', { thin: true }), lay('#4fa873', 2, rib(0.05, 0.02, -0.28, 0.06, -0.33, 0.24, -0.25, 0.4), { thin: true }),
      lay(dark(c), 2, 'M-.12 .32 L-.32 .46 L-.3 .18 Z', { thin: true }), lay(c, 3, el(0.05, 0.32, 0.2, 0.13), { thin: true }), ...bead(0.14, 0.35, 0.03, 4, asleep), lay('#e6f6fa', 4, box(-0.34, 0.81, 0.68, 0.06, 0.03)),
    ];
  },
};

const pick = (words, from, seed, k) => (Object.hasOwn(from, words) ? words : Object.keys(from)[(seed >>> k) % Object.keys(from).length]);

/** A figure's record, or only a name, made whole: every choice settled. */
export function look(figure) {
  const f = figure && typeof figure === 'object' ? figure : { name: String(figure ?? '') };
  const seed = seedOf(f.name ?? '');
  const type = PEOPLE.includes(f.type) || PETS.includes(f.type) ? f.type : 'child';
  const coat = pick(f.coat, COAT, seed, 2);
  const mark = MARKS.includes(f.mark) ? f.mark : MARKS[seed % 3];
  return {
    name: String(f.name ?? '').slice(0, 40), type, seed, pet: PETS.includes(type),
    skin: SKIN[pick(f.skin, SKIN, seed, 1)], hair: HAIR[pick(f.hair, HAIR, seed, 3)], style: STYLES.includes(f.style) ? f.style : STYLES[(seed >>> 2) % 9],
    wear: Object.hasOwn(PAPER, f.wear) ? PAPER[f.wear] : Object.values(PAPER)[(seed >>> 4) % 12], glasses: f.glasses === true,
    coat: COAT[coat], coat2: Object.hasOwn(COAT, f.coat2) ? COAT[f.coat2] : ['cream', 'white', 'gold'].includes(coat) ? COAT.ginger : COAT.cream, mark,
  };
}

/** The layers of a figure in a pose. `riding` leaves out the legs, for someone seen over the side of a boat. */
export const drawFigure = (f, pose = 'stand', riding = false) => (f.pet ? (PET[f.type] ?? PET.cat)(f, pose === 'sleep') : person(f, pose, riding));
