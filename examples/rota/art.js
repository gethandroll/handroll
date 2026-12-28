// Everything drawn: the playing pieces, the chores, the patterns and the small signs. Flat shapes in the board's own colours
// and no outlines anywhere. The drawings are fixed text in this file; nothing from a record is ever put into one.

const NS = 'http://www.w3.org/2000/svg';
const made = new Map();
/** An `<svg>` from a drawing here, `size` being the length of its square. It is a picture beside words, so it is hidden from readers. */
export function draw(art, { size = 64, name = '' } = {}) {
  if (!made.has(art)) {
    const box = document.createElement('template');
    box.innerHTML = `<svg xmlns="${NS}" viewBox="0 0 ${size} ${size}" aria-hidden="true" focusable="false">${art}</svg>`;
    made.set(art, box.content.firstChild);
  }
  const svg = made.get(art).cloneNode(true);
  if (name) svg.setAttribute('class', name);
  return svg;
}

// ---- pieces: a colour and a shape each, and every shape has a face of its own ----

/** In the order they are given out: green, the ground of the first screen, comes last. */
export const COLOURS = { red: 'Red', blue: 'Blue', yellow: 'Yellow', pink: 'Pink', orange: 'Orange', violet: 'Violet', sky: 'Sky', green: 'Green' };
const eye = (x, y, r = 5, dx = 1, dy = 1) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff"/><circle cx="${x + dx}" cy="${y + dy}" r="${r * 0.52}" fill="#0b0b12"/>`;
const smile = (x, y, w, h) => `<path d="M${x - w} ${y}h${2 * w}a${w} ${h} 0 0 1-${2 * w} 0z" fill="#0b0b12"/>`;
const SHAPE = {
  round: [`<circle cx="32" cy="30" r="25"/>`, eye(24, 26, 6) + eye(41, 26, 6) + smile(32.5, 36, 9, 9)],
  square: [`<path d="M9 8h46v45H9z"/>`, eye(22, 25, 6, -1, 1.5) + eye(42, 25, 6, -1, 1.5) + `<path d="M20 38h24v7H20z" fill="#fff"/><path d="M27.5 38h1.6v7h-1.6zM35 38h1.6v7H35z" fill="#0b0b12"/>`],
  triangle: [`<path d="M32 3 60 54H4z"/>`, eye(25, 34, 5, 1, -1) + eye(39, 34, 5, 1, -1) + `<ellipse cx="32" cy="45" rx="4.2" ry="4.8" fill="#0b0b12"/>`],
  star: [`<path d="m32 1 8.6 17.8 19.4 2.7-14.1 13.6 3.5 19.4L32 45.3 14.6 54.5 18.1 35.1 4 21.5l19.4-2.7z"/>`, eye(26, 26, 4.6) + `<path d="M35 26.5q4-4.5 8 0" fill="none" stroke="#0b0b12" stroke-width="2.6" stroke-linecap="round"/>` + smile(32.5, 34, 6, 6)],
  flower: [`<circle cx="32" cy="14" r="12"/><circle cx="48.5" cy="26" r="12"/><circle cx="42.5" cy="44" r="12"/><circle cx="21.5" cy="44" r="12"/><circle cx="15.5" cy="26" r="12"/><circle cx="32" cy="31" r="15"/>`, eye(26, 27, 5, 0, 1.5) + eye(38, 27, 5, 0, 1.5) + `<path d="M24 36q8 10 16 0" fill="none" stroke="#0b0b12" stroke-width="3" stroke-linecap="round"/>`],
  drop: [`<path d="M32 1c7 13 21 19 21 33a21 21 0 0 1-42 0C11 20 25 14 32 1z"/>`, eye(25, 31, 5.5, -1.5, 0) + eye(39, 31, 5.5, -1.5, 0) + `<path d="M26 43h9q4 0 5-4" fill="none" stroke="#0b0b12" stroke-width="3" stroke-linecap="round"/>`],
  hexagon: [`<path d="M18 5h28l15 25-15 25H18L3 30z"/>`, eye(23, 26, 6, 1.5, -1) + eye(41, 26, 6, 1.5, -1) + `<path d="M23 38h18l-3 7H26z" fill="#0b0b12"/><path d="M29 41.5h6V45h-6z" fill="#ff5a5f"/>`],
  arch: [`<path d="M7 56V29a25 25 0 0 1 50 0v27H41v-3a9 9 0 0 0-18 0v3z"/>`, `<rect x="16" y="19" width="32" height="14" rx="7" fill="#fff"/><circle cx="25" cy="26" r="3.4" fill="#0b0b12"/><circle cx="40" cy="26" r="3.4" fill="#0b0b12"/>` + smile(32, 36, 5, 5)],
};
export const SHAPES = { round: 'Ball', square: 'Block', triangle: 'Peak', star: 'Star', flower: 'Flower', drop: 'Drop', hexagon: 'Nut', arch: 'Arch' };
/** A piece. Somebody whose colour or shape is none of these gets the first. */
export function piece({ colour, shape } = {}, name = '') {
  const [body, face] = SHAPE[shape] ?? SHAPE.round;
  const svg = draw(`<g fill="var(--c)">${body}</g>${face}`, { name: `piece ${name}` });
  svg.dataset.c = COLOURS[colour] ? colour : 'red';
  return svg;
}
/** A piece's bare shape, for the pattern behind it. */
const shapeOf = (shape) => (SHAPE[shape] ?? SHAPE.round)[0];

// ---- chores ----

const R = '#f0262b';
const B = '#1f45f5';
const Y = '#ffcf00';
const G = '#3fca1e';
const W = '#fff';
const K = '#0b0b12';
const S = '#5fd0ff';
const P = '#ff7cc0';
const O = '#ff8a1f';
const D = '#c9d3e6'; // a side in shade
/** Each `[its tile's colour, what it is of, the drawing]`. No tile is green: it would sink into the first screen's ground. */
export const PICTURES = {
  dishes: ['pink', 'Dishes', `<circle cx="30" cy="35" r="23" fill="${W}"/><circle cx="30" cy="35" r="14" fill="${D}"/><circle cx="30" cy="35" r="11" fill="${W}"/><circle cx="50" cy="13" r="8" fill="${S}"/><circle cx="58" cy="27" r="4" fill="${S}"/><circle cx="37" cy="7" r="4" fill="${S}"/><path d="M47 11a4 4 0 0 1 4-3" stroke="${W}" stroke-width="2.5" fill="none" stroke-linecap="round"/><path d="M37 44h24v14H37z" fill="${Y}"/><path d="M37 44h24v5H37z" fill="${G}"/>`],
  dishwasher: ['sky', 'Dishwasher', `<path d="M8 5h48v54H8z" fill="${W}"/><path d="M8 5h48v12H8z" fill="${K}"/><circle cx="16" cy="11" r="3" fill="${R}"/><path d="M24 9h16v4H24z" fill="${Y}"/><path d="M13 22h38v32H13z" fill="${B}"/><path d="M17 42a7.5 11 0 0 1 15 0zM32 42a7.5 11 0 0 1 15 0z" fill="${W}"/><path d="M15 42h34v4H15z" fill="${Y}"/><path d="M19 46h3v5h-3zM42 46h3v5h-3z" fill="${Y}"/>`],
  cooking: ['yellow', 'Cooking', `<path d="M10 28h44v20a9 9 0 0 1-9 9H19a9 9 0 0 1-9-9z" fill="${R}"/><path d="M32 28h22v20a9 9 0 0 1-9 9H32z" fill="#c4151d"/><path d="M2 31h8v7H2zM54 31h8v7h-8z" fill="${K}"/><path d="M8 22h48v7H8z" fill="${K}"/><path d="M27 16h10v6H27z" fill="${K}"/><path d="M18 14q-5-5 0-10M46 14q5-5 0-10" stroke="${W}" stroke-width="4" fill="none" stroke-linecap="round"/>`],
  table: ['red', 'Setting the table', `<circle cx="32" cy="32" r="18" fill="${W}"/><circle cx="32" cy="32" r="10.5" fill="${Y}"/><path d="M4 6h3v13h2V6h3v13h2V6h3v16l-4 4v32H8V26l-4-4z" fill="${W}"/><path d="M53 6q8 6 7 26h-3v26h-5V6z" fill="${W}"/>`],
  counter: ['pink', 'Wiping the kitchen', `<path d="M20 26h22l4 8v25H16V34z" fill="${B}"/><path d="M16 38h30v13H16z" fill="${W}"/><path d="M24 16h12v10H24z" fill="${K}"/><path d="M18 5h24v11H18z" fill="${R}"/><path d="M42 7h6v5h-6zM18 16h-4l4 9z" fill="${K}"/><path d="M52 4l8-2v3zM52 9h9v2.5h-9zM52 14l8 3-1 2z" fill="${W}"/><path d="m31 40 1.5 3.5L36 45l-3.5 1.5L31 50l-1.5-3.5L26 45l3.5-1.5z" fill="${Y}"/>`],
  fridge: ['orange', 'Fridge', `<path d="M14 3h36v56H14z" fill="${W}"/><path d="M14 3h36v19H14z" fill="${S}"/><path d="M14 22h36v3H14z" fill="${K}"/><path d="M19 9h4v9h-4zM19 31h4v14h-4z" fill="${K}"/><path d="M33 32h10v10H33z" fill="${Y}"/><path d="M36 9h8v8h-8z" fill="${R}"/><path d="M18 59h6v3h-6zM40 59h6v3h-6z" fill="${K}"/>`],
  shopping: ['violet', 'Shopping', `<circle cx="22" cy="17" r="11" fill="${R}"/><path d="M34 26 41 2h9l-4 24z" fill="${Y}"/><path d="M22 6q0-4 5-5" stroke="${K}" stroke-width="3" fill="none"/><path d="M8 23h48l-4 37H12z" fill="${W}"/><path d="M32 23h24l-4 37H32z" fill="${D}"/><path d="M23 31v5a9 9 0 0 0 18 0v-5" stroke="${B}" stroke-width="5" fill="none"/>`],
  laundry: ['yellow', 'Washing clothes', `<path d="M8 4h48v56H8z" fill="${W}"/><path d="M8 4h48v11H8z" fill="${B}"/><circle cx="48" cy="9.5" r="3" fill="${Y}"/><path d="M13 7.5h14v4H13z" fill="${W}"/><circle cx="32" cy="37" r="18" fill="${K}"/><circle cx="32" cy="37" r="13.5" fill="${S}"/><path d="M18.5 37q6.5-7 13.5 0t13.5 0a13.5 13.5 0 0 1-27 0z" fill="${R}"/>`],
  clothes: ['violet', 'Folding clothes', `<path d="M20 8 3 18l7 14 8-4v29h28V28l8 4 7-14L44 8a12 9 0 0 1-24 0z" fill="${Y}"/><path d="M18 34h28v7H18zM18 47h28v7H18z" fill="${R}"/>`],
  vacuum: ['orange', 'Vacuuming', `<path d="M52 5q9 0 6 12L46 52" stroke="${K}" stroke-width="5" fill="none"/><path d="M32 51h28v9H32z" fill="${K}"/><path d="M4 38a18 18 0 0 1 36 0v13H4z" fill="${B}"/><circle cx="15" cy="52" r="8" fill="${K}"/><circle cx="15" cy="52" r="3" fill="${Y}"/><path d="M22 20q0-15 15-15h16" stroke="${W}" stroke-width="4" fill="none"/><path d="M20 28h13v8H20z" fill="${Y}"/>`],
  mop: ['violet', 'Mopping', `<path d="M42 2h6v36h-6z" fill="${Y}"/><path d="M35 34h20l5 16q-4 4-7.5 0-3.5 4-7.5 0-3.5 4-7.5 0-3.5 4-7.5 0z" fill="${W}"/><path d="M4 32h28l-4 28H8z" fill="${R}"/><path d="M18 32h14l-4 28H18z" fill="#c4151d"/><path d="M4 32a14 13 0 0 1 28 0" stroke="${K}" stroke-width="3" fill="none"/><ellipse cx="18" cy="32" rx="14" ry="4" fill="${S}"/>`],
  bathroom: ['blue', 'Bathroom', `<path d="M4 32h56v8a16 16 0 0 1-16 16H20A16 16 0 0 1 4 40z" fill="${W}"/><path d="M2 29h60v6H2z" fill="${Y}"/><path d="M14 55h6l-3 7h-5zM44 55h6l2 7h-5z" fill="${Y}"/><path d="M50 29V11a6 6 0 0 0-12 0v2" stroke="${W}" stroke-width="5" fill="none"/><path d="M32 13h12v5H32z" fill="${R}"/><circle cx="17" cy="23" r="7" fill="${S}"/><circle cx="27" cy="25" r="5" fill="${S}"/><circle cx="10" cy="26" r="4" fill="${S}"/>`],
  toilet: ['pink', 'Toilet', `<path d="M10 4h20v28H10z" fill="${W}"/><path d="M7 3h26v6H7z" fill="${B}"/><path d="M14 13h7v4h-7z" fill="${K}"/><path d="M10 32h46a20 17 0 0 1-17 18v11H16V48q-6-6-6-16z" fill="${W}"/><path d="M8 29h50v6H8z" fill="${B}"/><path d="M39 50v11h-9V50z" fill="${D}"/><circle cx="50" cy="14" r="8" fill="${Y}"/><circle cx="50" cy="14" r="3" fill="${K}"/>`],
  bins: ['yellow', 'Bins', `<path d="M12 18h40l-4 40H16z" fill="${G}"/><path d="M33 18h19l-4 40H33z" fill="#008f4c"/><path d="M7 11h50v8H7z" fill="${K}"/><path d="M24 5h16v6H24z" fill="${K}"/><path d="M22 26h5l1 24h-4zM37 26h5l-2 24h-4z" fill="${Y}"/><circle cx="19" cy="58" r="5" fill="${K}"/><circle cx="45" cy="58" r="5" fill="${K}"/>`],
  recycling: ['sky', 'Recycling', `<path d="M12 4h8v11q5 4 5 11v12H7V26q0-7 5-11z" fill="${G}"/><path d="M11 2h10v6H11zM7 27h18v7H7z" fill="${W}"/><path d="M31 16h16v24H31z" fill="${R}"/><path d="M31 21h16v7H31z" fill="${W}"/><path d="m45 24 14-12 3 20-8 10z" fill="${Y}"/><path d="M4 36h56l-5 24H9z" fill="${B}"/><path d="M22 43h20v5H22z" fill="${W}"/>`],
  plants: ['red', 'Watering plants', `<path d="M32 40Q30 10 8 8q0 24 24 32z" fill="${G}"/><path d="M32 40Q32 6 52 3q8 25-20 37z" fill="#2fdc86"/><path d="M30 24h4v18h-4z" fill="#006b39"/><path d="M12 38h40v8H12z" fill="${Y}"/><path d="M16 46h32l-4 15H20z" fill="${Y}"/><path d="M32 46h16l-4 15H32z" fill="#e0ad00"/>`],
  dog: ['yellow', 'Walking the dog', `<path d="M5 14 18 8h28l13 6-4 24-7-4H16l-7 4z" fill="${K}"/><path d="M15 14h34v26a17 17 0 0 1-34 0z" fill="${W}"/><path d="M34 14h15v17H34z" fill="${O}"/><circle cx="24" cy="27" r="3.5" fill="${K}"/><circle cx="41" cy="27" r="3.5" fill="${K}"/><path d="M25 37h14l-7 7z" fill="${K}"/><path d="M28 46h9v7a4.5 4.5 0 0 1-9 0z" fill="${R}"/>`],
  pets: ['violet', 'Feeding pets', `<path d="M14 20q6-14 12 0 6-14 12 0 6-14 12 0v12H14z" fill="${O}"/><path d="M8 30h48l6 28H2z" fill="${R}"/><path d="M8 28h48v7H8z" fill="${Y}"/><path d="M20 43a4 4 0 0 1 5-4 4 4 0 0 1 4 5h7a4 4 0 0 1 4-5 4 4 0 0 1 5 4 4 4 0 0 1-3 4 4 4 0 0 1-6 3h-7a4 4 0 0 1-6-3 4 4 0 0 1-3-4z" fill="${W}"/>`],
  bed: ['blue', 'Making beds', `<path d="M3 10h7v48H3zM54 26h7v32h-7z" fill="${Y}"/><path d="M10 30h44v18H10z" fill="${W}"/><path d="M13 20h16a5 5 0 0 1 5 5v7H13z" fill="${S}"/><path d="M28 30h26v18H28z" fill="${R}"/><path d="M28 30h6v18h-6z" fill="${P}"/><path d="M10 46h44v5H10z" fill="${Y}"/>`],
  tidy: ['sky', 'Tidying up', `<path d="M4 34h26v26H4z" fill="${R}"/><path d="M34 34h26v26H34z" fill="${B}"/><path d="M32 4 47 31H17z" fill="${Y}"/><circle cx="17" cy="47" r="8" fill="${W}"/><path d="M41 41h12v12H41z" fill="${W}"/><circle cx="54" cy="16" r="7" fill="${W}"/>`],
  windows: ['orange', 'Windows', `<path d="M5 4h54v50H5z" fill="${W}"/><path d="M11 10h19v38H11zM34 10h19v38H34z" fill="${S}"/><path d="M11 48 30 18v12L19 48zM34 34l15-24h4v6L34 46z" fill="${W}"/><path d="M2 54h60v7H2z" fill="${B}"/><path d="M36 44h26v7H36z" fill="${K}"/><path d="M46 51h6v12h-6z" fill="${R}"/>`],
  garden: ['pink', 'Garden', `<path d="M16 26h30v32H16z" fill="${G}"/><path d="M31 26h15v32H31z" fill="#008f4c"/><path d="M46 34 60 18l3 4-17 26zM46 34" fill="${G}"/><path d="M55 15l8 9 1-13z" fill="${Y}"/><path d="M16 32H9a7 7 0 0 0 0 20h7" stroke="${Y}" stroke-width="5" fill="none"/><path d="M20 26a11 12 0 0 1 22 0" stroke="${Y}" stroke-width="5" fill="none"/>`],
  lawn: ['sky', 'Mowing', `<path d="M2 50h60v12H2z" fill="${G}"/><path d="M4 50l4-9 4 9 4-7 4 7zM46 50l3-5 3 5 4-6 4 6z" fill="${G}"/><path d="M8 4h8L30 36h-7z" fill="${K}"/><path d="M20 30h36l4 16H16z" fill="${R}"/><path d="M28 22h18v9H28z" fill="${Y}"/><circle cx="24" cy="48" r="8" fill="${K}"/><circle cx="52" cy="48" r="8" fill="${K}"/><circle cx="24" cy="48" r="3" fill="${W}"/><circle cx="52" cy="48" r="3" fill="${W}"/>`],
  car: ['yellow', 'Washing the car', `<path d="M14 30 21 14h24l9 16z" fill="${S}"/><path d="M31 14h4v16h-4z" fill="${R}"/><path d="M3 29h58v20H3z" fill="${R}"/><path d="M3 40h58v9H3z" fill="#c4151d"/><circle cx="17" cy="50" r="9" fill="${K}"/><circle cx="47" cy="50" r="9" fill="${K}"/><circle cx="17" cy="50" r="3.5" fill="${W}"/><circle cx="47" cy="50" r="3.5" fill="${W}"/><path d="M54 32h7v5h-7z" fill="${Y}"/><circle cx="8" cy="12" r="6" fill="${W}"/><circle cx="56" cy="9" r="5" fill="${W}"/><circle cx="16" cy="6" r="3" fill="${W}"/>`],
  homework: ['red', 'Homework', `<path d="M6 10h24q2 0 2 3 0-3 2-3h24v44H34q-2 0-2 3 0-3-2-3H6z" fill="${W}"/><path d="M32 13q0-3 2-3h24v44H34q-2 0-2 3z" fill="${D}"/><path d="M12 19h14v4H12zM12 28h14v4H12zM12 37h9v4h-9z" fill="${B}"/><path d="m40 44 14-22 5 4-14 21-7 3z" fill="${Y}"/><path d="m54 22 2-4 6 4-3 4z" fill="${R}"/>`],
  post: ['blue', 'Post and papers', `<path d="M4 14h56v40H4z" fill="${W}"/><path d="M4 14h56L32 38z" fill="${D}"/><path d="M4 14 32 36 60 14v7L32 43 4 21z" fill="${R}"/><circle cx="50" cy="46" r="6" fill="${B}"/>`],
  star: ['blue', 'Something else', `<path d="m32 3 9 18.5 20 2.8-14.5 14L50 58 32 48.5 14 58l3.5-19.7L3 24.3l20-2.8z" fill="${Y}"/><path d="m32 3 9 18.5 20 2.8-14.5 14L50 58 32 48.5z" fill="#e0ad00"/>`],
};
/** A chore's drawing on its tile. One that names no drawing here gets the star. */
export function picture(name, className = '') {
  const [colour, , art] = PICTURES[name] ?? PICTURES.star;
  const svg = draw(art, { name: `pic ${className}` });
  svg.dataset.c = colour;
  return svg;
}

// ---- patterns: squares of geometry laid side by side ----

const QUILT = [
  (a, b) => `<path d="M0 0h16v16H0z" fill="${a}"/><path d="M0 0h16L0 16z" fill="${b}"/>`,
  (a, b) => `<path d="M0 0h16v16H0z" fill="${a}"/><path d="M0 0h16A16 16 0 0 1 0 16z" fill="${b}"/>`,
  (a, b) => `<path d="M0 0h16v16H0z" fill="${a}"/><circle cx="8" cy="8" r="6" fill="${b}"/>`,
  (a, b) => `<path d="M0 0h16v16H0z" fill="${a}"/><path d="M0 16 8 0l8 16z" fill="${b}"/>`,
  (a, b) => `<path d="M0 0h16v16H0z" fill="${a}"/><path d="M8 0a8 8 0 0 1 0 16zM8 0a8 8 0 0 0-8 8h8z" fill="${b}"/>`,
  (a, b) => `<path d="M0 0h16v16H0z" fill="${a}"/><path d="M0 0h8v8H0zM8 8h8v8H8z" fill="${b}"/>`,
  (a, b) => `<path d="M0 0h16v16H0z" fill="${a}"/><path d="m8 0 8 8-8 8-8-8z" fill="${b}"/>`,
];
const PAIRS = [[R, Y], [B, W], [Y, R], [W, B], [K, Y], [Y, B], [R, W], [B, P], [P, R], [K, W], [G, Y], [S, B]];
/** A field of `cols` by `rows` squares, another one for every `seed`: the day's date gives each day its own. */
export function quilt(seed, cols, rows, name = '') {
  let n = 7;
  for (const c of String(seed)) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  const next = (m) => (n = (Math.imul(n ^ (n >>> 13), 0x5bd1e995) + 0x3c6ef372) >>> 0) % m;
  let art = '';
  let before = -1;
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      let k = next(PAIRS.length);
      if (k === before) k = (k + 5) % PAIRS.length;
      before = k;
      art += `<g transform="translate(${x * 16} ${y * 16}) rotate(${next(4) * 90} 8 8)">${QUILT[next(QUILT.length)](...PAIRS[k])}</g>`;
    }
  const svg = document.createElementNS(NS, 'svg');
  svg.innerHTML = art;
  svg.setAttribute('viewBox', `0 0 ${cols * 16} ${rows * 16}`);
  svg.setAttribute('preserveAspectRatio', 'xMinYMin slice');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', `quilt ${name}`);
  return svg;
}
/** The field behind somebody's piece: their own shape over and over, a little lighter and a little darker than their colour. */
export function field({ shape } = {}, name = '') {
  let art = '';
  for (let y = 0; y < 5; y++)
    for (let x = 0; x < 8; x++)
      art += `<g transform="translate(${x * 40 - (y % 2 ? 20 : 0)} ${y * 40}) scale(.56)" fill="${(x + y) % 2 ? '#fff' : K}" opacity="${(x + y) % 2 ? 0.2 : 0.12}">${shapeOf(shape)}</g>`;
  const svg = document.createElementNS(NS, 'svg');
  svg.innerHTML = art;
  svg.setAttribute('viewBox', '0 0 280 200');
  svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', `field ${name}`);
  return svg;
}

// ---- signs, in the colour of the words beside them ----

const line = (d) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="square"/>`;
const solid = (d) => `<path d="${d}" fill="currentColor"/>`;
export const SIGNS = {
  done: line('M4 13l5.5 5.5L20 6.5'),
  today: solid('M3 3h8v8H3zM13 13h8v8h-8z') + `<circle cx="17" cy="7" r="4" fill="currentColor"/><path d="m7 13 4.5 8h-9z" fill="currentColor"/>`,
  ahead: solid('M2 4h20v5H2zM2 11h5v4H2zM9 11h5v4H9zM16 11h6v4h-6zM2 17h5v4H2zM9 17h5v4H9z'),
  score: solid('M2 13h6v8H2zM9 4h6v17H9zM16 9h6v12h-6z'),
  house: solid('M12 2 23 12h-3v9H4v-9H1z') ,
  close: line('M5 5l14 14M19 5 5 19'),
  back: line('M15 4 7 12l8 8'),
  on: line('m9 4 8 8-8 8'),
  add: line('M12 3v18M3 12h18'),
  pass: line('M3 8h15M13 3l5 5-5 5M21 16H6M11 11l-5 5 5 5'),
  undo: line('M8 4 3.5 8.5 8 13M4 8.5h10a5.5 5.5 0 0 1 0 11H8'),
  edit: solid('m3 21 1-6L16 3l5 5L9 20z'),
  up: line('M5 15l7-7 7 7'),
  down: line('m5 9 7 7 7-7'),
  away: solid('M21 3 2 11l7 3 3 7z'),
};
export const sign = (name) => draw(SIGNS[name], { size: 24, name: 'sign' });
