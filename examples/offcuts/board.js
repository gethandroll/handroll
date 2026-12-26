// The cloth and the shapes: what fits where, and which rows and columns are full. No screen, clock or chance here.
//
// A cloth is 64 numbers, row by row: 0 for bare, else `stamp * 8 + fabric`. Every piece sewn on takes the next stamp, so
// two neighbouring squares belong to one piece when their numbers are equal, which is how the drawing knows where a seam
// runs. For speed the dealer reads the cloth as two 32-bit masks instead, `lo` for rows 0 to 3 and `hi` for rows 4 to 7.

export const SIZE = 8;

/** The shapes, each way round a shape of its own, because pieces do not turn. `name` is what a screen reader says. */
const DRAWN = [
  ['single', 0, ['#']],
  ['pair, across', 4, ['##']],
  ['pair, down', 4, ['#', '#']],
  ['strip of three, across', 5, ['###']],
  ['strip of three, down', 5, ['#', '#', '#']],
  ['strip of four, across', 2, ['####']],
  ['strip of four, down', 2, ['#', '#', '#', '#']],
  ['strip of five, across', 6, ['#####']],
  ['strip of five, down', 6, ['#', '#', '#', '#', '#']],
  ['square of four', 0, ['##', '##']],
  ['square of nine', 0, ['###', '###', '###']],
  ['block of six, across', 7, ['###', '###']],
  ['block of six, down', 7, ['##', '##', '##']],
  ['small corner, open bottom right', 3, ['##', '#.']],
  ['small corner, open bottom left', 3, ['##', '.#']],
  ['small corner, open top right', 3, ['#.', '##']],
  ['small corner, open top left', 3, ['.#', '##']],
  ['large corner, open bottom right', 6, ['###', '#..', '#..']],
  ['large corner, open bottom left', 6, ['###', '..#', '..#']],
  ['large corner, open top right', 6, ['#..', '#..', '###']],
  ['large corner, open top left', 6, ['..#', '..#', '###']],
  ['hook, foot right', 5, ['#.', '#.', '##']],
  ['hook, foot left', 5, ['.#', '.#', '##']],
  ['hook, head right', 5, ['##', '#.', '#.']],
  ['hook, head left', 5, ['##', '.#', '.#']],
  ['long hook, up at the left', 1, ['#..', '###']],
  ['long hook, up at the right', 1, ['..#', '###']],
  ['long hook, down at the left', 1, ['###', '#..']],
  ['long hook, down at the right', 1, ['###', '..#']],
  ['tee, pointing down', 7, ['###', '.#.']],
  ['tee, pointing up', 7, ['.#.', '###']],
  ['tee, pointing right', 7, ['#.', '##', '#.']],
  ['tee, pointing left', 7, ['.#', '##', '.#']],
  ['step, down to the right', 3, ['##.', '.##']],
  ['step, down to the left', 3, ['.##', '##.']],
  ['step, right then down', 4, ['#.', '##', '.#']],
  ['step, left then down', 4, ['.#', '##', '#.']],
];

/**
 * @typedef {object} Spot One place a shape can lie: its top left corner, and the squares it covers.
 * @property {number} row
 * @property {number} col
 * @property {number} lo
 * @property {number} hi
 */

/** The bit of a square in its half of the cloth. */
const bit = (row, col) => 1 << ((row % 4) * SIZE + col);

export const SHAPES = DRAWN.map(([name, fabric, rows]) => {
  const cells = rows.flatMap((line, r) => [...line].flatMap((mark, c) => (mark === '#' ? [[r, c]] : [])));
  const height = rows.length;
  const width = rows[0].length;
  /** @type {Spot[]} Every place on a bare cloth, top left first. */
  const spots = [];
  for (let row = 0; row + height <= SIZE; row++)
    for (let col = 0; col + width <= SIZE; col++) {
      let lo = 0;
      let hi = 0;
      for (const [r, c] of cells) {
        if (row + r < 4) lo |= bit(row + r, col + c);
        else hi |= bit(row + r, col + c);
      }
      spots.push({ row, col, lo, hi });
    }
  return { name, fabric, cells, width, height, spots };
});

const COLUMN = 0x01010101;
const ROW = 0xff;

/** The cloth's masks, `[lo, hi]`. */
export function masksOf(/** @type {number[]} */ cells) {
  let lo = 0;
  let hi = 0;
  for (let i = 0; i < 32; i++) {
    if (cells[i]) lo |= 1 << i;
    if (cells[i + 32]) hi |= 1 << i;
  }
  return [lo, hi];
}

/** The masks with every full row and column taken off, both at once. */
export function cleared(/** @type {number} */ lo, /** @type {number} */ hi) {
  let offLo = 0;
  let offHi = 0;
  for (let r = 0; r < 4; r++) {
    const row = ROW << (r * SIZE);
    if ((lo & row) === row) offLo |= row;
    if ((hi & row) === row) offHi |= row;
  }
  // A column is full when it is set in all eight rows: fold the two halves, then the four rows, onto one.
  let both = lo & hi;
  both &= both >>> 16;
  both &= both >>> 8;
  both &= ROW;
  if (both) {
    const columns = Math.imul(both, COLUMN);
    offLo |= columns;
    offHi |= columns;
  }
  return [lo & ~offLo, hi & ~offHi];
}

/** Whether a shape lies on bare cloth at a row and column; off the edge it does not. */
export function fits(/** @type {number[]} */ cells, /** @type {number} */ shape, /** @type {number} */ row, /** @type {number} */ col) {
  return SHAPES[shape].cells.every(([r, c]) => {
    const y = row + r;
    const x = col + c;
    return y >= 0 && y < SIZE && x >= 0 && x < SIZE && cells[y * SIZE + x] === 0;
  });
}

/** Every place on this cloth where a shape fits. */
export function spotsFor(/** @type {number[]} */ cells, /** @type {number} */ shape) {
  const [lo, hi] = masksOf(cells);
  return SHAPES[shape].spots.filter((s) => !(s.lo & lo) && !(s.hi & hi));
}

/** The full rows and columns of a cloth, by number. */
export function fullLines(/** @type {number[]} */ cells) {
  const across = Array.from({ length: SIZE }, (_, i) => i);
  return {
    rows: across.filter((r) => across.every((c) => cells[r * SIZE + c])),
    cols: across.filter((c) => across.every((r) => cells[r * SIZE + c])),
  };
}

/** The squares, by index, that a set of full rows and columns covers, each once. */
export function squaresOf({ rows, cols }) {
  const squares = new Set();
  for (let i = 0; i < SIZE; i++) {
    for (const r of rows) squares.add(r * SIZE + i);
    for (const c of cols) squares.add(i * SIZE + c);
  }
  return [...squares];
}

/** A cloth with a shape sewn on under `value`. It must fit. */
export function sewn(/** @type {number[]} */ cells, /** @type {number} */ shape, /** @type {number} */ row, /** @type {number} */ col, /** @type {number} */ value) {
  const next = cells.slice();
  for (const [r, c] of SHAPES[shape].cells) next[(row + r) * SIZE + col + c] = value;
  return next;
}
