// The puzzle screen: one position after another, with the reason a wrong try fails.
import { ask } from './brain.js';
import { Board, STUCK } from './board.js';
import { ending, mateIn, onOffer, reason, takes, toll } from './explain.js';
import { chance } from './people.js';
import { next, standing, THEMES } from './puzzles.js';
import { after, fromOf, inCheck, legal, NAMES, read, san, write } from './rules.js';
import { $, click, menu, note, on, plural, screen, showing, sound } from './page.js';
import { addTry, here, keep, startRating, tries } from './store.js';

const board = new Board($('puzzle-board'), { onMove: tried, onStuck: () => ($('task-more').textContent = STUCK) });
let state = null; // from standing()
let puzzle = null;
let position = null;
let step = 0; // how many moves of the answer have been played
let counted = false; // this puzzle is already right or wrong
let wrong = 0; // the wrong try being looked at, so an answer that comes late is dropped
let turn = 0;

export const puzzleState = async () => standing(await tries(), startRating());

function head(change) {
  $('rating').textContent = state.rating;
  const waiting = state.due.filter((d) => d.when <= Date.now()).length;
  const parts = [];
  if (change) parts.push(change > 0 ? `+${change}` : `−${-change}`);
  if (state.streak > 1) parts.push(`${state.streak} in a row`);
  else if (waiting) parts.push(`${waiting} to try again`);
  else if (!change) parts.push(state.done ? plural(state.done, 'puzzle') : 'your strength at puzzles');
  $('rating-says').textContent = parts.join(' · ');
  $('theme').textContent = here.theme ? THEMES[here.theme] : 'All kinds';
}

const tell = (text, more = '', tone = '') => {
  $('task').textContent = text;
  $('task').className = tone;
  $('task-more').textContent = more;
};
function bar({ show = 'Hint', nextText = 'Next puzzle', done = false } = {}) {
  $('show-me').textContent = show;
  $('show-me').disabled = !puzzle;
  $('next').hidden = !done;
  $('next').textContent = nextText;
}

let resting;
/** The button takes taps again after a moment: one or two too many on what it said before must not spend this. */
function rest() {
  clearTimeout(resting);
  $('show-me').inert = true;
  resting = setTimeout(() => ($('show-me').inert = false), 700);
}

async function start() {
  const mine = ++turn;
  const last = puzzle?.id;
  puzzle = null;
  step = 0;
  counted = false;
  wrong++;
  clearTimeout(resting);
  $('show-me').inert = true;
  tell('Finding one for you…');
  bar();
  try {
    state = await puzzleState();
    const found = await next(state, { theme: here.theme, last, now: Date.now() });
    if (mine !== turn || !showing('puzzle')) return;
    head();
    if (!found) {
      tell(`You have done every puzzle here on ${THEMES[here.theme].toLowerCase()}.`, 'Pick another kind at the top right.', 'good');
      return bar();
    }
    puzzle = found;
  } catch (error) {
    if (mine !== turn) return;
    tell('The puzzles could not be read', `Your tries are safe. ${error.message}`);
    $('next').hidden = false;
    $('next').textContent = 'Try again';
    return;
  }
  position = read(puzzle.fen);
  const side = position.turn === 'w' ? 'b' : 'w'; // the first move is the other side's
  board.show(position, { flip: side === 'b', quick: true });
  board.allow(null);
  tell(' ');
  bar();
  await new Promise((resolve) => setTimeout(resolve, 450));
  if (mine !== turn || !showing('puzzle')) return;
  play(puzzle.first);
  turnToMe();
}

function play(move, quick = false) {
  const took = Boolean(takes(position, move));
  position = after(position, move);
  board.show(position, { last: move, quick });
  click(took, inCheck(position));
}

function turnToMe() {
  bar({ show: counted ? 'Show me' : 'Hint' });
  board.allow(position.turn);
  rest();
  const side = position.turn === 'w' ? 'White' : 'Black';
  tell(step ? 'Yes. And now?' : `Find the best move for ${side}`, step ? '' : puzzle.again ? 'You missed this one before.' : '', step ? 'good' : '');
}

function count(solved, move = null) {
  if (counted) return;
  counted = true;
  const before = state.rating;
  const one = puzzle;
  const data = { puzzle: puzzle.id, difficulty: puzzle.rating, solved, themes: puzzle.themes };
  if (!solved) {
    data.position = write(after(read(puzzle.fen), puzzle.first));
    if (move) data.tried = move;
    data.answer = answerText();
  }
  addTry(data).catch((error) => note(`That try was not saved: ${error.message}`));
  void puzzleState().then((now) => {
    state = now;
    if (puzzle === one) head(now.rating - before);
  });
}

/** The whole answer as a score sheet has it, from where the puzzle starts. */
function answerText() {
  let at = after(read(puzzle.fen), puzzle.first);
  return puzzle.answer.map((m) => {
    const text = san(at, m);
    at = after(at, m);
    return text;
  }).join(' ');
}

async function tried(move) {
  const right = puzzle.answer[step];
  const next = after(position, move);
  const mates = inCheck(next) && !legal(next).length;
  if (move !== right && !mates) return miss(move, next);
  play(move, board.dragged);
  step = mates ? puzzle.answer.length : step + 1;
  if (step >= puzzle.answer.length) return won();
  board.allow(null);
  const mine = turn;
  await new Promise((resolve) => setTimeout(resolve, 380));
  if (mine !== turn || !showing('puzzle')) return;
  play(puzzle.answer[step++]);
  turnToMe();
}

/** Why the answer works, told once it is found: what its first move does, and what it comes to. */
function whyRight() {
  const at = after(read(puzzle.fen), puzzle.first);
  const why = reason(at, puzzle.answer[0]);
  const end = puzzle.answer.reduce(after, at);
  const mate = inCheck(end) && !legal(end).length;
  const first = san(at, puzzle.answer[0]);
  if (mate) return puzzle.answer.length === 1 ? `${first}: the king has nowhere left to go.` : `${first} starts it: ${why}. It ends in checkmate.`;
  return `${first}: ${why}. ${puzzle.told ? ending(at, puzzle.answer) : ''}`.trim();
}

function won() {
  const clean = !counted;
  count(true);
  board.allow(null);
  sound.play('right');
  const [about] = puzzle.themes;
  tell(clean ? 'Solved!' : 'That is the way', `${whyRight()} (${THEMES[about]}, ${puzzle.rating})`, 'good');
  bar({ show: 'See it again', done: true });
}

/** A wrong try is shown with the answer it runs into, in words. */
async function miss(move, next) {
  const mine = ++wrong;
  const before = position;
  const text = san(before, move);
  count(false, text);
  sound.play('wrong');
  board.show(next, { last: move, quick: board.dragged });
  board.allow(null);
  tell(`Not ${text}`, 'Looking at why…', 'bad');
  clearTimeout(resting);
  $('show-me').inert = false;
  bar({ show: 'Try again', done: true });
  let why = 'There is something better.';
  let answer = null;
  try {
    const { score, line } = await ask('best', { fen: write(next), nodes: 60_000 });
    [answer] = line;
    why = because(before, move, next, line, score);
  } catch {
    // Without the engine it is still wrong, only not said why.
  }
  if (mine !== wrong || !showing('puzzle')) return;
  if (answer) board.arrows([{ move: answer, tone: 'bad' }]);
  tell(`Not ${text}`, why, 'bad');
}

const WORTH = { p: 1, n: 3, b: 3, r: 5, q: 9 };
/** What the right moves win from where the player stands. */
const prize = () => onOffer(position, puzzle.answer.slice(step), puzzle.told);

/** Why a wrong try is wrong: what the other side has against it, or that it lets the chance go. */
function because(before, move, next, line, score) {
  const [answer] = line;
  const me = before.turn;
  if (!answer) return 'That ends the game in a draw. There is a win here.';
  const them = me === 'w' ? 'Black' : 'White';
  const reply = san(next, answer);
  const mate = mateIn(score);
  if (mate > 0) return mate === 1 ? `${them} has ${reply}, and that is checkmate.` : `${them} plays ${reply} and forces checkmate.`;
  const took = takes(next, answer);
  const gave = takes(before, move);
  const net = toll(next, line, me).gain + (gave ? WORTH[gave.toLowerCase()] : 0);
  const falls = took && net < 0 ? ` and takes your ${NAMES[took.toLowerCase()]}` : '';
  const mine = Math.round(100 * chance(-score));
  if (mine > 65 && !falls) return `That is good for you, but there is something stronger. ${prize()}`;
  return `${them} plays ${reply}${falls}${mine < 35 && !falls ? `, and now ${them} is winning` : ''}. ${prize()}`;
}

function retry() {
  wrong++;
  // From the point the wrong move was tried.
  position = after(read(puzzle.fen), puzzle.first);
  for (const m of puzzle.answer.slice(0, step)) position = after(position, m);
  const before = step ? puzzle.answer[step - 1] : puzzle.first;
  board.show(position, { last: before });
  bar();
  turnToMe();
}

async function show() {
  if (!puzzle) return;
  const what = $('show-me').textContent;
  if (what === 'Try again') return retry();
  if (what === 'Hint') {
    // One hint is free: which piece. The answer itself is a miss, and says so first.
    board.point(fromOf(puzzle.answer[step]));
    $('show-me').textContent = 'Show me';
    rest();
    $('task-more').textContent = `Look at your ${NAMES[position.board[fromOf(puzzle.answer[step])].toLowerCase()]}.${counted ? '' : ' Being shown the rest counts as a miss.'}`;
    return;
  }
  count(false);
  const mine = ++turn;
  wrong++;
  position = after(read(puzzle.fen), puzzle.first);
  step = 0;
  board.show(position, { last: puzzle.first });
  board.allow(null);
  tell('Watch', answerText());
  bar({ show: 'See it again', done: true });
  for (const m of puzzle.answer) {
    await new Promise((resolve) => setTimeout(resolve, 800));
    if (mine !== turn || !showing('puzzle')) return;
    play(m);
  }
}

on('show-me', () => void show());
on('next', () => void start());
on('theme', async () => {
  const { themes } = state ?? { themes: {} };
  const pick = (theme) => () => {
    keep({ theme });
    void start();
  };
  menu('Which kind?', [
    { text: 'All kinds, at your level', act: pick(null) },
    ...Object.entries(THEMES).map(([letter, name]) => ({ text: themes[letter] ? `${name} · ${themes[letter].right} of ${themes[letter].all}` : name, act: pick(letter) })),
  ]);
});

screen('puzzle', {
  show() {
    if (!puzzle || counted) return void start();
    // Back to one left half done, maybe in the middle of a move of the other side's, which is then made.
    head();
    step += step % 2;
    retry();
  },
  leave() {
    turn++;
    wrong++;
  },
});
