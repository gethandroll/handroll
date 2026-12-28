// The dates and years, in thick figures drawn for this app: each is a line 22 wide in a box 60 by 100.
const SHAPES = [
  'M30 11a19 19 0 0 1 19 19v40a19 19 0 0 1-38 0v-40a19 19 0 0 1 19-19z',
  'M6 24 27 13V100',
  'M11 36v-6a19 19 0 0 1 38 0c0 13-7 21-14 30L15 86v3H54',
  'M8 11H47L27 43h3a20 20 0 1 1-20 26',
  'M39 100V12L12 70H58',
  'M51 11H17L14 46c5-3 9-4 15-4a20 23 0 1 1-19 32',
  'M44 7 14 57M30 48a19 20 0 1 1-.1 0z',
  'M6 11H48L22 100',
  'M30 11a15 16 0 1 1-.1 0zM30 48a19 20 0 1 1-.1 0z',
  'M16 93 46 43M30 12a19 20 0 1 1-.1 0z',
];
const NARROW = { 1: 40 };

/** A number as a drawing, hidden from a screen reader: the date is said in words beside it. */
export function figures(text) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  let x = 0;
  for (const n of String(text)) {
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', SHAPES[n]);
    path.setAttribute('transform', `translate(${x})`);
    svg.append(path);
    x += (NARROW[n] ?? 60) + 5;
  }
  svg.setAttribute('viewBox', `0 0 ${x - 5} 100`);
  svg.setAttribute('class', 'figures');
  svg.setAttribute('aria-hidden', 'true');
  return svg;
}
