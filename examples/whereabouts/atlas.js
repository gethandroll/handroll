// Unpacks the map in places.js and lines-*.js into shapes of longitude and latitude.
import { LAKES, OPEN, PLACES } from './places.js';
import lines1 from './lines-1.js';
import lines2 from './lines-2.js';
import lines3 from './lines-3.js';
import lines4 from './lines-4.js';
import lines5 from './lines-5.js';
import lines6 from './lines-6.js';

const DIGITS = '#!%&()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[]^_abcdefghijklmnopqrstuvwxyz{';
const HALF = DIGITS.length / 2;
const VALUE = new Uint8Array(128);
for (let i = 0; i < DIGITS.length; i++) VALUE[DIGITS.charCodeAt(i)] = i;

/** A packed line: x, y, x, y in degrees. Each number is a step from the one before, in thousandths, its lowest digit first. */
export function unpack(text) {
  const out = [];
  const at = [0, 0];
  let n = 0;
  let scale = 1;
  let axis = 0;
  for (let i = 0; i < text.length; i++) {
    const v = VALUE[text.charCodeAt(i)];
    n += (v % HALF) * scale;
    scale *= HALF;
    if (v >= HALF) continue;
    at[axis] += n % 2 ? -(n + 1) / 2 : n / 2;
    out.push(at[axis] / 1000);
    axis = 1 - axis;
    n = 0;
    scale = 1;
  }
  return out;
}

const rows = (text) => text.trim().split('\n');
/** Every line of the map, as x, y, x, y. A border is one line, in the shapes on both its sides. */
export const lines = [lines1, lines2, lines3, lines4, lines5, lines6].flatMap(rows).map(unpack);
/** How many shapes each line is in: 1 is a coast, 2 a border. */
export const uses = new Uint8Array(lines.length);

function ring(numbers) {
  const out = [];
  for (const text of numbers.split(' ')) {
    const n = Number(text);
    const line = lines[n < 0 ? ~n : n];
    uses[n < 0 ? ~n : n]++;
    // A line starts where the one before it ended, so that point is not repeated.
    if (n < 0) for (let i = line.length - (out.length ? 4 : 2); i >= 0; i -= 2) out.push(line[i], line[i + 1]);
    else for (let i = out.length ? 2 : 0; i < line.length; i += 2) out.push(line[i], line[i + 1]);
  }
  return out;
}
/** Polygons, each a list of rings: its outline, then its holes. */
const shape = (text) => text.split(';').map((polygon) => polygon.split(',').map(ring));
const point = (text) => text.split(' ').map(Number);

export const places = rows(PLACES).map((row) => {
  const [code, name, region, un, at, shapes] = row.split('|');
  return { code, name, region, un: un === 'un', at: point(at), shape: shape(shapes) };
});
export const open = rows(OPEN).map((row) => {
  const [code, name, claims, at, shapes] = row.split('|');
  return { code, name, claims: claims.split(' '), at: point(at), shape: shape(shapes) };
});
export const lakes = rows(LAKES).map(unpack);
