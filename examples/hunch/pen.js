// The marks, drawn as a hand draws them: three of each, a little different, so that a row of rings is not one ring stamped.

const RINGS = ['M66 13C44 5 15 14 9 41 3 70 22 94 51 93c28-1 45-21 42-47C90 24 74 10 52 9', 'M35 11C14 21 4 47 13 69c9 21 34 29 56 19 22-11 31-37 21-58C81 11 57 3 33 13', 'M78 20C60 4 31 5 16 25 1 46 7 77 30 89c23 11 52 3 62-21C101 45 89 19 66 11'];
const RIGHT = ['M12 90c24 3 48 2 75-1M71 75c6 4 12 9 17 14-6 4-11 8-16 14', 'M11 91c25-3 50 0 76-1M72 76c5 5 10 9 16 13-6 5-12 9-17 13', 'M13 89c22 2 50 3 74 0M70 77c7 3 13 8 18 12-6 5-10 9-15 15'];
const STRIKES = ['M12 66C33 55 58 45 89 36', 'M10 60c26-6 52-9 81-19', 'M13 69C37 52 63 47 88 33'];

const path = (d) => `<path pathLength="1" d="${d}"/>`;
const way = (d) => `<g transform="matrix(-1 0 0 1 100 0)">${path(d)}</g>`;
/** The drawing of a mark. `n` picks one of the three hands; `<>` is two arrows, as a key may carry. */
const DRAWN = {
  '=': (n) => path(RINGS[n % 3]),
  '>': (n) => path(RIGHT[n % 3]),
  '<': (n) => way(RIGHT[n % 3]),
  '<>': () => path('M14 89h72M72 76c5 4 10 8 15 13-5 4-10 8-14 13M28 76c-5 4-10 8-15 13 5 4 10 8 14 13'),
  '-': (n) => path(STRIKES[n % 3]),
  dots: () => path('M22 60v.1') + path('M50 60v.1') + path('M78 60v.1'),
};

/** A mark as an SVG element; a screen reader is told in words beside it. */
export function pen(mark, n = 0) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('pen');
  svg.innerHTML = DRAWN[mark](n);
  return svg;
}
