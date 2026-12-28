// Cross-stitch: letters and pictures as squares of thread, each square a cross of two strands. A sprite is drawn once for a
// size and a colour, and then copied.

/** Letters of five by seven stitches, a row a number: its five bits are the row's stitches. */
const FONT = {
  A: [14, 17, 17, 31, 17, 17, 17],
  B: [30, 17, 17, 30, 17, 17, 30],
  C: [14, 17, 16, 16, 16, 17, 14],
  D: [30, 17, 17, 17, 17, 17, 30],
  E: [31, 16, 16, 30, 16, 16, 31],
  F: [31, 16, 16, 30, 16, 16, 16],
  G: [14, 17, 16, 23, 17, 17, 14],
  H: [17, 17, 17, 31, 17, 17, 17],
  I: [14, 4, 4, 4, 4, 4, 14],
  J: [7, 2, 2, 2, 2, 18, 12],
  K: [17, 18, 20, 24, 20, 18, 17],
  L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17],
  N: [17, 25, 21, 21, 19, 17, 17],
  O: [14, 17, 17, 17, 17, 17, 14],
  P: [30, 17, 17, 30, 16, 16, 16],
  Q: [14, 17, 17, 17, 21, 18, 13],
  R: [30, 17, 17, 30, 20, 18, 17],
  S: [15, 16, 16, 14, 1, 1, 30],
  T: [31, 4, 4, 4, 4, 4, 4],
  U: [17, 17, 17, 17, 17, 17, 14],
  V: [17, 17, 17, 17, 17, 10, 4],
  W: [17, 17, 17, 21, 21, 27, 17],
  X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 10, 4, 4, 4, 4],
  Z: [31, 1, 2, 4, 8, 16, 31],
};

/** The stitches of a letter, in the order they are sewn: row by row, there and back. */
export const stitchesOf = Object.fromEntries(
  Object.entries(FONT).map(([letter, rows]) => [
    letter,
    rows.flatMap((bits, y) => {
      const row = [0, 1, 2, 3, 4].filter((x) => bits & (16 >> x)).map((x) => [x, y]);
      return y % 2 ? row.reverse() : row;
    }),
  ]),
);

/**
 * The pictures a finished level adds to the sampler, one a line of six squares with its mirror image beside it: the sixth
 * square is the middle. `a`, `b` and `c` are its threads (THREADS).
 */
const HALVES = {
  tulip: '......|....a.|...aaa|...aab|...aab|...aaa|....aa|.c...c|.cc..c|..cc.c|...ccc',
  heart: '......|.aaa..|aaaaa.|abaaaa|abaaaa|aaaaaa|.aaaaa|..aaaa|...aaa|....aa|.....a',
  star: '.....b|.....b|....bb|....ba|bbbbaa|.bbaaa|..baaa|..baaa|.bbab.|.bb...|b.....',
  house: '.....a|....aa|...aaa|..aaaa|.aaaaa|aaaaaa|.bbbbb|.bccbb|.bccba|.bbbba|.bbbba',
  butterfly: '......|.aa..c|aaaa.c|abbaac|abbaac|aaaaac|.aaaac|..abac|.aabac|.aaa.c|..a...',
  tree: '.....c|....cc|...ccc|....cc|...ccc|..cccc|...ccc|..cccc|.ccbcc|.....a|.....a',
  crown: '......|a....a|a....a|aa..aa|aaa.aa|aaaaaa|abaaab|aaaaaa|......|bbbbbb|......',
  mushroom: '......|...aaa|..aaaa|.abbaa|aabbaa|aaaaab|aaaaaa|...bbb|...bbb|...bbb|.cccbb',
  cat: '.a....|.aa...|.aaa..|.aaaaa|aaaaaa|aacaaa|aacaaa|aaaaab|.aabaa|..aaab|...aaa',
  snowflake: '.....b|..b..b|...b.b|b...bb|.b..bb|..bbba|.b..bb|b...bb|...b.b|..b..b|.....b',
  strawberry: '.....c|...ccc|..cccc|.aacca|.abaca|.aaaab|.abaaa|..aaba|..abaa|...aaa|.....a',
  anchor: '....bb|....b.|....bb|.....b|..bbbb|.....b|.....b|b....b|bb...b|.bb..b|..bbbb',
  owl: '.a....|.aa..a|.aaaaa|.bbbaa|.bcbab|.bbbab|.aaaaa|aabbbb|aabbbb|.aabbb|..b.b.',
  flower: '...aaa|...aba|.aaaba|aabaaa|abbabb|aaaabb|..aabb|.aabaa|.abbab|.aaaaa|.....c',
  acorn: '.....c|.....c|...ccc|.ccccc|cccccc|.aaaaa|.abaaa|.abaaa|..aaaa|...aaa|.....a',
  bee: '.b....|bbb..c|bbbb.c|.bbbcc|..bbaa|...ccc|...aaa|...ccc|...aaa|....cc|.....c',
  sun: '.....a|.a...a|..a...|....aa|...aaa|aa.aab|...aaa|....aa|..a...|.a...a|.....a',
  apple: '.....c|....cc|......|.aaa.c|aaaaaa|abaaaa|abaaaa|aaaaaa|.aaaaa|.aaaaa|..aa..',
  vase: '......|.b.b.b|..bbb.|...c.c|...c.c|..aaaa|...aaa|..abbb|..aaaa|..abbb|...aaa',
  kite: '.....a|....ab|...abb|..abbb|.accca|..accb|...acb|....ab|.....a|....c.|.....c',
  lantern: '.....c|...ccc|..cccc|...aaa|..aaba|..abba|..abba|..aaba|...aaa|..cccc|....cc',
  shell: '......|....aa|..aaba|.aabab|.ababb|aababb|abaabb|.abaab|..abab|...aaa|..cccc',
  pear: '.....c|.....c|....aa|....aa|...aaa|..aaaa|.abaaa|.abaaa|.aaaaa|..aaaa|...aaa',
  boat: '.....b|....ab|...aab|..aaab|.aaaab|aaaaab|.....b|cccccc|.ccbcc|..cccc|......',
};
const [RED, PINK, BLUE, SKY, GREEN, GOLD, PLUM, NAVY] = ['#e8202a', '#f0186e', '#1b4dff', '#1f9dff', '#00963f', '#ffa800', '#7d22e0', '#140a2e'];
/** Each picture's own threads, so that it is known at a glance. */
const THREADS = {
  tulip: [RED, GOLD, GREEN],
  heart: [PINK, '#ff8fbd', PINK],
  star: [GOLD, '#ff7a00', GOLD],
  house: [RED, GOLD, BLUE],
  butterfly: [PLUM, GOLD, NAVY],
  tree: ['#a3266b', RED, GREEN],
  crown: [GOLD, RED, GOLD],
  mushroom: [RED, '#ffc27a', GREEN],
  cat: ['#ff7a00', PINK, NAVY],
  snowflake: [BLUE, SKY, BLUE],
  strawberry: [RED, GOLD, GREEN],
  anchor: [NAVY, BLUE, NAVY],
  owl: [PLUM, GOLD, NAVY],
  flower: [PINK, GOLD, GREEN],
  acorn: ['#ff7a00', GOLD, GREEN],
  bee: [GOLD, SKY, NAVY],
  sun: [GOLD, '#ff7a00', GOLD],
  apple: [RED, '#ff9ba0', GREEN],
  vase: [BLUE, PINK, GREEN],
  kite: [RED, GOLD, BLUE],
  lantern: [RED, GOLD, NAVY],
  shell: [PINK, '#ffa0c8', PLUM],
  pear: [GREEN, '#a6e34d', NAVY],
  boat: [SKY, NAVY, RED],
};
export const MOTIFS = Object.keys(HALVES);
/** Eleven rows of eleven, as `a`, `b`, `c` or `.`. */
export const chartOf = (name) => HALVES[name].split('|').map((half) => half + Array.from(half.slice(0, 5)).reverse().join(''));

/** One stitch in the square at x, y: the strand below, darker, and the one over it. */
function cross(ctx, x, y, unit, colour, shade, light) {
  const [a, b] = [unit * 0.2, unit * 0.8];
  ctx.lineCap = 'round';
  ctx.lineWidth = unit * 0.48;
  ctx.strokeStyle = shade;
  ctx.beginPath();
  ctx.moveTo(x + b, y + a);
  ctx.lineTo(x + a, y + b);
  ctx.stroke();
  ctx.strokeStyle = colour;
  ctx.beginPath();
  ctx.moveTo(x + a, y + a);
  ctx.lineTo(x + b, y + b);
  ctx.stroke();
  if (unit < 5) return;
  ctx.strokeStyle = light;
  ctx.lineWidth = unit * 0.1;
  ctx.beginPath();
  ctx.moveTo(x + unit * 0.3, y + unit * 0.2);
  ctx.lineTo(x + unit * 0.75, y + unit * 0.65);
  ctx.stroke();
}

/** `#rrggbb` mixed with another colour, `part` of the way. */
export function mix(colour, other, part) {
  const [a, b] = [colour, other].map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)));
  return `#${a.map((v, i) => Math.round(v + (b[i] - v) * part).toString(16).padStart(2, '0')).join('')}`;
}

/** Stitches of one colour, as many as `upTo`, with their top left corner at x, y. */
export function sew(ctx, stitches, x, y, unit, colour, upTo = stitches.length) {
  const [shade, light] = [mix(colour, '#000000', 0.22), mix(colour, '#ffffff', 0.55)];
  for (let i = 0; i < upTo; i++) cross(ctx, x + stitches[i][0] * unit, y + stitches[i][1] * unit, unit, colour, shade, light);
}

/** A picture's stitches in the order they are sewn, from the foot up, each with its colour. */
export function motifStitches(name) {
  const [a, b, c] = THREADS[name];
  const threads = { a, b, c };
  return chartOf(name)
    .flatMap((row, y) => [...row].flatMap((c, x) => (c === '.' ? [] : [{ x, y, colour: threads[c] }])))
    .sort((a, b) => b.y - a.y || (a.y % 2 ? a.x - b.x : b.x - a.x));
}

/** A picture, or the first `upTo` of its stitches, inside a square of `side` with its top left corner at x, y. */
export function drawMotif(ctx, name, x, y, side, { gold = '', upTo = Infinity } = {}) {
  const unit = side / 15;
  const stitches = motifStitches(name);
  stitches.slice(0, upTo).forEach((s) => sew(ctx, [[s.x + 2, s.y + 2]], x, y, unit, s.colour));
  if (!gold || upTo < stitches.length) return;
  // Gold thread goes round one that was finished without help.
  const round = [];
  for (let i = 0; i < 15; i += 2) round.push([i, 0], [i, 14], [0, i], [14, i]);
  sew(ctx, round, x, y, unit, gold);
}
