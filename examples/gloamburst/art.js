// Everything that is drawn, as SVG text: bold flat shapes with an ink edge, lit from the top left. `sprites` packs them
// into one sheet for the graphics card. A part painted #fff4a8 or paler glows in the dark: gl.js looks for it.
const INK = '#160540';
const GLOW = '#fff4a8';
const svg = (w, h, body) => `<svg viewBox="0 0 ${w} ${h}"><g stroke-linejoin="round" stroke-linecap="round">${body}</g></svg>`;
const edge = (w = 3) => `stroke="${INK}" stroke-width="${w}"`;
const TURN = Math.PI * 2;
const points = (n, f) => Array.from({ length: n }, (_, i) => f(i, (i / n) * TURN).map((v) => v.toFixed(1)).join(' ')).join('L');
/** A star of `n` points round a middle. */
const star = (x, y, n, out, into, turn = 0) => `M${points(n * 2, (i, a) => [x + Math.cos(a + turn) * (i % 2 ? into : out), y + Math.sin(a + turn) * (i % 2 ? into : out)])}Z`;
const eyes = (x, y, gap, r) => `<circle cx="${x - gap}" cy="${y}" r="${r}" fill="${GLOW}"/><circle cx="${x + gap}" cy="${y}" r="${r}" fill="${GLOW}"/><circle cx="${x - gap}" cy="${y + r * 0.2}" r="${r * 0.42}" fill="${INK}"/><circle cx="${x + gap}" cy="${y + r * 0.2}" r="${r * 0.42}" fill="${INK}"/>`;

/** Two frames of a small creature, `f` 0 and 1. */
const two = (w, h, f) => ({ w, h, frames: [0, 1].map((i) => svg(64, 64, f(i))) });

const creatures = {
  // A candle snuffer that got up and walked: a cone on two legs.
  snuffer: two(37, 37, (f) => `<path d="M24 52 l${f ? -3 : 2} 8 M40 52 l${f ? 2 : -3} 8" stroke="${INK}" stroke-width="6" fill="none"/>
    <path d="M32 5 C36 5 37 9 38 13 L53 48 C54 53 45 56 32 56 C19 56 10 53 11 48 L26 13 C27 9 28 5 32 5Z" fill="#ff4b33" ${edge(3.5)}/>
    <path d="M31 8 C28 20 20 36 16 48 C15 51 19 53 24 53 C24 38 28 22 31 8Z" fill="#ff8a5c"/>
    <path d="M13 44 C22 50 42 50 51 44" stroke="#b3123f" stroke-width="5" fill="none"/>${eyes(33, 35, 7, 5)}`),
  flitter: two(40, 34, (f) => {
    const up = f ? 0 : 14;
    return `<path d="M31 32 C22 ${10 - up / 2} 6 ${8 + up} 4 ${22 + up} C4 ${34 + up / 2} 18 40 31 38Z" fill="#ff2f9a" ${edge()}/><path d="M33 32 C42 ${10 - up / 2} 58 ${8 + up} 60 ${22 + up} C60 ${34 + up / 2} 46 40 33 38Z" fill="#ff2f9a" ${edge()}/>
    <path d="M30 38 C20 40 14 50 20 55 C27 56 31 48 31 42Z" fill="#ff7ac8" ${edge()}/><path d="M34 38 C44 40 50 50 44 55 C37 56 33 48 33 42Z" fill="#ff7ac8" ${edge()}/>
    <circle cx="15" cy="${25 + up * 0.7}" r="4.5" fill="#ffd21f"/><circle cx="49" cy="${25 + up * 0.7}" r="4.5" fill="#ffd21f"/>
    <path d="M32 24 C37 24 37 46 32 52 C27 46 27 24 32 24Z" fill="#5b0f8c" ${edge()}/><path d="M30 24 L24 14 M34 24 L40 14" stroke="${INK}" stroke-width="2.5" fill="none"/>${eyes(32, 28, 4.5, 3.6)}`;
  }),
  inkcap: two(40, 42, (f) => `<path d="M24 34 C23 48 20 54 ${f ? 17 : 21} 59 L${f ? 47 : 43} 59 C44 54 41 48 40 34Z" fill="#fbd0ff" ${edge()}/>
    <path d="M4 ${f ? 36 : 33} C6 12 20 4 32 4 C44 4 58 12 60 ${f ? 36 : 33} C52 42 12 42 4 ${f ? 36 : 33}Z" fill="#00c9c0" ${edge(3.5)}/>
    <path d="M9 31 C11 16 21 9 31 8 C22 13 17 22 16 34Z" fill="#7dfbe4"/><circle cx="38" cy="15" r="4.5" fill="#ffe6bd"/><circle cx="49" cy="26" r="3.6" fill="#ffe6bd"/><circle cx="26" cy="25" r="3.4" fill="#ffe6bd"/>${eyes(32, 46, 5.5, 4)}`),
  burr: two(42, 42, (f) => `<path d="${star(32, 32, 11, 30, 19, f * 0.28)}" fill="#ff9d00" ${edge(3)}/><circle cx="32" cy="32" r="17" fill="#e0451b" ${edge(2.5)}/><path d="M19 30 A14 14 0 0 1 32 18" stroke="#ff9f5a" stroke-width="4" fill="none"/><path d="M20 27 L30 31 M44 27 L34 31" stroke="${INK}" stroke-width="3"/>${eyes(32, 34, 6.5, 4)}`),
  // A trumpet flower with a mouth.
  spitter: two(42, 44, (f) => `<path d="M32 40 C30 50 ${f ? 26 : 37} 52 32 61" stroke="#0e8f5c" stroke-width="7" fill="none"/><path d="M32 54 C22 46 12 50 9 56 C18 60 27 60 32 54Z M32 54 C42 46 52 50 55 56 C46 60 37 60 32 54Z" fill="#17c97b" ${edge(2.5)}/>
    <path d="${star(32, 25, 6, 25, 17, 0.52)}" fill="#8f45ff" ${edge(3.5)}/><path d="M12 22 L24 20 M20 9 L27 17" stroke="#c9a1ff" stroke-width="3.5"/><circle cx="32" cy="28" r="${f ? 11 : 9}" fill="${INK}"/><circle cx="32" cy="29" r="${f ? 7 : 5}" fill="#ff2f5e"/>${eyes(32, 14, 7, 4)}`),
  stumpjaw: two(62, 62, (f) => `<path d="M10 58 L14 22 C14 14 50 14 50 22 L54 58 L45 54 L38 60 L31 54 L22 60 L17 54Z" fill="#0f9d6b" ${edge(3)}/><path d="M17 50 L19 24" stroke="#5ff0ae" stroke-width="4"/>
    <ellipse cx="32" cy="18" rx="19" ry="7.5" fill="#ffc46b" ${edge(3)}/><ellipse cx="32" cy="18" rx="10" ry="3.6" fill="none" stroke="#e0692a" stroke-width="2.5"/>
    <path d="M14 ${f ? 40 : 38} L50 ${f ? 40 : 38} L50 ${f ? 53 : 47} L14 ${f ? 53 : 47}Z" fill="#7a0b3c" ${edge(2.5)}/><path d="M15 39 l4 6 4-6 4 6 4-6 4 6 4-6 4 6 4-6 M15 ${f ? 52 : 47} l5-5 5 5 5-5 5 5 5-5 5 5" fill="#ffe6bd"/>${eyes(32, 31, 8, 4.4)}`),
  // A keyhole that walks: what it looks out of is behind you, too.
  keyhole: two(36, 42, (f) => `<path d="M22 50 L${f ? 18 : 23} 61 M42 50 L${f ? 47 : 41} 61" stroke="${INK}" stroke-width="6"/><path d="M32 3 C48 3 54 14 54 28 L52 52 C40 58 24 58 12 52 L10 28 C10 14 16 3 32 3Z" fill="#3a14c8" stroke="#ff2f6e" stroke-width="4"/>
    <path d="M16 28 C16 16 22 9 30 8" stroke="#8b6bff" stroke-width="4" fill="none"/><path d="M32 15 A10 10 0 0 1 37 34 L41 47 L23 47 L27 34 A10 10 0 0 1 32 15Z" fill="${GLOW}" ${edge(2.5)}/><circle cx="32" cy="25" r="3.5" fill="${INK}"/>`),
};

const wing = (side, up) => `<g transform="translate(100 78) scale(${side} 1) rotate(${up})"><path d="M4 -6 C30 -66 88 -70 94 -40 C98 -14 60 14 6 12Z" fill="#d6137a" ${edge(4)}/><path d="M12 -10 C34 -50 76 -56 84 -38 C84 -22 54 0 12 4Z" fill="#ff5a2b"/>
  <circle cx="60" cy="-30" r="15" fill="#ffd21f" ${edge(3)}/><circle cx="60" cy="-30" r="7" fill="${INK}"/><circle cx="57" cy="-33" r="2.6" fill="${GLOW}"/><path d="M6 10 C40 12 66 34 54 58 C40 72 12 48 4 20Z" fill="#8a1fd1" ${edge(4)}/><circle cx="38" cy="38" r="8" fill="#ff7ac8" ${edge(2.5)}/></g>`;
const greats = {
  velvet: {
    w: 218,
    h: 143,
    frames: [0, 1, 2].map((f) =>
      svg(260, 170, `<g transform="translate(30 10)">${wing(1, [0, 26, -10][f])}${wing(-1, [0, 26, -10][f])}<path d="M100 44 C114 44 116 90 100 122 C84 90 86 44 100 44Z" fill="#4a0a7a" ${edge(4)}/><path d="M90 74 h20 M91 88 h18 M94 102 h12" stroke="#ff7ac8" stroke-width="4"/>
      <path d="M94 44 C88 24 76 18 70 22 M106 44 C112 24 124 18 130 22" stroke="${INK}" stroke-width="5" fill="none"/><path d="M94 44 C88 24 76 18 70 22 M106 44 C112 24 124 18 130 22" stroke="#ffd21f" stroke-width="2" fill="none"/>${eyes(100, 55, 9, f === 2 ? 8.5 : 6.5)}</g>`),
    ),
  },
  // Frame 0 shut, 1 tipped over with its tongue out.
  warden: {
    w: 160,
    h: 155,
    frames: [
      svg(180, 174, `<g transform="translate(15 16)"><path d="M75 6 C84 6 86 14 84 20 L66 20 C64 14 66 6 75 6Z" fill="#ff8a00" ${edge(4)}/><path d="M75 18 C112 18 112 70 122 110 C126 124 140 126 140 136 C120 148 30 148 10 136 C10 126 24 124 28 110 C38 70 38 18 75 18Z" fill="#ffb700" ${edge(5)}/>
      <path d="M66 26 C46 34 46 78 38 112" stroke="#fff08a" stroke-width="9" fill="none"/><path d="M30 106 C60 116 90 116 120 106" stroke="#e0451b" stroke-width="8" fill="none"/><path d="M96 40 l8 16 -10 10 10 18" stroke="${INK}" stroke-width="4" fill="none"/>
      <path d="M46 74 L68 84 M104 74 L82 84" stroke="${INK}" stroke-width="7"/>${eyes(75, 88, 15, 8)}<path d="M44 134 l8 -10 8 10 8 -10 8 10 8 -10 8 10 8 -10 8 10" fill="${INK}"/></g>`),
      svg(180, 174, `<g transform="translate(18 6)"><g transform="rotate(118 75 82)"><path d="M75 6 C84 6 86 14 84 20 L66 20 C64 14 66 6 75 6Z" fill="#ff8a00" ${edge(4)}/><path d="M75 18 C112 18 112 70 122 110 C126 124 134 122 136 130 L14 130 C16 122 24 124 28 110 C38 70 38 18 75 18Z" fill="#ffb700" ${edge(5)}/><path d="M96 26 C112 44 108 78 114 108" stroke="#fff08a" stroke-width="8" fill="none"/></g>
      <ellipse cx="33" cy="105" rx="30" ry="60" transform="rotate(28 33 105)" fill="#7a0b3c" ${edge(5)}/><path d="M36 96 C22 92 8 112 14 128 C20 144 44 136 48 120 C50 108 46 98 36 96Z" fill="#ff2f6e" ${edge(4)}/><circle cx="26" cy="116" r="8" fill="${GLOW}"/></g>`),
    ],
  },
  // Frame 0 shut, 1 opening, 2 wide.
  dark: {
    w: 176,
    h: 168,
    frames: [0, 1, 2].map((f) => {
      const open = [5, 20, 40][f];
      return svg(200, 190, `<path d="${star(100, 95, 17, 94, 66, f * 0.12)}" fill="#2a0a9c" ${edge(5)}/><path d="${star(100, 95, 17, 80, 60, f * 0.12 + 0.18)}" fill="#5a1be0"/><path d="M28 95 C54 ${95 - open * 1.5} 146 ${95 - open * 1.5} 172 95 C146 ${95 + open * 1.5} 54 ${95 + open * 1.5} 28 95Z" fill="${f ? GLOW : '#ff2f6e'}" ${edge(6)}/>
      ${f ? `<circle cx="100" cy="95" r="${open * 0.86}" fill="#ff2f6e" ${edge(4)}/><circle cx="100" cy="95" r="${open * 0.5}" fill="${INK}"/><circle cx="${100 - open * 0.3}" cy="${95 - open * 0.34}" r="${open * 0.16}" fill="${GLOW}"/>` : ''}
      <path d="M44 66 L36 50 M70 50 L66 32 M100 44 L100 26 M130 50 L134 32 M156 66 L164 50" stroke="#ff2f6e" stroke-width="7"/>`);
    }),
  },
};

const bearer = (f, back) => `<path d="M26 50 l${f ? -4 : 3} 11 M39 50 l${f ? 3 : -4} 11" stroke="${INK}" stroke-width="8"/><path d="M26 50 l${f ? -4 : 3} 10 M39 50 l${f ? 3 : -4} 10" stroke="#ff2f6e" stroke-width="4"/>
  <path d="M32 3 C46 5 50 18 49 28 C54 38 56 48 54 53 C44 58 21 58 11 53 C10 46 11 36 16 28 C15 17 19 5 32 3Z" fill="#fff8df" ${edge(3.5)}/><path d="M18 50 C16 40 20 34 22 28 C20 18 24 10 31 7" stroke="#ffd21f" stroke-width="4" fill="none"/>
  ${back ? '' : `<path d="M22 21 C23 12 43 12 45 22 C46 31 40 34 34 34 C28 34 21 31 22 21Z" fill="${INK}"/><circle cx="30" cy="23" r="2.8" fill="${GLOW}"/><circle cx="39" cy="23" r="2.8" fill="${GLOW}"/>`}
  <path d="M17 33 C26 40 40 40 49 33 L49 39 C40 45 26 45 17 39Z" fill="#c6ff1a" ${edge(2.5)}/><path d="M18 38 L${f ? 6 : 8} ${f ? 46 : 49} L14 ${f ? 51 : 53} L23 41Z" fill="#c6ff1a" ${edge(2.5)}/>`;

/** A lantern by its colours, on the end of its pole. */
const lantern = (frame, light, shape) => svg(48, 60, `<path d="M24 2 v8" stroke="${INK}" stroke-width="4"/><path d="M12 16 C14 8 34 8 36 16Z" fill="${frame}" ${edge(3)}/>${shape(light)}<path d="M11 48 h26 v7 h-26Z" fill="${frame}" ${edge(3)}/><path d="M24 22 C32 31 30 43 24 44 C18 43 16 31 24 22Z" fill="#ff8a00"/><path d="M24 28 C29 34 28 42 24 43 C20 42 19 34 24 28Z" fill="${GLOW}"/>`);
const box = (light) => `<path d="M12 17 h24 l2 31 h-28Z" fill="${light}" ${edge(3)}/>`;
const round = (light) => `<path d="M14 17 h20 C46 24 44 42 36 48 h-24 C4 42 2 24 14 17Z" fill="${light}" ${edge(3)}/>`;
export const LANTERN_ART = {
  tin: lantern('#2f6bff', '#ffd21f', box),
  paper: lantern('#ff2f6e', '#ff9d6b', (l) => `${round(l)}<path d="M7 28 h34 M6 37 h36" stroke="#ff2f6e" stroke-width="2.5"/>`),
  storm: lantern('#00c9c0', '#8ffcff', (l) => `${box(l)}<path d="M8 48 C2 34 6 22 12 17 M40 48 C46 34 42 22 36 17" stroke="#00c9c0" stroke-width="4" fill="none"/>`),
  coal: lantern('#8a1fd1', '#ff5a2b', (l) => `<path d="M8 22 h32 l-4 26 h-24Z" fill="${l}" ${edge(3)}/><path d="M16 24 l2 22 M32 24 l-2 22" stroke="#8a1fd1" stroke-width="4"/>`),
  glass: lantern('#ff8a00', '#d6fff4', (l) => `<path d="M24 14 L42 32 L36 48 h-24 L6 32Z" fill="${l}" ${edge(3)}/>`),
  moon: lantern('#c6ff1a', '#b18cff', (l) => `${round(l)}<path d="M34 22 A13 13 0 1 0 38 40 A11 11 0 0 1 34 22Z" fill="#fff8df"/>`),
};

const things = {
  // Cut stone, all corners: nothing that walks is shaped like it.
  stone: { w: 66, h: 78, frames: [svg(84, 98, `<path d="M8 90 L16 34 L38 5 L62 18 L76 88 L46 95Z" fill="#4a57f5" ${edge(4)}/><path d="M16 34 L38 5 L42 46 L22 88 L8 90Z" fill="#8fa6ff"/><path d="M38 5 L62 18 L58 50 L42 46Z" fill="#6476ff"/><path d="M8 90 L16 34 L38 5 L62 18 L76 88 L46 95Z" fill="none" ${edge(4)}/><path d="M50 58 l8 10 -8 11 -8 -11Z" fill="#00e0c6"/>`)] },
  tree: { w: 118, h: 134, frames: [svg(140, 160, `<path d="M62 152 C66 128 64 112 62 96 L80 96 C78 114 78 134 84 152Z" fill="#a51f7e" ${edge(4)}/><path d="M70 4 C96 2 104 22 102 32 C128 34 138 58 124 76 C130 98 104 112 88 102 C76 116 54 114 48 102 C24 108 6 88 18 70 C4 48 22 30 42 34 C40 18 52 4 70 4Z" fill="#0aa37c" ${edge(4.5)}/>
    <path d="M24 66 C18 50 32 40 48 44 C46 24 58 12 72 12 C58 26 62 44 52 54 C40 52 30 56 24 66Z" fill="#3fe39a"/><circle cx="92" cy="44" r="6" fill="#ff2f6e" ${edge(2)}/><circle cx="106" cy="76" r="6" fill="#ff2f6e" ${edge(2)}/><circle cx="66" cy="84" r="6" fill="#ff9d00" ${edge(2)}/><circle cx="38" cy="80" r="5" fill="#ff9d00" ${edge(2)}/>`)] },
  // A giant fern, still curled.
  curl: { w: 88, h: 108, frames: [svg(100, 122, `<g fill="none"><path d="M46 114 C58 84 30 66 30 42 C30 16 60 6 76 24 C90 42 74 62 58 56 C46 50 52 36 62 40" stroke="${INK}" stroke-width="22"/><path d="M46 114 C58 84 30 66 30 42 C30 16 60 6 76 24 C90 42 74 62 58 56 C46 50 52 36 62 40" stroke="#ff3d9a" stroke-width="13"/><path d="M37 60 C31 48 34 26 52 21" stroke="#ff9fd0" stroke-width="4"/></g><path d="M50 108 C34 108 18 96 14 80 C32 80 46 90 50 108Z M50 108 C64 106 82 94 86 78 C68 80 54 90 50 108Z" fill="#8f45ff" ${edge(3.5)}/>`)] },
  fern: { w: 44, h: 34, frames: [svg(64, 50, `<path d="M32 48 C20 40 6 38 2 24 C16 24 24 32 30 42 C26 26 28 12 32 3 C38 14 38 28 34 42 C40 32 48 24 62 24 C58 38 44 40 32 48Z" fill="#12b886" stroke="#0a4f7a" stroke-width="2.5"/>`)] },
  bells: { w: 34, h: 36, frames: [svg(48, 52, `<path d="M24 50 C24 34 20 24 12 16 M24 50 C26 36 32 28 38 22" stroke="#0a7f6a" stroke-width="4" fill="none"/><path d="M4 18 C4 8 18 6 20 16 L18 26 L12 21 L6 25Z" fill="#ff9d00" stroke="#a5214f" stroke-width="2.5"/><path d="M30 24 C30 14 44 14 45 24 L43 33 L37 28 L31 32Z" fill="#ff5ab0" stroke="#7a1fa8" stroke-width="2.5"/>`)] },
  reeds: { w: 36, h: 44, frames: [svg(48, 60, `<path d="M12 58 C12 38 8 26 5 16 M23 58 C24 34 24 20 25 6 M35 58 C35 42 40 30 44 22" stroke="#2f6bff" stroke-width="5" fill="none"/><path d="M5 18 v-10 M25 10 v-7 M44 24 v-9" stroke="#ff7ac8" stroke-width="7"/>`)] },
  spark: { w: 15, h: 19, frames: [svg(30, 38, `<path d="M15 2 L27 19 L15 36 L3 19Z" fill="#c6ff1a" ${edge(3)}/><path d="M15 6 L15 32 L7 19Z" fill="#fffbd0"/>`)] },
  rich: { w: 20, h: 25, frames: [svg(30, 38, `<path d="M15 2 L27 19 L15 36 L3 19Z" fill="#29f0ff" ${edge(3)}/><path d="M15 6 L15 32 L7 19Z" fill="#fffbd0"/>`)] },
  oil: { w: 26, h: 32, frames: [svg(40, 48, `<path d="M15 4 h10 v9 C36 18 37 28 35 44 h-30 C3 28 4 18 15 13Z" fill="#ff9d00" ${edge(3.5)}/><path d="M20 20 C28 30 26 38 20 39 C14 38 12 30 20 20Z" fill="${GLOW}"/>`)] },
  gift: { w: 34, h: 38, frames: [svg(52, 58, `<path d="M26 16 C12 -4 2 12 26 16 C50 12 40 -4 26 16Z" fill="#c6ff1a" ${edge(3)}/><path d="M4 18 h44 v12 h-4 v24 h-36 v-24 h-4Z" fill="#ff2f9a" ${edge(3.5)}/><path d="M22 18 h9 v36 h-9Z" fill="#c6ff1a"/><path d="M8 30 h36" stroke="${INK}" stroke-width="3"/>`)] },
  chime: { w: 30, h: 36, frames: [svg(44, 52, `<path d="M6 10 C10 0 34 0 38 10Z" fill="#8f45ff" ${edge(3)}/><path d="M10 12 v24 M18 12 v32 M26 12 v32 M34 12 v24" stroke="${INK}" stroke-width="7"/><path d="M10 12 v24 M18 12 v32 M26 12 v32 M34 12 v24" stroke="#29f0ff" stroke-width="3.6"/>`)] },
  crown: { w: 30, h: 22, frames: [svg(44, 32, `<path d="M4 28 L2 6 L13 16 L22 2 L31 16 L42 6 L40 28Z" fill="#ffd21f" ${edge(3.5)}/><circle cx="22" cy="21" r="4" fill="#ff2f6e"/>`)] },
  // A shot at you: points, an ink ring, and a white middle that nothing else has.
  shot: { w: 27, h: 27, frames: [svg(48, 48, `<path d="${star(24, 24, 8, 23, 14)}" fill="#ff1f4b" stroke="${INK}" stroke-width="4"/><circle cx="24" cy="24" r="8" fill="#ffffff" ${edge(2.5)}/>`)] },
  fly: { w: 17, h: 17, frames: [svg(32, 32, `<path d="M16 14 C6 0 0 12 14 18Z M16 14 C26 0 32 12 18 18Z" fill="#8ffcff"/><circle cx="16" cy="18" r="8" fill="${GLOW}"/><circle cx="16" cy="19" r="4" fill="#ff9d00"/>`)] },
  sickle: { w: 60, h: 60, frames: [svg(80, 80, `<path d="M52 6 A36 36 0 1 0 75 47 A25 25 0 1 1 52 6Z" fill="#ffe680" stroke="#5b7cff" stroke-width="4"/>`)] },
  kite: { w: 54, h: 66, frames: [svg(70, 86, `<path d="M35 3 L66 32 L35 83 L4 32Z" fill="#ff2f6e" ${edge(4)}/><path d="M35 3 L66 32 L35 32Z" fill="#ffd21f"/><path d="M4 32 L35 32 L35 83Z" fill="#00c9c0"/><path d="M35 3 V83 M4 32 H66" stroke="${INK}" stroke-width="3"/><circle cx="26" cy="24" r="4" fill="${GLOW}"/><circle cx="44" cy="24" r="4" fill="${GLOW}"/>`)] },
  tail: { w: 34, h: 26, frames: [svg(52, 40, `<path d="M26 20 L4 4 L4 36Z M26 20 L48 4 L48 36Z" fill="#ffd21f" ${edge(3.5)}/><circle cx="26" cy="20" r="6" fill="#ff2f6e" ${edge(3)}/>`)] },
  carp: { w: 42, h: 28, frames: [0, 1].map((f) => svg(66, 44, `<path d="M16 22 L2 ${f ? 6 : 12} L5 22 L2 ${f ? 32 : 38}Z" fill="#ffd21f" ${edge(3)}/><path d="M12 22 C22 4 50 4 63 22 C50 40 22 40 12 22Z" fill="#ff7a00" ${edge(3)}/><path d="M22 16 C32 8 46 9 54 15" stroke="${GLOW}" stroke-width="5" fill="none"/><circle cx="52" cy="21" r="3.5" fill="${INK}"/>`)) },
  fox: { w: 48, h: 36, frames: [0, 1].map((f) => svg(76, 56, `<path d="M22 30 C6 34 0 ${f ? 18 : 24} 6 ${f ? 6 : 12} C14 14 24 16 28 26Z" fill="#ff5a1f" ${edge(3)}/><path d="M6 ${f ? 6 : 12} C5 17 8 20 13 20 C13 15 10 11 6 ${f ? 6 : 12}Z" fill="${GLOW}"/><path d="M28 38 L${f ? 18 : 30} 52 M52 38 L${f ? 64 : 50} 52" stroke="${INK}" stroke-width="7"/><path d="M20 30 C26 18 46 18 54 24 L56 40 C44 46 26 44 20 30Z" fill="#ff5a1f" ${edge(3)}/>
    <path d="M46 26 L50 8 L57 17 L67 10 L66 24 L75 32 C66 42 50 40 46 26Z" fill="#ff7a2b" ${edge(3)}/><path d="M56 34 L75 32 C68 40 60 40 56 34Z" fill="${GLOW}"/><circle cx="60" cy="25" r="3" fill="${INK}"/>`)) },
  rocket: { w: 16, h: 30, frames: [svg(24, 46, `<path d="M12 2 L20 14 H4Z" fill="#29f0ff" ${edge(3)}/><path d="M5 14 h14 v16 h-14Z" fill="#ff2f6e" ${edge(3)}/><path d="M12 30 l6 14 -6 -4 -6 4Z" fill="${GLOW}"/>`)] },
  briar: { w: 128, h: 128, frames: [svg(140, 140, `<g fill="none" stroke="${INK}" stroke-width="8"><path d="M10 78 C30 40 62 98 84 56 S126 46 130 72"/><path d="M34 122 C36 84 78 116 84 82 S114 100 118 104"/><path d="M26 34 C56 16 60 60 96 26"/></g><g fill="none" stroke="#0fae78" stroke-width="4"><path d="M10 78 C30 40 62 98 84 56 S126 46 130 72"/><path d="M34 122 C36 84 78 116 84 82 S114 100 118 104"/><path d="M26 34 C56 16 60 60 96 26"/></g>
    ${[[24, 62], [52, 76], [84, 56], [112, 52], [40, 100], [84, 88], [104, 98], [48, 30], [78, 40]].map(([x, y], i) => `<path d="${star(x, y, 3, 11, 4, i)}" fill="${i % 3 ? '#c6ff1a' : '#ff2f9a'}" ${edge(2.5)}/>`).join('')}`)] },
  petal: { w: 14, h: 14, frames: [svg(24, 24, `<path d="M12 1 C22 8 20 20 12 23 C4 20 2 8 12 1Z" fill="#ffffff"/>`)] },
  chip: { w: 12, h: 12, frames: [svg(24, 24, `<path d="M3 6 L18 2 L22 17 L8 22Z" fill="#ffffff"/>`)] },
  glint: { w: 26, h: 26, frames: [svg(48, 48, `<path d="${star(24, 24, 4, 23, 4)}" fill="#ffffff"/>`)] },
  flake: { w: 22, h: 22, frames: [svg(48, 48, `<path d="M24 3 V45 M6 13 L42 35 M42 13 L6 35 M18 7 l6 6 6-6 M18 41 l6-6 6 6" stroke="#ffffff" stroke-width="5" fill="none"/>`)] },
  ring: { w: 200, h: 200, frames: [svg(200, 200, '<circle cx="100" cy="100" r="93" stroke="#ffffff" stroke-width="9" fill="none"/>')] },
  dashes: { w: 200, h: 200, frames: [svg(200, 200, '<circle cx="100" cy="100" r="92" stroke="#ffffff" stroke-width="10" stroke-dasharray="30 18.2" fill="none"/>')] },
  dot: { w: 32, h: 32, frames: [svg(32, 32, '<circle cx="16" cy="16" r="15" fill="#ffffff"/>')] },
  bar: { w: 32, h: 8, frames: [svg(32, 8, '<path d="M0 0 H32 V8 H0Z" fill="#ffffff"/>')] },
  zap: { w: 96, h: 22, frames: [0, 1].map((f) => svg(96, 22, `<path d="M0 11 L${f ? 18 : 24} ${f ? 3 : 18} L${f ? 40 : 46} ${f ? 18 : 4} L${f ? 62 : 68} ${f ? 4 : 17} L96 11" stroke="#ffffff" stroke-width="5" fill="none"/>`)) },
  burst: { w: 160, h: 160, frames: [svg(160, 160, `<path d="${star(80, 80, 12, 78, 46)}" fill="#ffffff"/>`)] },
  cone: { w: 160, h: 200, frames: [svg(160, 200, '<path d="M4 100 L154 18 C162 70 162 130 154 182Z" fill="#ffffff" opacity=".55"/><path d="M40 92 L150 60 M34 100 L156 100 M40 108 L150 140" stroke="#ffffff" stroke-width="7" stroke-dasharray="22 14"/>')] },
  hand: { w: 118, h: 118, frames: [svg(120, 120, `<path d="M40 116 L36 78 C22 70 10 54 14 46 C20 40 30 52 36 58 L32 22 C32 12 44 12 46 22 L50 50 L54 12 C56 2 68 4 68 14 L66 50 L76 20 C80 12 90 16 88 26 L80 60 L96 42 C104 36 110 44 106 52 L84 88 L80 116Z" fill="#2a0a9c" stroke="#ff2f6e" stroke-width="5"/>`)] },
};

const flat = {};
for (const [name, { w, h, frames }] of Object.entries({ ...creatures, ...greats, ...things })) flat[name] = { w, h, svg: frames };
flat.bearer = { w: 48, h: 48, svg: [0, 1].map((f) => svg(64, 64, bearer(f, false))) };
flat.bearerBack = { w: 48, h: 48, svg: [0, 1].map((f) => svg(64, 64, bearer(f, true))) };
for (const id in LANTERN_ART) flat[`lantern-${id}`] = { w: 24, h: 30, svg: LANTERN_ART[id] };
/** Every picture, for `sprites`. */
export const PICTURES = flat;

/** The ground, drawn to repeat: `side` pixels of leaves, blades and small flowers, in the colours the light brings out. */
export function drawGround(side) {
  const canvas = Object.assign(document.createElement('canvas'), { width: side, height: side });
  const ctx = canvas.getContext('2d');
  let seed = 7;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  ctx.scale(side / 512, side / 512);
  ctx.fillStyle = '#0c8f83';
  ctx.fillRect(0, 0, 512, 512);
  /** Draws once for each edge it lies over, so that the tile has no seam. */
  const put = (x, y, r, f) => {
    for (const dx of [-512, 0, 512])
      for (const dy of [-512, 0, 512])
        if (x + dx > -r && x + dx < 512 + r && y + dy > -r && y + dy < 512 + r) {
          ctx.save();
          ctx.translate(x + dx, y + dy);
          f();
          ctx.restore();
        }
  };
  const leaf = (long, wide) => {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(wide, -long / 2, 0, -long);
    ctx.quadraticCurveTo(-wide, -long / 2, 0, 0);
    ctx.fill();
  };
  for (let i = 0; i < 46; i++) {
    const [x, y, r, turn] = [next() * 512, next() * 512, 34 + next() * 60, next() * 6];
    ctx.fillStyle = ['#0a7f8e', '#0fa27f', '#0b7a9c', '#12a06a'][i % 4];
    put(x, y, r * 1.3, () => {
      ctx.rotate(turn);
      ctx.beginPath();
      ctx.ellipse(0, 0, r, r * 0.55, 0, 0, TURN);
      ctx.fill();
    });
  }
  for (let i = 0; i < 230; i++) {
    const [x, y, turn, long] = [next() * 512, next() * 512, next() * TURN, 11 + next() * 13];
    ctx.fillStyle = ['#17b98a', '#0a6f8f', '#25cf8b', '#0d5fa0', '#0fae9c'][Math.floor(next() * 5)];
    put(x, y, 40, () => {
      ctx.rotate(turn);
      for (const a of [-0.7, 0, 0.7]) {
        ctx.save();
        ctx.rotate(a);
        leaf(long, long * 0.34);
        ctx.restore();
      }
    });
  }
  for (let i = 0; i < 34; i++) {
    const [x, y, r] = [next() * 512, next() * 512, 1.9 + next() * 1.7];
    const colour = ['#ff6fb5', '#ffb02e', '#e4ff5a', '#ff5a4e', '#8fe9ff'][i % 5];
    put(x, y, 12, () => {
      ctx.fillStyle = colour;
      for (let k = 0; k < 5; k++) {
        ctx.beginPath();
        ctx.arc(Math.cos(k * 1.257) * r, Math.sin(k * 1.257) * r, r * 0.72, 0, TURN);
        ctx.fill();
      }
      ctx.fillStyle = '#7a1fa8';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.6, 0, TURN);
      ctx.fill();
    });
  }
  return canvas;
}
