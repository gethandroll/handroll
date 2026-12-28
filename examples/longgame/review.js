// A finished game, gone through: the engine reads it, the worst three moves of its player are told in words, and all of it
// is written on the game's record, where the page and the person's agent both find it.
import { ask } from './brain.js';
import { Board } from './board.js';
import { mateIn, reason, takes } from './explain.js';
import { chance } from './people.js';
import { isReviewed, mistakesOf, movesOf, percent, reviewed, told, written } from './record.js';
import { after, Game, inCheck, other, san, unsan, write } from './rules.js';
import { $, back, click, copy, go, make, menu, note, on, plural, screen, showing, sound, visit } from './page.js';
import { addReview, bringBack, gameOf, here, lessons, nameOf, removeGame } from './store.js';
import { goOn } from './play.js';

const SIDES = { w: 'White', b: 'Black' };

const reading = new Map();
/** Goes through a record's game once, however often it is asked, and writes what was found on it. */
export function review(record, hear) {
  if (isReviewed(record.data)) return Promise.resolve(record);
  if (!reading.has(record.id)) {
    const hears = new Set();
    const done = (async () => {
      const game = movesOf(record.data);
      const read = await ask('game', { moves: game.moves }, (part) => hears.forEach((h) => h(part)));
      const side = record.data.played?.[0];
      const names = namesOf(record.data);
      const found = told(game, read, side ? [side] : ['w', 'b'], names);
      return addReview(record.id, found).catch(() => ({ ...record, data: { ...record.data, ...reviewed(record.data, found) } }));
    })();
    reading.set(record.id, { done, hears });
    done.catch(() => reading.delete(record.id));
  }
  const one = reading.get(record.id);
  if (hear) one.hears.add(hear);
  return one.done;
}

/** What to call each side in a story: the player is "you", so only the other needs a name. */
function namesOf(data) {
  const names = { w: 'White', b: 'Black' };
  const side = data.played?.[0];
  if (side) names[other(side)] = data.against || data.friend ? foeOf(data) : names[other(side)];
  return names;
}

export const RESULTS = { won: 'You won', lost: 'You lost', draw: 'A draw' };
export const titleOf = (data) => (data.result ? RESULTS[data.result] : data.winner === 'nobody' ? 'A draw' : `${data.winner === 'white' ? 'White' : 'Black'} won`);
/** Who a game was against, which an agent may have left out. */
export const foeOf = ({ against, friend }) => against ?? (friend ? nameOf(friend) : 'someone');
export const againstOf = (data) => (data.mode === 'together' ? 'Two of you, one phone' : `Against ${foeOf(data)}`);

// ---------- The screen ----------

const board = new Board($('review-board'), { onMove: tried });
let record = null;
let game = null;
let at = 0; // how many moves have been played on the board shown
let moment = -1; // which of the mistakes is told
let asked = 0; // the question on show: an answer to one before is old
let lesson = null;
let moments = [];

const mistakes = () => moments;
const mySide = () => record.data.played?.[0] ?? 'w';

function draw({ arrows = [], quick } = {}) {
  board.allow(null);
  board.show(game.positions[at], { flip: mySide() === 'b', last: at ? game.moves[at - 1] : null, quick });
  board.arrows(arrows);
  $('first').disabled = $('prev').disabled = at === 0;
  $('step').disabled = $('last').disabled = at === game.moves.length;
  chart();
  for (const [i, b] of [...$('moments').children].entries()) b.setAttribute('aria-pressed', String(i === moment));
}

/** The chances through the game as a filled line, lit on the player's side, with a dot at each mistake. */
function chart() {
  const { chances } = record.data;
  if (!chances) return $('chances').replaceChildren();
  const mine = mySide() === 'w' ? chances : chances.map((c) => 100 - c);
  const w = Math.max(1, mine.length - 1);
  const x = (i) => ((i / w) * 100).toFixed(2);
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  const add = (tag, attributes) => {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attributes)) el.setAttribute(k, v);
    svg.append(el);
  };
  add('polygon', { points: `0,100 ${mine.map((c, i) => `${x(i)},${100 - c}`).join(' ')} 100,100`, class: 'area' });
  add('path', { d: 'M0 50H100', class: 'half' });
  add('path', { d: `M${x(at)} 0V100`, class: 'at' });
  const dots = mistakes().map(({ ply }, i) => {
    const dot = make('i', { className: 'dot' });
    dot.style.left = `${x(ply)}%`;
    dot.style.top = `${100 - mine[ply]}%`;
    dot.toggleAttribute('data-on', i === moment);
    return dot;
  });
  const label = make('span', { textContent: record.data.played ? 'Your chances' : 'White’s chances' });
  const box = make('button', { type: 'button', ariaLabel: `${label.textContent}: ${mine[at] ?? 50} in 100 at this move. Tap to go to a move` });
  box.append(svg, ...dots, label);
  box.addEventListener('click', (e) => {
    if (!e.detail) return;
    const r = box.getBoundingClientRect();
    jump(Math.round(((e.clientX - r.left) / r.width) * w));
  });
  $('chances').replaceChildren(box);
}

/** Fills the part under the board; what is null is left out. */
const tell = (...inside) => $('story').replaceChildren(...inside.filter(Boolean));

function jump(to) {
  at = Math.max(0, Math.min(game.moves.length, to));
  moment = -1;
  draw();
  tellMove();
}

/** Between the moments: how good this move was, and what the engine would have played. */
function tellMove() {
  const found = mistakes().findIndex((m) => m.ply === at);
  if (found >= 0) return choose(found);
  const mine = ++asked;
  const text = at ? `${Math.ceil(at / 2)}. ${at % 2 ? '' : '…'}${game.written[at - 1]}` : 'The start';
  const { chances } = record.data;
  if (!at || !chances) return tell(make('h2', { textContent: text }), make('p', { textContent: 'Step on with the arrows below, or tap the line above.' }));
  const white = at % 2 === 1;
  const lost = white ? chances[at - 1] - chances[at] : chances[at] - chances[at - 1];
  const verdict = lost >= 15 ? 'This gave a lot away.' : lost >= 6 ? 'A small slip.' : 'A sound move.';
  const says = make('p', { textContent: verdict });
  tell(make('h2', { textContent: text }, odds(mySide() === 'w' ? chances[at] : 100 - chances[at])), says);
  // The better move is looked up when it is wanted: a short look each, and only at the one stopped at.
  setTimeout(async () => {
    if (mine !== asked) return;
    const position = game.positions[at - 1];
    const { move } = await ask('best', { fen: write(position), nodes: 60_000 }).catch(() => ({}));
    if (mine !== asked || !move || !showing('review') || moment >= 0) return;
    if (move === game.moves[at - 1]) says.textContent = 'The best move here. The engine plays it too.';
    else {
      says.textContent = `${verdict} The engine would play ${san(position, move)}${position.turn === mySide() ? `: ${reason(position, move)}` : ''}.`;
      board.arrows([{ move, tone: 'good' }]);
    }
  }, 180);
}
const odds = (now) => make('small', { textContent: `chances ${now} in 100` });

function choose(i, { shown = 'played' } = {}) {
  moment = i;
  asked++;
  const m = mistakes()[i];
  const position = game.positions[m.ply - 1];
  const best = unsan(position, m.better);
  const answer = unsan(game.positions[m.ply], m.answer.split(' ')[0]);
  at = shown === 'played' ? m.ply : m.ply - 1;
  draw({ arrows: shown === 'played' ? (answer ? [{ move: answer, tone: 'bad' }] : []) : best ? [{ move: best, tone: 'good' }] : [] });
  const who = record.data.played ? 'You' : m.side === 'white' ? 'White' : 'Black';
  const row = make('div', { className: 'choice' });
  for (const [name, text, act] of [
    ['played', `${who} played ${m.move}`, () => choose(i)],
    ['better', 'Show better', () => choose(i, { shown: 'better' })],
    ['try', 'Try it', () => tryIt(i)],
  ]) {
    const b = make('button', { type: 'button', textContent: text });
    if (name !== 'try') b.setAttribute('aria-pressed', String(shown === name));
    b.addEventListener('click', act);
    row.append(b);
  }
  tell(row, make('p', { textContent: `${shown === 'played' ? m.what : m.instead} ` }, make('small', { textContent: shown === 'played' ? `Chances ${m.chance_before} → ${m.chance_after} in 100.` : `It keeps your chances at ${m.chance_before} in 100.`.replace('your', record.data.played ? 'your' : 'the') })));
}

function tryIt(i) {
  asked++;
  const m = mistakes()[i];
  at = m.ply - 1;
  draw();
  board.allow(game.positions[at].turn);
  const give = make('button', { type: 'button', className: 'plain', textContent: 'Show me' });
  give.addEventListener('click', () => choose(i, { shown: 'better' }));
  tell(make('h2', { textContent: 'Your turn again' }), make('p', { textContent: `Here ${m.move} was played. Move a piece to something better.` }), give);
}

async function tried(move) {
  const mark = ++asked;
  const i = moment;
  const m = mistakes()[i];
  const position = game.positions[at];
  const next = after(position, move);
  click(Boolean(takes(position, move)), inCheck(next));
  board.show(next, { last: move, quick: board.dragged });
  board.allow(null);
  const written = san(position, move);
  const say = (title, text, good) => {
    sound.play(good ? 'right' : 'wrong');
    const again = make('button', { type: 'button', className: good ? 'plain' : 'primary', textContent: 'Try again' });
    again.addEventListener('click', () => tryIt(i));
    const more = Boolean(mistakes()[i + 1]);
    const on = make('button', { type: 'button', className: good ? 'primary' : 'plain', textContent: more ? 'Next moment' : 'Back to the whole game' });
    on.addEventListener('click', () => (more ? choose(i + 1) : summary()));
    tell(make('h2', { textContent: title }), make('p', { textContent: text }), good ? on : again, good ? null : on);
  };
  if (written === m.better) return say('That is it', m.instead.replace('Better was ', ''), true);
  tell(make('h2', { textContent: written }), make('p', { textContent: 'Looking at that one…' }));
  try {
    const g = new Game([], write(next));
    const { score, line } = g.end ? { score: g.end.how === 'mate' ? -30000 : 0, line: [] } : await ask('best', { fen: write(next) });
    if (mark !== asked) return;
    const mine = percent(chance(-score));
    if (mine >= m.chance_before - 5) return say('That works too', `${written} keeps your chances at ${mine} in 100. The engine liked ${m.better} a little more.`, true);
    const mate = mateIn(score);
    const answer = line[0];
    if (answer) board.arrows([{ move: answer, tone: 'bad' }]);
    if (mine > m.chance_after + 2) return say('Closer', `${written} is better than ${m.move}, at ${mine} in 100, but there is one that keeps ${m.chance_before}.`, false);
    say('Not that one', `${written} runs into ${answer ? san(next, answer) : 'trouble'}${mate > 0 ? ', and that leads to checkmate' : ''}. Your chances would be ${mine} in 100.`, false);
  } catch {
    if (mark !== asked) return;
    say('Not sure', `The engine did not answer. It would have played ${m.better}.`, false);
  }
}

async function open(id) {
  const still = visit();
  if (record?.id !== id) record = null;
  $('review-title').textContent = 'One moment';
  $('review-about').textContent = '';
  tell();
  $('moments').replaceChildren();
  $('chances').replaceChildren();
  let found;
  try {
    found = await gameOf(id);
  } catch (error) {
    if (!still()) return;
    note(`That game could not be opened: ${error.message}`);
    return go('games');
  }
  if (!still()) return;
  record = found;
  game = movesOf(record.data);
  moments = mistakesOf(record.data, game);
  at = game.moves.length;
  moment = -1;
  $('review-title').textContent = titleOf(record.data);
  $('review-about').textContent = [againstOf(record.data), record.data.opening].filter(Boolean).join(' · ');
  draw({ quick: true });
  void lessons().then((all) => {
    if (!still()) return;
    lesson = all.find((l) => l.data.game === id) ?? null;
    if (isReviewed(record.data) && moment < 0 && at === game.moves.length) summary();
  }, () => {});
  if (!game.moves.length) return tell(make('h2', { textContent: 'Nothing to go through' }), make('p', { textContent: 'This game has no moves that can be read.' }));
  if (!isReviewed(record.data)) {
    const bar = make('i');
    tell(make('h2', { textContent: 'Going through your game' }), make('div', { className: 'progress' }, bar));
    try {
      const done = await review(record, ({ done, of }) => (bar.style.width = `${percent(done / of)}%`));
      if (!still()) return;
      record = done;
      moments = mistakesOf(record.data, game);
    } catch {
      if (!still()) return;
      const again = make('button', { type: 'button', className: 'primary', textContent: 'Try again' });
      again.addEventListener('click', () => void open(id));
      return tell(make('h2', { textContent: 'The engine did not start' }), make('p', { textContent: 'You can still step through the game below.' }), again);
    }
  }
  summary();
}

function summary() {
  asked++;
  moment = -1;
  $('moments').replaceChildren(
    ...mistakes().map((m, i) => {
      const b = make('button', { type: 'button' }, make('b', { textContent: `Move ${Math.ceil(m.ply / 2)}` }), make('span', { textContent: m.title }));
      b.addEventListener('click', () => choose(i));
      return b;
    }),
  );
  draw({ quick: true });
  const n = mistakes().length;
  const { chances, played, result } = record.data;
  // How many of the player's own moves kept what they had.
  const own = game.moves.map((_, i) => i).filter((i) => !played || (i % 2 === 0) === (played === 'white'));
  const kept = own.filter((i) => (i % 2 ? chances[i + 1] - chances[i] : chances[i] - chances[i + 1]) < 6).length;
  const sound = `${kept} of ${own.length} ${played ? 'of your moves' : 'moves'} were sound.`;
  const text = !n ? `${sound} Nothing big was given away.` : `${sound} ${n === 1 ? 'One moment is' : `${n} moments are`} worth a look.`;
  const start = n ? make('button', { type: 'button', className: 'primary', textContent: 'Show the first' }) : null;
  start?.addEventListener('click', () => choose(0));
  tell(
    make('h2', { textContent: !n ? 'A clean game' : result === 'won' ? 'Won, and what to tidy up' : 'Where it turned' }),
    ...(lesson ? [make('div', { className: 'lesson' }, make('b', { textContent: lesson.data.title }), make('p', { textContent: lesson.data.text }))] : []),
    make('p', { textContent: text }),
    start,
  );
}

on('first', () => jump(0));
on('prev', () => jump(at - 1));
on('step', () => jump(at + 1));
on('last', () => jump(game.moves.length));
on('review-more', () => {
  if (!record) return;
  const { id, data, created } = record;
  const result = { white: '1-0', black: '0-1', nobody: '1/2-1/2' }[data.winner];
  const foe = foeOf(data);
  const mine = (side) => (data.played ? (data.played[0] === side ? 'You' : foe) : SIDES[side]);
  menu(plural(Math.ceil(game.moves.length / 2), 'move'), [
    at < game.moves.length ? { text: 'Play on from this position', act: () => goOn(game.moves.slice(0, at), data.strength ? here.level : null, mySide()) } : { says: 'Step back to a position to play on from there.' },
    { text: 'Copy the moves', act: () => copy(written({ moves: game.written, white: mine('w'), black: mine('b'), result, when: created }), 'Copied. Any chess program can read it.') },
    { text: 'Ask your assistant about my mistakes', act: () => copy(ASK, 'Copied. Paste it to the assistant you use with Handroll.') },
    {
      text: 'Remove this game',
      act: async () => {
        const still = visit();
        try {
          const gone = await removeGame(record);
          if (still()) back();
          if (!gone) return;
          note('Game removed.', 'Undo', async () => {
            const here = visit();
            try {
              await bringBack(gone);
              if (here()) go(`review/${id}`);
              else note('Game brought back.');
            } catch (error) {
              note(`Not brought back: ${error.message}`);
            }
          });
        } catch (error) {
          note(`Not removed: ${error.message}`);
        }
      },
    },
  ]);
});
export const ASK = 'Look at my last games and missed puzzles in Long Game and tell me what I keep getting wrong. Then write me one short lesson in the app.';

screen('review', { show: (id) => void open(id), leave: () => asked++ });
