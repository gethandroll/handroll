import { handroll } from '/_handroll/client.js';
import { drag } from '/_handroll/lib/pointer@1.1.0/index.js';
import { createSound } from '/_handroll/lib/sound@1.0.0/index.js';
import { best, deadwood, knockWith, nameOf, nextDealer, play, replay, viewOf } from './gin.js';
import { kept as keptRows, moved, sorted } from './hand.js';
import { decide } from './players.js';
import { DOORS } from './doors.js';
import { hint, how, lesson, opening } from './coach.js';
import { layout, places, showdown } from './table.js';
import { makeCard, makeEyes, pip, shortName } from './faces.js';
import { behind, lastPerson, load, save } from './keep.js';
import { connect, flush, learn, meet, openBook, refresh, takeBack } from './book.js';
import { openKnown } from './known.js';
import bungee from './font.js';

const $ = (id) => document.getElementById(id);
const last = (list) => list[list.length - 1];
const calm = matchMedia('(prefers-reduced-motion: reduce)');

let kept; // of whoever is signed in, once that is known
const sound = createSound({
  lift: { hz: 2600, s: 0.03, noise: 1, gain: 0.05 },
  lay: { hz: 820, to: 420, s: 0.06, noise: 0.8, gain: 0.24 },
  draw: { hz: 3000, to: 1500, s: 0.06, noise: 1, gain: 0.12 },
  knock: { hz: 170, to: 80, s: 0.11, wave: 'triangle', noise: 0.25, gain: 0.5 },
  no: { hz: 150, to: 110, s: 0.08, wave: 'triangle', gain: 0.18 },
  good: { hz: [523, 659, 784], s: 0.45, wave: 'triangle', gain: 0.2, hold: 0.5 },
  gin: { hz: [523, 659, 784, 1047, 1319], s: 0.8, wave: 'triangle', gain: 0.2, hold: 0.5 },
  bad: { hz: [392, 330, 262], s: 0.5, wave: 'triangle', gain: 0.18, hold: 0.4 },
});

/** The hand that teaches: with the advice followed, it ends in a knock by the player after a few turns. */
const LESSON = { seed: 1531, dealer: 1 };
/** How long the button that leaves a finished hand stays shut, and how long after the last touch, in milliseconds. */
const SHUT = 1300;
const REST = 600;
/** A new hand is looked at before its first button can be pressed. */
const DEALT = 1000;
/** Knock comes up where Draw was, so it waits longer after a draw, and longer still while the tapping goes on. */
const DRAWN = 900;
/** Buttons change under the finger when a move is made: a second tap this soon was meant for the one before. */
const ECHO = 350;

// ---------- The game on the table ----------

let g; // the hand as it is
let lay; // sizes and places, from layout()
let at = new Map(); // where each card is
let lifted = null; // the card the player has lifted
let liftedAt = 0;
let armed = false; // knocked once
let armedTimer;
let turnTimer; // the other side's next move
let revealed = false; // a finished hand is laid open
let shutUntil = 0; // the button that leaves a finished hand opens then
let quietUntil = 0;
let knockFrom = 0; // a knock is heard only some time after the card it comes from was drawn
let touched = 0; // the last touch or key
let shutTimer;
let laying = 0; // cards laid off so far, while a finished hand is laid open
let opened = false;
let quote = '';
let taught = []; // sentences of the opening still to say
let hinting = false;

const game = () => kept.games[kept.door];
const who = () => (kept.door === 'lesson' ? 'pip' : kept.door);
const name = () => DOORS[who()].name;
const teaching = () => kept.door === 'lesson';
const over = () => g.phase === 'over';
const won = () => Boolean(over() && Math.max(...game().score) >= game().target);
const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
const newGame = (door) => ({
  id: crypto.randomUUID(),
  rule: door === 'lesson' ? 'classic' : kept.set.rule,
  target: door === 'lesson' ? 100 : kept.set.target,
  score: [0, 0],
  n: 1,
  seed: newSeed(),
  dealer: newSeed() % 2,
  moves: [],
  rows: null,
  hands: [],
  ...(door === 'lesson' && LESSON),
});

/** The hand from its seed and moves. One that cannot be read is dealt anew. */
function open() {
  const one = game();
  const all = one && replay(one.seed, one.dealer, one.rule, one.moves);
  if (!all) {
    kept.games[kept.door] = newGame(kept.door);
    return open();
  }
  g = last(all);
  lifted = null;
  armed = false;
  hinting = false;
  taught = teaching() && !one.moves.length ? opening(g.hands[0]) : [];
}

/** The hand's two rows as they lie: the player's own order, or sorted. */
const rowsNow = () => game().rows ?? sorted(g.hands[0], kept.set.by);

/**
 * Takes over what another window has saved since, and answers whether the table is still the one seen here. Everything
 * that changes a game asks this first: an old copy written over a newer one would lose the moves made there.
 */
function fresh() {
  if (!behind()) return true;
  clearTimeout(turnTimer);
  kept = load();
  show();
  return false;
}

let warned = false;
function keep() {
  const saved = save(kept);
  if (!saved && !warned) note('This browser keeps nothing for the app, so this game is lost when you close it.');
  warned ||= !saved;
}

// What book.js may read and change of it: always the newest, since another window may have saved while a record was sent.
connect({
  kept: () => kept,
  change(fn) {
    fresh();
    fn(kept);
    keep();
    if (kept.door && over()) update();
  },
  /** Another person's games take the table's place: what the one before left stays theirs. */
  become(person) {
    clearTimeout(turnTimer);
    $('note').hidden = true;
    kept = load(person);
    $('opening').hidden = true;
    show();
    keep();
  },
});

/** The entry of the hand on the table among those not saved. */
const unsavedNow = () => over() && kept.unsaved.find((h) => h.game === game().id && h.hand === game().n);

/** Says that a finished hand was refused: with its points while they are shown, else over the door. */
function notSaved(hand, why) {
  if (kept.door && hand && hand.game === game().id && hand.hand === game().n && over()) return update();
  note(`An earlier hand is not in your record: ${why}`);
}

/** Shows what is kept: the hallway, or a table as it was left. */
function show() {
  clearTimeout(turnTimer);
  choices();
  const away = !kept.door;
  $('hall').hidden = !away;
  $('game').hidden = away;
  document.documentElement.dataset.door = away ? 'hall' : who();
  if (away) return hallway();
  open();
  for (const slot of document.querySelectorAll('#game .slot')) slot.replaceChildren(makeEyes(who()));
  $('door').dataset.number = DOORS[who()].number;
  revealed = opened = over();
  laying = Infinity;
  shut(performance.now() + REST);
  measure();
  draw({ ms: 0 });
  update();
  carryOn();
}

function goTo(door, { anew = false } = {}) {
  if (!fresh()) return;
  kept.door = door;
  const dealt = door && (anew || !kept.games[door]);
  if (dealt) kept.games[door] = newGame(door);
  keep();
  show();
  if (dealt) dealOut();
}

const pick = (list) => list[Math.floor(Math.random() * list.length)];

function dealOut() {
  quietUntil = performance.now() + DEALT;
  for (const id of ['left', 'right']) $(id).animate({ opacity: [0.25, 0.25, 1] }, { duration: DEALT });
  quote = teaching() ? '' : pick(DOORS[who()].says.start);
  update();
  draw({ dealt: true });
  sound.play('draw');
  const starts = g.turn === 0 ? 'You go first.' : `${name()} goes first.`;
  say(`New hand. ${starts}`);
}

function nextHand() {
  if (!fresh() || !over()) return;
  const one = game();
  if (won()) kept.games[kept.door] = newGame(kept.door);
  else {
    Object.assign(one, { n: one.n + 1, seed: newSeed(), dealer: nextDealer(g.end, one.dealer), moves: [], rows: null });
    delete one.scored;
  }
  keep();
  show();
  dealOut();
}

/** Makes a move for whoever's turn it is, if the rules allow it. */
function move(what) {
  if (!fresh()) return false;
  const before = g;
  const next = play(g, what);
  if (!next) return false;
  const one = game();
  g = next;
  one.moves.push(what);
  if (one.rows) one.rows = keptRows(one.rows, g.hands[0]);
  if (!g.hands[0].includes(lifted) || before.turn === 0) lifted = null;
  armed = false;
  hinting = false;
  // So is a tap just as the other side's turn ends, which was made before their card could be seen.
  const now = performance.now();
  if (before.turn === 0 || (g.turn === 0 && now - touched < ECHO)) quietUntil = Math.max(quietUntil, now + ECHO);
  if (before.turn === 0 && g.phase === 'throw') knockFrom = now + DRAWN;
  if (over()) finish(before);
  keep();
  if (over()) reveal(before.turn);
  else {
    draw();
    sound.play(what === 's' || what === 'u' ? 'draw' : what === 'p' ? 'lift' : 'lay');
    look(what);
    const { says } = DOORS[who()];
    if (before.turn === 0) quote = what === 'u' && says.saw && !teaching() ? pick(says.saw) : '';
    else if (what === 'u' && !teaching() && Math.random() < 0.4) quote = pick(says.take);
  }
  update();
  if (!over()) tell(before);
  carryOn();
  return true;
}

/** Puts a finished hand's points in the score and notes it for the record, once. */
function finish(before) {
  const one = game();
  if (one.scored) return;
  one.scored = true;
  const { how: way, by, winner, points } = g.end;
  if (winner !== null) one.score[winner] += points;
  one.hands = [...(one.hands ?? []), winner === null ? 0 : winner ? -points : points];
  if (teaching()) return void (kept.met = true);
  kept.met = true;
  kept.unsaved.push({
    game: one.id,
    hand: one.n,
    door: kept.door,
    rule: one.rule,
    target: one.target,
    how: way,
    ...(by !== null && { by: by ? 'them' : 'you' }),
    points: winner === null ? 0 : winner ? -points : points,
    you: one.score[0],
    them: one.score[1],
    over: won(),
    turns: before.log.filter((e) => e.seat === 0 && e.act === 'throw').length + (before.turn === 0 ? 1 : 0),
  });
}

/**
 * The end of a hand: the door shakes to the knock, both hands are laid open, the cards that go on the other side's sets and
 * runs go there one after another, and then the points are shown. Only after that can it be left.
 */
function reveal(by) {
  revealed = opened = false;
  laying = 0;
  shut(Infinity);
  const { how: way, winner, shown } = g.end;
  if (way !== 'none') knocking(by === 0 && way !== 'big' && way !== 'gin' ? 1 : 2);
  draw();
  const hand = g;
  const { says } = DOORS[who()];
  quote = teaching() || winner === null ? '' : pick(won() ? [says.game[winner ? 0 : 1]] : winner ? says.won : says.lost);
  const extra = shown.reduce((n, side) => n + (side.laid?.length ?? 0), 0);
  const next = () => {
    // The player may have gone back to the doors meanwhile.
    if (g !== hand || revealed || !kept.door) return;
    if (opened && laying < extra) {
      laying++;
      sound.play('lay', { pitch: 1 + laying * 0.1 });
      draw({ ms: 320 });
      return void setTimeout(next, laying === extra ? 700 : 480);
    }
    if (!opened) {
      opened = true;
      if (calm.matches) laying = extra;
      draw({ ms: 380 });
      update();
      return void setTimeout(next, extra ? 900 : 550);
    }
    revealed = true;
    shut(performance.now() + SHUT);
    update();
    sound.play(winner === null ? 'lay' : winner ? 'bad' : way === 'knock' && !won() ? 'good' : 'gin');
    if (won() && winner === 0) confetti();
    say(`${$('end-title').textContent}. ${$('end-why').textContent} ${$('end-more').textContent}`);
  };
  setTimeout(next, way === 'none' ? 300 : 800);
  void flush(notSaved);
}

/** A won game rains suits, once. */
function confetti() {
  if (calm.matches) return;
  const box = $('table').getBoundingClientRect();
  for (let i = 0; i < 36; i++) {
    const el = pip(i % 4, `rain suit${i % 4}`);
    $('table').append(el);
    const x = Math.random() * box.width;
    el.animate(
      { translate: [`${x}px -40px`, `${x + (Math.random() - 0.5) * 120}px ${box.height + 40}px`], rotate: ['0deg', `${(Math.random() - 0.5) * 900}deg`] },
      { duration: 1500 + Math.random() * 1500, delay: Math.random() * 700, easing: 'cubic-bezier(0.3, 0, 0.8, 1)', fill: 'backwards' },
    ).onfinish = () => el.remove();
  }
}

/** The other side's move, after a moment to follow it. */
function carryOn() {
  clearTimeout(turnTimer);
  if (!kept.door || over() || g.turn === 0 || taught.length) return;
  turnTimer = setTimeout(
    () => {
      if (!fresh()) return;
      const one = game();
      move(decide(viewOf(g, 1, one.score, one.target), who()));
    },
    kept.set.quick ? 260 : DOORS[who()].pace + (quote && g.phase !== 'throw' ? 350 : 0),
  );
}

// ---------- What the player does ----------

const mine = () => !over() && g.turn === 0 && !taught.length;

/** Lifts a card, or puts it down. */
function lift(card) {
  lifted = card;
  liftedAt = performance.now();
  armed = false;
  sound.play('lift');
  draw({ ms: 120 });
  update();
}

function throwIt(card) {
  if (!mine() || g.phase !== 'throw') return false;
  if (card === g.took) {
    shake(cards[card]);
    sound.play('no');
    say(`You just took the ${nameOf(card).toLowerCase()}, so throw another one.`);
    return false;
  }
  return move(`t${card}`);
}

/** The knock the player can make now: with the card lifted if that is low enough, else with the best one. */
function knockNow() {
  if (!mine() || g.phase !== 'throw') return null;
  const hand = g.hands[0];
  if (!deadwood(hand)) return { big: true, count: 0 };
  const left = (card) => deadwood(hand.filter((c) => c !== card));
  if (lifted !== null && lifted !== g.took && left(lifted) <= g.limit) return { card: lifted, count: left(lifted) };
  const card = knockWith(g);
  return card === null ? null : { card, count: left(card) };
}

/** Knocking takes two: the first shows the card that goes and sounds once, the second ends the hand. */
function knock() {
  const one = knockNow();
  if (!one) return;
  if (!armed) {
    const now = performance.now();
    if (now < knockFrom) return void (knockFrom = Math.max(knockFrom, now + REST));
    if (!one.big) lifted = one.card;
    armed = true;
    knocking(1);
    draw({ ms: 120 });
    update();
    say('Knock again to end the hand.');
    clearTimeout(armedTimer);
    armedTimer = setTimeout(() => {
      if (!armed) return;
      armed = false;
      update();
    }, 4000);
    return;
  }
  move(one.big ? 'b' : `k${one.card}`);
}

/** The buttons under the hand, by what can be done now. */
function buttons() {
  if (over()) {
    if (!revealed) return [{ text: opened ? 'Adding up…' : '…', idle: true }];
    if (teaching()) return [{ text: 'Try it again', act: () => goTo('lesson', { anew: true }), shut: true }, { text: 'Pick a door', act: () => goTo(null), main: true, shut: true }];
    const next = { text: won() ? 'Play again' : 'Next hand', act: nextHand, main: true, shut: true };
    return won() ? [{ text: 'Other doors', act: () => goTo(null), shut: true }, next] : [next];
  }
  if (taught.length) return [{ text: 'Go on', act: readOn, main: true }];
  if (g.turn === 1) return [{ text: `${name()} is ${g.phase === 'throw' ? 'throwing' : 'choosing'}…`, idle: true }];
  const up = last(g.pile);
  const take = { text: `Take ${shortName(up)}`, name: `Take ${shortName(up)}, the ${nameOf(up)}`, act: () => move('u'), key: 'u' };
  if (g.phase === 'offer') return [{ text: 'Pass', act: () => move('p'), key: 'p' }, take];
  const pack = { text: 'Draw from pack', act: () => move('s'), key: 's' };
  if (g.phase === 'stock') return [pack];
  if (g.phase === 'draw') return [pack, take];
  const one = knockNow();
  const throwing =
    lifted === null
      ? { text: 'Tap a card to throw', idle: true }
      : lifted === g.took
        ? { text: 'You just took it', idle: true }
        : { text: `Throw ${shortName(lifted)}`, name: `Throw ${shortName(lifted)}, the ${nameOf(lifted)}`, act: () => throwIt(lifted), key: 't' };
  if (!one) return [{ ...throwing, main: !throwing.idle }];
  const word = one.big ? 'Big gin!' : one.count ? `Knock: ${one.count}` : 'Gin!';
  return [{ text: armed ? 'Knock again' : word, less: one.big ? '' : `throws ${shortName(one.card)}`, act: knock, knock: true, key: 'k' }, throwing];
}

let acts = [];
function press(i) {
  const act = acts[i];
  if (!act?.act || tooSoon()) return;
  if (act.shut && performance.now() < shutUntil) return;
  act.act();
}

/** Whether a tap was meant for what was there before. Tapping on and on waits longer. */
function tooSoon() {
  const now = performance.now();
  if (now >= quietUntil) return false;
  quietUntil = Math.max(quietUntil, now + ECHO);
  return true;
}

/** Keeps the button that leaves a finished hand shut, and drawn so, until a time. */
function shut(until) {
  shutUntil = until;
  clearTimeout(shutTimer);
  if (until < Infinity) shutTimer = setTimeout(update, until - performance.now() + 10);
}

// While it is shut every touch and key keeps it shut a little longer: it opens once the playing has stopped.
for (const type of ['pointerdown', 'keydown'])
  addEventListener(
    type,
    (e) => {
      if (e.repeat) return;
      touched = performance.now();
      if (touched < shutUntil && touched + REST > shutUntil) shut(touched + REST);
    },
    true,
  );

/** The next sentence of the opening. */
function readOn() {
  taught.shift();
  quietUntil = performance.now() + ECHO;
  update();
  say($('coach-text').textContent);
  carryOn();
}

function askHint() {
  if (!mine()) return;
  hinting = !hinting;
  update();
  if (hinting) say($('coach-text').textContent);
}

// ---------- Words round the table ----------

/** What the other side did in its last turn. It stays while the player draws and thinks, and goes once they have thrown. */
function didSay() {
  const mineDone = ['throw', 'pass'];
  const log = g.log.slice();
  while (log.length && last(log).seat === 0 && !mineDone.includes(last(log).act)) log.pop();
  let i = log.length;
  while (i && log[i - 1].seat === 1) i--;
  const words = log.slice(i).map(({ act, card }) => ({ pass: 'passed', stock: 'drew from the pack', take: `took ${shortName(card ?? 0)}`, throw: `threw ${shortName(card ?? 0)}`, knock: 'knocked', big: 'has big gin' })[act]);
  const said = quote ? ` “${quote}”` : '';
  if (words.length) return [`${name()} ${words.join(', ')}.`, said];
  if (quote) return ['', said];
  return [g.log.length ? '' : `${g.dealer ? name() : 'You'} dealt`, ''];
}

function tell(before) {
  const e = last(g.log);
  const card = e.card !== undefined && `the ${nameOf(e.card)}`;
  const you = e.seat === 0;
  const by = you ? 'You' : name();
  const words = { pass: `${by} passed`, stock: you ? `You drew the ${nameOf(g.drew)}` : `${by} drew from the pack`, take: `${by} took ${card}`, throw: `${by} threw ${card}` }[e.act];
  const next = before.turn === 1 && g.turn === 0 ? ' Your turn.' : '';
  say(`${words}.${next}${you && g.phase === 'throw' ? ` ${$('count').textContent.trim()}.` : ''}`);
}

const TITLES = { knock: 'Knock', gin: 'Gin!', big: 'Big gin!', undercut: 'Undercut!', none: 'Nobody’s' };
const listed = new Intl.PluralRules('en');

function endSays() {
  const { how: way, by, winner, points, bonus, shown } = g.end;
  if (way === 'none') return ['The pack ran out. No points, and the same dealer deals again.', ''];
  const [me, them] = [shown[0].count, shown[1].count];
  const laid = shown[1 - by].laid?.length ?? 0;
  const knocker = by ? name() : 'You';
  const off = laid ? ` after adding the ${listed.select(laid) === 'one' ? 'card' : `${laid} cards`} edged in pink to ${by ? `${name()}’s` : 'your'} sets and runs` : '';
  const left = by ? `you have ${me}` : `${name()} has ${them}`;
  const why =
    way === 'knock' || way === 'undercut'
      ? `${knocker} knocked with ${by ? them : me}, and ${left}${off}.`
      : `${by ? `${name()} has` : 'You have'} nothing loose, and ${left} loose.`;
  const adding = bonus ? `${points - bonus} and ${bonus} for ${way === 'undercut' ? 'the undercut' : way === 'big' ? 'big gin' : 'gin'}` : `${Math.max(me, them)} less ${Math.min(me, them)}`;
  const gets = `${winner ? name() : 'You'} score${winner ? 's' : ''} ${points}: ${adding}.`;
  return [why, gets];
}

function update() {
  if (!kept.door) return;
  const one = game();
  const { score, target } = one;
  for (const [id, seat, label] of [['score-me', 0, 'You'], ['score-them', 1, name()]]) {
    const el = $(id);
    el.children[0].textContent = label;
    el.children[1].textContent = score[seat];
    el.children[2].style.scale = `${Math.min(1, score[seat] / target)} 1`;
    el.classList.toggle('turn', !over() && g.turn === seat);
    el.setAttribute('aria-label', `${label}: ${score[seat]} of ${target}`);
  }
  const done = over() && revealed;
  $('table').classList.toggle('open', over() && opened);
  $('table').classList.toggle('done', done);
  $('table').dataset.phase = g.phase;
  const [did, said] = done ? ['', ''] : didSay();
  $('did').children[0].textContent = did;
  $('did').children[1].textContent = said;
  $('stock-left').textContent = `${g.stock.length} left`;
  const top = last(g.pile);
  const drawing = mine() && g.phase !== 'throw';
  $('limit').textContent = g.limit === 10 ? '' : g.limit ? `Knock with ${g.limit} or less` : 'Gin only';
  $('stock').disabled = !(drawing && g.phase !== 'offer');
  $('stock').setAttribute('aria-label', `Pack, ${g.stock.length} left: draw`);
  $('pile').disabled = !((drawing && g.phase !== 'stock') || (mine() && g.phase === 'throw' && lifted !== null));
  $('pile').setAttribute('aria-label', top === undefined ? 'Pile, empty' : `Pile, the ${nameOf(top)}${g.phase === 'throw' ? ': throw the lifted card here' : ': take it'}`);

  // What is loose on the screen; with a card lifted, what would be left without it.
  const hand = g.hands[0];
  const count = deadwood(g.phase === 'throw' && g.turn === 0 && lifted !== null ? hand.filter((c) => c !== lifted) : hand);
  $('count').children[0].textContent = count;
  $('count').classList.toggle('low', count <= g.limit);
  const moving = lifted !== null && !over();
  $('back').hidden = $('on').hidden = !moving;
  $('seen').hidden = $('sort').hidden = moving;
  $('hint').disabled = !mine();
  $('sort').textContent = one.rows ? 'Sort' : kept.set.by === 'rank' ? 'By rank' : 'By suit';
  $('sort').setAttribute('aria-label', one.rows ? 'Sort the hand' : kept.set.by === 'rank' ? 'By rank: sort loose cards by suit instead' : 'By suit: sort loose cards by rank instead');

  $('end').hidden = !done;
  if (done) {
    const { how: way, winner, points } = g.end;
    mood(winner === 0 ? 'cross' : winner === 1 ? 'glad' : '');
    const [why, more] = endSays();
    $('end-title').textContent = won() ? (winner ? `${name()} wins the game` : 'You win the game') : TITLES[way];
    $('end-points').textContent = winner === null ? '0' : `${winner ? `${name()} ` : ''}+${points}`;
    $('end').dataset.won = winner === null ? '' : winner ? 'them' : 'you';
    $('end-why').textContent = why;
    $('end-more').textContent = teaching() ? lesson(g.end) : more;
    $('end-more').hidden = !$('end-more').textContent;
    const no = unsavedNow()?.why;
    $('end-trouble').textContent = no ? `This hand is not in your record: ${no}` : '';
    $('end-says').textContent = quote ? `“${quote}”` : '';
    $('end-game').hidden = !won();
    $('end-game').textContent = won() ? `${score[0]} to ${score[1]} in ${one.hands?.length ?? one.n} hands. You, hand by hand: ${(one.hands ?? []).map((n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0')).join(', ')}` : '';
  }

  acts = buttons();
  // The one for the thumb is at the right; a single one takes the width.
  for (const [i, id] of ['left', 'right'].entries()) {
    const act = acts.length === 1 ? (i ? acts[0] : null) : acts[i];
    const el = $(id);
    el.hidden = !act;
    if (!act) continue;
    el.textContent = act.text;
    if (act.less) {
      const less = document.createElement('small');
      less.textContent = act.less;
      el.append(' ', less);
    }
    if (act.name) el.setAttribute('aria-label', act.name);
    else el.removeAttribute('aria-label');
    el.disabled = Boolean(act.idle || (act.shut && performance.now() < shutUntil));
    el.classList.toggle('main', Boolean(act.main));
    el.classList.toggle('knock', Boolean(act.knock));
    el.classList.toggle('armed', Boolean(act.knock && armed));
  }
  if (acts.length === 1) acts = [null, acts[0]];
  coach();
}

/** What is said and lit for a learner, or for a hint. */
function coach() {
  for (const el of document.querySelectorAll('.lit')) el.classList.remove('lit');
  $('coach').classList.toggle('opening', taught.length > 0);
  if (taught.length) $('coach-text').textContent = taught[0];
  else if (mine() && (hinting || teaching())) {
    const one = game();
    const { move: what, text } = hint(viewOf(g, 0, one.score, one.target), name(), teaching());
    // How to do it is said for the first two turns.
    const early = teaching() && g.log.filter((e) => e.seat === 0).length < 5;
    $('coach-text').textContent = early || (teaching() && what[0] === 'k') ? `${text} ${how(what)}`.trim() : text;
    const card = Number(what.slice(1));
    if (what === 's') $('stock-spot').classList.add('lit');
    else if (what === 'u') $('pile-spot').classList.add('lit');
    else if (what[0] === 't') cards[card].classList.add('lit');
    else if (what === 'p') $('left').classList.add('lit');
    else $('left').classList.add('lit');
  } else {
    $('coach').hidden = true;
    return;
  }
  $('coach').hidden = false;
}

const say = (text) => ($('say').textContent = text);

let noteTimer;
function note(text, action, act) {
  clearTimeout(noteTimer);
  $('note-text').textContent = text;
  $('note-do').hidden = !action;
  $('note-do').textContent = action ?? '';
  $('note-do').onclick = () => {
    $('note').hidden = true;
    act();
  };
  $('note').hidden = false;
  noteTimer = setTimeout(() => ($('note').hidden = true), action ? 9000 : 4500);
}

// ---------- The eyes and the door ----------

let lookTimer;
/** The eyes follow what is done, and never the player's hand. */
function look(what) {
  const eyes = document.querySelector('#door .eyes');
  const [x, y] = what === 's' ? [-0.8, 1] : what === 'p' ? [0, 0.2] : [0.8, 1];
  eyes.style.setProperty('--look-x', x);
  eyes.style.setProperty('--look-y', y);
  clearTimeout(lookTimer);
  lookTimer = setTimeout(() => {
    eyes.style.setProperty('--look-x', 0);
    eyes.style.setProperty('--look-y', 0);
  }, 900);
}

function mood(how) {
  for (const eyes of document.querySelectorAll('#game .eyes')) eyes.dataset.mood = how;
}

function blink() {
  if (document.hidden || calm.matches) return;
  const all = document.querySelectorAll('.eyes');
  const eyes = all[Math.floor(Math.random() * all.length)];
  if (!eyes?.checkVisibility()) return;
  eyes.classList.add('blinking');
  setTimeout(() => eyes.classList.remove('blinking'), 140);
}
setInterval(blink, 2600);

/** Knocks once or twice: the sound, and the door gives a little. */
function knocking(times) {
  for (let i = 0; i < times; i++) {
    setTimeout(() => {
      sound.play('knock', { pitch: 1 + i * 0.12 });
      if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(25);
      if (!calm.matches) $('door').animate({ translate: ['0 0', '0 5px', '0 0'] }, { duration: 130, easing: 'ease-out' });
      mood('wide');
    }, i * 230);
  }
}

// ---------- Drawing ----------

const cards = Array.from({ length: 52 }, (_, i) => makeCard(i));
const was = cards.map(() => ({ x: 0, y: 0, scale: 1, turn: 0 }));

function measure() {
  const box = $('table').getBoundingClientRect();
  if (!box.width) return;
  lay = layout(box.width, box.height);
  const set = (key, value) => $('table').style.setProperty(key, `${value}px`);
  set('--w', lay.w);
  set('--h', lay.h);
  set('--door', lay.door);
  set('--room', lay.room);
  set('--pile', lay.pile.y);
  set('--stock', lay.stock.x);
  set('--above', lay.above);
  document.documentElement.dataset.space = $('table').dataset.space = lay.above < 26 ? 'low' : lay.above < 46 ? 'slim' : lay.above < 76 ? 'tight' : '';
  const put = (id, x, y) => ($(id).style.translate = `${x}px ${y}px`);
  for (const [pile, id] of [['stock', 'stock-spot'], ['pile', 'pile-spot'], ['stock', 'stock'], ['pile', 'pile']]) put(id, lay[pile].x, lay[pile].y);
  put('stock-left', lay.stock.x, lay.stock.y + lay.h + 3);
  put('pile-says', lay.pile.x, lay.pile.y + lay.h + 3);
  put('tools', lay.tools.x, lay.tools.y);
  $('tools').style.width = `${lay.tools.width}px`;
}

const css = (p) => ({ translate: `${p.x}px ${p.y}px`, scale: String(p.scale ?? 1), rotate: `${p.turn ?? 0}deg` });

/**
 * Puts every card where the table has it. A card goes from where it is seen now, in the middle of another move too, so a
 * quick player never waits. `dealt` lays the hands out from the pack. A card in the hand under the finger is left there.
 */
function draw({ dealt = false, ms = 190 } = {}) {
  const open = over() && opened;
  at = places(g, lay, held?.rows ?? rowsNow(), open ? showdown(g.end, laying) : null);
  const still = calm.matches || ms === 0;
  const focused = document.activeElement;
  // Read every place first, and only then write, so the page is laid out once.
  const from = cards.map((el, i) => {
    if (still || !el.isConnected) return null;
    if (!el.getAnimations().length) return css(was[i]);
    const now = getComputedStyle(el);
    return { translate: now.translate, scale: now.scale === 'none' ? '1' : now.scale, rotate: now.rotate === 'none' ? '0deg' : now.rotate };
  });
  const good = new Set((open ? g.end.shown[0].melds : best(g.hands[0]).melds).flat());
  const ends = new Set((open ? [...g.end.shown[0].melds, ...g.end.shown[1].melds] : []).flat());
  const laid = new Set(open ? g.end.shown.flatMap((way) => way.laid ?? []).slice(0, laying).map((l) => l.card) : []);
  const homes = { stock: $('rest'), pile: $('rest'), theirs: $('their-cards'), mine: $('my-cards') };
  const order = { theirs: [], mine: [] };
  // The bar under a set or run stops at its last card, so that two side by side are two.
  const ending = new Set((open ? showdown(g.end, laying) : game().rows ? [] : [rowsNow()]).flat(2).map(last));
  let nth = 0;
  const all = [...at].sort((a, b) => (a[1].row ?? 0) - (b[1].row ?? 0) || a[1].z - b[1].z);
  for (const [card, p] of all) {
    const el = cards[card];
    const up = p.pile === 'mine' && card === lifted && !over();
    const spot = up ? { ...p, y: p.y - lay.h * 0.17, z: 800 } : p;
    if (el.parentNode !== homes[p.pile]) homes[p.pile].append(el);
    order[p.pile]?.push(el);
    el.classList.toggle('down', !p.up);
    el.classList.toggle('buried', Boolean(p.buried));
    el.classList.toggle('melded', p.pile === 'mine' ? good.has(card) || laid.has(card) : ends.has(card) || laid.has(card));
    el.classList.toggle('laid', laid.has(card));
    el.classList.toggle('last', ending.has(card));
    el.classList.toggle('lifted', up);
    el.classList.toggle('new', p.pile === 'mine' && card === g.drew && g.turn === 0);
    const playing = p.pile === 'mine' && !over();
    el.inert = !playing;
    // A card face down says nothing about itself to a screen reader.
    if (p.up) el.setAttribute('aria-label', nameOf(card) + (playing && good.has(card) ? ', in a set or run' : ''));
    else el.setAttribute('aria-label', 'Face down');
    if (playing) el.setAttribute('aria-pressed', String(up));
    else el.removeAttribute('aria-pressed');
    if (held?.moving && held.card === card) continue;
    const to = css(spot);
    const goes = Math.abs(was[card].x - spot.x) + Math.abs(was[card].y - spot.y) > 0.5 || was[card].scale !== spot.scale;
    if (still) el.getAnimations().forEach((a) => a.cancel());
    Object.assign(el.style, to, { zIndex: spot.z });
    was[card] = { ...spot };
    if (dealt && !still && (p.pile === 'mine' || p.pile === 'theirs')) {
      el.getAnimations().forEach((a) => a.cancel());
      const start = { ...css(lay.stock), zIndex: 900 };
      el.animate([{ ...start, opacity: 0 }, { ...start, opacity: 1, offset: 0.01 }, { ...to, zIndex: 900, opacity: 1 }], { duration: 230, delay: nth++ * 28, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)', fill: 'backwards' });
    } else if (goes && from[card] && !dealt) {
      el.getAnimations().forEach((a) => a.cancel());
      el.animate([{ ...from[card], zIndex: 900 + (p.z % 100) }, { ...to, zIndex: 900 + (p.z % 100) }], { duration: ms, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' });
    }
  }
  // Kept in the order they lie in, which is the order they are read in.
  for (const [pile, list] of Object.entries(order)) list.forEach((el, i) => homes[pile].children[i] !== el && homes[pile].insertBefore(el, homes[pile].children[i] ?? null));
  $('table').style.setProperty('--under', `${open ? at.under : 0}px`);
  $('table').style.setProperty('--hand', `${lay.aside ? $('table').clientHeight : lay.hand.y}px`);
  $('end-eyes').hidden = !open || lay.hand.y - at.under < (won() ? 430 : 300) || lay.aside;
  $('their-cards').setAttribute('aria-label', open ? `${name()}’s cards` : `${name()} holds ten cards`);
  if (focused?.classList.contains('card') && !focused.inert && document.activeElement !== focused) focused.focus({ preventScroll: true });
}

/** A tap that cannot be done is answered too. */
function shake(el) {
  el.animate(calm.matches ? { opacity: [1, 0.6, 1] } : { rotate: ['0deg', '-4deg', '4deg', '0deg'] }, { duration: 190 });
}

// ---------- Fingers, mouse and keys ----------

/** What a finger is on: { card, x, y, moving, rows } for one of the player's cards, or { stock } or { pile }. */
let held = null;

function under(x, y) {
  const inside = (p, slack) => x >= p.x - slack && x <= p.x + lay.w + slack && y >= p.y - slack && y <= p.y + lay.h + slack;
  let found = null;
  let top = -1;
  for (const slack of [0, lay.gap / 2 + 1]) {
    for (const [card, p] of at) if (p.pile === 'mine' && p.z > top && inside(card === lifted ? { ...p, y: p.y - lay.h * 0.17 } : p, slack)) [found, top] = [{ card }, p.z];
    if (found) return found;
  }
  if (inside(lay.stock, 10)) return { stock: true };
  if (inside(lay.pile, 10)) return { pile: true };
  return {};
}

function down(p) {
  held = null;
  if (over() || taught.length) return;
  const on = under(p.x, p.y);
  if (on.card !== undefined) held = { ...on, moving: false, from: at.get(on.card), rows: null };
  else held = on;
}

function carry(p) {
  if (held?.card === undefined || (!held.moving && Math.hypot(p.dx, p.dy) < 9)) return;
  if (!held.moving) {
    held.moving = true;
    lifted = null;
    armed = false;
    held.first = rowsNow().map((row) => row.flat());
    held.auto = !game().rows;
    sound.play('lift');
    cards[held.card].getAnimations().forEach((a) => a.cancel());
    cards[held.card].classList.add('held');
  }
  const x = held.from.x + p.dx;
  const y = held.from.y + p.dy;
  const el = cards[held.card];
  Object.assign(el.style, { translate: `${x}px ${y}px`, zIndex: 2000 });
  was[held.card] = { x, y, scale: 1, turn: 0 };
  const outside = p.y < lay.tools.y;
  $('pile-spot').classList.toggle('aim', outside && mine() && g.phase === 'throw' && held.card !== g.took);
  const rows = outside ? held.first : slotted(p.x, y + lay.h / 2);
  if (JSON.stringify(rows) === JSON.stringify(held.rows)) return;
  held.rows = rows;
  draw({ ms: 130 });
}

/** The rows with the card in hand put where it is held. */
function slotted(x, y) {
  const to = y < lay.hand.y + lay.h + lay.gap / 2 ? 0 : 1;
  const others = held.first[to].filter((c) => c !== held.card);
  const left = others.filter((c) => {
    const p = at.get(c);
    return p && p.x + Math.min(lay.w, p.shows ?? lay.w) / 2 < x - lay.w * 0.1;
  }).length;
  const rows = held.first.map((row) => row.filter((c) => c !== held.card));
  rows[to].splice(left, 0, held.card);
  return rows;
}

function letGo(p, cancelled) {
  const one = held;
  held = null;
  $('pile-spot').classList.remove('aim');
  if (!one) return;
  if (one.card === undefined) return cancelled ? undefined : tap(one);
  cards[one.card].classList.remove('held');
  if (!one.moving) return cancelled ? undefined : tap(one);
  if (!cancelled && p.y < lay.tools.y) {
    if (mine() && g.phase === 'throw' && throwIt(one.card)) return;
  } else if (!cancelled && one.rows && JSON.stringify(one.rows) !== JSON.stringify(one.first) && fresh()) {
    game().rows = one.rows;
    keep();
    sound.play('lay');
  }
  draw();
  update();
}

function tap({ stock, pile, card }) {
  if (card !== undefined) {
    if (card !== lifted) return lift(card);
    // The second of two quick taps only meant the first.
    if (performance.now() - liftedAt < ECHO) return;
    if (mine() && g.phase === 'throw') return void throwIt(card);
    return lift(null);
  }
  if (!mine() || tooSoon()) return;
  if (stock && (g.phase === 'draw' || g.phase === 'stock')) return void move('s');
  if (pile && (g.phase === 'draw' || g.phase === 'offer')) return void move('u');
  if (pile && g.phase === 'throw' && lifted !== null) return void throwIt(lifted);
  if (lifted !== null) return lift(null);
  if (stock && g.phase === 'offer') note('First take the face-up card, or pass.');
  if (pile && g.phase === 'stock') note('You both passed on that one. Draw from the pack.');
}

const dropHold = () => held && letGo({ y: Infinity }, true);

drag($('table'), { start: down, move: carry, end: letGo });
$('table').addEventListener('pointerdown', (e) => !e.isPrimary && dropHold(), true);
addEventListener('blur', dropHold);
// drag() deals with fingers and the mouse; a click with no pointer behind it is a key or a screen reader.
$('table').addEventListener('click', (e) => {
  if (e.detail) return;
  const el = e.target.closest('button');
  if (el === $('stock')) tap({ stock: true });
  else if (el === $('pile')) tap({ pile: true });
  else if (el?.dataset.card) tap({ card: Number(el.dataset.card) });
});
// The buttons on the table are pressed as buttons, not as places under a finger.
$('tools').addEventListener('pointerdown', (e) => e.target.closest('button') && e.stopPropagation());
// Nor is a hint, which may lie over them and scrolls when it is long.
$('coach').addEventListener('pointerdown', (e) => e.stopPropagation());

/** Moves the lifted card one place along the hand, from one row into the other at the ends. */
function shift(by) {
  if (lifted === null || !fresh()) return;
  const rows = rowsNow().map((row) => row.flat());
  const r = rows.findIndex((row) => row.includes(lifted));
  const i = rows[r].indexOf(lifted);
  const to = i + by;
  if (to < 0 && r === 1) game().rows = moved(rows, lifted, 0, rows[0].length);
  else if (to >= rows[r].length && r === 0) game().rows = moved(rows, lifted, 1, 0);
  else if (to >= 0 && to < rows[r].length) game().rows = moved(rows, lifted, r, by > 0 ? to + 1 : to);
  else return;
  keep();
  sound.play('lay');
  draw();
  update();
}

// A key held down is one press: Enter on a card or button would else press it over and over.
addEventListener('keydown', (e) => e.repeat && (e.key === 'Enter' || e.key === ' ') && e.target.closest?.('button') && e.preventDefault(), true);
addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]') || !kept?.door || e.metaKey || e.ctrlKey || e.altKey) return;
  const key = e.key.toLowerCase();
  if (key.startsWith('arrow')) {
    e.preventDefault();
    // The hand is over: a long result is read to its end.
    if (over()) return $('end').scrollBy(0, { arrowup: -60, arrowdown: 60 }[key] ?? 0);
    if (e.shiftKey && lifted !== null) return shift(key === 'arrowleft' || key === 'arrowup' ? -1 : 1);
    return step(key.slice(5));
  }
  if (e.repeat) return;
  if (key === 'escape' && lifted !== null) return lift(null);
  if (key === 'h') return askHint();
  const i = acts.findIndex((act) => act?.key === key);
  if (i >= 0) press(i);
});

/** Moves the focus to the nearest card that way. */
function step(way) {
  const mineNow = g.hands[0].map((c) => [c, at.get(c)]);
  const now = document.activeElement?.dataset?.card;
  const from = now !== undefined && at.get(Number(now));
  if (!from) return $('my-cards').firstElementChild?.focus();
  const [ax, ay] = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[way];
  let to;
  let least = Infinity;
  for (const [c, p] of mineNow) {
    const [dx, dy] = [p.x - from.x, p.y - from.y];
    const along = dx * ax + dy * ay;
    const far = along + 2.5 * Math.abs(dx * ay + dy * ax);
    if (along > 1 && far < least) [to, least] = [c, far];
  }
  if (to !== undefined) cards[to].focus();
}

// ---------- The hallway ----------

const hallDoors = Object.entries(DOORS).map(([key, { number, name: called, short }]) => {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'door';
  el.dataset.door = key;
  const slot = document.createElement('span');
  slot.className = 'slot';
  slot.append(makeEyes(key));
  const panel = document.createElement('i');
  const words = [['b', number], ['strong', called], ['span', short], ['em', '']].map(([tag, text]) => {
    const part = document.createElement(tag);
    part.textContent = text;
    return part;
  });
  el.append(words[0], slot, panel, ...words.slice(1));
  el.addEventListener('click', () => {
    sound.play('knock');
    goTo(key);
  });
  $('doors').append(el);
  return { key, state: words[3] };
});

function hallway() {
  $('begun').hidden = !($('empty').hidden = kept.met || Object.values(kept.games).some((one) => one.moves.length));
  for (const { key, state } of hallDoors) {
    const one = kept.games[key];
    const going = one && (one.moves.length || one.n > 1);
    const [you, them] = one?.score ?? [];
    const ended = going && Math.max(you, them) >= one.target;
    state.textContent = !going ? '' : ended ? `You ${you > them ? 'won' : 'lost'}` : `You ${you} · ${them}`;
  }
  $('learn').textContent = kept.met ? 'Play the first hand with help again' : 'New to gin? Learn it in one hand';
  $('learn').classList.toggle('primary', !kept.met);
}

// ---------- Buttons and sheets ----------

const on = (id, act) => $(id).addEventListener('click', act);
for (const sheet of document.querySelectorAll('dialog')) {
  sheet.querySelector('.close').addEventListener('click', () => sheet.close());
  sheet.addEventListener('click', (e) => e.target === sheet && sheet.close());
}
on('left', () => press(0));
on('right', () => press(1));
on('leave', () => goTo(null));
on('learn', () => goTo('lesson', { anew: true }));
on('hint', askHint);
on('back', () => shift(-1));
on('on', () => shift(1));
on('sort', () => {
  if (!fresh()) return;
  // Out of the player's own order first; then between the two ways to lie loose cards.
  if (game().rows) game().rows = null;
  else kept.set.by = kept.set.by === 'rank' ? 'suit' : 'rank';
  keep();
  sound.play('lay');
  draw();
  update();
  say(`Sorted by ${kept.set.by}.`);
});
on('seen', () => openKnown(viewOf(g, 0), name()));
for (const id of ['hall-book', 'menu-book']) on(id, () => ($('menu').close(), openBook()));
for (const id of ['hall-menu', 'open-menu'])
  on(id, () => {
    dropHold();
    fresh();
    choices();
    $('menu').showModal();
    $('menu').scrollTop = 0;
  });
on('again', () => {
  if (!fresh()) return;
  $('menu').close();
  const { door } = kept;
  const left = structuredClone(game());
  goTo(door, { anew: true });
  if (left.moves.length || left.n > 1)
    note('New game.', 'Go back to the old one', () => {
      if (!fresh()) return;
      kept.door = door;
      kept.games[door] = left;
      keep();
      show();
    });
});

const RULE_SAYS = {
  classic: 'Knock once your loose cards count 10 or less.',
  upcard: 'The first face-up card says how much you may knock with. An ace means gin only.',
  gin: 'No knocking: the first to have nothing loose wins the hand.',
};

function choices() {
  for (const el of document.querySelectorAll('[data-set]')) {
    const value = kept.set[el.dataset.set];
    if (el.type === 'checkbox') el.checked = value;
    else el.setAttribute('aria-pressed', String(String(value) === el.dataset.to));
  }
  $('sound').checked = sound.effectsOn;
  $('rule-says').textContent = RULE_SAYS[kept.set.rule];
  document.documentElement.dataset.four = kept.set.four;
  const one = kept.door && game();
  $('this-game').hidden = !one || teaching();
  if (one && !teaching()) {
    const { name: called, long, number } = DOORS[kept.door];
    $('this-title').textContent = `Door ${number}: ${called}`;
    $('this-says').textContent = `${long} This game goes to ${one.target}. ${RULE_SAYS[one.rule]}`;
  }
}

for (const el of document.querySelectorAll('[data-set]'))
  el.addEventListener('click', () => {
    if (!fresh()) return;
    const { set, to } = el.dataset;
    kept.set[set] = el.type === 'checkbox' ? el.checked : set === 'target' ? Number(to) : to;
    // A game nobody has begun takes the new rules at once.
    if (set === 'rule' || set === 'target')
      for (const [door, one] of Object.entries(kept.games)) {
        if (door === 'lesson' || one.moves.length || one.n > 1) continue;
        one[set] = kept.set[set];
        if (door === kept.door) show();
      }
    choices();
    keep();
  });
on('sound', () => (sound.effectsOn = $('sound').checked));


handroll.on('change', () => {
  void flush(notSaved);
  void refresh();
});
handroll.on('write-failed', (error) => {
  void takeBack(error, notSaved);
});
handroll.on('auth-required', () => note('Sign in again to save your finished hands.', 'Sign in', () => location.assign('/install')));

document.addEventListener('visibilitychange', () => {
  dropHold();
  if (!document.hidden) fresh();
});
// Another window of the app has saved: show the game as it is now.
addEventListener('storage', () => void fresh());

// ---------- Opening ----------

const font = new FontFace('Bungee', Uint8Array.from(atob(bungee), (c) => c.charCodeAt(0)));
document.fonts.add(font);
void font.load();

// Nothing is shown before it is known whose it is. Offline the worker answers from what it has; with no answer at all, the
// one who played here last is taken to be back.
const slow = setTimeout(() => ($('opening').hidden = false), 700);
await learn().catch(() => meet(lastPerson()));
clearTimeout(slow);
void flush(notSaved);
void refresh();
new ResizeObserver(() => {
  if (!kept.door || !lay) return kept.door && show();
  dropHold();
  measure();
  draw({ ms: 0 });
}).observe($('table'));
