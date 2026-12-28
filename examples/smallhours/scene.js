// The garden above the pad, drawn from the log and the clock and from nothing else. A dormouse in a hammock does what the
// baby does: asleep, feeding, just fed, awake. Each feed of the last 24 hours is a blossom on the bough, and each nappy
// hangs on the washing line. Whoever else is about at that hour keeps the parent company: an owl at one, a fox at three.
// The moon has the phase it has tonight. Nothing moves until something is logged; then that one thing does, once.
import { HOUR, MINUTE, night, timers } from './rules.js';

const DAY = 24 * HOUR;
/** How long after a feed the dormouse sits back, full. */
const FULL = 20 * MINUTE;
/** How long the words under the garden are about what was just logged. */
const FRESH = 2 * MINUTE;

/** Who is about, from which hour, and what is said of them while the baby is up and while it sleeps. The owl stays past midnight. */
const VISITORS = [
  { from: 2, name: 'fox', up: ['The fox is up too, and won’t mention the dressing gown.', 'Also up: the fox, on its way home from somewhere.'], hush: ['The fox is taking the long way round, quietly.', 'All quiet. The fox saw nothing.'] },
  { from: 4, name: 'blackbird', up: ['The blackbird is warming up. Morning is on its way.', 'Also up: the blackbird, with a song to practise.'], hush: ['The blackbird is humming, not singing.', 'The blackbird is saving the loud bit for later.'] },
  { from: 7, name: 'snail', up: ['The snail is in no hurry either.', 'The snail set out yesterday. It is going well.'], hush: ['The snail was always going to be quiet.', 'The snail is tiptoeing, on its one foot.'] },
  { from: 14, name: 'cat', up: ['The cat is helping, in its own way.', 'The cat has come to see what everyone is doing.'], hush: ['The cat approves of this.', 'The cat is on the door. Nobody rings the bell.'] },
  { from: 20, name: 'hedgehog', up: ['The hedgehog has just clocked on.', 'Also up: the hedgehog, who likes these hours.'], hush: ['The hedgehog is going round on tiptoe.', 'All quiet. The hedgehog is closing its mouth to chew.'] },
  { from: 23, name: 'owl', up: ['The owl is up too, and glad of the company.', 'Also up: the owl. It does this every night.'], hush: ['The owl has stopped hooting, as a courtesy.', 'All quiet. The owl has the watch.'] },
];
export const visitor = (t) => VISITORS.findLast((v) => new Date(t).getHours() >= v.from) ?? VISITORS.at(-1);

/** The night animals about when something was logged, in the order they were met. */
export const company = (entries) => [...new Set(entries.map((e) => e.data.start).filter(night).sort((a, b) => a - b).map((t) => visitor(t).name))];

/** How far the moon is from one new moon to the next, from 0 to 1, by its mean length: right to about half a day. */
export function moonAge(t) {
  const moons = (t - Date.UTC(2000, 0, 6, 18, 14)) / (29.530588853 * DAY);
  return moons - Math.floor(moons);
}

const count = (n) => ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'][n] ?? String(n);

/** What the garden shows: `mouse` is what the dormouse does, `feeds` and `nappies` the keys of the last 24 hours, oldest first. */
export function garden(entries, now) {
  const last = (type) => entries.filter((e) => e.data.type === type && e.data.start > now - DAY && e.data.start <= now).map((e) => e.key).reverse();
  const [feeds, nappies] = [last('feed'), last('nappy')];
  const asleep = timers(entries, 'sleep').length > 0;
  const fed = Math.max(...entries.filter((e) => e.data.type === 'feed').map((e) => e.data.end ?? e.data.start));
  const mouse = asleep ? 'asleep' : timers(entries, 'feed').length ? 'feeding' : now - fed < FULL ? 'full' : 'awake';
  const who = visitor(now);
  // Two lines for each hour and state, by turns: the same one all through an hour, on both phones.
  const line = (lines) => lines[Math.floor(now / HOUR) % 2];
  const newest = entries.find((e) => now - e.data.start < FRESH && e.data.start <= now && ['feed', 'nappy', 'sleep'].includes(e.data.type))?.data;
  let says = asleep ? line(who.hush) : mouse === 'feeding' ? 'The dormouse is having a little something too.' : mouse === 'full' ? 'The dormouse is full to the whiskers.' : line(who.up);
  if (newest?.type === 'nappy') says = nappies.length === 1 ? 'The first on the line.' : `${count(nappies.length)} on the line now.`;
  else if (newest?.type === 'feed') says = 'A new blossom on the bough.';
  else if (newest && asleep) says = 'Shh. The dormouse too.';
  return { mouse, who: who.name, feeds, nappies, says };
}

// ---- drawings ----
// Paper shapes in the page's own colours, by class (app.css), so night and day are one drawing. An animal stands on y = 0.

const ANIMALS = {
  hedgehog: `<path class="coat" d="M-13-4l-5-5 5-1-3-6 6 0-1-7 6 3 1-7 5 5 4-6 3 6 6-3 0 6 6 0-3 5 6 3-5 3 4 4-5 1z"/><path class="front" d="M-2-3C-3-13-11-15-16-12-19-9-22-7-26-5c-2 1-1 4 1 4C-18 0-8 1-2-3z"/><path class="paw" d="M-9-1h6v2h-6zM8-1h7v2H8z"/><circle class="ink" cx="-26" cy="-4.500" r="1.900"/><circle class="ink" cx="-17" cy="-8" r="1.500"/><circle class="paw" cx="-9" cy="-10" r="3"/>`,
  owl: `<path class="bark" d="M-13-11h26l3 11h-32z"/><ellipse class="far" cx="0" cy="-11" rx="13" ry="2.500"/><path class="coat" d="M-12-41l5 3q7-3 14 0l5-3q2 8 1 14 0 15-13 15t-13-15q-1-6 1-14z"/><path class="front" d="M-7-22q7 5 14 0-1 9-7 9t-7-9z"/><path class="paw" d="M-13-27q-3 9 3 14 2-6-3-14zM13-27q3 9-3 14-2-6 3-14z"/><circle class="front" cx="-5.500" cy="-31" r="6"/><circle class="front" cx="5.500" cy="-31" r="6"/><circle class="ink" cx="-5" cy="-31" r="3.200"/><circle class="ink" cx="5" cy="-31" r="3.200"/><circle class="gleam" cx="-6" cy="-32.200" r="1"/><circle class="gleam" cx="4" cy="-32.200" r="1"/><path class="beak" d="M-1.800-28h3.600l-1.800 4z"/><path class="beak" d="M-6-12h4v2h-4zM2-12h4v2H2z"/>`,
  fox: `<path class="coat" d="M6-2C20 2 27-7 23-18c-1-4-4-6-6-8 1 9-3 12-9 14z"/><path class="front" d="M23-18c-1-4-4-6-6-8 0 4 0 6-1 8 3 2 5 1 7 0z"/><path class="coat" d="M-9 0c-1-10 1-20 7-24h4C9-20 12-10 11 0z"/><path class="front" d="M-5-20Q0-6 4-20l-2-4h-5z"/><path class="paw" d="M-9 0v-4h6v4zM2 0v-4h6v4z"/><path class="coat" d="M-13-44l7 5q6-2 12 0l7-5q1 9-2 14L0-19l-11-11q-3-5-2-14z"/><path class="front" d="M-11-30Q-5-30 0-23 5-30 11-30L0-19z"/><path class="paw" d="M-11.500-41l4 3-3 4zM11.500-41l-4 3 3 4z"/><circle class="ink" cx="-5" cy="-32" r="1.600"/><circle class="ink" cx="5" cy="-32" r="1.600"/><circle class="ink" cx="0" cy="-20.500" r="2"/>`,
  blackbird: `<path class="stem" d="M-3-3v3M3-3v3"/><path class="coat" d="M22-7L8-15C5-21 0-25-5-25-11-25-14-21-13-16-13-7-6-2 1-2 9-2 12-7 22-7z"/><path class="front" d="M12-9C6-17 0-16-3-12c2 7 9 7 15 3z"/><path class="beak" d="M-12-22l-8-5 5 7zM-13-19l-7 1 8 2z"/><circle class="beak" cx="-8" cy="-20" r="2.300"/><circle class="ink" cx="-8" cy="-20" r="1.300"/><path class="stem" d="M-25-30v-9l6-2v9"/><circle class="paw" cx="-26.500" cy="-30" r="2"/><circle class="paw" cx="-20.500" cy="-32" r="2"/>`,
  snail: `<path class="front" d="M-24-14c0-5 7-6 8-1 1 6 3 9 9 9h22q6 0 9 6h-37c-8 0-10-6-11-14z"/><path class="line" d="M-22-15l-3-8M-18-16l1-8"/><circle class="front" cx="-25" cy="-23.500" r="1.800"/><circle class="front" cx="-17" cy="-24.500" r="1.800"/><circle class="ink" cx="-20" cy="-13" r="1.300"/><circle class="coat" cx="5" cy="-15" r="13"/><path class="swirl" d="M14-9a10 10 0 1 0-15 2 7 7 0 1 0 5-12 4 4 0 1 0 2 5"/>`,
  cat: `<path class="tail" d="M12-3c12 3 15-6 10-13"/><path class="coat" d="M-11 0c-2-12 2-22 6-25H5c5 4 9 14 7 25z"/><path class="front" d="M-5-19Q0-9 5-19 4-10 3 0h-6z"/><path class="coat" d="M-12-41l6 4q6-2 12 0l6-4q2 7 1 12-2 9-13 9t-13-9q-1-5 1-12z"/><path class="paw" d="M-10.500-38l3 2-3 4zM10.500-38l-3 2 3 4zM-2-37h1.200v4H-2zM1-37h1.200v4H1z"/><circle class="beak" cx="-5" cy="-29" r="2.800"/><circle class="beak" cx="5" cy="-29" r="2.800"/><path class="ink" d="M-5-31.500q1.600 2.500 0 5-1.600-2.500 0-5zM5-31.500q1.600 2.500 0 5-1.600-2.500 0-5z"/><path class="beak" d="M-1.500-26h3L0-24z"/><path class="line thin" d="M0-24v1.500M-3-22.500q3 1.500 6 0M-8-25l-8-1M-8-23.500l-7 2M8-25l8-1M8-23.500l7 2"/><path class="paw" d="M-8-1.500h6V0h-6zM2-1.500h6V0H2z"/>`,
};

const HEAD = '<circle class="fur" cx="84" cy="31" r="6"/><circle class="fur" cx="108" cy="31" r="6"/><circle class="pink" cx="84" cy="31" r="3.200"/><circle class="pink" cx="108" cy="31" r="3.200"/><path class="fur" d="M96 28c10 0 16 6 16 13s-7 12-16 12-16-5-16-12 6-13 16-13z"/><path class="pale" d="M96 41c6 0 11 2 13 6-3 4-7 6-13 6s-10-2-13-6c2-4 7-6 13-6z"/><circle class="ink" cx="96" cy="44" r="1.900"/><path class="line thin" d="M96 46v2M84 45l-9-1.500M84 47.500l-8 2M108 45l9-1.500M108 47.500l8 2"/>';
const EYES = '<circle class="ink" cx="88.500" cy="39.500" r="3.200"/><circle class="ink" cx="103.500" cy="39.500" r="3.200"/><circle class="gleam" cx="87.400" cy="38.300" r="1.100"/><circle class="gleam" cx="102.400" cy="38.300" r="1.100"/>';
const SMILES = '<path class="shut" d="M85 40.500q3.500-4 7 0M100 40.500q3.500-4 7 0"/>';
const SITTING = '<path class="tail" d="M112 62c14 2 20-8 15-19"/><path class="fur" d="M80 72c-2-14 4-22 16-22s18 8 16 22z"/><path class="pale" d="M88 72c-1-11 2-17 8-17s9 6 8 17z"/>';
const PAWS = '<ellipse class="fur" cx="82" cy="65" rx="4.500" ry="3.200"/><ellipse class="fur" cx="110" cy="65" rx="4.500" ry="3.200"/>';
/** The dormouse behind the cloth, and what it has over the rim. */
const MOUSE = {
  awake: [SITTING + HEAD + EYES, PAWS],
  full: [SITTING + HEAD + SMILES + '<path class="milk" d="M96 46.500q-3 3.500-7 1 0 4 7 3.500 7 .5 7-3.500-4 2.500-7-1z"/>', '<ellipse class="fur" cx="89" cy="62" rx="4.500" ry="3.200"/><ellipse class="fur" cx="103" cy="62" rx="4.500" ry="3.200"/>'],
  feeding: [SITTING + HEAD + SMILES, '<path class="milk" d="M89.500 49h13l-1.500 5h-10z"/><path class="cup" d="M88 51.500h16c0 7-3 10-8 10s-8-3-8-10z"/><ellipse class="fur" cx="87.500" cy="57" rx="4" ry="3.200"/><ellipse class="fur" cx="104.500" cy="57" rx="4" ry="3.200"/>'],
  asleep: ['<path class="fur" d="M62 66c-2-15 12-24 28-22 14 2 22 10 20 24z"/><circle class="fur" cx="117" cy="42" r="5.500"/><circle class="pink" cx="117" cy="42" r="2.800"/><path class="fur" d="M98 52c2-8 10-11 18-8 8 2 14 8 16 13 0 3-3 5-7 6-12 3-29 3-27-11z"/><path class="pale" d="M112 60c5-5 13-6 20-3 0 3-3 5-7 6-5 1-10 1-13-3z"/><circle class="ink" cx="131.500" cy="56.500" r="1.900"/><path class="shut" d="M114 54q3.500 3.500 7 .5"/><path class="cap" d="M100 48c0-8 7-13 17-11-4-9-18-13-27-5-5 4-7 10-9 13 6-4 10-5 12-3 3 2 4 5 7 6z"/><path class="trim" d="M100 49.500c1-7 8-12 17-11.500" /><circle class="bobble" cx="80" cy="46" r="3.500"/><path class="tail" d="M66 63c8-10 26-12 40 1"/>', '<ellipse class="fur" cx="113" cy="65" rx="4.500" ry="3"/>'],
};
const CLOTH = '<path class="cloth" d="M50 31C56 54 70 65 96 65s42-13 48-38c1 36-18 57-48 57S46 66 50 31z"/><path class="stripe" d="M52 50c8 14 23 21 44 21s37-9 45-24M58 64c9 9 21 13 38 13s29-5 37-15"/><path class="line rope" d="M49 23l1 9M145 19l-1 9"/>';

const TREE = '<path class="bark" d="M8 104C14 60 10 20 2-140H24C24-20 26 0 25 12 60 24 90 14 118 9 140 5 160 8 184 15 160 13 140 12 120 16 90 24 60 32 26 28 26 60 28 84 34 104z"/>';

/** Where the bough is at `x`, and where the washing line hangs. */
const bough = (x) => 27 - 9 * Math.sin((x - 20) / 58) - x * 0.03;
const line = (x) => {
  const t = (x - 176) / 172;
  return 13 * (1 - t) ** 2 + 110 * t * (1 - t) + 19 * t * t;
};

/** The lit part of the moon on a circle of radius r, waxing on the right as it is north of the equator. */
function lit(age, r) {
  const x = r * Math.cos(age * 2 * Math.PI);
  const [near, far] = age < 0.5 ? [1, x > 0 ? 0 : 1] : [0, x > 0 ? 1 : 0];
  return `M0-${r}A${r} ${r} 0 0 ${near} 0 ${r}A${Math.abs(x).toFixed(2)} ${r} 0 0 ${far} 0-${r}z`;
}

/** Where the `i`th of `n` things goes: one after another from the left, closer together once they would not fit. */
const place = (n, i, from, to, apart) => from + i * Math.min(apart, (to - from) / Math.max(1, n - 1));

/** An animal by itself, for a line of the log. */
export const portrait = (name) => `<svg viewBox="-29 -46 58 47" class="animal ${name}" aria-hidden="true">${ANIMALS[name]}</svg>`;

/** The garden as markup. It holds only drawings of this file and numbers: nothing a record says. `fresh` are the keys to bring in with a movement. */
export function draw({ mouse, who, feeds, nappies }, now, fresh = []) {
  const dark = night(now);
  const h = new Date(now).getHours() + new Date(now).getMinutes() / 60;
  const across = dark ? ((h + 4) % 24) / 11 : (h - 7) / 13; // how much of the night, or of the day, is over
  const blossom = (key, i) => {
    const x = place(feeds.length, i, 34, 172, 17);
    const y = bough(x) + (i % 2 ? 4.5 : -4);
    return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(i * 47) % 72})"><g class="blossom${fresh.includes(key) ? ' new' : ''}">${[0, 72, 144, 216, 288].map((a) => `<circle cx="0" cy="-3.400" r="2.900" transform="rotate(${a})"/>`).join('')}<circle class="heart" r="1.900"/></g></g>`;
  };
  const nappy = (key, i) => {
    const x = place(nappies.length, i, 187, 336, 18);
    return `<g transform="translate(${x.toFixed(1)} ${line(x).toFixed(1)})"><g class="pegged${fresh.includes(key) ? ' new' : ''}"><path d="M-6.500 0h13v3q0 9-6.500 9t-6.500-9z"/><path class="hem" d="M-6.500 4q4 .5 4.500 7M6.500 4q-4 .5-4.500 7"/><path class="peg" d="M-5.500-2.500v4M5.500-2.500v4"/></g></g>`;
  };
  const sky = dark
    ? `<circle class="dim" r="10"/><path class="lit" d="${lit(moonAge(now), 10)}"/>`
    : `<circle class="sun" r="8.500"/>${Array.from({ length: 12 }, (_, i) => `<path class="ray" d="M0-11.500v-2.500" transform="rotate(${i * 30})"/>`).join('')}`;
  const stars = [[7, 60], [21, 28], [33, 66], [46, 20], [58, 52], [71, 12], [83, 46], [94, 22]];
  // Placed by attributes: the page's policy refuses a style written in markup.
  return `<svg class="sky" aria-hidden="true">${dark ? stars.map(([x, y]) => `<circle class="star" cx="${x}%" cy="${y}%" r="1"/>`).join('') : ''}<svg x="${(60 + 28 * across).toFixed(1)}%" y="30%"><g transform="translate(0 -14)">${sky}</g></svg></svg>
<svg class="ground" viewBox="0 0 360 98" aria-hidden="true">
<path class="far" d="M0 92Q60 74 140 86T360 78V104H0z"/>
${TREE}
<path class="wash" d="M176 13Q262 55 348 19"/><path class="bark" d="M346 14h5l2 90h-9z"/>
<path class="near" d="M0 97Q90 86 180 95T360 91V104H0z"/>
${feeds.map(blossom).join('')}${nappies.map(nappy).join('')}
<g class="hammock ${mouse}${fresh.includes('mouse') ? ' new' : ''}">${MOUSE[mouse][0]}${CLOTH}${MOUSE[mouse][1]}</g>
<g transform="translate(272 95)"><g class="animal ${who}">${ANIMALS[who]}</g></g>
</svg>`;
}

/** The dormouse in its hammock with nothing else there yet, for a screen that has nothing to show. */
export const waiting = () => `<svg class="ground" viewBox="0 -4 200 108" aria-hidden="true">${TREE}<path class="near" d="M0 97Q90 86 200 96V104H0z"/><g class="hammock">${MOUSE.awake[0]}${CLOTH}${MOUSE.awake[1]}</g></svg>`;
