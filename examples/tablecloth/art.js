// The prints of the cloth and the dishes of the picnic, drawn as SVG text. Every print hides the number of its table: two
// cherries on a stem, clover with three leaves, a check of four, stars with five points, honeycomb with six sides, ladybirds
// with seven spots, lemon slices in eight parts, nine dots, ten stripes, a strawberry with eleven seeds and a sunflower with
// twelve petals. A square is as small as 26 pixels, so each print is one bold thing, with no fine line.

const TOMATO = '#ff3b2a';
const COBALT = '#1b42e6';
const SUN = '#ffc60a';
const PINK = '#ff4a9b';
const WHITE = '#fffaf0';
const INK = '#15161f';
const LEAF = '#067a3b';
const LIME = '#a6e22e';
const ORANGE = '#ff8412';

const n = (x) => Math.round(x * 100) / 100;
const around = (count, draw, from = 0) => Array.from({ length: count }, (_, i) => draw(from + (i * 360) / count, i)).join('');
const at = (angle, r, cx = 50, cy = 50) => [n(cx + r * Math.sin((angle * Math.PI) / 180)), n(cy - r * Math.cos((angle * Math.PI) / 180))];
const poly = (points, fill, more = '') => `<polygon points="${points.map((p) => p.join(',')).join(' ')}" fill="${fill}" ${more}/>`;
const star = (cx, cy, r, fill) =>
  poly(
    Array.from({ length: 10 }, (_, i) => at(i * 36, i % 2 ? r * 0.47 : r, cx, cy)),
    fill,
    `stroke="${fill}" stroke-width="${n(r * 0.16)}" stroke-linejoin="round"`,
  );

/** By table: what is printed, in words a child knows, the two grounds it comes on, and the drawing on a ground. */
export const PRINTS = {
  2: {
    says: 'two cherries',
    grounds: [WHITE, SUN],
    draw: () =>
      `<g fill="none" stroke="${LEAF}" stroke-width="7" stroke-linecap="round"><path d="M55 17C44 28 33 40 31 58M55 17C62 30 70 42 70 60"/></g><path d="M55 18C66 4 82 6 92 14 82 28 66 28 55 18Z" fill="${LEAF}"/><circle cx="30" cy="68" r="20" fill="${TOMATO}"/><circle cx="70" cy="71" r="20" fill="${TOMATO}"/><path d="M19 64a12 12 0 0 1 8-8M59 67a12 12 0 0 1 8-8" fill="none" stroke="${WHITE}" stroke-width="5" stroke-linecap="round"/>`,
  },
  3: {
    says: 'clover with three leaves',
    grounds: [LEAF, PINK],
    draw: (ground) => {
      const leaf = ground === LEAF ? LIME : WHITE;
      const vein = ground === LEAF ? LEAF : PINK;
      return `<path d="M50 52Q52 78 66 90" fill="none" stroke="${leaf}" stroke-width="7" stroke-linecap="round"/>${around(
        3,
        (a) =>
          `<g transform="rotate(${a} 50 50)"><path d="M50 50C24 38 24 8 40 8 47 8 50 13 50 17 50 13 53 8 60 8 76 8 76 38 50 50Z" fill="${leaf}"/><path d="M50 42V25" stroke="${vein}" stroke-width="4" stroke-linecap="round"/></g>`,
      )}`;
    },
  },
  4: {
    says: 'a check of four squares',
    grounds: [WHITE, WHITE],
    draw: (_, alt) => {
      const c = alt ? TOMATO : COBALT;
      return `<path d="M0 0H50V100H0ZM0 0H100V50H0Z" fill="${c}" fill-opacity=".5"/><path d="M0 0H50V50H0Z" fill="${c}"/>`;
    },
  },
  5: { says: 'a star with five points', grounds: [COBALT, TOMATO], draw: (ground) => star(50, 53, 38, ground === COBALT ? SUN : WHITE) },
  6: {
    says: 'honeycomb with six sides',
    grounds: [SUN, ORANGE],
    draw: (ground) => {
      const cell = (cx, cy, r, fill) => poly(Array.from({ length: 6 }, (_, i) => at(i * 60, r, cx, cy)), fill, `stroke="${INK}" stroke-width="7"`);
      const fill = ground === SUN ? ORANGE : SUN;
      return `${cell(50, 50, 33, fill)}${[
        [-7, 50],
        [107, 50],
        [21.5, 0],
        [78.5, 0],
        [21.5, 100],
        [78.5, 100],
      ]
        .map(([x, y]) => cell(x, y, 33, ground))
        .join('')}${cell(50, 50, 33, fill)}`;
    },
  },
  7: {
    says: 'a ladybird with seven spots',
    grounds: [LIME, WHITE],
    draw: () =>
      `<circle cx="50" cy="24" r="15" fill="${INK}"/><path d="M41 12 34 4M59 12l7-8" stroke="${INK}" stroke-width="5" stroke-linecap="round"/><ellipse cx="50" cy="56" rx="37" ry="36" fill="${TOMATO}"/><path d="M50 22V92" stroke="${INK}" stroke-width="5"/><g fill="${INK}"><circle cx="50" cy="35" r="7.5"/><circle cx="30" cy="45" r="6.5"/><circle cx="70" cy="45" r="6.5"/><circle cx="29" cy="65" r="6.5"/><circle cx="71" cy="65" r="6.5"/><circle cx="39" cy="80" r="6"/><circle cx="61" cy="80" r="6"/></g>`,
  },
  8: {
    says: 'a lemon slice in eight parts',
    grounds: [PINK, COBALT],
    draw: () =>
      `<circle cx="50" cy="50" r="42" fill="${SUN}"/><circle cx="50" cy="50" r="35" fill="${WHITE}"/>${around(
        8,
        (a) => `<path transform="rotate(${n(a)} 50 50)" d="M50 42 42.5 23.5A28 28 0 0 1 57.5 23.5Z" fill="${SUN}" stroke="${SUN}" stroke-width="4" stroke-linejoin="round"/>`,
        22.5,
      )}`,
  },
  9: {
    says: 'nine dots',
    grounds: [INK, WHITE],
    draw: (ground) =>
      [18, 50, 82]
        .flatMap((y, j) => [18, 50, 82].map((x, i) => `<circle cx="${x}" cy="${y}" r="11.5" fill="${ground === INK ? [PINK, SUN, WHITE][(i + j) % 3] : [COBALT, TOMATO, INK][(i + j) % 3]}"/>`))
        .join(''),
  },
  10: {
    says: 'ten stripes',
    grounds: [WHITE, SUN],
    draw: (ground) => Array.from({ length: 5 }, (_, i) => `<path d="M${i * 20} 0h10v100h-10z" fill="${ground === WHITE ? TOMATO : COBALT}"/>`).join(''),
  },
  11: {
    says: 'a strawberry with eleven seeds',
    grounds: [WHITE, COBALT],
    draw: () =>
      `<path d="M50 95C28 84 10 58 14 38 17 22 36 20 50 26 64 20 83 22 86 38 90 58 72 84 50 95Z" fill="${TOMATO}"/><g fill="${SUN}">${[
        [31, 42],
        [50, 42],
        [69, 42],
        [24, 55],
        [41, 55],
        [59, 55],
        [76, 55],
        [33, 68],
        [50, 68],
        [67, 68],
        [50, 81],
      ]
        .map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="3.4" ry="4.8"/>`)
        .join('')}</g><path d="M50 32 30 36 36 24 18 18 38 15 50 4 62 15 82 18 64 24 70 36Z" fill="${LIME}" stroke="${LEAF}" stroke-width="4" stroke-linejoin="round"/>`,
  },
  12: {
    says: 'a sunflower with twelve petals',
    grounds: [TOMATO, INK],
    draw: () =>
      `${around(12, (a) => `<ellipse transform="rotate(${a} 50 50)" cx="50" cy="19" rx="9.5" ry="16" fill="${SUN}"/>`)}<circle cx="50" cy="50" r="19" fill="#7a2e00"/><circle cx="50" cy="50" r="10" fill="${ORANGE}"/>`,
  },
};

/** The print of a table's row, on the first of its grounds or the second, so that no two squares that touch look the same. */
export function print(row, alt) {
  const { grounds, draw } = PRINTS[row];
  const ground = grounds[alt ? 1 : 0];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="${ground}"/>${draw(ground, alt)}</svg>`;
}

const dot = (cx, cy, r, fill, more = '') => `<circle cx="${n(cx)}" cy="${n(cy)}" r="${r}" fill="${fill}" ${more}/>`;
const BROWN = '#7a2e00';
const GOLD = '#f2a62b';

/** What a finished table brings to the picnic: its number again, on a plate seen from above. */
export const DISHES = {
  2: {
    says: 'two cupcakes',
    draw: () =>
      [
        [31, 48],
        [69, 56],
      ]
        .map(
          ([x, y]) =>
            `<g transform="translate(${x} ${y})"><path d="M-14 0H14L10 22H-10Z" fill="${COBALT}"/><path d="M-5 2-4 21M5 2 4 21" stroke="${WHITE}" stroke-width="3"/><path d="M-17 1C-22-8-14-14-10-13-10-22 10-22 10-13 14-14 22-8 17 1Z" fill="${PINK}"/>${dot(0, -21, 6, TOMATO)}</g>`,
        )
        .join(''),
  },
  3: {
    says: 'three sandwiches',
    draw: () => around(3, (a) => `<g transform="rotate(${a} 50 50)"><path d="M50 44 32 18H68Z" fill="${GOLD}" stroke="${GOLD}" stroke-width="6" stroke-linejoin="round"/><path d="M50 40 36 20H64Z" fill="${WHITE}"/><path d="M36 20H64l-3 5H39Z" fill="${TOMATO}"/><path d="M39 25H61l-3 4H42Z" fill="${LEAF}"/></g>`),
  },
  4: {
    says: 'a waffle in four squares',
    draw: () => `<rect x="21" y="21" width="58" height="58" rx="9" fill="${GOLD}"/>${[27, 53].flatMap((x) => [27, 53].map((y) => `<rect x="${x}" y="${y}" width="20" height="20" rx="3" fill="#c9720e"/>`)).join('')}<rect x="41" y="41" width="18" height="18" rx="3" fill="${SUN}" transform="rotate(14 50 50)"/>`,
  },
  5: { says: 'five star biscuits', draw: () => around(5, (a) => { const [x, y] = at(a, 24); return star(x, y, 12.5, GOLD) + dot(x, y, 3.5, TOMATO); }) },
  6: {
    says: 'a honey pot with six sides',
    draw: () => `${poly(Array.from({ length: 6 }, (_, i) => at(i * 60, 33)), COBALT, `stroke="${COBALT}" stroke-width="5" stroke-linejoin="round"`)}${poly(Array.from({ length: 6 }, (_, i) => at(i * 60, 25)), SUN)}<path d="M50 50 84 18" stroke="${BROWN}" stroke-width="6" stroke-linecap="round"/><path d="m43 45 12 12M39 50l11 11M48 41l12 11" stroke="${ORANGE}" stroke-width="6" stroke-linecap="round"/>`,
  },
  7: {
    says: 'seven grapes',
    draw: () => `<path d="M50 30Q52 18 62 14" fill="none" stroke="${BROWN}" stroke-width="5" stroke-linecap="round"/><path d="M50 26C36 24 28 16 26 12 40 8 50 14 50 26Z" fill="${LEAF}"/>${[[31, 38], [50, 36], [69, 38], [40, 53], [60, 53], [50, 69], [33, 66]].map(([x, y]) => dot(x, y, 11, COBALT, `stroke="${WHITE}" stroke-width="1.5"`) + dot(x - 3, y - 4, 2.6, WHITE)).join('')}`,
  },
  8: {
    says: 'a pizza in eight slices',
    draw: () => `${dot(50, 50, 37, GOLD)}${dot(50, 50, 31, TOMATO)}${dot(50, 50, 28, SUN)}${around(8, (a) => { const [x, y] = at(a, 18); return dot(x, y, 4.6, TOMATO); }, 22.5)}${around(8, (a) => `<path transform="rotate(${a} 50 50)" d="M50 12V50" stroke="${WHITE}" stroke-width="3"/>`)}`,
  },
  9: {
    says: 'chocolate in nine squares',
    draw: () => `<rect x="20" y="20" width="60" height="60" rx="5" fill="${BROWN}"/>${[24, 42, 60].flatMap((x) => [24, 42, 60].map((y) => `<rect x="${x}" y="${y}" width="16" height="16" rx="2.5" fill="#a5480e"/><path d="M${x + 3} ${y + 13}V${y + 3}H${x + 13}" fill="none" stroke="#c9691f" stroke-width="2.4"/>`)).join('')}`,
  },
  10: {
    says: 'ten carrots',
    draw: () => around(10, (a) => `<g transform="rotate(${a} 50 50)"><path d="M50 20 44 10M50 20V8M50 20 56 10" stroke="${LEAF}" stroke-width="3.6" stroke-linecap="round"/><path d="M45 21Q50 16 55 21L50 42Z" fill="${ORANGE}" stroke="${ORANGE}" stroke-width="2.5" stroke-linejoin="round"/></g>`),
  },
  11: {
    says: 'eleven strawberries',
    draw: () => [...Array.from({ length: 8 }, (_, i) => at(i * 45, 29)), ...Array.from({ length: 3 }, (_, i) => at(i * 120, 10.5))].map(([x, y]) => `<path transform="translate(${x} ${y})" d="M0 10C-7 6-10-1-8-5-5-8 5-8 8-5 10-1 7 6 0 10Z" fill="${TOMATO}"/><path transform="translate(${x} ${y})" d="M-7-6 0-3 7-6 3-9H-3Z" fill="${LEAF}"/>`).join(''),
  },
  12: {
    says: 'a cake with twelve candles',
    draw: () => `${dot(50, 50, 37, PINK)}${dot(50, 50, 32, WHITE)}${around(12, (a) => { const [x, y] = at(a, 24); return dot(x, y, 5, COBALT) + dot(x, y, 2.6, SUN); })}${star(50, 50, 12, TOMATO)}`,
  },
};
export const dish = (row) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${dot(50, 53, 47, '#003d1c', 'fill-opacity=".35"')}${dot(50, 50, 47, WHITE)}${dot(50, 50, 43, 'none', `stroke="${row % 2 ? COBALT : TOMATO}" stroke-width="2.5" stroke-dasharray="6 5"`)}${DISHES[row].draw()}</svg>`;

export const asUrl = (svg) => `data:image/svg+xml,${encodeURIComponent(svg)}`;

/** Thick thread round a square, over its edge: white, with a dark side so that it shows on every print. */
export function thread() {
  const seams = 'M3 0V106M103 0V106M0 3H106M0 103H106';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 106 106"><g fill="none" stroke-linecap="round" stroke-dasharray="13 13.5" stroke-dashoffset="-6.5"><path d="${seams}" stroke="${INK}" stroke-width="10"/><path d="${seams}" stroke="${WHITE}" stroke-width="6"/></g></svg>`;
}

const daisy = (x, y, r) => `<g transform="translate(${x} ${y})">${around(8, (a) => `<ellipse transform="rotate(${a})" cy="${n(-r * 0.68)}" rx="${n(r * 0.24)}" ry="${n(r * 0.4)}" fill="${WHITE}"/>`)}${dot(0, 0, n(r * 0.32), SUN)}</g>`;
const blades = (x, y, fill) => `<path transform="translate(${x} ${y})" d="M0 0Q-2-10-9-14-4-6-3 0ZM1 0Q1-12 5-19 6-8 4 0ZM5 0Q9-8 15-10 10-4 8 0Z" fill="${fill}"/>`;

/** Grass, a tile that repeats, with nothing on it that words could be lost in. `flowers` puts daisies there, or fireflies by night. */
export function lawn(night, flowers) {
  const blade = night ? '#0b5230' : '#00a040';
  const spots = [
    [24, 40],
    [92, 22],
    [150, 66],
    [48, 118],
    [112, 104],
    [190, 128],
    [20, 188],
    [84, 176],
    [148, 196],
    [196, 26],
  ];
  const flower = night ? ([x, y, r]) => dot(x, y, r * 0.55, SUN, 'fill-opacity=".25"') + dot(x, y, 2.8, '#ffe98a') : ([x, y, r]) => daisy(x, y, r);
  const more = flowers
    ? [
        [62, 66, 15],
        [172, 98, 11],
        [122, 150, 14],
        [18, 148, 10],
        [186, 190, 13],
        [120, 24, 10],
      ].map(flower)
    : [];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 216 216">${spots.map(([x, y]) => blades(x, y, blade)).join('')}${more.join('')}</svg>`;
}

/** What hangs over the picnic, a strip that repeats: flags by day, lanterns by night. */
export function garland(night) {
  const string = `<path d="M0 6Q80 26 160 6" fill="none" stroke="${night ? WHITE : INK}" stroke-width="3"/>`;
  const hang = [
    [20, 11],
    [60, 16],
    [100, 16],
    [140, 11],
  ];
  const colours = [TOMATO, SUN, COBALT, PINK];
  const things = hang.map(([x, y], i) =>
    night
      ? `<g transform="translate(${x} ${y - 1})">${dot(0, 16, 17, colours[i], 'fill-opacity=".28"')}<path d="M-6 3H6V7H-6ZM-6 25H6V29H-6Z" fill="${INK}"/><ellipse cy="16" rx="12" ry="10.5" fill="${colours[i]}"/><path d="M-4 7Q-7 16-4 25M4 7Q7 16 4 25" fill="none" stroke="${WHITE}" stroke-opacity=".75" stroke-width="2"/></g>`
      : `<path transform="translate(${x} ${y})" d="M-15-1H15L0 27Z" fill="${colours[i]}"/>`,
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 48">${things.join('')}${string}</svg>`;
}
