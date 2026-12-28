// The small pictures of dice, drawn as SVG: the six faces and the five dice each box asks for.
const SVG = 'http://www.w3.org/2000/svg';
const at = [[], [[0, 0]], [[-1, -1], [1, 1]], [[-1, -1], [0, 0], [1, 1]], [[-1, -1], [1, -1], [-1, 1], [1, 1]], [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]]];

const el = (tag, props) => {
  const node = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(props)) node.setAttribute(name, value);
  return node;
};

/** What each box asks for: numbers, and 0 for a die that may show anything. */
const ASKS = { trio: [3, 3, 3, 0, 0], quartet: [4, 4, 4, 4, 0], trio_duo: [5, 5, 5, 2, 2], short_run: [1, 2, 3, 4, 0], long_run: [1, 2, 3, 4, 5], five_bones: [6, 6, 6, 6, 6], anything: [0, 0, 0, 0, 0] };

/** Some dice in a row, for the eye alone: what they mean is said in words beside them. */
export function diceRow(numbers, marked = () => false) {
  const svg = el('svg', { viewBox: `0 0 ${numbers.length * 11 - 1} 10`, 'aria-hidden': 'true', class: 'dice' });
  numbers.forEach((n, i) => {
    const x = i * 11;
    svg.append(el('rect', { x: x + 0.5, y: 0.5, width: 9, height: 9, rx: 1.8, class: marked(i) ? 'die marked' : n ? 'die' : 'die any' }));
    for (const [dx, dy] of at[n]) svg.append(el('circle', { cx: x + 5 + dx * 2.35, cy: 5 + dy * 2.35, r: n === 1 ? 1.5 : 1.15, class: 'pip' }));
  });
  return svg;
}

export const pictureOf = ({ id, face }) => diceRow(face ? [face] : ASKS[id]);
