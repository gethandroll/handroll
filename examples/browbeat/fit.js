// The largest size at which a card's words fill a space, and where its lines break. Words are never cut, save one so long
// that it would be unreadable in one piece, as in a language written without spaces.

/** Letters in a row that are cut into lines when nothing else breaks them. */
const UNBROKEN = 18;

function piecesOf(text) {
  return text
    .split(' ')
    .filter(Boolean)
    .flatMap((word) => {
      const letters = [...new Intl.Segmenter().segment(word)].map((s) => s.segment);
      if (letters.length <= UNBROKEN) return [{ word, gap: ' ' }];
      const size = Math.ceil(letters.length / Math.ceil(letters.length / 12));
      return Array.from({ length: Math.ceil(letters.length / size) }, (_, i) => {
        const part = letters.slice(i * size, (i + 1) * size).join('');
        const broken = (i + 1) * size < letters.length && /\p{Script=Latin}$/u.test(part);
        return { word: part, gap: i ? '' : ' ', broken };
      });
    });
}

/**
 * @param {string} text
 * @param {{ width: number, height: number, most?: number }} space `most` is the largest size.
 * @param {(text: string) => number} measure the width of a text at 1 pixel
 * @param {number} line the height of a line at 1 pixel
 */
export function fit(text, { width, height, most = Infinity }, measure, line) {
  const pieces = piecesOf(text);
  let best = { size: 0, lines: [text] };
  for (let count = 1; count <= Math.min(4, pieces.length); count++) {
    for (const lines of breaks(pieces, count)) {
      const size = Math.min(most, height / (count * line), width / Math.max(...lines.map(measure)));
      if (size > best.size * 1.001) best = { size, lines };
    }
  }
  return best;
}

/** Every way to put the pieces on `count` lines, in their order. A long card has at most eight, so there are few. */
function* breaks(pieces, count) {
  if (count === 1) return void (yield [join(pieces)]);
  for (let first = 1; first <= pieces.length - count + 1; first++)
    for (const rest of breaks(pieces.slice(first), count - 1)) yield [join(pieces.slice(0, first)), ...rest];
}
/** A cut in the middle of a word shows as a hyphen at the end of its line. */
const join = (pieces) => pieces.map(({ word, gap }, i) => (i ? gap : '') + word).join('') + (pieces.at(-1).broken ? '-' : '');
