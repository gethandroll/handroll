// The time worked, punched through the card: each digit is five holes wide and seven high. A place that could be
// punched and is not shows as a faint printed ring, as on the card before the clock has been at it.
const SHAPES = {
  0: '01110 10001 10011 10101 11001 10001 01110',
  1: '00100 01100 00100 00100 00100 00100 01110',
  2: '01110 10001 00001 00110 01000 10000 11111',
  3: '11111 00010 00100 00010 00001 10001 01110',
  4: '00010 00110 01010 10010 11111 00010 00010',
  5: '11111 10000 11110 00001 00001 10001 01110',
  6: '00110 01000 10000 11110 10001 10001 01110',
  7: '11111 00001 00010 00100 01000 01000 01000',
  8: '01110 10001 10001 01110 10001 10001 01110',
  9: '01110 10001 10001 01111 00001 00010 01100',
};
const SVG = 'http://www.w3.org/2000/svg';
const make = (tag, attributes) => {
  const el = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
  return el;
};

/** A picture of a length such as "7:30". The words for it are the caller's. */
export function punched(text) {
  const holes = [];
  let x = 0;
  for (const letter of text) {
    if (letter === ':') {
      for (const y of [2, 4]) holes.push([x, y, 'hole colon']);
      x += 2;
      continue;
    }
    [...SHAPES[letter].replaceAll(' ', '')].forEach((on, i) => holes.push([x + (i % 5), Math.floor(i / 5), on === '1' ? 'hole' : 'ring']));
    x += 6;
  }
  const svg = make('svg', { viewBox: `-0.5 -0.5 ${x - 1} 7`, class: 'punched', 'aria-hidden': 'true' });
  for (const [cx, cy, kind] of holes) {
    svg.append(make('circle', { cx, cy, r: kind === 'ring' ? 0.3 : 0.41, class: kind }));
    if (kind !== 'ring') svg.append(make('path', { d: `M${cx - 0.36} ${cy - 0.02}a.36 .36 0 0 1 .72 0a.4 .3 0 0 0-.72 0z`, class: `edge${kind.slice(4)}` }));
  }
  return svg;
}
