// What a picture is made of, and the look the app takes at one before anybody stitches it: Handroll's own and those
// drawn for the owner alike.
import { BARE, LEVELS, OPEN, STITCHED, cluesOf, levelOf, measure } from './logic.js';

/** The threads every picture may use, by letter. */
export const THREADS = {
  R: '#e5232e',
  E: '#a3121f',
  O: '#ff7a1a',
  Y: '#ffc800',
  H: '#e0962a',
  S: '#ffb98a',
  C: '#7a3d1c',
  L: '#93d814',
  G: '#1f9d3a',
  D: '#0b6638',
  T: '#00a59a',
  A: '#35c0ff',
  B: '#1f56ff',
  N: '#1b1464',
  U: '#c08bff',
  V: '#7a35e0',
  M: '#d1006c',
  P: '#ff6fb5',
  W: '#ffffff',
  K: '#17122e',
};
export const LEAST = 5;
export const MOST = 25;

const HEX = /^#[0-9a-f]{6}$/i;
const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const alike = (a, b) => Math.hypot(...channels(a).map((v, i) => v - channels(b)[i])) < 40;

/** "3", "3 and 5" or "3 to 6, 9 and 12", counted from one. */
function places(list) {
  const spans = [];
  for (const at of [...new Set(list)].sort((a, b) => a - b)) {
    const last = spans.at(-1);
    if (last && last[1] === at - 1) last[1] = at;
    else spans.push([at, at]);
  }
  const words = spans.flatMap(([a, b]) => (b - a === 1 ? [`${a + 1}`, `${b + 1}`] : [a === b ? `${a + 1}` : `${a + 1} to ${b + 1}`]));
  return words.length < 2 ? words.join() : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
}
const named = (word, list) => `${word}${new Set(list).size > 1 ? 's' : ''} ${places(list)}`;

/** A picture ready for the page, from rows known to be good. */
export function cut({ id, name, by, rows, level, colours = THREADS, ground }) {
  const letters = rows.flatMap((row) => [...row]);
  const squares = letters.map((letter) => (letter !== '.' && letter === letter.toUpperCase() ? STITCHED : BARE));
  const [w, h] = [rows[0].length, rows.length];
  return { id, name, by, w, h, letters, squares, colours, ground, level, clues: cluesOf(w, h, squares), stitches: squares.filter((s) => s === STITCHED).length };
}

/**
 * Looks at a picture as it is written: `rows`, a letter for each square, where a capital is a stitch, a small letter a
 * trimming sewn on at the end and a dot bare cloth. Gives `{ picture }`, ready to play, or `{ why }`: one or two sentences
 * on what is wrong and what would put it right.
 */
export function look({ id, name, rows, cloth = 'Y', threads = {}, by }) {
  const refuse = (why) => ({ why });
  if (typeof name !== 'string' || !name.trim()) return refuse('It has no name. Give it one: it is shown once the picture is finished.');
  if (!Array.isArray(rows) || rows.some((row) => typeof row !== 'string')) return refuse('It has no rows. Write each row as text, one letter for each square.');
  const h = rows.length;
  const w = [...(rows[0] ?? '')].length;
  if (h < LEAST || h > MOST) return refuse(`It is ${h} row${h === 1 ? '' : 's'} high. A picture is ${LEAST} to ${MOST} squares each way.`);
  if (w < LEAST || w > MOST) return refuse(`It is ${w} square${w === 1 ? '' : 's'} wide. A picture is ${LEAST} to ${MOST} squares each way.`);
  const odd = rows.findIndex((row) => [...row].length !== w);
  if (odd >= 0) return refuse(`Row ${odd + 1} has ${[...rows[odd]].length} squares and row 1 has ${w}. Make every row as long as the first.`);

  const colours = { ...THREADS };
  for (const [letter, colour] of Object.entries(threads ?? {})) {
    if (!/^[A-Z]$/.test(letter)) return refuse(`“${letter}” cannot name a thread. Use one capital letter.`);
    if (!HEX.test(colour)) return refuse(`Thread ${letter} is “${colour}”. Write a colour as # and six digits, like #d1006c.`);
    colours[letter] = colour.toLowerCase();
  }
  const ground = HEX.test(cloth) ? cloth.toLowerCase() : Object.hasOwn(colours, cloth) ? colours[cloth] : null;
  if (!ground) return refuse(`The cloth is “${cloth}”. Give it a thread’s letter or a colour like #ffd400.`);

  const letters = rows.flatMap((row) => [...row]);
  for (const [i, letter] of letters.entries()) {
    if (letter === '.') continue;
    const thread = /^[a-z]$/i.test(letter) ? letter.toUpperCase() : '';
    const where = `row ${Math.floor(i / w) + 1}, square ${(i % w) + 1}`;
    if (!Object.hasOwn(colours, thread)) return refuse(`There is “${letter}” in ${where}, and no thread of that name. Use ${Object.keys(colours).join(' ')}, or add it to threads.`);
    if (letter === thread && alike(colours[thread], ground)) return refuse(`Thread ${thread} in ${where} is the colour of the cloth, so it would not be seen. Change one of the two.`);
  }
  const picture = cut({ id, name: name.trim(), by, rows, colours, ground });
  if (picture.stitches * 5 < w * h)
    return refuse(`Only ${picture.stitches} of its ${w * h} squares are stitched, which leaves too little to work out. Stitch at least one in five.`);
  const work = measure(w, h, picture.clues);
  if (work.left) {
    const open = work.squares.flatMap((s, i) => (s === OPEN ? [i] : []));
    const [ys, xs] = [open.map((i) => Math.floor(i / w)), open.map((i) => i % w)];
    return refuse(
      `It cannot be finished without a guess: the numbers leave ${open.length} squares undecided, in ${named('row', ys)}, ${named('column', xs)}. Stitch or clear one or two of those squares, so that the two halves differ, and it is looked at again.`,
    );
  }
  return { picture: { ...picture, level: levelOf(work.effort, w, h), effort: work.effort } };
}

/** The sentence kept with a drawn picture, for whoever drew it. */
export const verdict = ({ picture, why }) =>
  picture ? `Ready to stitch: ${picture.w} by ${picture.h}, ${LEVELS[picture.level].name}, and no guess needed.` : `Not ready. ${why}`;
