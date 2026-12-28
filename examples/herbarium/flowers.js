// The flowers: each one's name, a true sentence about it, the ground it is mounted on and its drawing, as SVG text made
// from a few shapes. A drawing fills 100 by 120, a tile's face, and differs from every other in outline, not only colour.
const LEAF = '#1f9d4d';
const DEEP = '#0b5c33';

/** A petal from the origin upwards, `l` long and `w` to each side; `tip` 0 is round, 1 is pointed. */
const petal = (l, w, tip = 0) => {
  const n = (x) => Math.round(x * 10) / 10;
  return `M0 0C${n(-w * 1.1)} ${n(-l * 0.25)} ${n(-w * (1.35 - tip * 0.75))} ${n(-l * (1 - tip * 0.25))} 0 ${-l}C${n(w * (1.35 - tip * 0.75))} ${n(-l * (1 - tip * 0.25))} ${n(w * 1.1)} ${n(-l * 0.25)} 0 0Z`;
};
const shape = (d, fill, line = 'none', w = 2, more = '') => `<path d="${d}" fill="${fill}" stroke="${line}" stroke-width="${w}"${more}/>`;
const line = (d, colour, w = 2) => shape(d, 'none', colour, w);
const dot = (x, y, r, fill, edge = 'none', w = 2) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${edge}" stroke-width="${w}"/>`;
const oval = (x, y, rx, ry, fill, edge = 'none', w = 2) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}" stroke="${edge}" stroke-width="${w}"/>`;
const at = (x, y, turn, inside, size = 1) => `<g transform="translate(${x} ${y}) rotate(${Math.round(turn * 10) / 10})${size === 1 ? '' : ` scale(${size})`}">${inside}</g>`;
/** `n` copies of `inside` in a circle round (x, y), the first turned by `from`. */
const ring = (x, y, n, inside, from = 0, size = 1) => Array.from({ length: n }, (_, i) => at(x, y, from + (360 / n) * i, inside, size)).join('');
const stem = (d, w = 4.5) => line(d, DEEP, w);
const leaf = (x, y, turn, l, w, fill = LEAF) => at(x, y, turn, shape(petal(l, w, 1), fill, DEEP, 2) + line(`M0 0V${-l * 0.75}`, DEEP, 1.6));
/** Dots spread evenly over a disc, as seeds lie in a head. */
const seeds = (x, y, r, n, size, fill) => Array.from({ length: n }, (_, i) => dot(+(x + r * Math.sqrt((i + 0.5) / n) * Math.cos(i * 2.4)).toFixed(1), +(y + r * Math.sqrt((i + 0.5) / n) * Math.sin(i * 2.4)).toFixed(1), size, fill)).join('');

const SKY = '#8edcff';
const LEMON = '#ffe23d';
const PINK = '#ff9fd0';
const MINT = '#8df5c1';
const COBALT = '#2036d8';
const ORANGE = '#ffa02e';
const NIGHT = '#2a0f6b';
const FOREST = '#00573a';
const LIME = '#d3f53a';

const bell = (fill, edge) => shape('M-3 0C-11 3 -9 12 -13 21L-6 18 0 23 6 18 13 21C9 12 11 3 3 0Z', fill, edge);

export const FLOWERS = [
  {
    id: 'sunflower',
    name: 'Sunflower',
    says: 'What looks like one flower is hundreds of small ones in one head.',
    ground: COBALT,
    art: ring(50, 58, 15, shape(petal(48, 9.5, 1), '#ffb400', '#b85a00'), 12) + ring(50, 58, 15, shape(petal(44, 8.5, 1), '#ffd91a', '#b85a00')) + dot(50, 58, 22, '#5a2307', '#2d0f02', 3) + seeds(50, 58, 19, 34, 1.9, '#d98324'),
  },
  {
    id: 'daisy',
    name: 'Oxeye daisy',
    says: 'Each white petal and each yellow dot is a small flower of its own.',
    ground: '#00a36c',
    art: stem('M50 60C52 90 48 105 50 122', 5) + ring(50, 48, 12, shape('M0 0C-7 -14 -10 -34 -6 -41Q-3 -45 0 -42 3 -45 6 -41C10 -34 7 -14 0 0Z', '#fff', '#7ba6a0')) + dot(50, 48, 13, '#ffc400', '#b86e00', 2.5) + seeds(50, 48, 10, 14, 1.5, '#b86e00') + leaf(50, 112, 58, 34, 7, '#0a7a42') + leaf(50, 112, -58, 34, 7, '#0a7a42'),
  },
  {
    id: 'poppy',
    name: 'Common poppy',
    says: 'Its seeds can wait in the soil for decades until the ground is turned.',
    ground: MINT,
    art:
      stem('M50 60C46 88 56 100 50 122') +
      shape('M50 56C22 60 4 46 10 26 18 6 40 6 50 14 62 4 84 8 90 26 96 46 78 60 50 56Z', '#d40f1f', '#7c0010', 2.5) +
      shape('M50 50C26 34 2 52 8 72 16 92 42 88 50 74 58 90 86 92 92 72 98 50 74 36 50 50Z', '#ff2e2e', '#7c0010', 2.5) +
      line('M22 74C30 72 36 68 42 60M78 74C70 72 64 68 58 60M20 28C28 32 34 38 40 44M80 28C72 32 66 38 60 44', '#a80516', 2) +
      ring(50, 53, 4, shape(petal(17, 8), '#1c0a18'), 45) +
      dot(50, 53, 7.5, '#a8d44c', '#1c0a18', 2.5) +
      ring(50, 53, 6, line('M0 0V-6', '#1c0a18', 1.6)),
  },
  {
    id: 'tulip',
    name: 'Tulip',
    says: 'A tulip goes on growing after it is cut, even in the vase.',
    ground: LEMON,
    art:
      stem('M50 60V122', 6) +
      shape('M48 120C20 112 12 88 14 60 30 74 46 92 48 120Z', LEAF, DEEP) +
      shape('M52 120C80 112 88 90 88 68 72 78 56 94 52 120Z', '#28b45c', DEEP) +
      shape('M50 74C22 74 18 44 24 12 36 18 42 26 50 34 58 26 64 18 76 12 82 44 78 74 50 74Z', '#d3005f', '#7a0038', 2.5) +
      shape('M50 74C30 66 30 30 50 6 70 30 70 66 50 74Z', '#ff3d8f', '#7a0038', 2.5) +
      line('M50 66V24', '#c2005a', 2),
  },
  {
    id: 'daffodil',
    name: 'Daffodil',
    says: 'Its bulbs hold galantamine, used to treat Alzheimer’s disease.',
    ground: '#3b6cff',
    art:
      stem('M50 60C50 90 52 104 50 122', 5) +
      ring(50, 54, 3, shape(petal(52, 20, 0.8), '#ffe75e', '#a87700')) +
      ring(50, 54, 3, shape(petal(51, 20, 0.8), '#fff08a', '#a87700') + line('M0 -22V-38', '#d9a900', 1.6), 60) +
      ring(50, 54, 10, dot(0, -19, 6.5, '#ff8a00', '#a34700', 2)) +
      dot(50, 54, 19, '#ff8a00') +
      dot(50, 54, 12, '#c74f00', '#8a3300') +
      ring(50, 54, 5, dot(0, -5.5, 2.5, '#ffe23d')),
  },
  {
    id: 'rose',
    name: 'Rose',
    says: 'Weight for weight, rose hips hold far more vitamin C than oranges.',
    ground: PINK,
    art:
      leaf(28, 92, -120, 34, 13) +
      leaf(72, 92, 120, 34, 13) +
      leaf(50, 88, 180, 32, 13) +
      ring(50, 52, 5, shape('M0 -6C-30 -8 -34 -44 -12 -46 -5 -47 -2 -44 0 -41 2 -44 5 -47 12 -46 34 -44 30 -8 0 -6Z', '#e3002b', '#73001a', 2.5), 36) +
      ring(50, 52, 5, shape('M0 0C-22 -4 -22 -30 0 -31 22 -30 22 -4 0 0Z', '#ff2f4f', '#73001a', 2.2)) +
      dot(50, 52, 15, '#e3002b', '#73001a', 2.2) +
      line('M50 52C46 48 53 44 56 49 60 57 48 62 43 56 37 46 48 38 57 41', '#73001a', 2.6),
  },
  {
    id: 'bluebell',
    name: 'Bluebell',
    says: 'About half of the world’s bluebells grow in the United Kingdom.',
    ground: LEMON,
    art:
      stem('M34 122C28 70 28 20 56 11 72 6 80 14 81 26', 5) +
      shape('M30 122C10 100 6 70 10 44 22 66 34 90 34 122Z', LEAF, DEEP) +
      [
        [81, 24, -4],
        [59, 14, 4],
        [40, 27, 14],
        [76, 62, -6],
        [48, 62, 4],
      ]
        .map(([x, y, turn], i) => (i > 2 ? stem(i === 3 ? 'M31 64C44 46 72 48 76 64' : 'M31 80C34 60 42 54 48 64', 3) : '') + at(x, y, turn, bell('#4a45ff', '#17118a'), 1.3))
        .join(''),
  },
  {
    id: 'foxglove',
    name: 'Foxglove',
    says: 'The heart medicine digitalis was first made from its leaves.',
    ground: MINT,
    art:
      stem('M50 4V122', 5) +
      leaf(50, 118, -72, 40, 12) +
      leaf(50, 118, 72, 40, 12) +
      dot(50, 7, 4.5, '#b8e05a', DEEP) +
      dot(43, 14, 4.5, '#ef8fe0', '#7a0f78') +
      dot(57, 14, 4.5, '#ef8fe0', '#7a0f78') +
      [
        [20, 0.85],
        [42, 1.1],
        [66, 1.3],
      ]
        .map(([y, size]) =>
          [-1, 1]
            .map((side) => at(50, y, side * -44, shape('M-4 0C-11 6 -10 18 -13 26Q-13 33 0 34 13 33 13 26C10 18 11 6 4 0Z', '#d93ad0', '#6d0a6b', 2.2) + oval(0, 27, 9, 4.6, '#ffd6fa', '#6d0a6b', 1.6) + dot(-3, 27, 1.7, '#6d0a6b') + dot(3, 27, 1.7, '#6d0a6b'), size))
            .join(''),
        )
        .join('') +
      at(50, 54, 0, shape('M-4 0C-11 6 -10 18 -13 26Q-13 33 0 34 13 33 13 26C10 18 11 6 4 0Z', '#f05ae6', '#6d0a6b', 2.2) + oval(0, 27, 9, 4.6, '#ffd6fa', '#6d0a6b', 1.6) + dot(-3, 27, 1.7, '#6d0a6b') + dot(3, 27, 1.7, '#6d0a6b'), 1.05),
  },
  {
    id: 'lavender',
    name: 'Lavender',
    says: 'Its name probably comes from the Latin for washing.',
    ground: LIME,
    art: [
      [50, 6, 0, 1.05],
      [22, 22, -13, 0.85],
      [78, 22, 13, 0.85],
    ]
      .map(
        ([x, y, turn, size]) =>
          stem(`M${x} ${y + 40}Q${x} 100 50 122`, 3.6) +
          at(
            x,
            y,
            turn,
            [0, 13, 26, 39, 56]
              .map((down, i) => [-1, 1].map((s) => at(s * 2, down + 12, s * 48, shape(petal(15 + (i % 3) * 1.5, 6.5), '#8a3ffc', '#3a0a8c', 2))).join('') + at(0, down + 12, 0, shape(petal(14, 6), '#b57bff', '#3a0a8c', 2)))
              .join(''),
            size,
          ),
      )
      .join(''),
  },
  {
    id: 'lilyofthevalley',
    name: 'Lily of the valley',
    says: 'In France people give each other a sprig on the first of May, for luck.',
    ground: '#e0208a',
    art:
      shape('M46 122C4 108 0 56 22 10 50 40 60 84 46 122Z', '#17a34a', '#043d20', 2.5) +
      line('M42 114C24 88 20 56 23 26M46 110C40 84 34 62 28 40', '#043d20', 1.6) +
      line('M46 122C46 80 34 26 58 13 72 5 82 12 83 24', '#043d20', 3.6) +
      [
        [83, 22],
        [62, 13],
        [47, 34],
        [80, 58],
        [58, 74],
      ]
        .map(([x, y], i) => (i > 2 ? line(i === 3 ? 'M43 62C54 44 76 44 80 60' : 'M45 86C46 68 54 64 58 76', '#043d20', 2.6) : '') + at(x, y, 0, shape('M0 0C-14 0 -13 14 -14 20Q-10 17 -7 21 -3 17 0 21 3 17 7 21 10 17 14 20C13 14 14 0 0 0Z', '#fff', '#5b0b39', 2)))
        .join(''),
  },
  {
    id: 'iris',
    name: 'Iris',
    says: 'The fleur-de-lis on old coats of arms is often thought to be an iris.',
    ground: ORANGE,
    art:
      stem('M50 70V122', 6) +
      leaf(48, 122, -20, 60, 7) +
      shape('M50 52C28 46 8 54 6 76 6 92 22 94 28 82 32 70 42 62 50 60Z', '#5a1fd1', '#25066b', 2.5) +
      shape('M50 52C72 46 92 54 94 76 94 92 78 94 72 82 68 70 58 62 50 60Z', '#5a1fd1', '#25066b', 2.5) +
      shape('M46 54C24 48 16 24 30 8 42 14 50 30 50 54Z', '#9b6bff', '#25066b', 2.5) +
      shape('M54 54C76 48 84 24 70 8 58 14 50 30 50 54Z', '#9b6bff', '#25066b', 2.5) +
      shape('M50 56C36 28 42 12 50 4 58 12 64 28 50 56Z', '#c3a3ff', '#25066b', 2.5) +
      shape('M50 50C34 62 34 88 50 102 66 88 66 62 50 50Z', '#6d2cf0', '#25066b', 2.5) +
      shape('M50 56C45 66 46 74 50 80 54 74 55 66 50 56Z', '#ffe23d', '#b86e00', 1.6) +
      line('M36 60C26 62 18 68 16 76M64 60C74 62 82 68 84 76', '#ffe23d', 3),
  },
  {
    id: 'snowdrop',
    name: 'Snowdrop',
    says: 'Its Latin name, Galanthus, means milk flower.',
    ground: NIGHT,
    art:
      line('M30 122C28 70 26 24 46 12 56 7 62 14 62 24', '#35c46a', 5) +
      shape('M34 122C44 90 46 80 60 66 58 90 48 108 42 122Z', '#35c46a', '#0a4a28') +
      shape('M24 122C10 96 8 70 12 48 24 74 32 96 32 122Z', '#23a657', '#0a4a28') +
      dot(62, 28, 7, '#8be04e', '#0a4a28') +
      at(62, 32, 28, shape('M0 0C-14 18 -13 42 0 54 13 42 14 18 0 0Z', '#dfe8ff', '#5a55b5', 2.2)) +
      at(62, 32, -28, shape('M0 0C-14 18 -13 42 0 54 13 42 14 18 0 0Z', '#dfe8ff', '#5a55b5', 2.2)) +
      shape('M50 50H74V70Q68 76 62 70 56 76 50 70Z', '#fff', '#5a55b5') +
      line('M55 68Q62 58 69 68', '#23a657', 3.5) +
      at(62, 32, 0, shape('M0 0C-13 16 -10 24 -9 30Q0 36 9 30C10 24 13 16 0 0Z', '#fff', '#5a55b5', 2.2)),
  },
  {
    id: 'pansy',
    name: 'Pansy',
    says: 'The name is French: “pensée”, a thought.',
    ground: SKY,
    art:
      shape('M46 50C20 52 6 34 16 16 30 0 52 12 54 34Z', '#6b1fb8', '#30065c', 2.5) +
      shape('M54 50C80 52 94 34 84 16 70 0 48 12 46 34Z', '#6b1fb8', '#30065c', 2.5) +
      shape('M50 60C26 82 2 72 4 52 8 32 38 38 50 54Z', '#ffd21a', '#9c5a00', 2.5) +
      shape('M50 60C74 82 98 72 96 52 92 32 62 38 50 54Z', '#ffd21a', '#9c5a00', 2.5) +
      shape('M50 56C70 58 88 78 80 98 72 112 58 110 50 104 42 110 28 112 20 98 12 78 30 58 50 56Z', '#ffe75e', '#9c5a00', 2.5) +
      shape('M50 58C38 50 26 52 18 58 30 62 40 64 50 62 60 64 70 62 82 58 74 52 62 50 50 58Z', '#30065c') +
      shape('M50 60C38 68 34 80 38 92 44 84 46 86 50 96 54 86 56 84 62 92 66 80 62 68 50 60Z', '#30065c') +
      dot(50, 60, 5, '#ff8a00', '#30065c'),
  },
  {
    id: 'fuchsia',
    name: 'Fuchsia',
    says: 'It is named after Leonhart Fuchs, a German plant scholar of the 1500s.',
    ground: LIME,
    art:
      stem('M50 0V18', 4) +
      shape('M44 16H56L58 34H42Z', '#ff1f6b', '#7a002e', 2.4) +
      line('M42 72L36 108M50 74V118M58 72L64 108', '#c2004f', 2.6) +
      dot(36, 109, 3.4, '#ff1f6b', '#7a002e', 1.6) +
      dot(50, 116, 3.4, '#ff1f6b', '#7a002e', 1.6) +
      dot(64, 109, 3.4, '#ff1f6b', '#7a002e', 1.6) +
      shape('M34 42C26 58 28 72 32 82Q41 76 50 84 59 76 68 82C72 72 74 58 66 42Z', '#6a1fd6', '#2c0670', 2.5) +
      line('M42 48C38 60 40 70 41 77M58 48C62 60 60 70 59 77', '#2c0670', 2) +
      shape('M42 32C28 34 14 30 4 14 4 40 20 54 44 48Z', '#ff3d84', '#7a002e', 2.5) +
      shape('M58 32C72 34 86 30 96 14 96 40 80 54 56 48Z', '#ff3d84', '#7a002e', 2.5) +
      shape('M42 32C40 46 44 56 50 64 56 56 60 46 58 32Z', '#ff6ba3', '#7a002e', 2.5),
  },
  {
    id: 'dandelion',
    name: 'Dandelion clock',
    says: 'Its name is French for lion’s tooth, after its jagged leaves.',
    ground: '#0068d6',
    art:
      line('M46 54C50 84 46 100 50 122', '#8be04e', 5) +
      shape('M50 120L36 112 38 106 22 106 26 98 6 100C18 112 34 122 50 120Z', '#35c46a', '#04341c', 2) +
      shape('M50 120L64 112 62 106 78 106 74 98 94 100C82 112 66 122 50 120Z', '#35c46a', '#04341c', 2) +
      ring(42, 50, 13, line('M0 -6V-29M0 -29L-8 -38M0 -29L-3 -41M0 -29L3 -41M0 -29L8 -38', '#fff', 2.8), 62, 0.98).replace(/(<g[^>]*>.*?<\/g>){3}/, '') +
      dot(42, 50, 8, '#ffe9c2', '#7c5a2a', 2.4) +
      at(80, 24, 38, line('M0 14V0M0 0L-9 -8M0 0L-3 -11M0 0L3 -11M0 0L9 -8', '#fff', 3) + dot(0, 15, 2.4, '#ffe23d')) +
      at(88, 58, 62, line('M0 14V0M0 0L-9 -8M0 0L-3 -11M0 0L3 -11M0 0L9 -8', '#fff', 3) + dot(0, 15, 2.4, '#ffe23d')),
  },
  {
    id: 'thistle',
    name: 'Thistle',
    says: 'It has been a badge of Scotland since the 1400s.',
    ground: LEMON,
    art:
      stem('M50 80V122', 6) +
      shape('M50 122C36 116 34 112 24 114L26 106 10 106 16 98 4 90C24 88 44 98 50 122Z', LEAF, DEEP) +
      shape('M50 122C64 116 66 112 76 114L74 106 90 106 84 98 96 90C76 88 56 98 50 122Z', LEAF, DEEP) +
      shape('M30 50L12 18 26 28 24 6 38 24 42 2 50 22 58 2 62 24 76 6 74 28 88 18 70 50Z', '#c21fe0', '#5c0a70', 2.5) +
      line('M36 46L28 24M44 46L41 18M56 46L59 18M64 46L72 24', '#f3a3ff', 2.4) +
      shape('M26 48C18 72 32 90 50 90 68 90 82 72 74 48Q50 42 26 48Z', '#2fae58', DEEP, 2.5) +
      line('M30 56L40 62 50 54 60 62 70 56M27 68L38 74 50 66 62 74 73 68M34 80L42 84 50 77 58 84 66 80', DEEP, 2.4) +
      line('M25 58L16 54M24 70L14 72M75 58L84 54M76 70L86 72M32 82L24 90M68 82L76 90', DEEP, 2.4),
  },
  {
    id: 'hibiscus',
    name: 'Hibiscus',
    says: 'Most hibiscus flowers open for a single day.',
    ground: '#00a7a0',
    art:
      ring(48, 64, 5, shape('M0 0C-16 -8 -32 -34 -20 -48 -12 -54 -6 -48 0 -51 6 -48 12 -54 20 -48 32 -34 16 -8 0 0Z', '#ff4f38', '#8a1206', 2.5) + line('M0 -14V-40M-4 -14L-13 -36M4 -14L13 -36', '#c42312', 1.8), 20, 0.96) +
      ring(48, 64, 5, shape(petal(18, 8, 1), '#7d0022'), 20) +
      line('M48 64C56 50 66 36 84 22', '#ffe75e', 6) +
      [
        [84, 20],
        [77, 20],
        [86, 28],
        [70, 27],
        [78, 34],
        [64, 34],
        [70, 41],
      ]
        .map(([x, y], i) => dot(x, y, i ? 3.6 : 4.4, i ? '#ffc400' : '#ff2468', '#8a4b00', 1.5))
        .join(''),
  },
  {
    id: 'orchid',
    name: 'Moth orchid',
    says: 'Orchid seeds are as fine as dust, and need a fungus to sprout.',
    ground: FOREST,
    art:
      at(50, 54, 0, shape(petal(50, 15, 0.4), '#f6b5ff', '#7d1290', 2.4)) +
      at(50, 54, 128, shape(petal(52, 15, 0.4), '#f6b5ff', '#7d1290', 2.4)) +
      at(50, 54, -128, shape(petal(52, 15, 0.4), '#f6b5ff', '#7d1290', 2.4)) +
      shape('M50 56C36 74 4 72 3 46 4 18 36 26 50 50Z', '#ffd9ff', '#7d1290', 2.5) +
      shape('M50 56C64 74 96 72 97 46 96 18 64 26 50 50Z', '#ffd9ff', '#7d1290', 2.5) +
      line('M42 50C32 42 22 38 12 42M42 55C30 54 20 54 12 54M58 50C68 42 78 38 88 42M58 55C70 54 80 54 88 54', '#e05cf0', 2) +
      shape('M50 52C38 54 34 64 40 72 36 80 42 90 50 98 58 90 64 80 60 72 66 64 62 54 50 52Z', '#d4007a', '#5a0035', 2.4) +
      dot(50, 62, 6, '#ffe23d', '#5a0035') +
      dot(50, 48, 5, '#fff', '#7d1290', 1.8),
  },
  {
    id: 'strelitzia',
    name: 'Bird of paradise',
    says: 'In South Africa birds perch on it and carry its pollen on their feet.',
    ground: '#ff5fa8',
    art:
      stem('M22 122C26 100 28 88 34 78', 7) +
      shape('M34 66C28 40 22 22 18 6 38 18 50 40 50 66Z', '#ff8a00', '#8a3300', 2.5) +
      shape('M40 66C42 36 44 18 50 2 64 22 62 48 54 68Z', '#ffa91f', '#8a3300', 2.5) +
      shape('M48 68C58 40 68 26 84 14 88 38 76 58 58 70Z', '#ff8a00', '#8a3300', 2.5) +
      shape('M44 68C58 52 74 44 97 42 88 56 70 68 50 74Z', '#2536e0', '#0a1170', 2.5) +
      shape('M22 86C24 70 40 64 60 68L98 78C72 88 44 94 22 86Z', '#1fae63', '#033d22', 2.5) +
      line('M34 76C54 72 74 76 90 78', '#ff2468', 3),
  },
  {
    id: 'lotus',
    name: 'Lotus',
    says: 'Lotus seeds more than a thousand years old have been made to sprout.',
    ground: '#0b7d8f',
    art:
      oval(50, 100, 46, 13, '#2fc46b', '#04422a', 2.5) +
      line('M50 100L14 96M50 100L86 96M50 100L30 111M50 100L70 111', '#04422a', 1.8) +
      [-78, 78, -52, 52].map((turn, i) => at(50, 92, turn, shape(petal(i < 2 ? 46 : 56, 13, 0.9), i < 2 ? '#ff5fa8' : '#ff86c0', '#8a0a4e', 2.4))).join('') +
      [-26, 26].map((turn) => at(50, 94, turn, shape(petal(68, 15, 0.9), '#ffb0d8', '#8a0a4e', 2.4))).join('') +
      at(50, 96, 0, shape(petal(80, 17, 0.9), '#ffd9ec', '#8a0a4e', 2.4) + line('M0 -14V-58M-6 -14C-9 -28 -8 -40 -5 -50M6 -14C9 -28 8 -40 5 -50', '#ff86c0', 1.8)),
  },
  {
    id: 'calla',
    name: 'Calla lily',
    says: 'Its white “petal” is a leaf wrapped round a column of tiny flowers.',
    ground: '#ff5a36',
    art:
      line('M50 78C52 98 48 110 50 122', '#06592f', 8) +
      shape('M50 92C28 80 14 52 20 32 28 12 54 10 78 2 92 24 86 70 50 92Z', '#fff', '#8a2410', 2.5) +
      shape('M50 88C40 66 30 48 38 34 50 24 66 22 80 6 88 32 74 68 50 88Z', '#ffe4d6', '#8a2410', 2) +
      shape('M48 78C42 60 48 38 56 24 64 22 66 30 62 42 58 58 54 70 48 78Z', '#ffc400', '#8a4b00', 2.4) +
      seeds(56, 42, 7, 8, 1.5, '#b86e00'),
  },
  {
    id: 'passionflower',
    name: 'Passion flower',
    says: 'Spanish missionaries saw the whole Easter story in its odd parts.',
    ground: LEMON,
    art:
      ring(50, 60, 10, shape(petal(49, 9.5, 0.6), '#eaf5d8', '#4a7a2a', 2.2)) +
      ring(50, 60, 36, line('M0 -14V-36', '#5a1fd1', 2.4)) +
      ring(50, 60, 36, line('M0 -13V-20', '#2a0550', 3)) +
      dot(50, 60, 14, '#d3f53a', '#4a7a2a', 2) +
      ring(50, 60, 5, line('M0 0V-15', '#4a7a2a', 3) + oval(0, -17, 7, 3.4, '#ffb400', '#7a4a00', 1.8), 36) +
      ring(50, 60, 3, line('M0 0C-1 -6 2 -10 1 -14', '#8a0a4e', 3) + dot(1, -15, 3.6, '#c4107f', '#4a0530', 1.5)),
  },
  {
    id: 'cornflower',
    name: 'Cornflower',
    says: 'The pigment in its blue is the very one that makes a rose red.',
    ground: ORANGE,
    art:
      stem('M50 60C48 90 52 104 50 122', 4.5) +
      leaf(50, 116, -40, 40, 4.5) +
      ring(50, 50, 8, shape('M-3 0L-13 -34 -15 -45 -8 -40 -4 -49 0 -41 4 -49 8 -40 15 -45 13 -34 3 0Z', '#2456ff', '#071a80', 2.2)) +
      dot(50, 50, 15, '#5a0fae', '#1f0350', 2.4) +
      ring(50, 50, 9, line('M0 -4V-17', '#ff8ae8', 2.6)),
  },
  {
    id: 'hydrangea',
    name: 'Hydrangea',
    says: 'Many turn blue in acid soil and pink where there is lime.',
    ground: '#ffd000',
    art:
      stem('M50 84V122', 6) +
      leaf(52, 106, -70, 50, 17) +
      leaf(48, 106, 70, 50, 17) +
      dot(50, 48, 40, '#3c6cf0', '#12286e', 2.5) +
      [
        [50, 17],
        [27, 27],
        [73, 27],
        [50, 41],
        [16, 48],
        [84, 48],
        [32, 54],
        [68, 54],
        [27, 74],
        [73, 74],
        [50, 68],
      ]
        .map(([x, y], i) => ring(x, y, 4, shape(petal(13.5, 8.5), ['#7db4ff', '#b0a0ff', '#5a90ff'][i % 3], '#12286e', 1.8), i * 25) + dot(x, y, 2.6, '#fff'))
        .join(''),
  },
  {
    id: 'cherry',
    name: 'Cherry blossom',
    says: 'Each petal has a small notch at its tip, which tells it from plum.',
    ground: '#7a1fd6',
    art:
      ring(50, 60, 5, shape('M0 0C-22 -10 -26 -40 -9 -49L0 -40 9 -49C26 -40 22 -10 0 0Z', '#ffc7e2', '#a3185f', 2.5)) +
      ring(50, 60, 10, line('M0 -4V-20', '#d11a6b', 2) + dot(0, -22, 2.8, '#ffc400', '#a3185f', 1.2), 18) +
      dot(50, 60, 7, '#e0207a', '#7a0a44', 2),
  },
  {
    id: 'forgetmenot',
    name: 'Forget-me-not',
    says: 'Its buds are often pink, and turn blue as they open.',
    ground: PINK,
    art:
      stem('M50 122C48 100 36 90 30 78M50 122C52 90 66 74 70 60M50 110C46 80 44 50 42 34', 3.6) +
      leaf(50, 118, 62, 40, 9) +
      leaf(50, 118, -66, 36, 9) +
      [
        [40, 28, 1.12],
        [73, 50, 1.12],
        [27, 72, 1.12],
      ]
        .map(([x, y, size]) => ring(x, y, 5, dot(0, -12, 9.2, '#2f9bff', '#073a85', 2), 0, size) + dot(x, y, 7, '#ffe23d', '#073a85', 2) + dot(x, y, 2.4, '#b84d00'))
        .join('') +
      dot(68, 14, 6, '#ff4f9e', '#8a0a4e') +
      dot(80, 20, 4.6, '#ff4f9e', '#8a0a4e'),
  },
  {
    id: 'columbine',
    name: 'Columbine',
    says: 'Its nectar lies at the very tips of its five long spurs.',
    ground: '#ffcf1a',
    art:
      stem('M50 0V30', 4) +
      line('M50 100V114M44 98L40 112M56 98L60 112', '#a86a00', 2.4) +
      dot(50, 114, 3, '#fff', '#a86a00', 1.5) +
      dot(40, 112, 3, '#fff', '#a86a00', 1.5) +
      dot(60, 112, 3, '#fff', '#a86a00', 1.5) +
      [
        [24, 'M28 64C24 44 32 28 22 14 16 8 10 12 13 18'],
        [76, 'M72 64C76 44 68 28 78 14 84 8 90 12 87 18'],
        [50, 'M50 64C46 44 40 30 40 18 38 10 31 11 31 17'],
        [51, 'M50 64C54 44 60 30 60 18 62 10 69 11 69 17'],
      ]
        .map(([, d]) => line(d, '#7a0a1c', 8.5) + line(d, '#f0304a', 4.5))
        .join('') +
      at(50, 58, 112, shape(petal(47, 13, 1), '#ff4d5e', '#7a0a1c', 2.4)) +
      at(50, 58, -112, shape(petal(47, 13, 1), '#ff4d5e', '#7a0a1c', 2.4)) +
      shape('M26 58C24 78 28 92 34 100Q42 94 50 102 58 94 66 100C72 92 76 78 74 58Q50 48 26 58Z', '#fff', '#7a0a1c', 2.4) +
      line('M42 60C40 76 41 86 42 95M58 60C60 76 59 86 58 95', '#f0304a', 2) +
      at(50, 56, 180, shape(petal(34, 11, 1), '#ff4d5e', '#7a0a1c', 2.4)),
  },
  {
    id: 'bleedingheart',
    name: 'Bleeding heart',
    says: 'Turned over and pulled apart, it is a lady in a bath, its other name.',
    ground: MINT,
    art:
      stem('M4 60C6 12 66 2 97 26', 4.5) +
      leaf(5, 56, 168, 58, 10) +
      [
        [77, 17, 0.88],
        [35, 20, 1.15],
      ]
        .map(([x, y, size]) =>
          at(x, y, 0, line('M0 -4V8', DEEP, 3) + shape('M0 12C-6 2 -22 6 -21 22 -20 34 -8 40 -5 47Q0 52 5 47C8 40 20 34 21 22 22 6 6 2 0 12Z', '#ff2e7e', '#7d0038', 2.4) + shape('M-5 46C-9 54 -5 58 0 64 5 58 9 54 5 46Q0 42 -5 46Z', '#fff', '#7d0038', 2) + line('M0 16V40', '#ffa6cb', 2.4), size),
        )
        .join(''),
  },
  {
    id: 'allium',
    name: 'Allium',
    says: 'It is an onion that is grown for its looks.',
    ground: MINT,
    art:
      stem('M50 60V122', 6) +
      dot(50, 46, 42, '#7a1fb8', '#3a0a5c', 2.5) +
      [
        [50, 46],
        [50, 20],
        [26, 32],
        [74, 32],
        [26, 60],
        [74, 60],
        [50, 72],
      ]
        .map(([x, y], i) => ring(x, y, 6, shape(petal(15, 4.2, 1), i % 2 ? '#f0a6ff' : '#fff', '#3a0a5c', 1.3), i * 17) + dot(x, y, 2.6, '#3a0a5c'))
        .join(''),
  },
  {
    id: 'poker',
    name: 'Red-hot poker',
    says: 'Its flowers open from the bottom up, and turn from red to yellow.',
    ground: '#1f8bff',
    art:
      stem('M50 90V122', 7) +
      leaf(46, 122, -32, 62, 5.5) +
      leaf(54, 122, 32, 62, 5.5) +
      [92, 82, 72, 62, 52, 42, 32, 22]
        .map((y, i) => {
          const fill = ['#ffe23d', '#ffc91a', '#ffa91f', '#ff7a1a', '#ff5418', '#f52f1a', '#e01818', '#c40a1c'][i];
          const wide = [25, 26, 25, 23, 21, 18, 15, 11][i];
          return [-0.95, -0.32, 0.32, 0.95].map((s) => at(50 + s * wide * 0.45, y - 12, s * -40, shape('M-4 0L-5 20Q0 25 5 20L4 0Z', fill, '#7a1500', 1.8))).join('');
        })
        .join('') +
      at(50, 14, 0, shape(petal(12, 9), '#a80018', '#7a1500', 1.8)),
  },
  {
    id: 'protea',
    name: 'King protea',
    says: 'It is the national flower of South Africa.',
    ground: '#ff8f1f',
    art:
      stem('M50 90V122', 9) +
      leaf(50, 114, -74, 48, 12) +
      leaf(50, 114, 74, 48, 12) +
      [-64, 64, -44, 44, -24, 24].map((turn, i) => at(50, 84, turn, shape(petal(i < 2 ? 50 : i < 4 ? 62 : 72, 11, 0.8), i % 4 < 2 ? '#e0145c' : '#ff4f8f', '#6d0028', 2.4))).join('') +
      shape('M16 62C16 26 36 14 50 14 64 14 84 26 84 62 80 92 20 92 16 62Z', '#fff0f5', '#6d0028', 2.6) +
      line('M50 18V86M37 22C31 42 30 66 34 86M63 22C69 42 70 66 66 86M26 34C22 48 21 64 24 78M74 34C78 48 79 64 76 78', '#ff86b0', 3) +
      dot(50, 24, 9, '#ff4f8f', '#6d0028', 2.2) +
      [-66, 66, -40, 40, -14, 14].map((turn, i) => at(50, 98, turn, shape(petal(i < 2 ? 40 : 36, 9, 0.8), i < 2 ? '#e0145c' : '#ff4f8f', '#6d0028', 2.2))).join(''),
  },
  {
    id: 'anthurium',
    name: 'Anthurium',
    says: 'Its name is Greek for tail flower, after the yellow tail on each.',
    ground: '#ffd8ee',
    art:
      stem('M50 52C46 84 54 100 50 122', 5) +
      shape('M50 38C38 6 2 10 6 44 10 76 38 90 50 110 62 90 90 76 94 44 98 10 62 6 50 38Z', '#e8001f', '#6d000f', 3) +
      line('M50 40V96M50 48C36 38 24 38 16 46M50 48C64 38 76 38 84 46M50 62C40 58 30 60 24 68M50 62C60 58 70 60 76 68', '#a30014', 2) +
      shape('M30 26C26 18 34 12 40 18L56 50C58 58 48 62 44 54Z', '#ffd91a', '#8a5200', 2.4) +
      line('M22 24C26 20 32 20 34 24', '#ff9aa6', 3),
  },
  {
    id: 'morningglory',
    name: 'Morning glory',
    says: 'It opens at dawn and is mostly over by the afternoon.',
    ground: '#ffb3d9',
    art:
      line('M4 120C14 96 4 84 14 72M96 120C84 104 98 96 88 82', DEEP, 3) +
      shape('M22 118C4 112 2 96 8 90 16 92 20 92 24 98 30 92 38 94 40 100 38 112 30 118 22 118Z', LEAF, DEEP) +
      dot(52, 52, 45, '#1f4fff', '#06177a', 2.6) +
      ring(52, 52, 5, shape('M-7 -8L0 -44 7 -8Z', '#a8d8ff', 'none')) +
      dot(52, 52, 17, '#fff') +
      dot(52, 52, 8, '#ffe23d', '#b88600', 2) +
      ring(52, 52, 5, line('M0 -44V-30', '#06177a', 1.6), 36),
  },
  {
    id: 'crocus',
    name: 'Saffron crocus',
    says: 'Saffron is its dried red threads: about 150 flowers make one gram.',
    ground: '#ffe98a',
    art:
      [-34, -20, 20, 34].map((turn) => leaf(50, 122, turn, 78, 3.6)).join('') +
      shape('M46 84H54L56 122H44Z', '#e5ccff', '#4d0f91', 2.2) +
      shape('M50 92C22 86 12 52 18 22 36 32 48 58 50 92Z', '#8a3ffc', '#3a0a7a', 2.5) +
      shape('M50 92C78 86 88 52 82 22 64 32 52 58 50 92Z', '#8a3ffc', '#3a0a7a', 2.5) +
      line('M50 60C46 34 38 22 34 10M50 60V6M50 60C54 34 62 22 66 10', '#ff2a00', 4.6) +
      shape('M50 92C24 78 26 46 38 30 50 42 50 66 50 92Z', '#b585ff', '#3a0a7a', 2.5) +
      shape('M50 92C76 78 74 46 62 30 50 42 50 66 50 92Z', '#b585ff', '#3a0a7a', 2.5) +
      line('M38 44C38 58 42 72 46 82M62 44C62 58 58 72 54 82', '#5a14b8', 1.8),
  },
  {
    id: 'chrysanthemum',
    name: 'Chrysanthemum',
    says: 'The seal of Japan’s emperor is a chrysanthemum with sixteen petals.',
    ground: '#e0145c',
    art:
      ring(50, 60, 16, shape(petal(48, 7.4), '#ffc400', '#8a4b00', 2.2)) +
      ring(50, 60, 16, shape(petal(37, 6), '#ffdc2e', '#8a4b00', 2), 11.25) +
      ring(50, 60, 12, shape(petal(26, 5.6), '#ffec70', '#8a4b00', 1.8)) +
      ring(50, 60, 7, shape(petal(15, 5.4), '#fff6b0', '#8a4b00', 1.6), 20),
  },
  {
    id: 'edelweiss',
    name: 'Edelweiss',
    says: 'Its white wool keeps off the cold, the drying wind and the fierce sun.',
    ground: '#b3123f',
    art:
      ring(50, 60, 6, shape(petal(49, 9, 1), '#dfeaf0', '#33566e', 2.4), 30) +
      ring(50, 60, 5, shape(petal(40, 9.5, 1), '#fff', '#33566e', 2.4) + line('M0 -14V-30', '#a9c1ce', 2)) +
      ring(50, 60, 6, dot(0, -12.5, 6, '#ffd21a', '#7a5a00', 2) + dot(0, -12.5, 2, '#7a5a00')) +
      dot(50, 60, 7, '#ffd21a', '#7a5a00', 2) +
      dot(50, 60, 2.4, '#7a5a00'),
  },
  {
    id: 'clover',
    name: 'Red clover',
    says: 'Bacteria on its roots take nitrogen from the air and feed the soil.',
    ground: SKY,
    art:
      stem('M50 60V122', 5) +
      at(50, 98, 0, [-82, 82, 180].map((turn) => at(0, 0, turn, shape(turn === 180 ? petal(23, 13) : petal(43, 18), LEAF, DEEP, 2.4) + (turn === 180 ? '' : line('M-9 -22L0 -30 9 -22', '#c9ffd9', 3)))).join('')) +
      dot(50, 40, 30, '#c4107f', '#6b0544', 2.4) +
      [
        [64, 7, 19],
        [54, 7, 19],
        [43, 6, 18],
        [32, 4, 17],
        [24, 2, 16],
      ]
        .map(([y, n, l], i) => Array.from({ length: n }, (_, k) => at(50 + (k - (n - 1) / 2) * 9, y, (k - (n - 1) / 2) * 11, shape(petal(l, 5.4, 0.5), ['#d1188a', '#e93a9f', '#f55fb4', '#ff8fcf', '#ffc0e4'][i], '#6b0544', 1.8))).join(''))
        .join(''),
  },
  {
    id: 'magnolia',
    name: 'Magnolia',
    says: 'Magnolias are older than bees: beetles carried their pollen first.',
    ground: '#43c7f4',
    art:
      line('M4 118C30 116 44 104 50 84M34 112C50 114 70 108 88 112', '#4a1f3d', 7) +
      dot(90, 111, 5, '#4a1f3d') +
      [
        [-52, 60, 14],
        [52, 60, 14],
      ]
        .map(([turn, l, w]) => at(50, 88, turn, shape(petal(l, w), '#ffc2e4', '#8a1f63', 2.5)))
        .join('') +
      at(46, 86, -22, shape(petal(76, 17), '#ffe3f3', '#8a1f63', 2.5)) +
      at(54, 86, 22, shape(petal(76, 17), '#ffe3f3', '#8a1f63', 2.5)) +
      shape('M50 90C30 78 28 44 50 18 72 44 70 78 50 90Z', '#fff', '#8a1f63', 2.5) +
      shape('M50 90C38 82 38 66 46 52 49 64 51 64 54 52 62 66 62 82 50 90Z', '#e0208a'),
  },
  {
    id: 'cyclamen',
    name: 'Cyclamen',
    says: 'In most kinds the stem coils up and pulls the ripening seeds down.',
    ground: '#fff',
    art:
      stem('M52 60C76 74 66 100 50 122', 5) +
      shape('M4 104C2 84 24 80 32 92 42 82 60 90 56 106 44 122 12 122 4 104Z', '#138a47', DEEP, 2.4) +
      line('M12 104C22 94 40 96 48 106M32 94V118', '#a9f7c6', 2.4) +
      [
        [-54, 46, 11],
        [58, 46, 11],
        [-26, 56, 12.5],
        [30, 56, 12.5],
        [2, 60, 13],
      ]
        .map(([turn, l, w]) => at(48, 62, turn, shape(petal(l, w, 0.35), '#f0148c', '#6d0040', 2.5) + line(`M0 -12V${-l * 0.72}`, '#ff8fcb', 2)))
        .join('') +
      oval(48, 63, 13, 7, '#8a0050', '#4d002c', 2.4) +
      line('M48 64V74', '#ffe23d', 3.4),
  },
  {
    id: 'wisteria',
    name: 'Wisteria',
    says: 'A wisteria can live, climb and flower for more than a hundred years.',
    ground: '#ff9575',
    art:
      line('M0 8C30 2 66 14 100 6', '#6b2f5c', 6) +
      leaf(24, 8, 200, 44, 8) +
      leaf(14, 8, 176, 36, 7) +
      leaf(76, 8, 160, 44, 8) +
      leaf(86, 8, 184, 36, 7) +
      [
        [22, 4],
        [37, 4],
        [52, 3],
        [66, 3],
        [80, 2],
        [94, 1],
        [106, 1],
      ]
        .map(([y, n], i) =>
          Array.from({ length: n }, (_, k) => at(50 + (k - (n - 1) / 2) * (13.5 - i * 0.5), y, 0, shape('M0 -9C-9 -10 -11 1 -5 6Q0 11 5 6C11 1 9 -10 0 -9Z', i < 3 ? '#a56bff' : '#7a35f0', '#33088a', 2) + shape('M-4 1Q0 -5 4 1 0 6 -4 1Z', '#fff'), 1 - i * 0.045)).join(''),
        )
        .join(''),
  },
  {
    id: 'frangipani',
    name: 'Frangipani',
    says: 'It smells sweetest at night, to fool moths: it has no nectar for them.',
    ground: '#ff4fa3',
    art: ring(50, 60, 5, shape('M0 0C-8 -18 -18 -40 2 -49 24 -50 24 -24 0 0Z', '#fff', '#8a1450', 2.5) + shape('M0 0C-3 -14 -4 -26 4 -31 12 -26 9 -12 0 0Z', '#ffc91a')) + dot(50, 60, 3.4, '#ff7a00'),
  },
  {
    id: 'carnation',
    name: 'Carnation',
    says: 'The colour pink probably took its name from this family of flowers.',
    ground: '#0a8f5b',
    art:
      stem('M50 90V122', 5) +
      line('M50 116C36 112 26 104 20 96M50 116C64 112 74 104 80 96', '#063d26', 4) +
      shape('M50 78L4 46 10 42 6 34 14 32 12 22 21 23 22 13 31 17 35 7 42 14 50 4 58 14 65 7 69 17 78 13 79 23 88 22 86 32 94 34 90 42 96 46Z', '#ff2f6d', '#80002f', 2.4) +
      shape('M50 78L18 48 25 46 24 37 33 38 35 28 43 33 50 23 57 33 65 28 67 38 76 37 75 46 82 48Z', '#ff6b98', '#80002f', 2.2) +
      shape('M50 78L34 56 40 54 42 46 50 50 58 46 60 54 66 56Z', '#ffb0c8', '#80002f', 2) +
      shape('M38 66H62L58 94Q50 98 42 94Z', '#7ae05a', '#063d26', 2.4) +
      line('M38 66L44 72 50 65 56 72 62 66', '#063d26', 2.2),
  },
  {
    id: 'echinacea',
    name: 'Coneflower',
    says: 'Its Latin name, Echinacea, comes from the Greek for hedgehog.',
    ground: '#c9f24a',
    art:
      stem('M50 60V122', 5.5) +
      leaf(50, 116, 66, 36, 8) +
      [-154, 154, -128, 128, -106, 106, -170, 170].map((turn, i) => at(50 + Math.sign(turn) * 10, 44, turn, shape(petal(i < 2 ? 54 : i < 4 ? 46 : i < 6 ? 37 : 58, 8), i % 4 < 2 ? '#f04fc0' : '#d92aa6', '#6b0a50', 2.3))).join('') +
      shape('M20 48C18 20 36 6 50 6 64 6 82 20 80 48 66 58 34 58 20 48Z', '#ff7a1a', '#6d2300', 2.5) +
      line('M50 6V16M38 9L42 20M62 9L58 20M28 18L34 27M72 18L66 27M46 24V32M56 24V32M24 34L31 38M76 34L69 38M38 36L41 44M62 36L59 44M50 40V49', '#6d2300', 3),
  },
  {
    id: 'tigerlily',
    name: 'Tiger lily',
    says: 'The small dark beads on its stem drop off and grow into new plants.',
    ground: '#4b2bd9',
    art:
      line('M50 0C52 10 50 18 50 30', '#7ae05a', 5) +
      line('M50 56L34 112M50 56V118M50 56L66 112M50 56L22 100M50 56L78 100', '#ffd0a0', 2.4) +
      [
        [34, 112],
        [50, 116],
        [66, 112],
        [22, 100],
        [78, 100],
      ]
        .map(([x, y]) => oval(x, y, 5, 3, '#a3240a', '#4a0d00', 1.6))
        .join('') +
      [1, -1]
        .map(
          (s) =>
            `<g transform="translate(50 0) scale(${s} 1)">${shape('M0 30C20 24 36 30 46 48 50 34 40 6 22 6 34 14 14 20 0 30Z', '#ff8a1a', '#7a2a00', 2.4)}${shape('M0 34C24 40 44 60 38 84 34 92 26 86 28 78 28 66 12 62 0 58Z', '#ff7a00', '#7a2a00', 2.4)}${[
              [14, 46],
              [22, 54],
              [30, 62],
              [26, 26],
              [34, 30],
              [16, 54],
              [34, 72],
            ]
              .map(([x, y]) => dot(x, y, 2.1, '#4a0d00'))
              .join('')}</g>`,
        )
        .join('') +
      shape('M50 28C36 40 36 60 50 78 64 60 64 40 50 28Z', '#ffa53d', '#7a2a00', 2.4) +
      [
        [46, 44],
        [54, 46],
        [49, 53],
        [45, 58],
        [55, 58],
        [50, 65],
      ]
        .map(([x, y]) => dot(x, y, 2.1, '#4a0d00'))
        .join(''),
  },
  {
    id: 'snapdragon',
    name: 'Snapdragon',
    says: 'Squeezed at the sides, the flower opens its mouth like a dragon.',
    ground: '#0a6fd1',
    art:
      stem('M50 92V122', 6) +
      leaf(50, 118, -62, 40, 8) +
      leaf(50, 118, 62, 40, 8) +
      shape('M50 58C40 50 20 54 16 34 14 14 32 4 42 12 46 16 48 20 50 26 52 20 54 16 58 12 68 4 86 14 84 34 80 54 60 50 50 58Z', '#ffb0c9', '#7d0a3c', 2.6) +
      line('M30 18C30 30 36 40 44 46M70 18C70 30 64 40 56 46', '#e0457f', 2.4) +
      shape('M22 58C8 60 6 84 22 88 26 100 42 102 50 94 58 102 74 100 78 88 94 84 92 60 78 58 68 50 32 50 22 58Z', '#ff5a92', '#7d0a3c', 2.6) +
      shape('M30 62C32 48 46 46 50 54 54 46 68 48 70 62 66 74 34 74 30 62Z', '#ffd91a', '#a85a00', 2.4) +
      line('M50 54V70M50 80V93', '#7d0a3c', 2.4),
  },
  {
    id: 'nigella',
    name: 'Love-in-a-mist',
    says: 'Its green mist is a ring of leaves as fine as threads.',
    ground: '#ffd9f0',
    art:
      ring(50, 60, 12, line('M0 -16V-50M0 -30L-9 -45M0 -30L9 -45M0 -22L-10 -32M0 -22L10 -32', '#0c8a45', 2.6)) +
      ring(50, 60, 6, shape(petal(34, 13, 0.7), '#2f7dff', '#0a2a85', 2.4)) +
      ring(50, 60, 10, line('M0 0V-17', '#0a2a85', 2.6)) +
      dot(50, 60, 9, '#8be04e', '#063d26', 2.2) +
      ring(50, 60, 5, line('M0 -4C-3 -10 2 -13 -2 -18', '#063d26', 2.6)),
  },
  {
    id: 'slipper',
    name: 'Lady’s slipper',
    says: 'The slipper is a trap: an insect takes pollen along to get out.',
    ground: MINT,
    art:
      stem('M50 44C54 80 74 100 70 122', 5) +
      leaf(70, 122, -60, 46, 11) +
      at(50, 40, 0, shape(petal(38, 13, 0.8), '#8a1f5c', '#3d0526', 2.4)) +
      line('M46 42C30 34 30 52 18 46 6 42 14 62 4 66M54 42C70 34 70 52 82 46 94 42 86 62 96 66', '#3d0526', 9.5) +
      line('M46 42C30 34 30 52 18 46 6 42 14 62 4 66M54 42C70 34 70 52 82 46 94 42 86 62 96 66', '#b8327e', 5.5) +
      shape('M34 48C18 62 20 96 46 100 74 102 82 64 64 48 58 42 40 42 34 48Z', '#ffd21a', '#8a5200', 2.8) +
      oval(49, 53, 15, 8, '#8a5200', '#5c3200', 2) +
      shape('M42 44C42 36 58 36 58 44 58 52 54 58 50 58 46 58 42 52 42 44Z', '#fff3a8', '#8a5200', 2) +
      line('M34 70C36 82 42 90 50 92', '#fff3a8', 3.4),
  },
  {
    id: 'cowslip',
    name: 'Cowslip',
    says: 'Its name comes from the Old English for cow dung.',
    ground: '#7a3cf0',
    art:
      line('M50 122V24', '#a8f07a', 6) +
      leaf(50, 122, -66, 48, 13) +
      leaf(50, 122, 66, 48, 13) +
      [
        [-74, 0.95],
        [74, 0.95],
        [-34, 1.05],
        [34, 1.05],
        [0, 1.1],
      ]
        .map(
          ([turn, size]) =>
            line(`M50 24Q${50 + turn * 0.3} 8 ${50 + turn * 0.46} 34`, '#a8f07a', 3.4) +
            at(50 + turn * 0.46, turn ? 34 : 38, turn * -0.12, shape('M-6 0C-9 8 -8 16 -7 22H7C8 16 9 8 6 0Z', '#c9f58a', '#2f5c12', 2) + shape('M-6 20L-13 32 -5 30 0 37 5 30 13 32 6 20Z', '#ffd91a', '#8a5200', 2) + dot(0, 27, 2.6, '#ff7a00'), size),
        )
        .join(''),
  },
  {
    id: 'cowparsley',
    name: 'Cow parsley',
    says: 'In Britain it is also called Queen Anne’s lace.',
    ground: '#00804c',
    art:
      line('M50 122V74', '#a8f07a', 6) +
      [-60, -36, -12, 12, 36, 60].map((turn) => line(`M50 78Q${50 + turn * 0.3} 56 ${50 + turn * 0.66} ${26 + Math.abs(turn) * 0.24}`, '#a8f07a', 3)).join('') +
      line('M50 104C38 104 28 98 20 88M50 104C62 104 72 98 80 88M34 100L28 106M66 100L72 106M28 95L20 98M72 95L80 98', '#a8f07a', 3.4) +
      [-60, 60, -36, 36, -12, 12]
        .map((turn) => {
          const [x, y] = [50 + turn * 0.66, 24 + Math.abs(turn) * 0.24];
          return ring(x, y, 6, dot(0, -7, 4.6, '#fff', '#0b5c33', 1.2)) + dot(x, y, 4.6, '#fff', '#0b5c33', 1.2) + ring(x, y, 6, dot(0, -7, 1.3, '#ffc400'));
        })
        .join(''),
  },
  {
    id: 'beeorchid',
    name: 'Bee orchid',
    says: 'It looks and smells like a female bee, and so it draws the males.',
    ground: '#ffd83a',
    art:
      stem('M50 90V122', 6) +
      at(50, 44, 0, shape(petal(40, 14, 0.5), '#ff9ade', '#84105e', 2.4) + line('M0 -8V-32', '#84105e', 1.6)) +
      at(50, 46, -84, shape(petal(47, 14, 0.5), '#ff9ade', '#84105e', 2.4) + line('M0 -14V-38', '#84105e', 1.6)) +
      at(50, 46, 84, shape(petal(47, 14, 0.5), '#ff9ade', '#84105e', 2.4) + line('M0 -14V-38', '#84105e', 1.6)) +
      shape('M34 54C24 56 18 66 22 78 30 78 34 72 36 66ZM66 54C76 56 82 66 78 78 70 78 66 72 64 66Z', '#a34a1c', '#38100a', 2.4) +
      shape('M34 56C28 76 34 98 50 102 66 98 72 76 66 56 60 46 40 46 34 56Z', '#5c1f0e', '#25070a', 2.6) +
      shape('M38 62C42 72 58 72 62 62 60 54 40 54 38 62Z', '#ff9d1f', '#25070a', 2) +
      line('M35 80Q50 89 65 80M39 91Q50 97 61 91', '#ffd83a', 4) +
      shape('M44 48C42 36 48 32 52 34 60 36 58 46 56 50Z', '#a8e05a', '#2f5c12', 2),
  },
  {
    id: 'mimosa',
    name: 'Mimosa',
    says: 'In Italy it is given to women on the eighth of March.',
    ground: '#ff6f91',
    art:
      line('M16 122C30 84 48 44 84 4', '#0b5c33', 4.5) +
      [
        [70, 20, 100],
        [58, 38, 110],
        [44, 62, 116],
        [32, 86, 122],
      ]
        .map(([x, y, turn]) => at(x, y, turn, line('M0 0V-40', '#0b5c33', 2.4) + [8, 15, 22, 29, 36].map((d) => line(`M-8 ${-d - 5}L0 ${-d}L8 ${-d - 5}`, '#0b5c33', 3.6)).join('')))
        .join('') +
      [
        [70, 9, 9],
        [52, 22, 10],
        [34, 24, 9],
        [40, 42, 11],
        [20, 44, 10],
        [28, 62, 11],
        [10, 66, 9],
        [18, 84, 10],
        [82, 24, 8],
        [58, 54, 9],
      ]
        .map(([x, y, r]) => dot(x, y, r, '#ffd400', '#9c5a00', 2.2) + ring(x, y, 7, dot(0, -r * 0.55, 1.5, '#fff6a8')))
        .join(''),
  },
  {
    id: 'bottlebrush',
    name: 'Bottlebrush',
    says: 'It grows wild in Australia, where birds come to drink its nectar.',
    ground: '#7fe8ff',
    art:
      line('M50 0V122', '#5c2a12', 5) +
      Array.from({ length: 15 }, (_, i) => [-1, 1].map((s) => line(`M50 ${32 + i * 4.6}L${50 + s * (31 - Math.abs(i - 7) * 0.9)} ${24 + i * 4.6}`, i % 2 ? '#c4001f' : '#ff1f3d', 3) + dot(50 + s * (32 - Math.abs(i - 7) * 0.9), 24 + i * 4.6, 2.3, '#ffd400', '#8a0016', 0.8)).join('')).join('') +
      [
        [22, -46],
        [22, 46],
        [12, -22],
        [12, 22],
        [118, -62],
        [118, 62],
        [122, -28],
        [122, 28],
      ]
        .map(([y, turn]) => leaf(50, y, turn, 32, 4))
        .join(''),
  },
  {
    id: 'amaryllis',
    name: 'Amaryllis',
    says: 'The one sold at Christmas is a Hippeastrum, from South America.',
    ground: '#0f8f7a',
    art:
      stem('M50 70V122', 11) +
      line('M50 74V122', '#7ae05a', 5) +
      ring(50, 52, 3, shape(petal(50, 17, 0.75), '#d1001f', '#5c000e', 2.5) + shape(petal(40, 4.5, 1), '#fff'), 60) +
      ring(50, 52, 3, shape(petal(50, 18, 0.75), '#ff2438', '#5c000e', 2.5) + shape(petal(40, 5, 1), '#fff')) +
      dot(50, 52, 6, '#a8e05a') +
      line('M50 52C54 60 60 68 70 72M50 52C52 62 54 70 60 80M50 52C48 62 48 72 50 84M50 52C46 60 42 70 38 78', '#fff', 2.6) +
      [
        [70, 72],
        [60, 80],
        [50, 84],
        [38, 78],
      ]
        .map(([x, y]) => oval(x, y, 4, 2.8, '#ffd400', '#7a4a00', 1.4))
        .join(''),
  },
  {
    id: 'sweetpea',
    name: 'Sweet pea',
    says: 'Its seeds are poisonous, unlike the peas we eat.',
    ground: '#c8f7a0',
    art:
      stem('M50 72C50 92 44 106 46 122', 5) +
      line('M47 106C64 104 70 92 82 96 94 100 90 114 82 110 76 106 82 100 88 104', DEEP, 3.4) +
      leaf(46, 114, -58, 40, 11) +
      shape('M50 66C32 74 2 58 6 32 8 10 34 2 50 18 66 2 92 10 94 32 98 58 68 74 50 66Z', '#ff7fc4', '#7a0f58', 2.6) +
      line('M50 20V44M40 24C30 26 20 32 16 42M60 24C70 26 80 32 84 42', '#d1288f', 2.4) +
      shape('M50 44C36 34 22 44 26 60 32 74 44 74 50 66 56 74 68 74 74 60 78 44 64 34 50 44Z', '#a13dff', '#3d0a7a', 2.5) +
      shape('M50 50C42 56 40 70 50 80 60 70 58 56 50 50Z', '#fff', '#3d0a7a', 2.2),
  },
  {
    id: 'heliconia',
    name: 'Lobster claw',
    says: 'Its bright claws are leaves, and the true flowers hide inside them.',
    ground: '#1b2a8f',
    art:
      line('M50 0V14', '#8be04e', 7) +
      line('M50 12L44 30 56 48 44 66 56 84 48 104', '#ff1f3d', 7) +
      [
        [45, 26, 1, 1],
        [55, 44, -1, 1],
        [45, 62, 1, 0.92],
        [55, 80, -1, 0.82],
        [49, 98, 1, 0.55],
      ]
        .map(
          ([x, y, s, size]) =>
            `<g transform="translate(${x} ${y}) scale(${-s * size} ${size})">${shape('M-4 -12C14 -14 34 -12 46 -24 44 -2 26 16 -2 12Z', '#ff2a3f', '#6b0010', 2.4)}${line('M2 -8C16 -10 30 -9 42 -19', '#ffd400', 4.6)}${line('M6 8C18 9 28 4 34 -2', '#8be04e', 3)}</g>`,
        )
        .join(''),
  },
  {
    id: 'trillium',
    name: 'Trillium',
    says: 'Everything on it comes in threes: leaves, sepals and petals.',
    ground: '#ff8a5c',
    art:
      stem('M50 60V122', 5) +
      ring(50, 60, 3, shape(petal(54, 25, 0.8), '#1f9d4d', DEEP, 2.6) + line('M0 -10V-46M0 -24L-11 -34M0 -24L11 -34', DEEP, 2), 60) +
      ring(50, 60, 3, shape(petal(34, 7, 1), '#8be04e', DEEP, 2), 60) +
      ring(50, 60, 3, shape(petal(47, 21, 0.75), '#fff', '#5c5a7a', 2.5) + line('M0 -12V-38M-5 -16C-8 -24 -8 -30 -6 -36M5 -16C8 -24 8 -30 6 -36', '#b9b4dc', 1.8)) +
      ring(50, 60, 6, line('M0 0V-12', '#ffb400', 5), 30) +
      dot(50, 60, 4.5, '#fff6a8', '#8a5200', 1.6),
  },
  {
    id: 'fritillary',
    name: 'Snake’s head',
    says: 'Its Latin name, meleagris, means spotted like a guineafowl.',
    ground: '#ffef9e',
    art:
      line('M22 122C20 70 18 14 40 8 50 6 54 12 54 24', DEEP, 5) +
      leaf(22, 104, 40, 50, 4) +
      leaf(21, 92, -26, 40, 4) +
      shape('M44 24C22 34 20 66 24 90L36 82 46 96 56 84 68 96 74 82 86 88C90 62 86 34 64 24Z', '#a3216e', '#45052c', 2.8) +
      [
        [46, 32],
        [60, 32],
        [38, 42],
        [53, 42],
        [68, 42],
        [32, 52],
        [46, 52],
        [60, 52],
        [75, 52],
        [38, 62],
        [53, 62],
        [68, 62],
        [81, 62],
        [32, 72],
        [46, 72],
        [60, 72],
        [75, 72],
      ]
        .map(([x, y]) => `<rect x="${x - 4}" y="${y - 4}" width="8" height="8" fill="#ffc2e4"/>`)
        .join('') +
      line('M54 24C42 44 42 70 46 92M54 24C66 44 68 70 67 92', '#45052c', 2.2),
  },
  {
    id: 'honeysuckle',
    name: 'Honeysuckle',
    says: 'It smells strongest in the evening, when the moths it feeds are about.',
    ground: '#12349c',
    art:
      line('M50 122V80', '#8be04e', 5) +
      leaf(50, 98, -84, 46, 14) +
      leaf(50, 98, 84, 46, 14) +
      [-82, 82, -52, 52, -24, 24]
        .map((turn, i) =>
          `<g transform="translate(50 84) rotate(${turn}) scale(${turn < 0 ? 1 : -1} 1)">${line('M0 0C-5 -20 -3 -34 2 -50', '#5c1030', 10)}${line('M0 0C-5 -20 -3 -34 2 -50', i < 2 ? '#ff5f8f' : i < 4 ? '#ffa93d' : '#ffe06b', 6.4)}${shape('M-3 -48C-14 -52 -20 -62 -18 -70 -8 -70 0 -62 3 -54 8 -58 16 -58 20 -52 14 -46 6 -44 -3 -48Z', '#fff3b8', '#5c1030', 2.2)}${line('M2 -54L2 -74M4 -54L10 -72', '#fff', 2)}</g>`,
        )
        .join('') +
      dot(50, 86, 8, '#ff5f8f', '#5c1030', 2.2),
  },
  {
    id: 'willow',
    name: 'Pussy willow',
    says: 'Silver fur keeps its small flowers warm in the first days of spring.',
    ground: '#d3246b',
    art:
      line('M40 122C44 84 40 44 52 4M43 84C56 70 66 58 76 30M42 100C30 86 22 74 16 48', '#4d1a12', 5) +
      [
        [52, 14, 8, 1],
        [44, 38, -28, 1],
        [52, 50, 30, 0.95],
        [42, 68, -30, 1],
        [76, 38, 14, 1],
        [66, 62, 48, 0.95],
        [16, 56, -14, 1],
        [28, 86, -46, 0.9],
        [58, 78, 62, 0.85],
      ]
        .map(([x, y, turn, size]) => at(x, y, turn, shape('M0 6C-11 2 -11 -18 0 -26 11 -18 11 2 0 6Z', '#e9ecf7', '#4a4a6b', 2.2) + line('M-3 -4V-12M3 -8V-16', '#9da3c4', 2.2) + shape('M-7 0C-6 8 6 8 7 0 4 4 -4 4 -7 0Z', '#7a2a12', '#4d1a12', 1.6), size))
        .join(''),
  },
  {
    id: 'pricklypear',
    name: 'Prickly pear',
    says: 'When a bee touches its stamens, they fold in and dust it with pollen.',
    ground: '#ff9ad6',
    art:
      shape('M50 122C20 116 16 72 32 54 42 44 60 44 70 54 86 72 80 116 50 122Z', '#2fb35f', '#07492a', 2.8) +
      shape('M28 80C6 82 0 56 12 46 24 38 36 50 34 66 34 74 32 78 28 80Z', '#4fd07c', '#07492a', 2.6) +
      [
        [40, 66],
        [60, 66],
        [50, 80],
        [34, 88],
        [66, 88],
        [44, 100],
        [60, 104],
        [16, 58],
        [24, 68],
      ]
        .map(([x, y]) => line(`M${x} ${y}L${x - 5} ${y - 5}M${x} ${y}V${y - 7}M${x} ${y}L${x + 5} ${y - 5}`, '#07492a', 2))
        .join('') +
      [-58, 58, -30, 30, 0].map((turn) => at(56, 50, turn, shape(petal(40, 13, 0.3), turn % 58 ? '#ffd400' : turn ? '#ffb400' : '#ffe65c', '#9c4a00', 2.4))).join('') +
      line('M56 46V32M50 46L46 34M62 46L66 34', '#e04a00', 3) +
      shape('M46 50C46 58 66 58 66 50Z', '#c4107f', '#5c0538', 2.2),
  },
];

export const flowerById = new Map(FLOWERS.map((flower) => [flower.id, flower]));

/** A flower's picture as an address for an `<img>`. */
export const picture = ({ art }) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 120" width="200" height="240"><g stroke-linecap="round" stroke-linejoin="round">${art}</g></svg>`)}`;
