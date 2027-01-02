// The size and the lines of a word on its card. Every card is meant to give the same light: a word is made no larger than
// uses a set amount of ink, whatever its length, so that a face lit by the phone looks the same for everybody.

/**
 * @param {string} text
 * @param {{ width: number, height: number, ink?: number }} space `ink` is the most, in square pixels: size times size times width at 1 pixel
 * @param {(text: string) => number} measure the width of a text at 1 pixel
 * @param {number} line the height of a line at 1 pixel
 */
export function fit(text, { width, height, ink = Infinity }, measure, line) {
  const words = text.split(' ').filter(Boolean);
  let best = { size: 0, lines: [text] };
  for (let count = 1; count <= Math.min(4, words.length); count++) {
    for (const lines of breaks(words, count)) {
      const size = Math.min(height / (count * line), width / Math.max(...lines.map(measure)));
      if (size > best.size * 1.001) best = { size, lines };
    }
  }
  return { ...best, size: Math.min(best.size, Math.sqrt(ink / measure(text))) };
}

/** Every way to put the words on `count` lines, in their order. */
function* breaks(words, count) {
  if (count === 1) return void (yield [words.join(' ')]);
  for (let first = 1; first <= words.length - count + 1; first++)
    for (const rest of breaks(words.slice(first), count - 1)) yield [words.slice(0, first).join(' '), ...rest];
}
