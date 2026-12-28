// A game being played: with the phone, by two people at one phone, or with a friend on another. The three share the board
// and differ in who may move and what happens after.
import { ask } from './brain.js';
import { Board, STUCK } from './board.js';
import { fromOf, Game, inCheck, legal, NAMES, nameOf as squareName, other, san, toOf } from './rules.js';
import { reason, takes } from './explain.js';
import { follow as followed, mayClose, PATIENCE, whoIs } from './friend.js';
import { level, LEVELS } from './levels.js';
import { faceEl } from './pieces.js';
import { line } from './talk.js';
import { $, click, copy, go, make, menu, note, on, plural, route, screen, showing, sound, sure, taken, visit } from './page.js';
import { addGame, addMatch, addTurn, games, here, keep, look as lookAgain, matches, meet, nameOf, people } from './store.js';
import { finishedGame, written } from './record.js';
import { review } from './review.js';

const SIDES = { w: 'White', b: 'Black' };
const board = new Board($('play-board'), { onMove: moved, onStuck: stuck });

let mode = null; // 'phone', 'together' or 'friend'
let game = new Game();
let side = 'w'; // mine, or the one at the bottom when two share the phone
let turned = false; // the board turned round by hand
let look = null; // the move looked back at, or null for now
let thinking = 0; // the question the phone is answering; a new one or taking back makes the answer old
let busy = false;
let failed = false;
let clue = null; // the hint asked for: { move, line, shown }
let kept = null; // the game on this phone as this window knows it to be kept
let match = null; // a friend's game: { match, turns, state, sure }, `sure` once it was read with all that came before
let sending = null; // the move to a friend that waits for "Send"
let posting = 0; // how many things are on their way to this friend
let over = null; // how the game ended
let talk = ''; // what the phone's player says
let said = 0; // at which move it said that
let spoken = 0; // how much it has said, so that it does not repeat itself soon

const them = () => (mode === 'phone' ? level(kept.level).name : mode === 'friend' ? nameOf(match.match.data[side === 'w' ? 'black' : 'white']) : SIDES[other(side)]);
const last = (g = game) => g.moves[g.moves.length - 1] ?? null;

// ---------- Drawing ----------

function draw({ quick = false, still = false } = {}) {
  const at = look ?? game.moves.length;
  const now = game.positions[at];
  const bottom = mode === 'together' && !turned ? game.turn : turned ? other(side) : side;
  board.show(now, { flip: bottom === 'b', last: game.moves[at - 1] ?? null, quick, still });
  const free = !over && look === null && !sending && (mode === 'together' ? 'both' : !busy && !failed && game.turn === side && (mode === 'phone' || !match.state.end) ? side : null);
  board.allow(free);
  const top = other(bottom);
  taken(now.board, top, $('foe-took'), $('foe-lead'));
  taken(now.board, bottom, $('mine-took'), $('mine-lead'));
  $('foe').replaceChildren(mode === 'together' ? SIDES[top] : them(), ...(mode === 'phone' ? [make('small', { textContent: String(level(kept.level).strength) })] : []));
  $('talk').textContent = mode === 'phone' ? talk : '';
  $('talk').hidden = mode !== 'phone';
  strip();
  words();
  const friend = mode === 'friend';
  $('undo').hidden = friend;
  $('hint').hidden = friend;
  $('undo').disabled = Boolean(over) || !game.moves.some((_, i) => mode === 'together' || (i % 2 === 0) === (side === 'w'));
  $('hint').disabled = Boolean(over) || busy || failed || look !== null;
  $('more').disabled = Boolean(over) || (friend && Boolean(match.state.end));
  $('to-now').hidden = look === null || Boolean(over);
  $('retry').hidden = !failed;
  $('send').hidden = !sending;
  $('offer').hidden = !friend || match.state.offer !== other(side) || Boolean(sending);
  $('play-bar').hidden = Boolean(over);
  $('result').hidden = !over;
  $('mine-line').hidden = Boolean(over);
}

function words() {
  const says = $('says');
  says.className = '';
  let text;
  if (look !== null) text = look ? `Looking back: move ${Math.ceil(look / 2)}` : 'Looking back: the start';
  else if (over) text = '';
  else if (failed) text = 'The computer player did not start. The board still works for two.';
  else if (sending) text = `Send ${san(game.positions[game.positions.length - 2], sending)} to ${them()}?`;
  else if (clue) text = clue.text;
  else if (mode === 'friend') text = friendWords();
  else if (mode === 'together') text = `${SIDES[game.turn]} to move`;
  else if (busy) text = `${them()} is thinking…`;
  else text = game.moves.length ? 'Your move' : 'You start';
  if (look === null && !over && !clue && !sending && inCheck(game.now)) {
    text = busy ? `Check! ${text}` : mode === 'phone' ? 'Check! Your king is attacked' : `Check! ${text}`;
    says.className = 'alarm';
  }
  says.textContent = text;
}

function strip() {
  const names = game.written;
  const at = look ?? names.length;
  $('strip').replaceChildren(
    ...names.map((name, i) => {
      const b = make('button', { type: 'button', textContent: i % 2 ? name : `${i / 2 + 1}. ${name}` });
      if (i + 1 === at) b.setAttribute('aria-current', 'true');
      b.addEventListener('click', () => {
        if (sending || over) return;
        look = i + 1 === names.length ? null : i + 1;
        draw();
      });
      return b;
    }),
  );
  const current = $('strip').querySelector('[aria-current]');
  if (current) $('strip').scrollLeft = current.offsetLeft - $('strip').clientWidth + current.offsetWidth + 40;
}

// ---------- Moving ----------

function noise(g) {
  const before = g.positions[g.positions.length - 2];
  click(Boolean(takes(before, last(g))), inCheck(g.now));
}

function stuck() {
  clue = { text: STUCK };
  words();
}

/** What the phone's player has to say about the move just made, if anything. */
function speak(mine) {
  if (mode !== 'phone') return;
  const took = takes(game.positions[game.positions.length - 2], last());
  const what = !mine && inCheck(game.now) ? 'check' : took ? (mine ? 'lost' : 'took') : null;
  if (what && (what === 'check' || Math.random() < 0.6)) {
    talk = line(kept.level, what, spoken++);
    said = game.moves.length;
  } else if (game.moves.length - said > 1) talk = '';
}

function moved(move) {
  stop();
  clue = null;
  if (mode === 'friend') {
    // Tried on a copy: until it is sent, and unless it is taken, the game itself is as it was.
    const tried = new Game(game.moves);
    if (!tried.add(move)) return;
    game = tried;
    noise(game);
    sending = move;
    return draw({ quick: board.dragged });
  }
  if (!game.add(move) || !save(made())) return;
  noise(game);
  speak(true);
  const quick = board.dragged;
  if (game.end) return finish(game.end, quick);
  if (mode === 'phone') void think(quick);
  else draw({ quick });
}

let warned = false;
const same = () => JSON.stringify(here.game) === JSON.stringify(kept);
/**
 * Keeps what changed in the game on the board. Gives false when another window of mine has taken it further or finished it:
 * that is the one that counts, and it is put on the board.
 */
function save(changes = {}) {
  lookAgain();
  if (!same()) return follow(), false;
  kept = { ...kept, ...changes };
  if (!keep({ game: kept }) && !warned) {
    warned = true;
    note('This browser keeps nothing for the app, so this game is lost when you close it.');
  }
  return true;
}
/** What a move changes. One that ends the game is kept by finish() alone, or another window could finish it as well. */
const made = () => (game.end ? {} : { moves: [...game.moves] });
/** Shows the game on this phone as another window left it, if that is not how it is on the board. */
export function follow() {
  if (over || same()) return;
  note(here.game?.key === kept.key ? 'This game went on in another window.' : 'This game was left in another window.');
  route();
}

/** How long a reply takes at least: taking back is quick, and a full board makes one think. Always under a second. */
function pause() {
  const before = game.positions[game.positions.length - 2];
  if (before && takes(before, last())) return 420;
  return 450 + Math.min(200, legal(game.now).length * 5) + Math.random() * 280;
}

async function think(quick = false) {
  const mine = ++thinking;
  busy = true;
  failed = false;
  draw({ quick });
  const from = performance.now();
  try {
    const move = await ask('move', { moves: game.moves, level: kept.level });
    // An answer at once feels like a machine, and hides one's own move.
    await new Promise((resolve) => setTimeout(resolve, pause() - (performance.now() - from)));
    if (mine !== thinking) return;
    busy = false;
    const before = game.now;
    game.add(move);
    if (!save(made())) return;
    noise(game);
    speak(false);
    hear(before, move);
    if (game.end) return finish(game.end);
  } catch {
    if (mine !== thinking) return;
    busy = false;
    failed = true;
  }
  if (showing('play')) draw();
}

/** Tells a screen reader what the phone moved, which the board shows and the words under it do not say. */
function hear(before, move) {
  const took = takes(before, move);
  const piece = NAMES[before.board[fromOf(move)].toLowerCase()];
  $('heard').textContent = `${them()} moved the ${piece} from ${squareName(fromOf(move))} to ${squareName(toOf(move))}${took ? ` and took your ${NAMES[took.toLowerCase()]}` : ''}${move[4] ? `, where it became a ${NAMES[move[4]]}` : ''}.`;
}

function stop() {
  thinking++;
  busy = false;
}

function undo() {
  if (over || (!game.moves.length)) return;
  sound.play('lay');
  clue = null;
  look = null;
  stop();
  if (mode === 'together') game.back();
  else {
    // Back to my own last move: one when the phone is still thinking about it, else two.
    game.back(game.turn === side ? 2 : 1);
  }
  if (!save({ moves: [...game.moves], backs: kept.backs + (mode === 'phone' ? 1 : 0) })) return;
  if (mode === 'phone' && game.turn !== side) void think();
  else draw();
}

async function hint() {
  if (busy || over) return;
  if (clue?.move) {
    clue = { ...clue, text: `${san(game.now, clue.move)}: ${clue.why}.` };
    draw();
    board.arrows([{ move: clue.move, tone: 'good' }]);
    return;
  }
  const mine = ++thinking;
  clue = { text: 'Looking…' };
  words();
  try {
    const { move } = await ask('best', { moves: game.moves });
    if (mine !== thinking) return;
    if (!save({ hints: kept.hints + (mode === 'phone' ? 1 : 0) })) return;
    const piece = NAMES[game.now.board[fromOf(move)].toLowerCase()];
    clue = { move, why: reason(game.now, move), text: `Look at your ${piece} on ${squareName(fromOf(move))}. Tap Hint again for the move.` };
    draw();
    board.point(fromOf(move));
  } catch {
    if (mine !== thinking) return;
    // The game itself goes on without one.
    clue = { text: 'The engine did not start, so there is no hint. Tap Hint to try again.' };
    draw();
  }
}

// ---------- The end ----------

/** Every way a game ends: a title for the one who looks, and what happened. */
const HOW = {
  mate: ['Checkmate', 'The king is attacked and has no way out.'],
  resign: ['Given up', ''],
  stalemate: ['Stalemate', 'The side to move has no legal move and is not in check. The rules call that a draw, whoever is ahead.'],
  bare: ['Draw', 'Too few pieces are left for anyone to give checkmate.'],
  fifty: ['Draw', 'Fifty moves each went by with nothing taken and no pawn moved.'],
  three: ['Draw', 'The same position came up for the third time.'],
  agreed: ['Draw agreed', 'You both took the draw.'],
  closed: ['Game closed', 'Nobody lost.'],
};

function finish(end, quick = false) {
  stop();
  over = end;
  busy = false;
  look = null;
  const mine = mode === 'together' ? null : end.winner === side;
  if (mode === 'phone') talk = !end.winner ? 'Call it even.' : line(kept.level, mine ? 'beaten' : 'won', game.moves.length);
  if (mode === 'together' || mine) sound.play('win');
  else if (end.winner) sound.play('lose');
  draw({ quick });
  const [title, how] = HOW[end.how];
  const name = them();
  $('result').dataset.won = mode === 'together' ? 'yes' : mine ? 'yes' : end.winner ? 'no' : 'draw';
  $('result-title').textContent = !end.winner ? title : mode === 'together' ? `${SIDES[end.winner]} won` : mine ? 'You won!' : `${name} won`;
  const gave = mine ? `${name} gave up.` : 'You gave up this one.';
  $('result-how').textContent = end.how === 'resign' ? (mode === 'together' ? `${SIDES[other(end.winner)]} gave up.` : gave) : end.winner ? `${title}, in ${plural(Math.ceil(game.moves.length / 2), 'move')}. ${how}` : how;
  $('result-review').textContent = mode === 'together' ? 'Go through it' : mine ? 'See how you did it' : 'See where it turned';
  $('result-review').hidden = game.moves.length < 2;
  $('result-again').textContent = mode === 'friend' ? 'Play again' : 'Another game';
  // After a win the next one up is a tap away; the arrow at the top still leads home.
  up = mode === 'phone' && mine ? LEVELS[LEVELS.findIndex((l) => l.id === kept.level) + 1] : null;
  $('result-home').textContent = up ? `Meet ${up.name}` : 'Home';
  $('says').textContent = `${$('result-title').textContent}. ${$('result-how').textContent}`;
  // The last tap of a game is often followed by one more: the buttons wait until that is over.
  $('result').inert = true;
  setTimeout(() => ($('result').inert = false), 1000);
  if (game.moves.length < 2) return void (mode !== 'friend' && keep({ game: null }));
  ended = mode === 'friend' ? finishedMatch(match) : finishedGame({ ...kept, game, end, mode, side: mode === 'together' ? null : side });
  // From here the finished game stands by itself, so that a new one can begin whether or not this one is saved yet.
  if (mode !== 'friend') keep((now) => ({ game: null, unsaved: [...now.unsaved, ended] }));
  void put(ended);
}

let up = null; // the next player up, offered after a win
let ended = null; // the finished game on show, as its record will hold it

/** A friend's game that is over, as a finished game's record holds it. */
export function finishedMatch({ match: { id, data }, state }) {
  const mine = data.white === people.me ? 'w' : 'b';
  return finishedGame({ game: state.game, end: state.end, mode: 'friend', side: mine, key: id, friend: data[mine === 'w' ? 'black' : 'white'] });
}

async function put(data, whose = people.me) {
  // Someone else may have signed in since, in another window. It then waits for the one who played it.
  await meet().catch(() => {});
  if (people.me !== whose) return;
  try {
    const record = await saveOnce(data);
    // Gone through at once, so the review is there when it is opened, and the person's agent can read it if it never is.
    void review(record).catch(() => {});
  } catch (error) {
    note(`The game was not saved: ${error.message}`, 'Try again', () => void put(data, whose));
  }
}
const saving = new Map();
const tried = new Set(); // sent once at least, and not known to have arrived
/** One record for each finished game, however often its end is seen here. */
export function saveOnce(data) {
  const { key } = data;
  if (!saving.has(key))
    saving.set(
      key,
      (async () => {
        // A try that failed may have arrived all the same, and a friend's game may be kept from another phone of mine.
        const again = tried.has(key);
        const all = again || data.match ? await games().catch((error) => (again ? Promise.reject(error) : [])) : [];
        const record = all.find((r) => r.data.key === key) ?? (await addGame(data));
        // One that waits to be sent may still be refused, or wait too long. So it stays here until it has arrived.
        if (record.pending) {
          saving.delete(key);
          tried.add(key);
        } else if (here.unsaved.some((d) => d.key === key)) keep((now) => ({ unsaved: now.unsaved.filter((d) => d.key !== key) }));
        return record;
      })().catch((error) => {
        saving.delete(key);
        tried.add(key);
        throw error;
      }),
    );
  return saving.get(key);
}
/** Sees to the finished games not known to be saved: the app was closed too soon, or they waited for a connection. */
export function saveLeft() {
  for (const data of here.unsaved) {
    if (!saving.has(data.key)) tried.add(data.key);
    void put(data);
  }
}

on('result-review', async () => {
  const still = visit();
  $('result-review').disabled = true;
  try {
    const { id } = await saveOnce(ended);
    if (still()) go(`review/${id}`);
  } catch {
    if (still()) note('The game is not saved yet, so it cannot be gone through.');
  }
  $('result-review').disabled = false;
});
on('result-home', () => (up ? begin(up.id, here.side) : go('home')));
on('result-again', async () => {
  if (mode === 'phone') return begin(kept.level, here.side);
  if (mode === 'together') return beginTogether();
  const { white, black } = match.match.data;
  const still = visit();
  $('result-again').disabled = true;
  try {
    // The other colour this time.
    const next = await addMatch(black, white);
    if (still()) go(`friend/${next.id}`);
  } catch (error) {
    note(`No new game: ${error.message}`);
  }
  $('result-again').disabled = false;
});

// ---------- Beginning ----------

/** Puts a game on the board. One under way there is put aside, to go back to from "Your games": none is ever thrown away. */
function start(next, choices = {}) {
  let left = null;
  keep(({ game: was, aside }) => {
    if (was?.moves.length > (was?.level && was.side === 'b' ? 1 : 0)) left = was;
    return { ...choices, game: next, aside: [...(left ? [left] : []), ...aside.filter((g) => g.key !== next.key)] };
  });
  go('play');
  return left;
}
export function goBack(key) {
  lookAgain();
  const one = here.aside.find((g) => g.key === key);
  if (one) return start(one);
  // Another window has gone on with it, or finished it.
  go(here.game?.key === key ? 'play' : 'games');
}
function startNew(level, mine, moves = [], choices) {
  const was = start({ level, side: mine, moves, hints: 0, backs: 0, key: crypto.randomUUID() }, choices);
  if (was) note('Your other game is kept in Your games.', 'Go back to it', () => goBack(was.key));
}
export const begin = (who, which) => startNew(who, which === 'any' ? (Math.random() < 0.5 ? 'w' : 'b') : which, [], { level: who, side: which });
export const beginTogether = () => startNew(null, 'w');
/** Goes on from a position of a finished game, against the same player or, for a game with a person, one near. */
export const goOn = (moves, who, mine) => startNew(who ?? here.level, mine, moves);

function fresh() {
  stop();
  over = null;
  look = null;
  clue = null;
  failed = false;
  sending = null;
  turned = false;
  ended = null;
  posting = 0;
  $('heard').textContent = '';
}

screen('play', {
  show() {
    fresh();
    lookAgain();
    const g = here.game;
    if (!g) return go('home');
    kept = g;
    mode = g.level ? 'phone' : 'together';
    match = null;
    side = g.side;
    game = new Game(g.moves);
    $('foe-face').replaceChildren(...(mode === 'phone' ? [faceEl(level(g.level).id)] : []));
    if (mode === 'phone') talk = game.moves.length > 1 ? '' : line(g.level, 'start', Math.floor(Math.random() * 2));
    if (game.end) return finish(game.end);
    if (mode === 'phone' && game.turn !== side) void think();
    else draw();
  },
  leave: stop,
});

// ---------- A friend's game ----------

function friendWords() {
  const { state } = match;
  const name = them();
  if (posting || (state.end && !match.sure && !state.waiting)) return `Sending to ${name}…`;
  if (state.waiting) return `Not sent yet. It goes to ${name} when this phone is online.`;
  if (state.offer === side) return `You offered a draw. ${game.turn === side ? 'Your move' : `Waiting for ${name}`}`;
  if (state.offer) return `${name} offers a draw`;
  if (state.declined === side) return `${name} plays on: no draw. ${game.turn === side ? 'Your move' : `Waiting for ${name}`}`;
  if (game.turn === side) return game.moves.length ? `${name} played ${game.written[game.moves.length - 1]}. Your move` : 'You start';
  return `Waiting for ${name}`;
}

screen('friend', {
  async show(id) {
    fresh();
    $('play').hidden = false;
    mode = 'friend';
    if (match?.match.id === id) lay();
    else {
      // Nothing of the game before stays to be touched while this one is read.
      match = null;
      game = new Game();
      board.show(game.now, { flip: false, quick: true });
      board.allow(null);
      for (const part of ['result', 'send', 'offer', 'to-now', 'retry', 'talk', 'play-bar']) $(part).hidden = true;
      for (const part of ['foe', 'foe-face', 'foe-took', 'foe-lead', 'mine-took', 'mine-lead', 'strip']) $(part).replaceChildren();
      $('says').className = '';
      $('says').textContent = 'Opening the game…';
    }
    await read(id);
  },
  leave: stop,
});

/** Whether a friend's game is over for good. While a part of it is on its way, something of the friend's may have come first. */
const settled = ({ state, sure }) => Boolean(state.end) && sure && !state.waiting;

/** Puts the friend's game as it now stands on the board. */
function lay() {
  const { match: { data }, state } = match;
  side = data.white === people.me ? 'w' : 'b';
  // A move being looked at is not swept away by news that leaves the position as it was.
  if (sending && !state.end && String(state.game.moves) === String(game.moves.slice(0, -1))) return draw({ still: true });
  sending = null;
  game = state.game;
  if (!settled(match)) draw({ still: true });
  else if (!over) finish(state.end);
}

let reading = 0;
async function read(id, quiet = false) {
  const mine = ++reading;
  const still = visit();
  let found;
  try {
    found = (await matches()).find((m) => m.match.id === id);
  } catch (error) {
    if (quiet || !still()) return;
    if (!match) go('friends');
    return note(`The game could not be read: ${error.message}`);
  }
  // What was read before something of mine arrived does not know of it: act() reads again when it has.
  if (mine !== reading || posting || !still()) return;
  if (!found) {
    note('That game is not here any more.');
    return go('friends');
  }
  const before = match ? match.state.game.moves.length : -1;
  match = { ...found, state: followed(found.match, found.turns), sure: true };
  lay();
  $('foe-face').replaceChildren(make('i', { className: 'initial', textContent: [...them()][0].toUpperCase() }));
  if (!over && before >= 0 && match.state.game.moves.length > before && game.turn === side) noise(match.state.game);
}
// Handroll says within 15 seconds that a friend has moved. While both sit over the board that is long, so it is asked
// more often then: only on this screen, in front, with the last move not ten minutes old.
setInterval(() => {
  if (document.hidden || !showing('friend') || !match || over || sending || posting || match.state.waiting || (game.turn === side && !match.state.end)) return;
  if (Date.now() - match.state.since < 600_000) void read(match.match.id, true);
}, 4000);

export const readAgain = () => (mode === 'friend' && showing('friend') ? read(match?.match.id ?? location.hash.split('/')[1]) : undefined);

/** Sends one thing to the friend of the game on show. The answer goes to that game, wherever the person is by then. */
async function act(data) {
  const one = match;
  const still = visit();
  const name = them();
  posting++;
  words();
  try {
    const turn = await addTurn(one.match.id, data);
    one.turns.push({ ...turn, created_by: turn.created_by ?? people.me });
    one.state = followed(one.match, one.turns);
    one.sure = false;
    // Read again where it is no longer on show, since how it ended is the friend's doing too.
    if (one.state.end && !still()) void keepEnd(one.match.id);
  } catch (error) {
    // It may have arrived, and only the answer was lost.
    const had = new Set(one.turns.map((t) => t.id));
    const there = await matches().then((all) => all.find((m) => m.match.id === one.match.id)?.turns ?? [], () => []);
    if (!there.some((t) => !had.has(t.id) && whoIs(t.created_by) === people.me && t.data.act === data.act && t.data.number === data.number)) note(`Not sent to ${name}: ${error.message}`);
  }
  // Gone from it and back to it since: that showing reads anew.
  if (!still()) return void (match?.match.id === one.match.id && readAgain());
  posting--;
  reading++; // a read on its way began before this arrived
  match = one;
  lay();
  void read(one.match.id, true);
}

/** Keeps a friend's game that is over and not on the board. What fails here is done when the friends' games are next read. */
async function keepEnd(id) {
  const found = await matches().then((all) => all.find((m) => m.match.id === id), () => null);
  const one = found && { ...found, state: followed(found.match, found.turns), sure: true };
  if (one && settled(one) && one.state.game.moves.length > 1) void put(finishedMatch(one));
}

on('send-yes', () => {
  if (!sending) return;
  const move = sending;
  sending = null; // before anything waits, so a second tap finds nothing to send
  draw();
  void act({ act: 'move', number: game.moves.length - 1, move });
});
on('send-no', () => {
  if (!sending) return;
  sending = null;
  game = match.state.game;
  draw();
});
on('offer-yes', () => void act({ act: 'accept', number: game.moves.length, offer: match.state.asked }));
on('offer-no', () => void act({ act: 'decline', number: game.moves.length, offer: match.state.asked }));

// ---------- The bar ----------

on('undo', undo);
on('hint', () => void hint());
on('flip', () => {
  turned = !turned;
  draw({ quick: true });
});
on('to-now', () => {
  look = null;
  draw();
});
on('retry', () => void think());
on('more', () => {
  const give = (act) => ({ text: 'Give up', act: () => sure('Give up this game?', 'Give up', act) });
  const copyIt = { text: 'Copy the moves', act: () => copy(written({ moves: game.written, white: side === 'w' ? 'You' : them(), black: side === 'b' ? 'You' : them() }), 'Copied. Any chess program can read it.') };
  if (mode !== 'friend')
    return menu(mode === 'phone' ? `Against ${them()}` : 'Two of us', [
      game.moves.length ? copyIt : null,
      { text: 'Leave it for later', act: () => go('home') },
      mode === 'together' && game.moves.length ? { text: 'Agree a draw', act: () => save() && finish({ how: 'agreed', winner: null }) } : null,
      game.moves.length ? give(() => save() && finish({ how: 'resign', winner: mode === 'phone' ? other(side) : other(game.turn) })) : { text: 'Stop this game', act: () => save() && (stop(), keep({ game: null }), go('home')) },
    ]);
  const { state } = match;
  const number = game.moves.length;
  menu(`Against ${them()}`, [
    { text: 'Copy the moves', act: copyIt.act },
    state.offer || number < 2 ? null : { text: 'Offer a draw', act: () => void act({ act: 'offer', number }) },
    mayClose(state, side, Date.now()) ? { text: 'Close it, nobody loses', act: () => void act({ act: 'close', number }) } : game.turn === side ? null : { says: `After ${PATIENCE} days with no move from ${them()} you can close the game, and nobody loses.` },
    give(() => void act({ act: 'resign', number })),
  ]);
});
