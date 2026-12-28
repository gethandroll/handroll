// The faces: every deck is somebody with a card on their forehead, looking up at it. Drawn from a few numbers and paths,
// 160 wide and 90 high, in black and white with one colour of its own. The card itself is the page's, above the face.

const INK = '#120d18';
const PAPER = '#fff';

const path = (d, fill, more = '') => `<path d="${d}" fill="${fill}" ${more}/>`;
const line = (d, width = 6, colour = INK) => `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const ring = (x, y, r, fill, more = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${more}/>`;

/** An eye that looks up. `lid` is how much of it is shut, from 0 to 1, by a lid of the skin's shade. */
function eye(x, y, r, lid = 0, look = 0) {
  const pupil = ring(x + look, y - r * 0.42, r * 0.52, INK) + ring(x + look + r * 0.2, y - r * 0.62, r * 0.15, PAPER);
  if (!lid) return ring(x, y, r, PAPER) + pupil;
  const cut = y - r + r * 2 * lid;
  const half = Math.sqrt(Math.max(0, r * r - (cut - y) ** 2));
  const white = `M${x - half} ${cut}A${r} ${r} 0 1 0 ${x + half} ${cut}z`;
  // The pupil sits just under the lid, cut off by it.
  const p = r * 0.5;
  return path(white, PAPER) + path(`M${x + look - p} ${cut}A${p} ${p} 0 0 0 ${x + look + p} ${cut}z`, INK) + line(`M${x - half - 2} ${cut}H${x + half + 2}`, 5);
}

/** A brow as a slab from one end to the other, thick in the middle or at an end. */
const brow = (x1, y1, x2, y2, bend = 0, w1 = 12, w2 = 12, colour = INK) => {
  const [mx, my] = [(x1 + x2) / 2, (y1 + y2) / 2 + bend];
  return path(`M${x1} ${y1 - w1 / 2}Q${mx} ${my - (w1 + w2) / 3} ${x2} ${y2 - w2 / 2}L${x2} ${y2 + w2 / 2}Q${mx} ${my + (w1 + w2) / 3} ${x1} ${y1 + w1 / 2}z`, colour);
};

const FACES = {
  wild: () => brow(22, 26, 66, 6, -4, 10, 16) + brow(98, 20, 140, 22, -16, 14, 8) + eye(47, 40, 19) + eye(116, 44, 14) + path('M56 68h50q-3 24-25 24T56 68z', INK) + path('M66 84q15-10 30 0-4 8-15 8t-15-8z', '#ff5d8f'),
  happy: () => brow(28, 24, 64, 24, -20, 8, 8) + brow(96, 24, 132, 24, -20, 8, 8) + eye(47, 42, 17) + eye(113, 42, 17) + ring(22, 64, 9, '#ff8ac0') + ring(138, 64, 9, '#ff8ac0') + path('M52 62h56q-4 26-28 26T52 62z', INK) + path('M58 62h44v8H58z', PAPER),
  beast: () =>
    path('M22 22l8-12 6 9 7-13 6 12 8-10 6 14-4 6H26zM138 22l-8-12-6 9-7-13-6 12-8-10-6 14 4 6h31z', INK) + eye(46, 42, 15) + eye(114, 42, 15) + path('M64 54h32q-2 16-16 18-14-2-16-18z', INK) + line('M80 70v7q-9 9-18 3M80 77q9 9 18 3', 5) + line('M50 66L16 60M50 74L18 80M110 66l34-6M110 74l32 6', 4),
  greedy: () => brow(26, 18, 66, 22, -14, 12, 10) + brow(94, 22, 134, 18, -14, 10, 12) + eye(48, 40, 17, 0, 3) + eye(112, 40, 17, 0, -3) + line('M44 66q36 22 72 0', 7) + path('M88 73q14-3 22-7 6 22-8 24-13 0-14-17z', '#ff3b6b') + line('M99 72l3 10', 3, '#b3003a'),
  stern: () => path('M18 14l62 14 62-14v17l-62 11-62-11z', INK) + eye(48, 48, 15, 0.42) + eye(112, 48, 15, 0.42) + line('M56 78h48', 8),
  worried: () => brow(24, 28, 64, 8, 2, 9, 13) + brow(96, 8, 136, 28, 2, 13, 9) + eye(48, 44, 18) + eye(112, 44, 18) + line('M52 78q7-10 14 0t14 0 14 0 14 0', 6) + path('M146 34q9 14 0 19-9-5 0-19z', '#8fe3ff'),
  sly: () => brow(22, 34, 68, 32, 0, 14, 12) + brow(94, 12, 138, 16, -14, 12, 10) + eye(47, 48, 16, 0.5, 5) + eye(114, 42, 17, 0.3, 5) + line('M58 78q28 6 48-10', 7),
  loud: () => brow(24, 12, 64, 14, -14, 13, 11) + brow(96, 14, 136, 12, -14, 11, 13) + eye(46, 34, 16) + eye(114, 34, 16) + path('M80 48c26 0 32 14 32 30v12H48V78c0-16 6-30 32-30z', INK) + path('M56 90q4-14 24-14t24 14z', '#ff3b6b') + path('M58 56q22-10 44 0l-4 7H62z', PAPER),
  wise: () => brow(16, 26, 66, 12, -8, 18, 14, PAPER) + brow(94, 12, 144, 26, -8, 14, 18, PAPER) + eye(48, 46, 17, 0.2) + eye(112, 46, 17, 0.2) + `<g fill="none" stroke="${INK}" stroke-width="6"><circle cx="48" cy="46" r="24"/><circle cx="112" cy="46" r="24"/><path d="M72 44q8-7 16 0"/></g>` + path('M80 68q-12-6-34 14l34 8 34-8Q92 62 80 68z', PAPER),
  grand: () => brow(28, 22, 66, 18, -16, 5, 12) + brow(94, 18, 132, 22, -16, 12, 5) + eye(48, 40, 16, 0.36) + eye(112, 40, 16, 0.36) + path('M80 62c-10-9-24-4-32 4-8 7-20 6-24-4-2 18 14 26 30 22 12-3 20-8 26-14 6 6 14 11 26 14 16 4 32-4 30-22-4 10-16 11-24 4-8-8-22-13-32-4z', INK),
  magic: () => path('M18 30L62 8l4 12zM142 30L98 8l-4 12z', INK) + ring(47, 42, 18, PAPER) + ring(113, 42, 18, PAPER) + path('M47 24l4 9 9 1-7 6 2 9-8-5-8 5 2-9-7-6 9-1zM113 24l4 9 9 1-7 6 2 9-8-5-8 5 2-9-7-6 9-1z', INK) + line('M56 72q24 18 48 0', 7) + path('M20 60l3 7 7 3-7 3-3 7-3-7-7-3 7-3zM142 58l3 7 7 3-7 3-3 7-3-7-7-3 7-3z', '#ffe100'),
  tourist: () => brow(26, 16, 66, 14, -12, 10, 10) + brow(94, 14, 134, 16, -12, 10, 10) + path('M18 30h56v14q0 22-28 22T18 44zM86 30h56v14q0 22-28 22T86 44z', INK) + line('M70 34h20', 7) + path('M28 36h16L30 54q-3-6-2-18zM96 36h16L98 54q-3-6-2-18z', '#5fd6ff') + line('M56 78q26 14 50-2', 7),
  sporty: () => path('M-60 0h280v13H-60z', PAPER) + path('M-60 4h280v5H-60z', '#2b3bff') + brow(24, 22, 68, 34, 0, 14, 12) + brow(92, 34, 136, 22, 0, 12, 14) + eye(48, 50, 15, 0.25) + eye(112, 50, 15, 0.25) + path('M54 72h52v14H54z', PAPER) + line('M54 72h52v14H54zM67 72v14M80 72v14M93 72v14', 4) + path('M148 30q9 14 0 19-9-5 0-19z', '#8fe3ff'),
  retro: () => brow(26, 16, 66, 14, -18, 5, 6) + brow(94, 14, 134, 16, -18, 6, 5) + path('M26 44a21 21 0 0 1 42 0zM92 44a21 21 0 0 1 42 0z', '#2fd9d0') + eye(47, 44, 17, 0.4) + eye(113, 44, 17, 0.4) + line('M30 38l-9-6M130 38l9-6M35 30l-6-8M125 30l6-8', 5) + path('M56 74q12-11 24-4 12-7 24 4-10 16-24 16T56 74z', '#e60039') + line('M58 74q22 6 44 0', 3),
  smug: () => brow(22, 26, 68, 30, 0, 12, 12) + brow(94, 14, 138, 12, -14, 12, 9) + eye(47, 44, 16, 0.45, -4) + eye(114, 42, 17, 0.35, -4) + line('M52 76q30 12 54-10l6-3', 7) + line('M112 60q6 4 5 10', 5),
  calm: () => brow(24, 22, 66, 18, -14, 10, 10) + brow(94, 18, 136, 22, -14, 10, 10) + line('M30 44q17 14 34 0M96 44q17 14 34 0', 7) + line('M58 72q22 14 44 0', 7) + ring(22, 60, 8, PAPER, 'opacity=".55"') + ring(138, 60, 8, PAPER, 'opacity=".55"'),
  cinema: () => brow(26, 14, 66, 12, -14, 11, 11) + brow(94, 12, 134, 14, -14, 11, 11) + path('M14 28h132v30q0 8-8 8H98l-12-12H74L62 66H22q-8 0-8-8z', PAPER) + path('M24 36h42v20H24z', '#ff1f4b') + path('M94 36h42v20H94z', '#00c2ff') + path('M52 74h56q-4 16-28 16T52 74z', INK),
  humming: () => brow(26, 20, 66, 18, -18, 9, 11) + brow(94, 18, 134, 20, -18, 11, 9) + line('M30 42q17-14 34 0M96 42q17-14 34 0', 7) + ring(80, 72, 9, INK) + ring(80, 72, 4, '#ff1f4b') + path('M112 84V62l20-5v21a6 5 0 1 1-4-5V65l-12 3v17a6 5 0 1 1-4-4z', PAPER),
  plain: () => brow(24, 20, 66, 18, -8, 14, 14) + brow(94, 18, 136, 20, -8, 14, 14) + eye(47, 42, 17) + eye(113, 42, 17) + line('M60 74q20 10 40 0', 7),
};

const COLOURS = ['#ff2e7e', '#00c2ff', '#ff7a00', '#a03bff', '#00c853', '#3d4bff'];
const MOODS = ['plain', 'happy', 'wild', 'sly', 'greedy', 'smug'];

/** The colour and face of a deck someone wrote, the same each time it is seen. */
export function lookOf(id) {
  let sum = 0;
  for (const letter of id) sum = (sum * 31 + letter.charCodeAt(0)) >>> 0;
  return { colour: COLOURS[sum % COLOURS.length], face: MOODS[(sum >>> 8) % MOODS.length] };
}

/** A face as an element. Everything in it is this file's own text. */
export function drawFace(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 160 90');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = (FACES[name] ?? FACES.plain)();
  return svg;
}
