// Everything drawn once: the vegetables, the pots and their plants, the cat, as SVG text for the platform's sprites
// module, the colours of each time of day, and the lettering of the name.

export const INK = '#1c0b33';
/** The two sides, by the number on their gate. */
export const SIDES = [
  { name: 'Number 7', number: '7', glaze: '#ff2f7d', light: '#ff8db8', deep: '#c00d57', text: '#c00d57' },
  { name: 'Number 9', number: '9', glaze: '#2668ff', light: '#8db4ff', deep: '#0c3fc0', text: '#0c3fc0' },
];

/** The times of day: a match has one, until the harvest moon. */
export const LOOKS = {
  noon: { sky: ['#12b5ea', '#3fd0f2', '#8be8f4'], sun: '#ffe600', far: '#00b38a', near: '#008f86', soil: '#5b1f7a', deep: '#3d1159', stone: ['#8e4fc4', '#ff7fb0', '#ffc52e'], grass: '#a6ee12', blade: '#4cb800', cloud: '#ffffff' },
  sunup: { sky: ['#ffcf1f', '#ffdf4d', '#fff08a'], sun: '#ff5a36', far: '#ff9a3d', near: '#ff6d5a', soil: '#c4175c', deep: '#8c0b46', stone: ['#ff6fa3', '#ffb01f', '#7d1fb0'], grass: '#2fd673', blade: '#0b9a57', cloud: '#ffffff' },
  sundown: { sky: ['#ff3f74', '#ff7650', '#ffb02e'], sun: '#ffe95c', far: '#a62bbf', near: '#7420ad', soil: '#26209a', deep: '#180f6b', stone: ['#5a55ea', '#ff6aa8', '#19c8d8'], grass: '#14e0a0', blade: '#009a86', cloud: '#ffd7e2' },
};
/** What the harvest moon does to the sky. */
export const NIGHT = { sky: ['#170f5c', '#2a1a8f', '#4a2bc4'], sun: '#ffa51f', far: '#1f1673', near: '#130c50', cloud: '#6a4ee0' };

const svg = (w, h, body) => `<svg viewBox="0 0 ${w} ${h}"><g stroke="${INK}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">${body}</g></svg>`;
const shine = (d) => `<path d="${d}" fill="none" stroke="#fff" stroke-width="3" opacity=".75"/>`;
const eye = (x, y) => `<circle cx="${x}" cy="${y}" r="1.6" fill="${INK}" stroke="none"/>`;

const crown = (y, wide) => `<path d="M24 ${y + 14}C${8 - wide} ${y + 20} ${2 - wide} ${y + 4} ${11 - wide / 2} ${y}C10 ${y - 10} 22 ${y - 13} 24 ${y - 7}C28 ${y - 14} 40 ${y - 9} ${37 + wide / 2} ${y}C${46 + wide} ${y + 4} ${40 + wide} ${y + 20} 24 ${y + 14}Z" fill="#0fae55"/>
  <g fill="#5be37f" stroke="none"><circle cx="15" cy="${y + 2}" r="4"/><circle cx="26" cy="${y - 2}" r="4.5"/><circle cx="34" cy="${y + 4}" r="3.5"/><circle cx="22" cy="${y + 8}" r="3"/></g>`;

/** Each looks to the right, the way it flies. */
export const VEG_ART = {
  potato: svg(48, 48, `<path d="M8 27C5 14 17 6 28 9C40 11 46 21 42 31C38 42 25 43 17 40C11 38 9 33 8 27Z" fill="#ffb81c"/><path d="M12 32C17 40 32 41 39 31C36 42 18 45 12 32Z" fill="#e07f00" stroke="none"/>${shine('M15 20C17 15 21 13 25 13')}${eye(21, 26)}${eye(32, 20)}${eye(31, 31)}`),
  carrot: svg(48, 48, `<path d="M13 23C6 21 3 15 3 12C9 12 13 16 15 20C13 14 14 9 17 6C21 11 20 17 18 21" fill="#4fd01f"/><path d="M12 24C13 14 23 15 30 20C37 25 43 30 46 36C38 37 28 37 20 35C13 33 11 29 12 24Z" fill="#ff7417"/><path d="M20 18L18 24M28 21L26 27M24 35L26 30M34 27L33 31" fill="none" stroke-width="2.4"/>${shine('M18 21C20 19 23 19 26 21')}`),
  peas: svg(48, 48, `<path d="M4 15C2 33 20 42 45 26C40 22 38 20 33 21C22 23 12 22 4 15Z" fill="#35b81f"/><circle cx="16" cy="26" r="5" fill="#c3f53d"/><circle cx="25" cy="28" r="5.4" fill="#c3f53d"/><circle cx="34" cy="26" r="4.4" fill="#c3f53d"/><path d="M4 15C3 11 5 8 8 7" fill="none"/>`),
  pea: svg(24, 24, `<circle cx="12" cy="12" r="9" fill="#a6ec1e"/>${shine('M8 11C8 8 10 7 12 7')}`),
  beetroot: svg(48, 48, `<path d="M17 17C9 16 5 10 5 5C12 5 18 9 20 15C19 8 23 3 29 2C31 8 28 14 24 17" fill="#22c04a"/><path d="M20 16L15 9M22 16L26 7" fill="none" stroke="#ff2f7d" stroke-width="2.4"/><path d="M8 27C8 18 17 15 24 16C33 16 39 22 38 30C37 38 30 40 33 47C26 46 24 43 20 41C12 39 8 34 8 27Z" fill="#b20f5a"/>${shine('M14 25C15 21 18 20 21 20')}<path d="M27 38C32 36 34 32 34 28" fill="none" stroke="#7a0540" stroke-width="3"/>`),
  broccoli: svg(48, 48, `<path d="M19 26L18 43C21 46 27 46 30 43L29 26Z" fill="#b5ee5a"/>${crown(16, 0)}`),
  broccoliOpen: svg(48, 48, `<path d="M20 24L19 44C21 46 27 46 29 44L28 24Z" fill="#b5ee5a"/><path d="M3 19L20 36M45 19L28 36" fill="none" stroke-width="2"/>${crown(14, 4)}`),
  onion: svg(48, 48, `<path d="M22 13C22 8 20 5 17 3M24 13C25 8 27 5 31 4" fill="none" stroke="#3aa61d" stroke-width="4"/><path d="M24 11C28 17 43 18 42 30C41 40 32 43 24 43C16 43 7 40 6 30C5 18 20 17 24 11Z" fill="#a23bff"/><path d="M24 13C17 22 15 34 21 42M24 13C31 22 33 34 27 42" fill="none" stroke="#e2b3ff" stroke-width="2.4"/><path d="M20 43L18 47M24 43L24 47M28 43L30 47" fill="none" stroke-width="2.4"/>`),
  garlic: svg(48, 48, `<path d="M24 5C25 14 42 18 41 31C40 41 31 42 24 42C17 42 8 41 7 31C6 18 23 14 24 5Z" fill="#fff3fb"/><path d="M23 12C15 22 14 33 19 42M25 12C33 22 34 33 29 42" fill="none" stroke="#d58be8" stroke-width="2.4"/><path d="M20 42L19 46M24 42L24 46M28 42L29 46" fill="none" stroke-width="2.4"/>`),
  chilli: svg(48, 48, `<path d="M12 15C20 8 30 12 34 21C38 30 42 35 47 37C36 43 24 39 17 31C11 25 9 19 12 15Z" fill="#ff1f3d"/><path d="M12 15C15 14 18 15 19 18C15 21 12 22 9 21C7 18 9 15 12 15Z" fill="#3cc41f"/><path d="M10 16C7 13 6 9 7 5" fill="none" stroke-width="4"/>${shine('M21 18C25 18 28 21 30 25')}`),
  cabbage: svg(48, 48, `<path d="M24 5C30 1 38 5 38 11C46 13 48 22 43 27C46 35 40 43 32 42C27 47 20 46 17 42C8 43 2 35 6 27C1 21 4 12 11 11C12 5 19 2 24 5Z" fill="#3cb81e"/><path d="M24 12C36 10 42 22 37 31C33 39 18 40 12 32C6 23 12 12 24 12Z" fill="#86e63a"/><path d="M25 18C33 18 34 28 28 31C21 34 15 28 18 23C20 19 26 21 25 26" fill="none" stroke="#2f8f14"/><path d="M11 11C13 14 15 15 18 14M43 27C40 27 38 28 37 31M17 42C17 39 18 37 20 37" fill="none" stroke="#c8ff7a" stroke-width="2.4"/>`),
  pumpkin: svg(48, 48, `<path d="M22 11C21 7 23 4 28 2L31 6C27 7 27 9 27 12" fill="#24a83a"/><path d="M24 12C36 7 46 16 46 27C46 39 36 45 24 43C12 45 2 39 2 27C2 16 12 7 24 12Z" fill="#ff8a00"/><path d="M24 12C16 20 16 36 24 43M24 12C32 20 32 36 24 43M13 13C7 21 8 35 14 42M35 13C41 21 40 35 34 42" fill="none" stroke="#c44d00" stroke-width="2.4"/>${shine('M9 20C10 17 12 15 14 15')}`),
};

/** What grows out of a pot, its foot at the middle of the bottom edge. 60 by 60. */
export const PLANT_ART = {
  cactus: svg(60, 60, `<path d="M20 60V22C20 8 40 8 40 22V60Z" fill="#12b76a"/><path d="M20 42C10 42 8 36 8 28C8 23 15 23 15 28C15 33 16 34 20 34M40 36C50 36 52 30 52 23C52 18 45 18 45 23C45 27 44 29 40 29" fill="#12b76a"/><path d="M27 18V54M33 18V54" fill="none" stroke="#a3f0b8" stroke-width="2" stroke-dasharray="1 7"/><path d="M22 14C16 12 18 4 25 7C25 0 35 0 35 7C42 4 44 12 38 14Z" fill="#ff5fa2"/>`),
  marigold: svg(60, 60, `<path d="M30 60V32M30 50C20 50 15 44 14 39C22 38 28 43 30 48M30 54C40 54 45 48 46 43C38 42 32 47 30 52" fill="#2fbf3a"/><g fill="#ff9a00"><circle cx="30" cy="8" r="7"/><circle cx="43" cy="15" r="7"/><circle cx="43" cy="28" r="7"/><circle cx="30" cy="34" r="7"/><circle cx="17" cy="28" r="7"/><circle cx="17" cy="15" r="7"/></g><circle cx="30" cy="21" r="10" fill="#ffd400"/><circle cx="30" cy="21" r="4" fill="#d14900" stroke="none"/>`),
  flytrap: svg(60, 60, `<path d="M29 60C30 46 25 42 26 34M31 60C32 52 42 48 46 40" fill="none" stroke="#1a9e3c" stroke-width="6"/><path d="M5 26C3 8 24 0 40 8C33 14 24 20 5 26Z" fill="#5bd61c"/><path d="M7 29C14 42 36 40 43 20C32 24 20 28 7 29Z" fill="#5bd61c"/><path d="M8 27C20 24 32 18 41 10C44 14 44 18 42 21C32 25 20 28 8 28Z" fill="#ff2459"/><path d="M14 23L17 28M21 20L24 26M28 17L31 24M35 13L38 21" fill="none" stroke="#fff" stroke-width="2.6"/><path d="M40 42C38 32 48 27 56 32C54 39 48 44 40 42Z" fill="#ff5f8f"/>`),
  fern: svg(60, 60, `<g fill="#10c078"><path d="M30 60C24 42 12 34 3 38C8 50 20 56 30 60Z"/><path d="M30 60C36 42 48 34 57 38C52 50 40 56 30 60Z"/><path d="M30 60C18 44 12 26 14 12C26 20 32 40 30 60Z"/><path d="M30 60C42 44 48 26 46 12C34 20 28 40 30 60Z"/><path d="M30 60C22 40 24 16 30 3C36 16 38 40 30 60Z"/></g><path d="M30 14V52M19 22L28 48M41 22L32 48M10 42L24 54M50 42L36 54" fill="none" stroke="#b6ffd0" stroke-width="2"/>`),
  bonsai: svg(60, 60, `<path d="M26 60C32 50 20 46 24 36C26 30 34 32 34 26L39 28C38 36 30 38 32 44C34 50 36 54 35 60Z" fill="#c2461c"/><path d="M3 34C2 25 14 22 18 26C24 24 29 32 24 36C18 41 6 40 3 34Z" fill="#0aa06a"/><path d="M20 18C18 6 34 0 40 8C52 5 60 16 53 24C46 31 24 30 20 18Z" fill="#0aa06a"/><path d="M27 15C30 9 36 9 39 13M9 31C11 28 14 28 17 30" fill="none" stroke="#8ff5bb" stroke-width="2.6"/>`),
  daisy: svg(60, 60, `<path d="M30 60V30M22 60C20 50 14 48 10 48M38 60C40 48 46 46 50 46" fill="none" stroke="#2fbf3a" stroke-width="5"/><g fill="#fff"><ellipse cx="30" cy="8" rx="5.5" ry="8"/><ellipse cx="30" cy="34" rx="5.5" ry="8"/><ellipse cx="17" cy="21" rx="8" ry="5.5"/><ellipse cx="43" cy="21" rx="8" ry="5.5"/><ellipse cx="21" cy="12" rx="6" ry="7" transform="rotate(-45 21 12)"/><ellipse cx="39" cy="12" rx="6" ry="7" transform="rotate(45 39 12)"/><ellipse cx="21" cy="30" rx="6" ry="7" transform="rotate(45 21 30)"/><ellipse cx="39" cy="30" rx="6" ry="7" transform="rotate(-45 39 30)"/></g><circle cx="30" cy="21" r="8" fill="#ffcc00"/>`),
  ivy: svg(60, 60, `<path d="M30 60C28 44 14 42 10 28M30 60C34 42 48 44 50 26M30 60C28 42 34 30 28 14" fill="none" stroke="#0c7a3f" stroke-width="4"/><g fill="#22c55e"><path d="M10 30C1 30 1 20 5 16C8 20 14 16 18 18C19 25 16 30 10 30Z"/><path d="M50 28C41 28 41 18 45 14C48 18 54 14 58 16C59 23 56 28 50 28Z"/><path d="M28 16C17 16 17 5 22 1C26 6 32 2 37 4C38 12 35 16 28 16Z"/><path d="M22 46C12 48 10 39 13 35C17 38 22 34 26 36C28 41 26 45 22 46Z"/><path d="M40 47C32 47 32 39 35 35C38 38 43 35 47 37C48 43 45 47 40 47Z"/></g>`),
  chives: svg(60, 60, `<path d="M18 60C16 40 10 26 6 20M25 60C24 38 20 20 18 8M32 60V6M38 60C40 38 44 20 47 9M44 60C46 44 52 30 56 24" fill="none" stroke="#0fa04a" stroke-width="6"/><path d="M18 60C16 40 10 26 6 20M25 60C24 38 20 20 18 8M32 60V6M38 60C40 38 44 20 47 9M44 60C46 44 52 30 56 24" fill="none" stroke="#6af05a" stroke-width="2.6"/><g fill="#d24bff"><circle cx="18" cy="8" r="6"/><circle cx="32" cy="7" r="6.5"/><circle cx="47" cy="9" r="6"/></g>`),
};

const seven = '<path d="M27 37H40L32 53" fill="none" stroke="#fff" stroke-width="4.5"/>';
const nine = '<path d="M39 41A5.4 5.4 0 1 0 28 41A5.4 5.4 0 0 0 39 41C39 47 37 51 33 54" fill="none" stroke="#fff" stroke-width="4.2"/>';
/** An empty pot, 66 by 60: the face is drawn over it, live, and the number is low on it. */
const pot = ({ glaze, light, deep }, trim) => svg(66, 60, `<path d="M11 18H55L49 54C49 57 46 58 43 58H23C20 58 17 57 17 54Z" fill="${glaze}"/><path d="M42 19H53L47.500 53C47 56 45 56.500 43 56.500H37C41 48 43 32 42 19Z" fill="${deep}" stroke="none"/>${trim}<path d="M11 18H55L49 54C49 57 46 58 43 58H23C20 58 17 57 17 54Z" fill="none"/><path d="M6 6C6 4 7 3 9 3H57C59 3 60 4 60 6V16C60 18 59 19 57 19H9C7 19 6 18 6 16Z" fill="${light}"/><path d="M11 8H30" fill="none" stroke="#fff" stroke-width="3" opacity=".8"/>`);
export const POT_ART = [
  pot(SIDES[0], '<path d="M16 47L50 47" fill="none" stroke="#fff" stroke-width="3" opacity=".9"/>'),
  pot(SIDES[1], '<g fill="#fff" stroke="none" opacity=".9"><circle cx="22" cy="48" r="2.2"/><circle cx="29" cy="48" r="2.2"/><circle cx="36" cy="48" r="2.2"/><circle cx="43" cy="48" r="2.2"/></g>'),
];
/** The numbers, for the gates and the score. */
export const NUMBER_ART = [seven, nine];

export const CRACK_ART = [
  '<path d="M44 19L40 27L45 32" />',
  '<path d="M44 19L40 27L45 32L41 39M16 24L23 29L20 36" />',
  '<path d="M44 19L40 27L45 32L40 42L45 50M16 24L23 29L19 38L26 44L23 57M33 19L30 24M6 12L13 10L15 17" />',
].map((d) => `<svg viewBox="0 0 66 60"><g fill="none" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round">${d}</g></svg>`);

const cat = (body) => svg(72, 56, body);
/** The cat from over the road: asleep, awake, and with a paw out. Its feet are at the bottom edge. */
export const CAT_ART = [
  cat(`<path d="M8 55C2 42 12 28 30 27C40 20 60 24 64 38C67 48 62 55 54 55Z" fill="#ff8a1f"/><path d="M46 28L46 17L54 23L62 18L63 31" fill="#ff8a1f"/><circle cx="54" cy="37" r="13" fill="#ff8a1f"/><path d="M46 37C48 40 51 40 52 37M57 37C58 40 61 40 63 37" fill="none"/><path d="M54 42L52 44H57Z" fill="${INK}"/><path d="M20 30L24 38M29 28L32 36M12 38L18 43" fill="none" stroke="#c74c00"/><path d="M10 52C20 56 36 54 42 48" fill="none" stroke="#c74c00" stroke-width="5"/>`),
  cat(`<path d="M14 54C4 50 0 36 8 26" fill="none" stroke-width="9"/><path d="M14 54C4 50 0 36 8 26" fill="none" stroke="#ff8a1f" stroke-width="4"/><path d="M16 55C12 38 20 26 34 25L54 32C58 42 56 50 55 55Z" fill="#ff8a1f"/><path d="M31 16L30 1L41 7L50 7L60 1L61 17" fill="#ff8a1f"/><ellipse cx="46" cy="19" rx="17" ry="14" fill="#ff8a1f"/><circle cx="40" cy="18" r="5" fill="#eaff3d"/><circle cx="53" cy="18" r="5" fill="#eaff3d"/><path d="M40 15V21M53 15V21" fill="none" stroke-width="2.6"/><path d="M47 25L44 23H50Z" fill="#ff2f7d" stroke-width="2"/><path d="M22 34L28 38M20 42L27 44" fill="none" stroke="#c74c00"/><path d="M40 55V46M50 55V46" fill="none" stroke-width="2.4"/>`),
  cat(`<path d="M10 54C2 44 4 30 14 24" fill="none" stroke-width="9"/><path d="M10 54C2 44 4 30 14 24" fill="none" stroke="#ff8a1f" stroke-width="4"/><path d="M12 55C10 38 20 28 34 27L52 34C54 44 53 50 52 55Z" fill="#ff8a1f"/><path d="M44 36C54 34 60 24 62 12C70 12 72 20 68 28C64 38 56 44 48 44Z" fill="#ff8a1f"/><path d="M62 13V8M66 12L68 8M59 15L56 11" fill="none" stroke-width="2.4"/><path d="M22 18L18 4L30 8L38 6L46 0L50 16" fill="#ff8a1f"/><ellipse cx="35" cy="20" rx="16" ry="13" fill="#ff8a1f"/><path d="M24 14L33 18M47 13L39 18" fill="none"/><circle cx="29" cy="20" r="3.6" fill="#eaff3d"/><circle cx="42" cy="20" r="3.6" fill="#eaff3d"/><path d="M29 27H42L36 32Z" fill="#fff"/>`),
];

/** The name in strokes, each letter 40 wide and 60 high; the letters O are pots. */
export const LETTERS = {
  P: 'M8 56V6H22C38 6 38 34 22 34H8', T: 'M4 6H36M20 6V56', S: 'M34 14C30 2 6 2 7 18C8 32 34 28 34 44C34 60 8 60 5 46', H: 'M7 6V56M33 6V56M7 31H33',
};
const potO = (side) => `<g transform="translate(-3 4)">${pot(SIDES[side], '').replace(/<\/?svg[^>]*>/g, '')}<circle cx="24" cy="30" r="6.500" fill="#fff" stroke="${INK}" stroke-width="3"/><circle cx="42" cy="30" r="6.500" fill="#fff" stroke="${INK}" stroke-width="3"/><circle cx="${side ? 22 : 26}" cy="31" r="2.800" fill="${INK}"/><circle cx="${side ? 40 : 44}" cy="31" r="2.800" fill="${INK}"/><path d="M27 43C30 47 36 47 39 43" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/></g>`;
/** The name as an SVG in two lines, the second a step in. */
export function nameplate() {
  const line = (word, x, y, turn, gap) => [...word].map((letter, i) => {
    const at = `translate(${x + gap[i]} ${y + (i % 2 ? 4 : 0)}) rotate(${turn[i]} 20 30)`;
    if (letter === 'O') return `<g transform="${at}">${potO(y ? 1 : 0)}</g>`;
    const d = LETTERS[letter];
    return `<g transform="${at}" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${d}" stroke="${INK}" stroke-width="24"/><path d="${d}" transform="translate(0 5)" stroke="${INK}" stroke-width="24"/><path d="${d}" stroke="#fff" stroke-width="12"/></g>`;
  }).join('');
  return `<svg viewBox="-14 -16 288 176" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${line('POT', 52, 0, [-5, 4, -3], [0, 52, 118])}${line('SHOTS', 0, 80, [4, -3, 5, -4, 3], [0, 51, 103, 169, 217])}</svg>`;
}

/** The drawings as the sprites module takes them. */
export const drawings = () => ({
  ...Object.fromEntries(Object.entries(VEG_ART).map(([name, text]) => [name, name === 'pea' ? { w: 20, h: 20, svg: text } : { w: 56, h: 56, svg: text }])),
  ...Object.fromEntries(Object.entries(PLANT_ART).map(([name, text]) => [name, { w: 60, h: 60, svg: text }])),
  pot: { w: 66, h: 60, svg: POT_ART },
  crack: { w: 66, h: 60, svg: CRACK_ART },
  cat: { w: 72, h: 56, svg: CAT_ART },
});
