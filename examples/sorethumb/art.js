// The drawings: fists in a row, and the thumb that sticks out of them. Cartoon gloves with a thick outline, 100 wide and
// 100 high for a fist; a thumb that is up stands 74 higher.
const INK = '#08240c';
const line = `stroke="${INK}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"`;

const fingers = [
  [14, 78],
  [33, 82],
  [52, 78],
  [71, 70],
]
  .map(([y, x]) => `<rect x="38" y="${y}" width="${x - 26}" height="21" rx="10.5" fill="#fff" ${line}/>`)
  .join('');
const palm = `<path d="M10 40Q10 14 34 14H52V92H34Q10 92 10 68z" fill="#fff" ${line}/>`;
const folded = `<path d="M22 44Q24 28 40 30L62 36Q74 40 70 50Q67 58 56 55L42 52Q34 62 24 60z" fill="#fff" ${line}/>`;
const up =
  `<path d="M14 34Q2 -6 8 -38Q14 -66 36 -64Q60 -62 60 -34Q60 0 50 34Q32 46 14 34z" fill="#ff3d2e" ${line}/>` +
  '<path d="M12 -30Q14 -50 26 -57Q18 -30 24 20Q18 20 17 14Q10 -10 12 -30z" fill="#ff9a86"/>' +
  `<path d="M29 -50Q45 -58 52 -44Q56 -30 50 -18Q40 -12 32 -18Q24 -34 29 -50z" fill="#ffe3dc" ${line}/>`;

const PARSER = new DOMParser();
function svg(viewBox, inside, name) {
  const made = PARSER.parseFromString(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" class="${name}" aria-hidden="true">${inside}</svg>`, 'image/svg+xml').documentElement;
  return document.importNode(made, true);
}

/** A fist like any other. */
export const fist = () => svg('4 8 92 92', palm + fingers + folded, 'fist');
/** The one whose thumb is up. The thumb is a group of its own, so that it can pop out. */
export const thumb = () => svg('0 -72 100 172', `${palm}<g class="up">${up}</g><path d="M12 36Q30 48 52 34V92H34Q10 92 10 68V40z" fill="#fff"/><path d="M10 40V68Q10 92 34 92H46" fill="none" ${line}/>${fingers}`, 'thumb');

/** A row of fists, with a thumb at `at` when it is given. */
export function row(count, at = -1) {
  const made = document.createElement('div');
  made.className = 'fists';
  for (let i = 0; i < count; i++) made.append(i === at ? thumb() : fist());
  return made;
}
