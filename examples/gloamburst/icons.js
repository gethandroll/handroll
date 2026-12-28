// The pictures on the cards: every tool, charm and extra, as SVG text. Those a tool has in the night itself are taken from
// art.js, so that a card shows what you will see.
import { LANTERN_ART, PICTURES } from './art.js';

const INK = '#160540';
const draw = (body) => `<svg viewBox="0 0 64 64"><g stroke-linejoin="round" stroke-linecap="round" stroke="${INK}" stroke-width="3.5">${body}</g></svg>`;
const of = (name) => PICTURES[name].svg[0];

export const ICONS = {
  flies: draw(`<g stroke="none">${[[20, 22, 9], [44, 16, 7], [40, 44, 11], [15, 49, 6]].map(([x, y, r]) => `<path d="M${x} ${y} c${-r} ${-r * 1.8} ${-r * 2} ${-r * 0.6} ${-r * 0.3} ${r * 0.3} M${x} ${y} c${r} ${-r * 1.8} ${r * 2} ${-r * 0.6} ${r * 0.3} ${r * 0.3}" fill="#8ffcff"/><circle cx="${x}" cy="${y}" r="${r}" fill="#ffd21f"/><circle cx="${x}" cy="${y}" r="${r * 0.5}" fill="#fffbe0"/>`).join('')}</g>`),
  sickle: of('sickle'),
  kite: of('kite'),
  brambles: of('briar'),
  storm: draw('<path d="M20 6 h24 v8 h-24Z" fill="#ff9d00"/><path d="M22 14 h20 C54 22 56 34 53 56 h-42 C8 34 10 22 22 14Z" fill="#3f5bff"/><path d="M36 20 L22 38 h10 L26 53 L44 33 h-10Z" fill="#fff4a8"/>'),
  bell: draw('<path d="M32 8 C48 8 46 30 54 46 H10 C18 30 16 8 32 8Z" fill="#00c9c0"/><path d="M25 14 C19 22 21 32 17 42" stroke="#a8fff0" stroke-width="5" fill="none"/><circle cx="32" cy="50" r="6" fill="#ffd21f"/><path d="M5 22 C2 28 2 34 5 40 M59 22 C62 28 62 34 59 40" stroke="#8ffcff" fill="none"/>'),
  carp: of('carp'),
  beam: draw('<path d="M34 20 L62 6 V38 L34 28Z" fill="#fff4a8" stroke="none"/><path d="M14 58 L19 28 h16 L40 58Z" fill="#ff2f6e"/><path d="M17 44 h20 l1.5 8 h-23Z" fill="#fff8df"/><path d="M17 16 h20 v12 h-20Z" fill="#ffd21f"/><path d="M15 16 L27 5 L39 16Z" fill="#2f6bff"/>'),
  rockets: draw('<path d="M40 18 L58 4 M46 28 L62 24 M30 14 L34 1 M22 18 L12 6" stroke="#ffd21f" stroke-width="5"/><path d="M34 12 C48 20 46 30 40 36 L26 24 C28 18 30 14 34 12Z" fill="#29f0ff"/><path d="M26 24 L40 36 L24 54 L10 42Z" fill="#ff2f6e"/><path d="M10 42 L24 54 L8 62Z" fill="#ff9d00"/>'),
  fox: of('fox'),
  breath: draw('<path d="M6 32 L58 8 C62 22 62 42 58 56Z" fill="#3f8bff"/><path d="M36 32 h22 M42 22 l10 -5 M42 42 l10 5 M47 24 v16 M40 26 l14 12 M54 26 L40 38" stroke="#eaffff" stroke-width="3.5"/>'),
  drum: draw('<path d="M8 22 V46 C8 60 56 60 56 46 V22Z" fill="#ff5a2b"/><path d="M8 28 L20 54 L32 34 L44 54 L56 28" stroke="#ffd21f" stroke-width="4" fill="none"/><ellipse cx="32" cy="22" rx="24" ry="10" fill="#fff0c4"/><path d="M40 20 L58 3" stroke="#c6ff1a" stroke-width="5"/>'),

  lens: draw('<path d="M40 40 L57 57" stroke-width="12"/><path d="M40 40 L57 57" stroke="#ff9d00" stroke-width="6"/><circle cx="27" cy="27" r="20" fill="#8ffcff"/><path d="M15 26 A12 12 0 0 1 26 14" stroke="#ffffff" stroke-width="5" fill="none"/>'),
  shell: draw('<path d="M32 58 C8 56 2 30 14 14 C24 2 46 4 54 16 C64 32 54 56 32 58Z" fill="#ff8fc4"/><path d="M32 57 C22 44 18 28 20 11 M32 57 C32 40 33 24 34 6 M32 57 C42 44 48 30 48 11" stroke="#c0176f" stroke-width="4" fill="none"/>'),
  tinder: draw('<path d="M8 32 h48 v24 h-48Z" fill="#2f6bff"/><path d="M8 40 h48" stroke="#ffd21f" stroke-width="5"/><path d="M34 2 C48 14 44 26 33 28 C20 27 20 16 28 12 C28 18 34 14 34 2Z" fill="#ff5a1f"/><path d="M33 14 C38 20 36 26 32 26 C28 25 28 20 33 14Z" fill="#fff4a8" stroke="none"/>'),
  fern: draw('<path d="M32 60 V8" stroke="#8ffcff" stroke-width="5"/><path d="M32 18 L20 8 M32 18 L44 8 M32 30 L14 18 M32 30 L50 18 M32 43 L10 32 M32 43 L54 32 M32 54 L18 46 M32 54 L46 46" stroke-width="10"/><path d="M32 60 V8 M32 18 L20 8 M32 18 L44 8 M32 30 L14 18 M32 30 L50 18 M32 43 L10 32 M32 43 L54 32 M32 54 L18 46 M32 54 L46 46" stroke="#8ffcff" stroke-width="5"/>'),
  soles: draw('<path d="M22 8 h16 v24 C48 34 60 38 60 48 v6 H18 V34Z" fill="#ff2f9a"/><path d="M18 50 h42 v7 H18Z" fill="#ffd21f"/><path d="M20 18 C10 12 4 14 2 20 C8 20 8 24 4 28 C12 28 14 32 20 32Z" fill="#fff8df"/>'),
  still: draw('<ellipse cx="32" cy="50" rx="26" ry="10" fill="#8a1fd1"/><ellipse cx="33" cy="34" rx="19" ry="8.5" fill="#00c9c0"/><ellipse cx="31" cy="20" rx="12" ry="7" fill="#ffd21f"/>'),
  glass: draw('<path d="M32 58 C4 38 2 22 8 13 C16 3 29 8 32 18 C35 8 48 3 56 13 C62 22 60 38 32 58Z" fill="#ff5a7d"/><path d="M34 18 L26 30 L38 36 L28 54" stroke="#ffffff" fill="none"/><path d="M12 24 C12 18 16 14 21 14" stroke="#ffc4d2" stroke-width="5" fill="none"/>'),
  string: draw('<path d="M8 12 h48 v9 h-48Z M8 44 h48 v9 h-48Z" fill="#ffd21f"/><path d="M14 21 h36 v23 h-36Z" fill="#ff1f4b"/><path d="M14 29 L50 23 M14 37 L50 31 M16 44 L50 38" stroke="#ff93a8" stroke-width="3"/><path d="M50 40 C64 46 60 60 46 60" stroke="#ff1f4b" stroke-width="4" fill="none"/>'),
  jar: draw('<path d="M18 5 h28 v9 h-28Z" fill="#ff2f9a"/><path d="M16 14 h32 C58 24 56 50 50 59 H14 C8 50 6 24 16 14Z" fill="#6a3bff"/><path d="M24 24 l7 9 -7 9 -7 -9Z M42 34 l6 8 -6 8 -6 -8Z" fill="#c6ff1a" stroke-width="2.5"/>'),
  bloom: draw(`${[0, 72, 144, 216, 288].map((a) => `<path d="M32 32 C16 22 20 4 32 4 C44 4 48 22 32 32Z" transform="rotate(${a} 32 32)" fill="#b03bff"/>`).join('')}<circle cx="32" cy="32" r="9" fill="#ffd21f"/>`),
  coat: draw('<path d="M32 4 L42 14 L58 18 L52 34 L54 58 H10 L12 34 L6 18 L22 14Z" fill="#17c97b"/><path d="M32 14 V58" stroke-width="3"/><path d="M12 34 l-9 -3 M52 34 l9 -3 M11 46 l-9 2 M53 46 l9 2" stroke="#c6ff1a" stroke-width="5"/>'),
  coin: draw('<circle cx="32" cy="32" r="27" fill="#ffc400"/><circle cx="32" cy="32" r="19" fill="#ffe14a"/><path d="M32 32 C22 28 24 16 32 22 C40 16 42 28 32 32 C42 36 40 48 32 42 C24 48 22 36 32 32Z" fill="#17a85b"/>'),

  oil: of('oil'),
  wick: LANTERN_ART.tin,
  rush: draw('<path d="M4 22 H42 C54 22 52 6 42 8 M4 34 H52 C66 34 62 52 50 48 M4 46 H32 C42 46 40 60 32 58" stroke-width="11" fill="none"/><path d="M4 22 H42 C54 22 52 6 42 8 M4 34 H52 C66 34 62 52 50 48 M4 46 H32 C42 46 40 60 32 58" stroke="#8ffcff" stroke-width="5" fill="none"/>'),
};
/** An SVG as an address for an `<img>`. */
export const picture = (svg) => `data:image/svg+xml,${encodeURIComponent(svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '))}`;
