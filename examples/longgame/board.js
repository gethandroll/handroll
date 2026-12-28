// The board on the page: 64 buttons, the pieces that lie over them, and the arrows over those. It knows how a hand moves
// a piece, by tap, drag or key, and nothing of who may move when: the screen that shows it says that.
import { drag } from '/_handroll/lib/pointer@1.1.0/index.js';
import { fromOf, inCheck, kingOf, legal, loose, NAMES, nameOf, sideOf, toOf } from './rules.js';
import { pieceEl } from './pieces.js';

const NS = 'http://www.w3.org/2000/svg';
const calm = matchMedia('(prefers-reduced-motion: reduce)');
/** How far a finger goes, in pixels, before a tap is a drag. */
const SLACK = 7;

export const STUCK = 'That would leave your own king attacked, so it is not allowed.';

export class Board {
  /**
   * `onMove(move)` is called with a legal move the hand made, and `onStuck(square)` with a piece that cannot do what was
   * asked because its own king would be attacked.
   */
  constructor(el, { onMove, onStuck } = {}) {
    this.el = el;
    this.onMove = onMove;
    this.onStuck = onStuck;
    this.pending = -1; // the pawn that waits to be told what it becomes
    this.position = null;
    this.flip = false;
    this.free = null; // whose pieces the hand may move: 'w', 'b', 'both' or null
    this.chosen = -1;
    this.pieces = new Map(); // square: { letter, el }
    el.classList.add('board');
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', 'Chess board');
    this.squares = Array.from({ length: 64 }, (_, sq) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `sq ${((sq >> 3) + sq) % 2 ? 'light' : 'dark'}`;
      b.tabIndex = -1;
      return b;
    });
    this.under = document.createElement('div');
    this.under.className = 'squares';
    this.over = document.createElement('div');
    this.over.className = 'men';
    this.lines = document.createElementNS(NS, 'svg');
    this.lines.setAttribute('viewBox', '0 0 8 8');
    this.lines.setAttribute('aria-hidden', 'true');
    this.lines.classList.add('arrows');
    this.asking = document.createElement('div');
    this.asking.className = 'becomes';
    this.asking.hidden = true;
    el.replaceChildren(this.under, this.over, this.lines, this.asking);
    this.turnTo(false);
    this.squares[4].tabIndex = 0;
    drag(el, { start: (p) => this.down(p), move: (p) => this.carry(p), end: (p, cancelled) => this.up(p, cancelled) });
    // drag() has fingers and the mouse; a click without a pointer behind it is a key or a screen reader.
    this.under.addEventListener('click', (e) => {
      const sq = this.squares.indexOf(e.target.closest('.sq'));
      if (!e.detail && sq >= 0) this.tap(sq, this.chosen);
    });
    el.addEventListener('keydown', (e) => this.key(e));
    // A second finger, a call or another window takes the piece out of the hand.
    el.addEventListener('pointerdown', (e) => !e.isPrimary && this.drop(), true);
    addEventListener('blur', () => this.drop());
  }

  /** Where a square lies, in squares from the top left. */
  place(sq) {
    return this.flip ? [7 - (sq & 7), sq >> 3] : [sq & 7, 7 - (sq >> 3)];
  }
  at(p) {
    const side = this.el.clientWidth / 8;
    const [x, y] = [Math.floor(p.x / side), Math.floor(p.y / side)];
    if (x < 0 || y < 0 || x > 7 || y > 7) return -1;
    return this.flip ? 7 - x + y * 8 : x + (7 - y) * 8;
  }
  turnTo(flip) {
    this.flip = flip;
    const order = this.squares.map((_, i) => (flip ? 7 - (i & 7) + (i >> 3) * 8 : (i & 7) + (7 - (i >> 3)) * 8));
    this.under.replaceChildren(...order.map((sq) => this.squares[sq]));
    order.forEach((sq, i) => {
      const s = this.squares[sq];
      s.dataset.file = i >= 56 ? nameOf(sq)[0] : '';
      s.dataset.rank = i % 8 ? '' : nameOf(sq)[1];
    });
    for (const [sq, { el }] of this.pieces) this.put(el, sq);
  }
  put(el, sq) {
    const [x, y] = this.place(sq);
    el.style.translate = `${x * 100}% ${y * 100}%`;
  }

  /**
   * Shows a position. `last` is the move that led to it, which is marked. Pieces go from where they are seen now, so a quick
   * player never waits. `quick` puts them there at once, as after a drag. `still` is news that may change nothing here: a
   * piece in the hand, or chosen, then stays so.
   */
  show(position, { flip = this.flip, last = null, quick = false, still = false } = {}) {
    if (!still || flip !== this.flip || String(position.board) !== String(this.position?.board)) {
      this.drop();
      this.unask();
      this.choose(-1);
    }
    if (flip !== this.flip) {
      quick = true;
      this.turnTo(flip);
    }
    this.position = position;
    const { board } = position;
    const come = [];
    const gone = [];
    for (let sq = 0; sq < 64; sq++) {
      const was = this.pieces.get(sq);
      if (was?.letter === board[sq] || (!was && !board[sq])) continue;
      if (was) gone.push(sq);
      if (board[sq]) come.push(sq);
    }
    const spare = new Map(gone.map((sq) => [sq, this.pieces.get(sq)]));
    for (const sq of gone) this.pieces.delete(sq);
    for (const sq of come) {
      const letter = board[sq];
      // The same piece from the nearest square it left; a pawn that became something comes from where the pawn stood.
      const from = [...spare.keys()].filter((s) => spare.get(s).letter === letter).sort((a, b) => this.far(a, sq) - this.far(b, sq))[0];
      const became = from === undefined && last && toOf(last) === sq && last[4] ? fromOf(last) : undefined;
      const el = from === undefined ? pieceEl(letter) : spare.get(from).el;
      if (from !== undefined) spare.delete(from);
      else {
        this.put(el, became ?? sq);
        this.over.append(el);
      }
      this.pieces.set(sq, { letter, el });
      this.glide(el, sq, quick || (from === undefined && became === undefined));
    }
    for (const { el } of spare.values()) {
      if (calm.matches || quick) el.remove();
      else {
        el.classList.add('fallen');
        void el.animate({ opacity: [1, 0], scale: [1, 0.6] }, { duration: 140, easing: 'ease-in', fill: 'forwards' }).finished.then(() => el.remove(), () => el.remove());
      }
    }
    // One a hand laid down for a move that did not come about stands where it was before.
    if (!this.held && this.asking.hidden) for (const [sq, { el }] of this.pieces) this.put(el, sq);
    const check = inCheck(position) ? kingOf(board, position.turn) : -1;
    const [a, b] = last ? [fromOf(last), toOf(last)] : [-1, -1];
    this.squares.forEach((s, sq) => {
      s.classList.toggle('last', sq === a || sq === b);
      s.classList.toggle('check', sq === check);
      s.classList.remove('hint');
      this.name(sq);
    });
    this.arrows([]);
  }
  far(a, b) {
    return Math.hypot((a & 7) - (b & 7), (a >> 3) - (b >> 3));
  }
  glide(el, sq, quick) {
    const from = getComputedStyle(el).translate;
    for (const a of el.getAnimations()) a.cancel();
    el.style.zIndex = '';
    this.put(el, sq);
    if (quick || calm.matches || !el.isConnected) return;
    el.animate({ translate: [from, el.style.translate], zIndex: [3, 3] }, { duration: 170, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' });
  }
  name(sq) {
    const p = this.position.board[sq];
    const s = this.squares[sq];
    const can = this.goals?.has(sq) ? (p ? ', can be taken' : ', can go here') : '';
    s.setAttribute('aria-label', `${nameOf(sq)}, ${p ? `${sideOf(p) === 'w' ? 'white' : 'black'} ${NAMES[p.toLowerCase()]}` : 'empty'}${can}`);
    s.toggleAttribute('aria-pressed', false);
    if (sq === this.chosen) s.setAttribute('aria-pressed', 'true');
  }

  /** Lets the hand move one side's pieces, 'both' sides' in turn, or none. */
  allow(side) {
    this.free = side;
    this.el.classList.toggle('idle', !side);
    if (!side) {
      this.drop();
      this.choose(-1);
    }
  }
  mine(sq) {
    const side = sideOf(this.position?.board[sq]);
    return Boolean(side) && this.position.turn === side && (this.free === 'both' || this.free === side);
  }
  choose(sq) {
    for (const s of this.squares) s.classList.remove('chosen', 'goal', 'prey');
    const was = [this.chosen, ...(this.goals?.keys() ?? [])];
    this.chosen = sq;
    this.goals = new Map();
    if (sq >= 0) {
      this.squares[sq].classList.add('chosen');
      for (const m of legal(this.position, sq)) this.goals.set(toOf(m), [...(this.goals.get(toOf(m)) ?? []), m]);
      for (const [to, [m]] of this.goals) this.squares[to].classList.add(this.position.board[to] || (toOf(m) === this.position.ep && /p/i.test(this.position.board[sq])) ? 'prey' : 'goal');
    }
    if (this.position) for (const s of new Set([...was, sq, ...this.goals.keys()])) if (s >= 0) this.name(s);
  }

  // ---------- The hand ----------

  down(p) {
    if (!this.asking.hidden) return;
    const sq = this.at(p);
    if (sq < 0) return;
    const before = this.chosen;
    if (this.mine(sq)) {
      this.arrows([]);
      this.held = { sq, before, el: this.pieces.get(sq).el, moving: false };
      if (before !== sq) this.choose(sq);
    } else this.held = { sq, before, el: null };
  }
  carry(p) {
    const { held } = this;
    if (!held?.el) return;
    if (!held.moving) {
      if (Math.hypot(p.dx, p.dy) < SLACK) return;
      held.moving = true;
      for (const a of held.el.getAnimations()) a.cancel();
      held.el.classList.add('held');
    }
    const side = this.el.clientWidth / 8;
    // Held above the finger, so it is seen; the square under the finger, which is ringed, is where it lands.
    held.el.style.translate = `${p.x - side / 2}px ${p.y - side / 2}px`;
    const over = this.at(p);
    if (over !== held.over) {
      this.squares[held.over]?.classList.remove('over');
      if (this.goals.has(over)) this.squares[over].classList.add('over');
      held.over = over;
    }
  }
  up(p, cancelled) {
    const { held } = this;
    if (!held) return;
    if (cancelled) return this.drop();
    if (!held.moving) {
      this.held = null;
      return this.tap(held.sq, held.before);
    }
    this.squares[held.over]?.classList.remove('over');
    this.held = null;
    held.el.classList.remove('held');
    const to = this.at(p);
    if (this.goals.has(to)) {
      const moves = this.goals.get(to);
      this.put(held.el, to);
      this.go(moves, true, held.sq);
    } else {
      // Put back where it came from, and left chosen: the squares it can go to are still shown.
      this.glide(held.el, held.sq);
      if (to >= 0) this.stuck(held.sq, to);
    }
  }
  /** Lets go of what is in hand and puts it back. */
  drop() {
    const { held } = this;
    this.held = null;
    if (!held?.moving) return;
    this.squares[held.over]?.classList.remove('over');
    held.el.classList.remove('held');
    this.glide(held.el, held.sq);
  }
  tap(sq, before) {
    if (!this.position || !this.asking.hidden) return;
    if (before >= 0 && before !== sq && this.position.board[before] && this.mine(before)) {
      if (this.chosen !== before) this.choose(before);
      if (this.goals.has(sq)) return this.go(this.goals.get(sq), false, before);
    }
    if (this.mine(sq) && before !== sq) {
      this.arrows([]);
      this.choose(sq);
      if (!this.goals.size) this.stuck(sq);
    } else {
      this.choose(-1);
      if (before >= 0 && before !== sq && this.mine(before)) this.stuck(before, sq);
    }
  }
  /** Tells the screen when only the king's safety keeps a piece from going, to a square or at all. */
  stuck(from, to) {
    if (loose(this.position).some((m) => fromOf(m) === from && (to === undefined || toOf(m) === to))) this.onStuck?.(from);
  }
  go(moves, dragged, from) {
    if (moves.length === 1) return this.made(moves[0], dragged);
    this.ask(moves, dragged, from);
  }
  made(move, dragged) {
    this.dragged = dragged;
    this.choose(-1);
    this.onMove?.(move);
  }
  /** A pawn at the end: asks what it becomes, right where it stands. */
  ask(moves, dragged, from) {
    const to = toOf(moves[0]);
    const [x, y] = this.place(to);
    this.asking.hidden = false;
    this.pending = from;
    this.asking.style.left = `${Math.min(x, 6) * 12.5}%`;
    this.asking.style[y < 4 ? 'top' : 'bottom'] = '0';
    this.asking.style[y < 4 ? 'bottom' : 'top'] = 'auto';
    const { turn } = this.position;
    this.asking.replaceChildren(
      ...['q', 'n', 'r', 'b'].map((type) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('aria-label', `Make it a ${NAMES[type]}`);
        b.append(pieceEl(turn === 'w' ? type.toUpperCase() : type));
        b.addEventListener('pointerdown', (e) => e.stopPropagation());
        b.addEventListener('click', () => {
          this.pending = -1;
          this.unask();
          this.made(moves.find((m) => m[4] === type), dragged);
        });
        return b;
      }),
    );
    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'back';
    back.textContent = 'Not yet';
    back.addEventListener('pointerdown', (e) => e.stopPropagation());
    back.addEventListener('click', () => {
      this.unask();
      this.choose(-1);
    });
    this.asking.append(back);
    // The tap that brought the pawn here ends over these buttons, and must not choose one.
    this.asking.inert = true;
    setTimeout(() => {
      this.asking.inert = false;
      if (!this.asking.hidden) this.asking.firstChild.focus({ preventScroll: true });
    }, 350);
  }
  /** Closes the question. A pawn that was not told goes back to where it stood. */
  unask() {
    this.asking.hidden = true;
    const man = this.pieces.get(this.pending);
    if (man) this.glide(man.el, this.pending);
    this.pending = -1;
  }

  key(e) {
    if (!this.asking.hidden) {
      if (e.key === 'Escape') this.asking.querySelector('.back').click();
      return;
    }
    if (e.key === 'Escape') return this.choose(-1);
    const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    const sq = this.squares.indexOf(document.activeElement);
    if (!way || sq < 0) return;
    e.preventDefault();
    const turn = this.flip ? -1 : 1;
    const [f, r] = [(sq & 7) + way[0] * turn, (sq >> 3) + way[1] * turn];
    if (f < 0 || f > 7 || r < 0 || r > 7) return;
    this.squares[sq].tabIndex = -1;
    this.squares[r * 8 + f].tabIndex = 0;
    this.squares[r * 8 + f].focus();
  }

  // ---------- Pointing things out ----------

  /** Arrows, each { move, tone }: 'good', 'bad' or 'plain'. */
  arrows(list) {
    this.lines.replaceChildren(
      ...list.map(({ move, tone = 'plain' }) => {
        const [[x1, y1], [x2, y2]] = [this.place(fromOf(move)), this.place(toOf(move))].map(([x, y]) => [x + 0.5, y + 0.5]);
        const long = Math.hypot(x2 - x1, y2 - y1);
        const [ux, uy] = [(x2 - x1) / long, (y2 - y1) / long];
        const w = 0.11;
        const neck = long - 0.42;
        const points = [[0.28, w], [neck, w], [neck, 0.29], [long - 0.02, 0], [neck, -0.29], [neck, -w], [0.28, -w]].map(([a, b]) => `${x1 + ux * a - uy * b},${y1 + uy * a + ux * b}`);
        const el = document.createElementNS(NS, 'polygon');
        el.setAttribute('points', points.join(' '));
        el.setAttribute('class', tone);
        return el;
      }),
    );
  }
  /** Lights a square up. */
  point(sq) {
    this.squares.forEach((s, i) => s.classList.toggle('hint', i === sq));
  }
  /** A move that is no good goes back, with a shake. */
  refuse() {
    if (!calm.matches) this.el.animate({ translate: ['0', '-5px', '5px', '-3px', '0'] }, { duration: 240 });
  }
}

