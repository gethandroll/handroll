// The cleared sheets, kept as records, and the album of flowers pressed on them.
import { handroll } from '/_handroll/client.js';
import { dayOf, tally } from './deals.js';
import { FLOWERS, picture } from './flowers.js';

const $ = (id) => document.getElementById(id);

let read = null; // what the records come to, from `tally`, or null before the first read has worked
let failed = null; // why the last read did not work: an error, or null
let shown = null; // the flower whose card is open

/** What the records of cleared sheets come to, or null before they have been read. */
export const sofar = () => read;
/** How many sheets each flower was pressed on. */
const pressed = () => read?.pressed ?? new Map();

export async function refresh() {
  try {
    const found = [];
    let cursor;
    do {
      const page = await handroll.records.list({ kind: 'sheet', limit: 200, ...(cursor && { cursor }) });
      found.push(...page.records.map((r) => r.data));
      ({ cursor } = page);
    } while (cursor);
    read = tally(found, dayOf(new Date()));
    failed = null;
  } catch (error) {
    failed = error;
  }
  if ($('album').open) draw();
}

/** A flower on its ground, as an element to lay in a page. */
export function card(flower, tag = 'button') {
  const el = document.createElement(tag);
  if (tag === 'button') el.type = 'button';
  el.className = 'card';
  el.style.setProperty('--ground', flower.ground);
  const img = document.createElement('img');
  img.src = picture(flower);
  img.alt = '';
  el.append(img);
  return el;
}

/** On how many sheets a flower is pressed to be in full bloom. */
const BLOOM = 5;

export const plural = (n, one, more) => `${n.toLocaleString()} ${new Intl.PluralRules('en').select(n) === 'one' ? one : more}`;

export function openAlbum() {
  shown = null;
  draw();
}

export const albumLine = () => (read ? `${pressed().size} of ${FLOWERS.length} pressed` : 'All you have pressed');

function draw() {
  const times = pressed();
  $('album-count').textContent = read
    ? times.size
      ? `${times.size} of ${FLOWERS.length} pressed, ${[...times.values()].filter((n) => n >= BLOOM).length} in full bloom. A flower is yours when you clear a sheet it is on, and in full bloom after ${BLOOM}.`
      : 'None yet. A flower is yours when you clear a sheet it is on.'
    : failed?.status === 401
      ? 'This phone is signed out, so your flowers could not be read. They are safe: sign in again from the menu.'
    : failed
      ? 'Your flowers could not be read. They are safe: open this again when you have a connection.'
      : 'Reading your flowers…';
  $('flowers').replaceChildren(
    ...(read ? FLOWERS : []).map((flower) => {
      const el = document.createElement('button');
      el.type = 'button';
      const has = times.has(flower.id);
      el.className = has ? 'flower' : 'flower none';
      el.classList.toggle('bloom', times.get(flower.id) >= BLOOM);
      el.setAttribute('aria-pressed', String(shown === flower.id));
      const name = document.createElement('span');
      name.textContent = has ? flower.name : 'Not yet';
      el.append(card(flower, 'span'), name);
      el.disabled = !has;
      el.onclick = () => {
        shown = flower.id;
        for (const other of $('flowers').children) other.setAttribute('aria-pressed', String(other === el));
        show(flower, times.get(flower.id));
        el.scrollIntoView({ block: 'nearest' });
      };
      return el;
    }),
  );
  $('card').hidden = !shown;
}

function show(flower, n) {
  $('card').hidden = false;
  $('card').style.setProperty('--ground', flower.ground);
  $('card-picture').src = picture(flower);
  $('card-name').textContent = flower.name;
  $('card-says').textContent = flower.says;
  $('card-times').textContent = `Pressed on ${plural(n, 'sheet', 'sheets')}${n < BLOOM ? `. ${BLOOM - n} more to full bloom` : ', in full bloom'}`;
}
