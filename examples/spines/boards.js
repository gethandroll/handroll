// The boards on the screen. Each is one canvas with a button over every spine, so that a finger, a keyboard and a screen reader
// find books and not a picture.
//
// A shelf of a thousand books has a hundred boards. Only those near what is seen are painted, a few in each frame, and those left
// behind are let go. While the shelf moves they are painted a little coarser; once it is still, those in view are made sharp. The
// buttons of boards far away are made when the phone has nothing else to do.
import { aloud } from './books.js';
import { h } from './page.js';
import { paintBoard, paintBook, pen } from './paint.js';
import { BOARD, ROOM, boards } from './shelf.js';

const NEAR = 500; // pixels beyond the screen
const COARSE = 2; // pixels of the screen for one of the page, while it moves
const main = document.getElementById('main');
const waiting = new Set();
const bare = new Set();
let watching;
let asked = false;
let moving = 0;

function paint(el, sharp) {
  const { books, items, width, k, skip } = el.board;
  const ctx = pen(el.firstChild, width, (ROOM + BOARD) * k, sharp ? 3 : COARSE);
  paintBoard(ctx, books, items, width, ROOM * k, k, { skip });
  el.painted = sharp ? 2 : 1;
}
const seen = (el) => {
  const { top, bottom } = el.getBoundingClientRect();
  return bottom > 0 && top < innerHeight;
};
function paintSome() {
  asked = false;
  const until = performance.now() + 5;
  const middle = innerHeight / 2;
  // What is on the screen first. One is always painted, however slow the phone.
  const list = [...waiting].filter((el) => el.isConnected).map((el) => [Math.abs(el.getBoundingClientRect().top - middle), el]).sort(([a], [b]) => a - b);
  waiting.clear();
  list.forEach(([, el], i) => (i === 0 || performance.now() < until ? paint(el, !moving) : waiting.add(el)));
  if (waiting.size) soon();
}
function soon() {
  if (asked) return;
  asked = true;
  requestAnimationFrame(paintSome);
}
main.addEventListener(
  'scroll',
  () => {
    clearTimeout(moving);
    moving = setTimeout(() => {
      moving = 0;
      if (devicePixelRatio > COARSE) for (const el of document.querySelectorAll('.board')) if (el.painted === 1 && seen(el)) waiting.add(el);
      if (waiting.size) soon();
    }, 160);
  },
  { passive: true },
);

/** Puts its buttons on a board, if they are not there yet. */
function furnish(el) {
  if (!bare.delete(el)) return el;
  const { books, items, k } = el.board;
  for (const item of items) {
    if (item.prop) continue;
    const book = books[item.at];
    const b = h('button', { type: 'button', 'data-do': 'open', 'data-id': book.id, 'aria-label': aloud(book), tabindex: -1 });
    b.style.cssText = `left:${item.x}px;bottom:${BOARD * k + (item.lying ? item.y : 0)}px;width:${item.w}px;height:${item.h}px${item.lean ? `;rotate:${-item.lean}rad;transform-origin:0 100%` : ''}`;
    el.append(b);
  }
  return el;
}
const idle = window.requestIdleCallback ?? ((fn) => setTimeout(() => fn({ timeRemaining: () => 8 }), 30));
let filling = false;
function fill() {
  if (filling) return;
  filling = true;
  idle((left) => {
    filling = false;
    for (const el of bare) {
      furnish(el);
      if (left.timeRemaining() < 3) break;
    }
    if (bare.size) fill();
  });
}

function watch(el) {
  watching ??= new IntersectionObserver(
    (list) => {
      for (const { target, isIntersecting } of list) {
        if (isIntersecting) {
          furnish(target);
          if (!target.painted) waiting.add(target);
        } else {
          waiting.delete(target);
          target.painted = 0;
          target.firstChild.width = target.firstChild.height = 0;
        }
      }
      if (waiting.size) soon();
    },
    { root: main, rootMargin: `${NEAR}px 0px` },
  );
  watching.observe(el);
}
/** The letterings came: everything painted so far is painted again. */
export function repaint() {
  for (const el of document.querySelectorAll('.board')) if (el.painted) waiting.add(el);
  soon();
}

function make(board) {
  const el = h('div', { class: 'board' }, h('canvas', { 'aria-hidden': 'true' }));
  el.style.cssText = `width:${board.width}px;height:${(ROOM + BOARD) * board.k}px`;
  el.board = board;
  bare.add(el);
  watch(el);
  return el;
}
/** Puts `wanted` inside `parent`, in order, moving nothing that is where it should be. */
function arrange(parent, wanted) {
  const keep = new Set(wanted);
  for (const el of Array.from(parent.children)) if (!keep.has(el)) el.remove();
  wanted.forEach((el, i) => parent.children[i] !== el && parent.insertBefore(el, parent.children[i] ?? null));
}
const alike = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Puts `sections`, each `{key, books, head}`, on boards inside `into`. What is as it was stays as it is. */
export function show(into, sections, width, k) {
  const focused = into.contains(document.activeElement) ? document.activeElement.dataset.id : null;
  const parts = new Map([...into.children].filter((el) => el.shown).map((el) => [el.shown.key, el]));
  arrange(
    into,
    sections.map(({ key, books, head }) => {
      const part = parts.get(key) ?? h('div', { class: 'part', role: 'group' });
      const was = part.shown;
      if (was && was.width === width && was.k === k && String(was.head) === String(head) && alike(was.books, books)) return part;
      const before = new Map([...part.querySelectorAll('.board')].map((el) => [el.board.sign, el]));
      const rows = boards(books.map((b) => ({ thick: b.look.thick, tall: b.look.tall, id: b.id })), width, k).map((items) => {
        const sign = `${width} ${k} ${items.map((it) => (it.prop ? it.prop : `${books[it.at].id}${books[it.at].sign}${aloud(books[it.at])}${it.x}`)).join()}`;
        const kept = before.get(sign);
        if (!kept) return make({ books, items, width, k, sign });
        before.delete(sign);
        Object.assign(kept.board, { books, items });
        return kept;
      });
      for (const el of before.values()) {
        watching.unobserve(el);
        waiting.delete(el);
        bare.delete(el);
      }
      const [name, ...more] = head;
      part.setAttribute('aria-label', name);
      arrange(part, [h('header', {}, h('h2', {}, name), more.map((words) => h('p', {}, words))), ...rows]);
      part.shown = { key, books, width, k, head };
      return part;
    }),
  );
  for (const el of bare) if (!el.isConnected) bare.delete(el);
  const back = focused && buttonOf(focused, into);
  if (back && document.activeElement !== back) stand(back, false);
  else if (!into.querySelector('.board button[tabindex="0"]')) {
    const first = into.querySelector('.board');
    if (first) furnish(first).querySelector('button').tabIndex = 0;
  }
  if (bare.size) fill();
}
/** The button of a book, made if it is not there yet. */
export function buttonOf(id, into = document.getElementById('boards')) {
  const el = [...into.querySelectorAll('.board')].find(({ board }) => board.items.some((it) => !it.prop && board.books[it.at].id === id));
  return el && furnish(el).querySelector(`[data-id="${CSS.escape(id)}"]`);
}

/** Moves between books with the arrow keys, as they stand. */
export function steer(e) {
  const from = e.target.closest?.('.board button');
  if (!from || e.altKey || e.ctrlKey || e.metaKey) return;
  const rows = [...from.closest('section').querySelectorAll('.board')];
  const row = rows.indexOf(from.parentNode);
  const on = (el) => (el ? [...furnish(el).querySelectorAll('button')] : []);
  const here = on(rows[row]);
  const i = here.indexOf(from);
  let to;
  if (e.key === 'ArrowRight') to = here[i + 1] ?? on(rows[row + 1])[0];
  else if (e.key === 'ArrowLeft') to = here[i - 1] ?? on(rows[row - 1]).at(-1);
  else if (e.key === 'Home') to = on(rows[0])[0];
  else if (e.key === 'End') to = on(rows.at(-1)).at(-1);
  else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    const middle = (b) => b.offsetLeft + b.offsetWidth / 2;
    const near = on(rows[row + (e.key === 'ArrowDown' ? 1 : -1)]);
    if (near.length) to = near.reduce((a, b) => (Math.abs(middle(b) - middle(from)) < Math.abs(middle(a) - middle(from)) ? b : a));
  } else return;
  e.preventDefault();
  if (to) stand(to);
}
/** Gives a book the focus, and makes it the one Tab comes back to. */
export function stand(to, show = true) {
  for (const b of to.closest('section').querySelectorAll('.board button[tabindex="0"]')) b.tabIndex = -1;
  to.tabIndex = 0;
  to.focus({ preventScroll: true });
  if (show) to.scrollIntoView({ block: 'nearest' });
}

/** Lets one book drop into its place. */
export function land(id) {
  const el = buttonOf(id)?.parentNode;
  if (!el) return;
  el.scrollIntoView({ block: 'center' });
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const { board } = el;
  const item = board.items.find((it) => !it.prop && board.books[it.at].id === id);
  const alone = h('canvas', { class: 'landing', 'aria-hidden': 'true' });
  const ctx = pen(alone, board.width, (ROOM + BOARD) * board.k);
  paintBook(ctx, board.books[item.at], item, ROOM * board.k, board.k);
  board.skip = id;
  if (el.painted) paint(el, true);
  el.append(alone);
  const down = () => {
    if (!alone.isConnected) return;
    alone.remove();
    delete board.skip;
    if (el.painted) paint(el, true);
  };
  alone.addEventListener('animationend', down);
  setTimeout(down, 900); // an animation in a page put away does not end
}
