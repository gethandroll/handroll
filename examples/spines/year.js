// A year looked back on: how many, how thick, month by month as piles of the books themselves, and a picture of it to share.
import * as B from './books.js';
import { $, button, draw, h, toast } from './page.js';
import { paintBoard, paintBook, paintPlank, pen } from './paint.js';
import { BOARD, ROOM, boards, fitting } from './shelf.js';
import { hand, unit } from './sheets.js';
import { books, store, yearRecords } from './state.js';

let chosen = null; // null is this year
const current = () => chosen ?? B.yearIn(B.dayOf());
export const pickYear = (year) => (chosen = year === B.yearIn(B.dayOf()) ? null : year);

export function drawYear() {
  const all = books();
  const year = current();
  const y = B.yearOf(all, year);
  const list = B.years(all);
  if (!list.some(([n]) => n === year)) return pickYear(list[0][0]), drawYear();
  const { goal, words } = B.yearRecord(yearRecords(), year)?.data ?? {};
  const pages = B.pagesIn(y.list.map((r) => r.book));
  const some = y.sized < y.count ? ' known' : '';
  const facts = [
    y.favourites.length > 0 && [y.favourites.length === 1 ? 'Your favourite' : 'Your favourites', y.favourites.slice(0, 2).map((b) => b.title).join(' and '), y.favourites.length > 2 ? `and ${y.favourites.length - 2} more with ${B.starred(y.favourites[0].rating)}` : B.starred(y.favourites[0].rating)],
    y.author && ['Most from', y.author.name, B.count(y.author.times, 'book')],
    y.longest && [`The thickest${some}`, y.longest.title, B.count(y.longest.pages, 'page')],
    y.shortest && y.shortest !== y.longest && [`The thinnest${some}`, y.shortest.title, B.count(y.shortest.pages, 'page')],
    y.quickest && ['The quickest', y.quickest.book.title, B.count(y.quickest.days, 'day')],
    y.rating && ['Your stars, on average', B.number(y.rating, 1), 'of 5'],
    y.again > 0 && ['Read again', B.count(y.again, 'book'), 'old friends'],
    y.stopped > 0 && ['Gave up on', B.count(y.stopped, 'book'), 'life is short'],
  ].filter(Boolean);
  const now = year === B.yearIn(B.dayOf());
  draw(
    $('year'),
    list.length > 1 && h('div', { class: 'years', role: 'group', 'aria-label': 'Which year', key: 'years' }, list.map(([n, many]) => h('button', { type: 'button', 'data-do': 'year', 'data-id': n, 'aria-pressed': String(n === year), 'aria-label': `${n}, ${B.count(many, 'book')}`, key: n }, String(n)))),
    h('div', { class: 'hero', key: 'hero' }, h('b', {}, B.number(y.count)), h('p', {}, `${y.count === 1 ? 'book' : 'books'} in ${year}${pages && `, ${pages}`}`)),
    (now || goal) &&
      h(
        'div',
        { class: 'goal', key: 'goal' },
        goal > 0 && h('div', { class: 'bar', role: 'img', 'aria-label': `${y.count} of ${goal}` }, h('i', { 'data-far': Math.min(100, (y.count / goal) * 100) })),
        h('div', { class: 'line' }, h('label', { for: 'goal' }, 'My goal'), h('input', { id: 'goal', inputmode: 'numeric', maxlength: 4, autocomplete: 'off', placeholder: '24', enterkeyhint: 'done' }), h('span', {}, !goal ? 'books this year' : y.count >= goal ? 'books. You made it!' : now ? `books, ${B.number(goal - y.count)} to go` : 'books')),
      ),
    words && [h('p', { class: 'told', key: 'words' }, words)],
    y.count > 0 && [
      h('h2', { key: 'h-months' }, 'Month by month'),
      h('canvas', { id: 'months', role: 'img', 'aria-label': y.months.map((m, i) => m.length && `${B.monthName(i)} ${m.length}`).filter(Boolean).join(', ') || 'No months known', key: 'months' }),
      y.loose > 0 && h('p', { key: 'loose' }, `${y.loose === y.count ? B.count(y.loose, 'book has', 'books have') : B.count(y.loose, 'more book has', 'more books have')} no month.`),
      facts.length > 0 && h('dl', { class: 'facts', key: 'facts' }, facts.map(([what, big, small]) => h('div', {}, h('dt', {}, what), h('dd', {}, big, h('small', {}, small))))),
      h('div', { class: 'under', key: 'share' }, button(`Share a picture of ${year}`, 'share-year', { class: 'go' })),
    ],
    y.count === 0 && h('p', { key: 'none' }, now ? 'Nothing finished yet this year. The first one starts your pile here.' : 'Nothing finished in this year.'),
  );
  const field = $('goal');
  if (field && field !== document.activeElement) field.value = goal ?? '';
  for (const el of $('year').querySelectorAll('[data-far]')) el.style.width = `${el.dataset.far}%`;
  if (y.count) paintMonths(y);
}

/** Each month's books lying in a pile, as thick as they are. */
function paintMonths({ months }) {
  const canvas = $('months');
  const width = canvas.clientWidth;
  if (!width) return;
  const u = unit();
  const column = width / 12;
  const foot = 24 * Math.min(u, 1.3);
  const tallest = Math.max(...months.map((m) => m.reduce((n, b) => n + b.look.thick, 0)));
  // Thick enough to tell apart, and never higher than the screen can show.
  const k = Math.min(0.5, 230 / tallest);
  const height = Math.max(80, tallest * k + 12) + foot;
  canvas.style.height = `${height}px`;
  const ctx = pen(canvas, width, height);
  const base = height - foot;
  months.forEach((list, m) => {
    let y = 0;
    for (const book of list) {
      const high = Math.max(5, book.look.thick * k);
      const long = (column - 3) * (0.8 + 0.2 * ((book.look.tall - 150) / 54));
      paintBook(ctx, book, { x: m * column + (column - long) / 2, y, w: long, h: high, lying: true }, base, Math.min(k, 0.3), true);
      y += high;
    }
  });
  paintPlank(ctx, 0, base, width, 0.4);
  ctx.fillStyle = '#fff';
  ctx.font = `700 ${Math.min(14 * u, column * 0.62)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  for (let m = 0; m < 12; m++) ctx.fillText(B.monthName(m, 'narrow'), (m + 0.5) * column, height);
}

$('year').addEventListener('change', (e) => {
  if (e.target.id !== 'goal') return;
  const text = e.target.value.trim();
  const goal = /^\d{1,4}$/.test(text) && +text >= 1 && +text <= 2000 ? +text : null;
  if (text && !goal) {
    toast('A goal is a whole number, like 24.');
    return drawYear();
  }
  const record = B.yearRecord(yearRecords(), current());
  if (record) store.patch('year', record.id, { goal });
  else if (goal) store.create('year', { year: current(), goal });
});
$('year').addEventListener('keydown', (e) => e.key === 'Enter' && e.target.id === 'goal' && e.target.blur());

/** The year as a picture, tall as a phone shows it: its number, every book of it on boards, and what it came to. */
export async function shareYear() {
  const year = current();
  const y = B.yearOf(books(), year);
  const [W, H, side] = [1080, 1350, 60];
  const canvas = h('canvas');
  [canvas.width, canvas.height] = [W, H];
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#b90000';
  ctx.fillRect(0, 0, W, H);
  const letters = (text, size, x, at, colour, align = 'left') => {
    ctx.font = `400 ${size}px 'Spines gothic', 'Arial Narrow', sans-serif`;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = colour;
    ctx.fillText(text, x, at, W - 2 * side - (align === 'right' ? 440 : 0));
  };
  letters(String(year), 260, side - 6, 262, '#ffd800');
  letters(B.count(y.count, 'book'), 92, W - side, 170, '#fff', 'right');
  const all = y.list.map((r) => r.book);
  letters(B.pagesIn(all), 62, W - side, 250, '#fff', 'right');
  const sizes = all.map((b) => ({ thick: b.look.thick, tall: b.look.tall, id: b.id }));
  const [top, room] = [300, H - 300 - 50];
  const k = fitting(sizes, W - 2 * side, room, 3.4);
  const rows = boards(sizes, W - 2 * side, k);
  const step = (ROOM + BOARD) * k;
  const from = top + (room - rows.length * step) / 2;
  rows.forEach((items, i) => {
    ctx.save();
    ctx.translate(side, from + i * step);
    paintBoard(ctx, all, items, W - 2 * side, ROOM * k, k);
    ctx.restore();
  });
  const blob = await new Promise((done) => canvas.toBlob(done, 'image/png'));
  if (blob) await hand(blob, `my-reading-${year}.png`);
  else toast('This phone could not make the picture.');
}
