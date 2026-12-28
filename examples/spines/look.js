// How a book's spine looks: its size, cloth, lettering and design, made from what is known of the book and always the same for
// the same book, on every phone. A series is a set and looks like one. What the reader or their agent chose comes first.
import { folded } from './books.js';

/** Cloths, each with a lettering that reads on it, a second colour, and a lettering that reads on that. */
export const CLOTHS = {
  red: ['#d90f2b', '#fff6dc', '#ffd000', '#4a0010'],
  tomato: ['#ff4b2b', '#2b0006', '#ffe95c', '#5c0d00'],
  orange: ['#ff8a00', '#2a0a00', '#0b2f8f', '#ffffff'],
  yellow: ['#ffd21a', '#17130a', '#d90f2b', '#ffffff'],
  lemon: ['#f4f03a', '#1b1464', '#ff5fae', '#2d0020'],
  lime: ['#a8e10c', '#10290a', '#0b4d2e', '#e6ff9e'],
  green: ['#067a3c', '#fff6c9', '#ffd21a', '#04351a'],
  forest: ['#0b4d2e', '#ffdc85', '#ff7b54', '#2b0800'],
  teal: ['#00757c', '#f2fff4', '#ffb800', '#2a1500'],
  aqua: ['#14d3c5', '#06283d', '#ff5a3c', '#2b0006'],
  sky: ['#3cc0ff', '#08204a', '#fff06b', '#08204a'],
  blue: ['#0a55f5', '#ffffff', '#ffd21a', '#0a1a55'],
  navy: ['#12206b', '#ffd46b', '#ff5a7a', '#2d0010'],
  violet: ['#6a1fe0', '#fff0ff', '#c4ff3d', '#240060'],
  lilac: ['#c79bff', '#2a0a5c', '#ff6a3d', '#2b0006'],
  pink: ['#ff5fae', '#3d0026', '#fff06b', '#3d0026'],
  magenta: ['#c70077', '#fff0f7', '#2be0d3', '#3d0026'],
  plum: ['#5c0a4b', '#ffc2e0', '#ff9d2e', '#3a0a2e'],
  leather: ['#8a2f0c', '#ffe08a', '#ffc23d', '#4a1500'],
  black: ['#17121f', '#ffd21a', '#ff3b62', '#1c0008'],
  white: ['#ffffff', '#17121f', '#d90f2b', '#ffffff'],
  mint: ['#9df5c4', '#003d33', '#ff5fae', '#3d0026'],
};
const NAMES = Object.keys(CLOTHS);
export const FACES = ['gothic', 'didone', 'slab', 'deco', 'sans', 'roman'];
export const STYLES = ['plain', 'bands', 'label', 'block', 'pattern', 'emblem', 'frame'];
export const EMBLEMS = ['sun', 'moon', 'star', 'wave', 'leaf', 'heart', 'eye', 'flame', 'peak', 'drop', 'key', 'ring', 'diamond'];
export const PATTERNS = ['dots', 'stripes', 'checks', 'waves', 'chevrons', 'scales'];

/** Words of a title or a tag, and what they bring to mind: cloths, and a picture. */
const CUES = [
  ['red blood scarlet crimson', 'red tomato'],
  ['fire flame flames burn burning ash ember embers', 'tomato orange', 'flame'],
  ['orange autumn dune desert clay', 'orange leather'],
  ['gold golden sun summer yellow honey light day morning', 'yellow lemon orange', 'sun'],
  ['green forest tree trees overstory leaf leaves garden wood woods wild grass moss', 'forest green lime', 'leaf'],
  ['sea ocean river rivers water waters lake wave waves island islands tide salt', 'blue teal aqua sky', 'wave'],
  ['blue sky rain ice', 'blue sky', 'drop'],
  ['night dark darkness black shadow shadows death dead ghost ghosts', 'black navy plum', 'moon'],
  ['white snow winter bone bones', 'white sky', 'peak'],
  ['mountain mountains hill hills north peak', 'teal navy sky', 'peak'],
  ['purple violet lavender', 'violet lilac'],
  ['pink rose roses', 'pink magenta'],
  ['love heart hearts lover lovers kiss', 'pink magenta tomato', 'heart'],
  ['star stars space planet galaxy universe mars cosmos', 'navy violet black', 'star'],
  ['moon dream dreams sleep', 'navy lilac violet', 'moon'],
  ['eye eyes see seeing watching look', 'aqua yellow', 'eye'],
  ['key door house home room secret secrets', 'green leather plum', 'key'],
  ['ring crown king queen lord prince princess', 'leather plum forest', 'ring'],
];
const GENRES = [
  [/horror|crime|thriller|mystery|detective|noir/, 'black red yellow plum', 'gothic slab'],
  [/science fiction|sci fi|scifi|speculative|dystopia/, 'violet aqua navy blue lime', 'gothic sans deco'],
  [/fantasy|myth|fairy/, 'forest plum violet teal leather', 'didone deco roman'],
  [/romance|chick lit/, 'pink magenta lilac tomato', 'didone deco'],
  [/nature|science|biology|environment/, 'green lime teal sky', 'sans slab'],
  [/histor|war|politic/, 'leather navy red forest', 'roman gothic'],
  [/classic/, 'leather navy forest red green', 'didone roman'],
  [/poetry|poem/, 'mint lilac white pink', 'didone roman'],
  [/cook|food/, 'orange tomato lime yellow', 'slab deco'],
  [/child|picture book|middle grade|young adult|comic|graphic/, 'yellow sky pink aqua tomato', 'slab deco'],
  [/business|self help|productivity|psychology/, 'yellow white blue orange', 'sans gothic'],
  [/travel/, 'aqua orange sky', 'deco slab'],
  [/memoir|biograph/, 'teal white orange plum', 'roman didone sans'],
  [/philosoph|essay|religio/, 'white plum navy mint', 'roman sans'],
];

/** A number from a text, the same everywhere. */
export function seedOf(s) {
  let n = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) n = Math.imul(n ^ s.charCodeAt(i), 0x01000193);
  n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d);
  return (n ^ (n >>> 12)) >>> 0;
}
/** Numbers from 0 to 1 that follow from a seed. */
export function chances(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
function luminance(hex) {
  const [r, g, b] = rgb(hex).map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
/** A lettering that reads on a cloth: the one given, or else the first that does. Black does wherever white does not. */
const reads = (ink, cloth) => [ink, '#17121f', '#ffffff'].find((c) => contrast(c, cloth) >= 4.5) ?? '#000000';
const HEX = /^#[0-9a-f]{6}$/;
const between = (n, low, high) => Math.max(low, Math.min(high, n));

/** `{cloth, ink, second, on, face, style, emblem, pattern, thick, tall, seed}`: sizes in pixels at the usual text size. */
export function lookOf(book) {
  const name = folded(book.title);
  const own = chances(seedOf(`${name}|${folded(book.author)}`));
  // A set shares its seed, and with it all but the thickness.
  const any = book.series ? chances(seedOf(`set ${folded(book.series)}`)) : own;
  const pick = (list) => list[Math.floor(any() * list.length)];
  const words = new Set((book.series ? folded(book.series) : name).split(' '));
  const cues = CUES.filter(([list]) => list.split(' ').some((w) => words.has(w)));
  const tags = book.tags.map(folded).join(', ');
  const genre = GENRES.find(([test]) => test.test(tags));
  const old = book.year !== undefined && book.year < 1930;

  let cloth = any() < 0.8 && cues.length ? pick(cues[0][1].split(' ')) : genre && any() < 0.8 ? pick(genre[1].split(' ')) : old && any() < 0.6 ? pick(['leather', 'navy', 'forest', 'red', 'plum', 'green']) : pick(NAMES);
  if (!CLOTHS[cloth]) cloth = 'red';
  let [ground, ink, second, on] = CLOTHS[cloth];
  const face = genre && any() < 0.75 ? pick(genre[2].split(' ')) : old ? pick(['didone', 'roman', 'didone', 'gothic']) : pick(FACES);
  const picture = cues.find((c) => c[2])?.[2];
  const roll = any();
  const style = picture && roll < 0.55 ? 'emblem' : old ? pick(['bands', 'bands', 'frame', 'label', 'plain']) : pick(['plain', 'plain', 'bands', 'label', 'label', 'block', 'block', 'block', 'pattern', 'pattern', 'pattern', 'emblem', 'emblem', 'frame']);
  const emblem = picture ?? pick(EMBLEMS);
  const pattern = pick(PATTERNS);
  const size = any();
  const tall = book.format === 'hardback' ? 180 + 24 * size : book.format === 'paperback' ? 150 + 34 * size : 150 + 52 * size;
  const thick = book.pages ? between(13 + book.pages * 0.064, 22, 68) : 26 + 13 * own();

  const chosen = book.spine;
  if (HEX.test(chosen.cloth ?? '')) {
    const known = Object.values(CLOTHS).find(([c]) => c === chosen.cloth);
    if (known) [ground, ink, second, on] = known;
    else {
      ground = chosen.cloth;
      ink = reads(ink, ground);
      if (contrast(second, ground) < 1.5) [second, on] = luminance(ground) > 0.4 ? ['#17121f', '#ffffff'] : ['#ffd21a', '#17130a'];
    }
  }
  if (HEX.test(chosen.ink ?? '')) ink = reads(chosen.ink, ground);
  return {
    cloth: ground,
    ink,
    second,
    on,
    face: FACES.includes(chosen.face) ? chosen.face : face,
    style: STYLES.includes(chosen.style) ? chosen.style : style,
    emblem,
    pattern,
    // A long title needs a long spine.
    tall: Math.round(Math.max(tall, Math.min(200, 120 + book.title.length * 1.6))),
    thick: Math.round(thick),
    seed: seedOf(`${name}|${folded(book.author)} paint`),
  };
}

/** A cloth's place in the rainbow, from red round to pink; white and black stand at its end. */
export function hueOf({ cloth }) {
  const [r, g, b] = rgb(cloth).map((v) => v / 255);
  const [high, low] = [Math.max(r, g, b), Math.min(r, g, b)];
  if (high - low < 0.09) return high > 0.5 ? 900 : 1000;
  const d = high - low;
  const hue = 60 * (high === r ? ((g - b) / d + 6) % 6 : high === g ? (b - r) / d + 2 : (r - g) / d + 4);
  // Pinkish reds belong with the reds at the start, and the pinks at the end. Light before dark within a colour.
  return Math.round((hue > 348 ? hue - 360 : hue) / 9) * 9 + (1 - high) + 0.0001 * (1 - luminance(cloth));
}
