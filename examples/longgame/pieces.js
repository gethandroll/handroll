// The chess set and the eight players, drawn here in flat blocks. Each side of the set has a body, an edge and a trim,
// which app.css colours, so one shape serves both.
const NS = 'http://www.w3.org/2000/svg';

const FOOT = '<path class="body" d="M9 38h30l2.5 6h-35z"/>';
const SHAPES = {
  p: `<path class="body" d="M18.5 22h11L33 38H15z"/><circle class="body" cx="24" cy="14.5" r="8"/><path class="body" d="M12 38h24l2.5 6h-29z"/><path class="trim" d="M17.5 27h13"/>`,
  r: `<path class="body" d="M10 5h7.5v5h3.2V5h6.6v5h3.2V5H38v13l-4.5 4.5V38h-19V22.5L10 18z"/>${FOOT}<path class="trim" d="M15 22.5h18M20 38v-7a4 4 0 0 1 8 0v7"/>`,
  n: `<path class="body" d="M14 38c0-7 3.5-10 8-14.5l-7 2.8-5.5-.8L7 19.8 17.5 8.5V3l6 4C33 8 39 16 39 26.500V38z"/>${FOOT}<circle class="dot" cx="20.5" cy="14.8" r="2"/><path class="trim" d="M27.5 12.500c4.5 3 6 8 5.8 13.5"/>`,
  b: `<circle class="body" cx="24" cy="6" r="3.6"/><path class="body" d="M24 9c-8 5-11.5 11-11.5 17 0 4 1.5 7 3.5 9l-2 3h20l-2-3c2-2 3.5-5 3.5-9 0-6-3.5-12-11.5-17z"/>${FOOT}<path class="trim" d="M29 14.5 21.5 24M17 33h14"/>`,
  q: `<path class="body" d="M5 12.5 14 38h20l9-25.5-9 8L30.5 7 24 18.5 17.5 7 14 20.500z"/><circle class="body" cx="5.5" cy="11" r="3.3"/><circle class="body" cx="17.5" cy="6" r="3.3"/><circle class="body" cx="30.5" cy="6" r="3.3"/><circle class="body" cx="42.5" cy="11" r="3.3"/>${FOOT}<path class="trim" d="M14.5 31.500h19"/>`,
  k: `<path class="body" d="M20.7 2h6.600v4.200h4.200v6.300h-4.200V18h-6.600v-5.500h-4.200V6.200h4.200z"/><path class="body" d="M8 17h12l4 4 4-4h12l-3.5 21h-25z"/>${FOOT}<path class="trim" d="M12.5 31.500h23"/>`,
};

function svg(inside, box = '0 0 48 48') {
  const el = document.createElementNS(NS, 'svg');
  el.setAttribute('viewBox', box);
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = inside; // only ever the drawings of this file
  return el;
}

/** A piece by its letter as a position writes it: 'N' is a white knight, 'n' a black one. */
export function pieceEl(letter) {
  const el = svg(SHAPES[letter.toLowerCase()]);
  el.classList.add('piece', letter < 'a' ? 'white' : 'black');
  return el;
}

const eyes = (y, apart, r = 3) => `<circle cx="${24 - apart}" cy="${y}" r="${r}" fill="#1b1033"/><circle cx="${24 + apart}" cy="${y}" r="${r}" fill="#1b1033"/>`;
/** Each player's face, on a tile of its own colour. */
const FACES = {
  chick: ['#ff8a00', `<circle cx="24" cy="28" r="17" fill="#ffe14a"/><path d="M20 12l4-7 4 7z" fill="#ffe14a"/>${eyes(24, 7)}<path d="M17 30h14l-7 7z" fill="#ff4b1f"/>`],
  cow: ['#00a86b', `<path d="M12 4c-6 6-4 13 1 16l5-4zM36 4c6 6 4 13-1 16l-5-4z" fill="#1b1033"/><path d="M13 13h22l-3 24-8 5-8-5z" fill="#fff"/><path d="M13 18 3 21l9 6zM35 18l10 3-9 6z" fill="#ffc2dd"/>${eyes(23, 6)}<path d="M20 33h8l-4 13z" fill="#ff4f9a"/>`],
  duck: ['#ffe14a', `<circle cx="24" cy="21" r="16" fill="#00a86b"/><path d="M9 30h30l3 14H6z" fill="#fff"/>${eyes(17, 7)}<path d="M11 25c8-5 18-5 26 0 3 6-5 9-13 9s-16-3-13-9z" fill="#ff7a00"/>`],
  hare: ['#ff4f9a', `<path d="M12 2h9v22h-9zM27 2h9v22h-9z" fill="#fff"/><path d="M15 6h3v15h-3zM30 6h3v15h-3z" fill="#ff4f9a"/><circle cx="24" cy="30" r="15" fill="#fff"/>${eyes(27, 6.5)}<path d="M21 33h6l-3 3.500z" fill="#ff4b1f"/><path d="M21 38h6v5h-6z" fill="#c8f031"/>`],
  badger: ['#1fb6ff', `<circle cx="10" cy="13" r="6" fill="#1b1033"/><circle cx="38" cy="13" r="6" fill="#1b1033"/><path d="M8 12h32l-6 24-10 9-10-9z" fill="#fff"/><path d="M12 12h9l1 21-6 1zM36 12h-9l-1 21 6 1z" fill="#1b1033"/><circle cx="18" cy="22" r="2.6" fill="#fff"/><circle cx="30" cy="22" r="2.6" fill="#fff"/><path d="M19 37h10l-5 6z" fill="#ff4f9a"/>`],
  fox: ['#4a2bff', `<path d="M5 4l15 12H28L43 4l-3 24-16 17L8 28z" fill="#ff5a1f"/><path d="M8 28l12-4 4 12 4-12 12 4-16 17z" fill="#fff"/>${eyes(23, 8, 2.8)}<path d="M20 40h8l-4 5z" fill="#1b1033"/>`],
  heron: ['#ff4b1f', `<path d="M30 3 45 1 33 11z" fill="#1b1033"/><circle cx="26" cy="15" r="11" fill="#dff3ff"/><path d="M22 22h13v24H22z" fill="#dff3ff"/><path d="M19 11 1 27l20-7z" fill="#ffe14a"/><circle cx="24" cy="13" r="3" fill="#1b1033"/><path d="M27 30h8v4h-8zM27 38h8v4h-8z" fill="#1fb6ff"/>`],
  owl: ['#1b1033', `<path d="M6 6l12 6h12l12-6v24c0 9-8 15-18 15S6 39 6 30z" fill="#8b5cff"/><circle cx="15.5" cy="21" r="9.5" fill="#fff"/><circle cx="32.5" cy="21" r="9.5" fill="#fff"/><circle cx="16.5" cy="21" r="5" fill="#1b1033"/><circle cx="31.5" cy="21" r="5" fill="#1b1033"/><path d="M20 26h8l-4 9z" fill="#ffc400"/>`],
};
export function faceEl(name) {
  const [tile, face] = FACES[name];
  const el = svg(`<path fill="${tile}" d="M0 0h48v48H0z"/>${face}`);
  el.classList.add('face');
  return el;
}
