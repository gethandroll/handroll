// Browbeat on the screen: the decks, the round, its end, and what is heard. What a tilt is stands in tilt.js, and what a
// round does in round.js; neither knows of anything here.
import { handroll } from '/_handroll/client.js';
import { createLoop } from '/_handroll/lib/loop@1.0.1/index.js';
import { createSound } from '/_handroll/lib/sound@1.0.0/index.js';
import { LONGEST, MOST_CARDS, draw, readCards, unseen } from './deal.js';
import { DECKS } from './decks.js';
import { drawFace, lookOf } from './faces.js';
import { fit } from './fit.js';
import anton from './font-anton.js';
import { load, save } from './keep.js';
import { LENGTHS, createPlay, newRound, score } from './round.js';
import { leanOf, turnFor, upFrom } from './tilt.js';

const $ = (id) => document.getElementById(id);
const kept = load();
const store = () => save(kept);
const cardsWord = new Intl.PluralRules('en');
const plural = (n, one, many) => `${n} ${cardsWord.select(n) === 'one' ? one : many}`;
const make = (tag, props = {}, ...children) => {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children);
  return el;
};
const say = (text) => void ($('say').textContent = text);

// ---- sound and buzz ----

const sound = createSound({
  count: { hz: 392, s: 0.16, wave: 'triangle', gain: 0.4, hold: 0.4 },
  go: { hz: [523, 784], s: 0.34, wave: 'triangle', gain: 0.45, hold: 0.6 },
  // Up and bright for right, down and dull for a pass: told apart with the eyes shut.
  right: { hz: [659, 988, 1319], s: 0.3, wave: 'triangle', gain: 0.5, hold: 0.6 },
  pass: { hz: 300, to: 120, s: 0.32, wave: 'sawtooth', gain: 0.3, hold: 0.4 },
  tick: { hz: 880, s: 0.07, wave: 'square', gain: 0.16 },
  time: { hz: [392, 330, 262, 196], s: 1.1, wave: 'square', gain: 0.24, hold: 0.8 },
});
const buzz = (pattern) => {
  if (navigator.vibrate && navigator.userActivation?.hasBeenActive) navigator.vibrate(pattern);
};

// ---- presses meant for something else ----

let lockedUntil = 0;
/** Nothing on the screen can be pressed for `ms`: a finger still playing must not press what has just appeared. */
function lock(ms) {
  lockedUntil = performance.now() + ms;
  document.body.classList.add('locked');
  setTimeout(() => performance.now() >= lockedUntil - 5 && document.body.classList.remove('locked'), ms);
}
for (const type of ['pointerdown', 'click', 'keydown'])
  addEventListener(
    type,
    (e) => {
      if (performance.now() >= lockedUntil) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    { capture: true },
  );

// ---- how the phone is held ----

/** @type {{ x: number, y: number, z: number } | null} Straight up, as the phone last felt it. */
let up = null;
/** The last one that told which side of the phone was up. */
let upright = null;
let listening = false;
const hearTilt = (e) => {
  if (e.beta !== null && e.gamma !== null) up = upFrom(e.beta, e.gamma);
};

/** Asks for the phone's tilt. Must be called straight from a tap: an iPhone asks the person, and only then. */
async function askTilt() {
  const Orientation = window.DeviceOrientationEvent;
  if (!Orientation) return 'missing';
  if (Orientation.requestPermission) {
    try {
      if ((await Orientation.requestPermission()) !== 'granted') return 'refused';
    } catch {
      return 'refused';
    }
  }
  if (!listening) addEventListener('deviceorientation', hearTilt);
  listening = true;
  return 'granted';
}
function stopTilt() {
  removeEventListener('deviceorientation', hearTilt);
  listening = false;
  up = upright = null;
}

const pageAngle = () => screen.orientation?.angle ?? window.orientation ?? 0;
const pageWide = () => innerWidth > innerHeight;
const mouse = matchMedia('(hover: hover) and (pointer: fine)');

function pose() {
  return up && { lean: leanOf(up), sideways: turnFor(up, pageAngle(), pageWide()) !== null };
}

// ---- the round ----

/** @type {ReturnType<typeof createPlay> | null} */
let play = null;
/** Why the round is played by touch: 'chosen', 'refused' or 'missing'. */
let why = 'chosen';
let waited = 0;

function deal(round) {
  const { card, seen } = draw(
    round.cards,
    kept.seen[round.deck] ?? [],
    round.marks.map((m) => m.card),
  );
  kept.seen[round.deck] = seen;
  return card;
}

/** Puts a round, new or taken up again, on the forehead. Called straight from a tap. */
async function begin(round) {
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
  let by = kept.by;
  why = 'chosen';
  // A computer has nothing to tilt: the arrow keys answer.
  if (mouse.matches) by = 'touch';
  if (by === 'tilt') {
    const answer = await askTilt();
    if (answer !== 'granted') {
      by = 'touch';
      why = answer;
    }
  }
  void handroll.wakeLock.request();
  kept.round = round;
  kept.result = null;
  store();
  waited = 0;
  play = createPlay(round, { by, deal: () => deal(round) });
  showPlace();
  loop.start();
}

function start(id) {
  const deck = deckOf(id);
  if (!deck) return;
  handroll.count('start');
  const team = kept.teams.count ? kept.teams.turn % kept.teams.count : null;
  void begin({ ...newRound(deck.id, deck.name, kept.seconds, team), cards: deck.cards });
}

function showPlace() {
  const tilting = play.by === 'tilt';
  $('place').dataset.by = play.by;
  bust($('place-face'), play.round, teamOf(play.round) || '?');
  $('place-title').textContent = tilting ? 'Phone to your forehead' : mouse.matches ? 'Use the arrow keys' : 'Tap to answer';
  $('go').hidden = tilting;
  $('place-touch').hidden = !tilting;
  const [pass, right] = tilting ? ['Tip up', 'Nod down'] : mouse.matches ? ['Up arrow', 'Down arrow'] : ['Left half', 'Right half'];
  $('moves').querySelector('.pass').replaceChildren(make('b', { textContent: pass }), ' to pass');
  $('moves').querySelector('.right').replaceChildren(make('b', { textContent: right }), ' for got it');
  $('place-note').textContent = tilting
    ? 'Sideways, screen to your friends. Hold it upright and it counts you in.'
    : why === 'refused'
      ? 'Tilting is not allowed, so tap instead. To be asked again, close the app fully and open it.'
      : mouse.matches
        ? 'Turn the screen away from whoever is guessing.'
        : why === 'missing'
          ? 'This phone does not share its tilt, so tap instead. A friend can tap for you.'
          : 'Hold the phone sideways. A friend can tap for you.';
  only('place');
}

/** The name of the team a round is played by, or nothing. */
const teamOf = (round) => (round.team === null || !kept.teams.count ? '' : kept.teams.names[round.team]);

/** The face of a round's deck, with something on the card it wears. */
function bust(el, round, words, face) {
  const deck = lookFor(deckOf(round.deck) ?? { id: round.deck });
  el.classList.toggle('named', words.length > 5);
  el.style.background = deck.colour;
  el.replaceChildren(make('span', { className: 'card', textContent: words }), drawFace(face ?? deck.face));
}

/** The one screen shown. */
function only(id) {
  for (const screen of ['home', 'place', 'stage', 'paused', 'result']) $(screen).hidden = screen !== id;
  document.documentElement.dataset.screen = id;
  if (id === 'stage') layout();
}

const loop = createLoop(
  () => {
    if (!play) return;
    if (play.phase === 'place' && play.by === 'tilt' && !up && (waited += 1000 / 120) > 1200) {
      play.touch();
      why = 'missing';
      showPlace();
    }
    for (const news of play.step(1000 / 120, pose())) {
      hear(news);
      if (!play) return;
    }
  },
  () => play && !$('stage').hidden && paint(),
  {
    // A call, a locked phone, another app: the round waits as it is.
    onHide: () => (play?.phase === 'end' ? showResult() : pause()),
  },
);

function hear(news) {
  const { round } = play;
  if (news === 'count') {
    if ($('stage').hidden) only('stage');
    state('count');
    setWord(String(play.count));
    sound.play('count', { pitch: 1 + (3 - play.count) * 0.12 });
    say(String(play.count));
  } else if (news === 'lowered') {
    showPlace();
  } else if (news === 'go') {
    sound.play('go');
    say('Go');
  } else if (news === 'card') {
    state(late(round) ? 'late' : 'card');
    setWord(round.card);
    store();
  } else if (news === 'right' || news === 'pass') {
    state(news);
    setWord(news === 'right' ? 'Got it' : 'Pass');
    sound.play(news);
    buzz(news === 'right' ? 70 : [35, 60, 35]);
    say(news === 'right' ? `Got it. ${score(round)}` : 'Pass');
    store();
  } else if (news === 'tick') {
    if (play.phase === 'card') state('late');
    const left = Math.ceil(round.left / 1000);
    // Higher and louder as it runs out.
    sound.play('tick', { pitch: 1 + (10 - left) * 0.06, gain: 0.7 + (10 - left) * 0.09 });
    if (left <= 3) buzz(25);
    store();
  } else if (news === 'laid') {
    pause();
  } else if (news === 'time' || news === 'empty') {
    finish(round);
    state('time');
    setWord(news === 'time' ? 'Time!' : 'No cards left!');
    sound.play('time');
    buzz([120, 60, 220]);
    say(`${news === 'time' ? 'Time' : 'No cards left'}. ${score(round)} right.`);
  } else if (news === 'done') {
    showResult();
  }
}

const late = (round) => round.left <= 10_000;

function pause() {
  if (!play) return;
  const { round, phase } = play;
  loop.stop();
  play = null;
  stopTilt();
  handroll.wakeLock.release();
  store();
  // Put away before the first card: there is nothing to go back to.
  if (!round.marks.length && !round.card && phase !== 'answer') {
    kept.round = null;
    store();
    return goHome();
  }
  showPaused(round);
}

function showPaused(round) {
  const left = Math.ceil(round.left / 1000);
  $('paused-note').textContent = `${round.name}: ${plural(left, 'second', 'seconds')} left, ${score(round)} right so far.`;
  bust($('paused-face'), round, `${left} s`, 'calm');
  only('paused');
  lock(700);
}
$('carry-on').addEventListener('click', () => kept.round && begin(kept.round));
$('end-round').addEventListener('click', () => {
  const { round } = kept;
  if (round.card) round.marks.push({ card: round.card, mark: 'missed' });
  round.card = null;
  finish(round);
  showResult();
});

/** The round is over: what it came to is kept before anything is shown. */
function finish(round) {
  const { cards: _, ...result } = round;
  kept.round = null;
  kept.met = true;
  kept.result = { ...result, counted: 0 };
  countForTeam();
  if (result.team !== null && kept.teams.count) kept.teams.turn = (result.team + 1) % kept.teams.count;
  store();
}
function countForTeam() {
  const { result, teams } = kept;
  if (result.team === null) return;
  teams.scores[result.team] = Math.max(0, teams.scores[result.team] + score(result) - result.counted);
  result.counted = score(result);
}

// ---- the round's screen ----

const ruler = document.createElement('canvas').getContext('2d');
const FONT = "Anton, 'Futura Condensed ExtraBold', 'Avenir Next Condensed', Impact, 'Roboto Condensed', 'sans-serif-condensed', sans-serif";
/** The height of a line of capitals, accents and all, for each pixel of size. */
const LINE = 1.06;
const measure = (text) => {
  ruler.font = `400 100px ${FONT}`;
  return ruler.measureText(text).width / 100;
};
let word = '';

function state(name) {
  $('stage').dataset.state = name;
  $('halves').hidden = !(play.by === 'touch' && (name === 'card' || name === 'late' || name === 'right' || name === 'pass'));
  $('pause').hidden = name === 'time';
}
function setWord(text) {
  word = text;
  const el = $('word');
  const { width, height } = getComputedStyle(el);
  const { size, lines } = fit(text.toLocaleUpperCase(), { width: parseFloat(width), height: parseFloat(height), most: 340 }, measure, LINE);
  // Pictures stand higher and wider than letters of the same size.
  el.style.fontSize = `${Math.floor(size * (/\p{Extended_Pictographic}/u.test(text) ? 0.78 : 1))}px`;
  el.replaceChildren(...lines.map((line) => make('span', { textContent: line })));
  // Begun again, so that each word lands.
  el.getAnimations({ subtree: true }).forEach((a) => (a.cancel(), a.play()));
}

let turned = null;
function layout() {
  turned = null;
  if (!$('stage').hidden) turnStage();
}
/** Turns the round so that its words stand upright, whether or not the phone turned the page itself. */
function turnStage() {
  const wide = pageWide();
  const angle = pageAngle();
  if (up && turnFor(up, angle, wide) !== null) upright = up;
  const level = mouse.matches && !upright;
  const turn = level || wide ? 0 : 90;
  const now = (upright && turnFor(upright, angle, wide)) ?? turn;
  const is = `${now} ${innerWidth} ${innerHeight}`;
  if (is === turned) return;
  turned = is;
  const stage = $('stage');
  const across = level || wide;
  stage.style.width = `${across ? innerWidth : innerHeight}px`;
  stage.style.height = `${across ? innerHeight : innerWidth}px`;
  stage.style.transform = `translate(-50%, -50%) rotate(${now}deg)`;
  if (word) setWord(word);
}
addEventListener('resize', layout);

/** Whether it was a change. */
function text(el, value) {
  if (el.textContent === value) return false;
  el.textContent = value;
  return true;
}
function paint() {
  turnStage();
  const { round, phase } = play;
  const counting = phase === 'count';
  // Kept each second too, for a phone that dies in the middle of a card.
  if (text($('clock'), counting ? '' : String(Math.ceil(round.left / 1000)))) store();
  text($('tally'), phase === 'end' ? `${score(round)} right` : counting ? teamOf(round) || round.name : String(score(round)));
  $('bar').firstElementChild.style.transform = `scaleX(${counting ? 1 : round.left / (round.seconds * 1000)})`;
}

const press = (what) => {
  if (play?.press(what)) for (const news of play.step(0, null)) hear(news);
};
for (const [id, what] of [
  ['half-right', 'right'],
  ['half-pass', 'pass'],
]) {
  $(id).addEventListener('pointerdown', () => press(what));
  // A press with no finger, as a screen reader's or a key's.
  $(id).addEventListener('click', (e) => e.detail === 0 && press(what));
}
addEventListener('keydown', (e) => {
  if (!play || e.repeat) return;
  if (e.key === 'ArrowDown') press('right');
  else if (e.key === 'ArrowUp') press('pass');
  else if (e.key === 'Escape' && play.phase !== 'end') pause();
  else return;
  e.preventDefault();
});

// A finger that holds the phone may lie on the button, so it takes a press of a moment.
let holding = 0;
const letGo = () => {
  clearTimeout(holding);
  $('pause').classList.remove('holding');
};
$('pause').addEventListener('pointerdown', () => {
  $('pause').classList.add('holding');
  holding = setTimeout(() => {
    letGo();
    pause();
  }, 500);
});
for (const type of ['pointerup', 'pointercancel', 'pointerleave']) $('pause').addEventListener(type, letGo);
$('pause').addEventListener('click', (e) => e.detail === 0 && pause());
$('stage').addEventListener('contextmenu', (e) => e.preventDefault());

/** On the forehead already, a hand on the glass is holding the phone. */
const atForehead = () => {
  const now = play?.by === 'tilt' && pose();
  return now && now.sideways && Math.abs(now.lean) < 35;
};
$('go').addEventListener('click', () => {
  play?.go();
  for (const news of play?.step(0, null) ?? []) hear(news);
});
$('place-touch').addEventListener('click', () => {
  if (atForehead()) return;
  play.touch();
  why = 'chosen';
  stopTilt();
  showPlace();
});
$('place-leave').addEventListener('click', () => atForehead() || pause());

// ---- the end ----

const QUIPS = [
  [0, 'Tough crowd.'],
  [1, 'You are on the board.'],
  [4, 'Warming up nicely.'],
  [8, 'Now that is a round.'],
  [13, 'Are you reading minds?'],
  [20, 'Raise both eyebrows.'],
];
const MARKS = {
  right: ['Got it', 'M4 13l5 5L20 6'],
  pass: ['Passed', 'M5 6l6 6-6 6M12 6l6 6-6 6'],
  missed: ['Not guessed', 'M12 7v5l4 2M12 3a9 9 0 1 0 .01 0'],
};

function icon(d) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}

function showResult() {
  loop.stop();
  play = null;
  stopTilt();
  handroll.wakeLock.release();
  const { result, teams } = kept;
  $('marks').replaceChildren(
    ...result.marks.map((mark) => {
      const button = make('button', { type: 'button' }, make('span', { textContent: mark.card }), make('small'), icon(''));
      const draw = () => {
        const [name, d] = MARKS[mark.mark];
        button.dataset.mark = mark.mark;
        button.querySelector('small').textContent = name;
        button.querySelector('path').setAttribute('d', d);
      };
      draw();
      button.addEventListener('click', () => {
        mark.mark = mark.mark === 'right' ? 'pass' : 'right';
        draw();
        countForTeam();
        store();
        showScore();
        say(`${mark.card}: ${MARKS[mark.mark][0]}. ${score(result)} right.`);
      });
      return make('li', {}, button);
    }),
  );
  $('marks-note').hidden = !result.marks.length;
  $('again').textContent = result.team !== null && teams.count ? `${teams.names[teams.turn]} next` : 'Play again';
  $('again').hidden = !deckOf(result.deck);
  showScore();
  only('result');
  $('result').scrollTop = 0;
  scrollTo(0, 0);
  lock(900);
}
function showScore() {
  const { result } = kept;
  const right = score(result);
  $('result-score').textContent = String(right);
  $('result-title').textContent = QUIPS.findLast(([least]) => right >= least)[1];
  const team = teamOf(result);
  $('result-team').hidden = !team;
  $('result-team').textContent = `${team} played ${result.name}`;
  $('standings').hidden = !team;
  $('standings').replaceChildren(...standings('li'));
}
$('again').addEventListener('click', () => start(kept.result.deck));
$('home-again').addEventListener('click', () => {
  kept.result = null;
  store();
  goHome();
});

// ---- the decks ----

/** @type {any[]} Decks people wrote, or an assistant did for them: records of the kind `deck`. */
let own = [];
const all = () => [...own, ...DECKS];
const deckOf = (id) => all().find((d) => d.id === id);
const lookFor = (deck) => (deck.colour ? deck : lookOf(deck.id));

async function readOwn() {
  try {
    const found = [];
    let cursor;
    do {
      const page = await handroll.records.list({ kind: 'deck', limit: 100, cursor });
      found.push(...page.records);
      cursor = page.cursor;
    } while (cursor);
    own = found.map((record) => ({ id: record.id, name: record.data.name, cards: readCards(record.data.cards.join('\n')), record }));
    notice('');
  } catch {
    notice('The decks you wrote could not be read.', 'Try again', readOwn);
  }
  showDecks();
  // A round just ended may have been of a deck only now read.
  if (kept.result) $('again').hidden = !deckOf(kept.result.deck);
}
handroll.on('change', readOwn);
handroll.on('write-failed', (error) => {
  void readOwn();
  toast(`A change to a deck was not saved: ${error.message}`, null, true);
});
handroll.on('auth-required', () => notice('This phone is signed out. Your decks wait here until you sign in.', 'Sign in', () => (location.href = '/install')));

let act = null;
function notice(words, button, run) {
  $('notice').hidden = !words;
  $('notice').firstElementChild.textContent = words;
  $('notice').querySelector('button').textContent = button ?? '';
  act = run;
}
$('notice')
  .querySelector('button')
  .addEventListener('click', () => act?.());

/** The deck's face with its name on a card on the forehead. */
function faceOf(deck, tag = 'span', id = '') {
  const { face } = lookFor(deck);
  const name = make(tag, { className: 'card', textContent: deck.name, id });
  return [name, drawFace(face)];
}

function showDecks() {
  const asked = $('find').value.trim().toLowerCase();
  const fits = (deck) => `${deck.name} ${deck.topic ?? ''} ${deck.find ?? ''}`.toLowerCase().includes(asked);
  const starred = (deck) => kept.stars.includes(deck.id);
  const shown = all().filter((d) => !kept.hidden.includes(d.id) && fits(d));
  shown.sort((a, b) => starred(b) - starred(a));
  $('decks').replaceChildren(
    ...shown.map((deck) => {
      const tile = make('button', { type: 'button', className: 'tile' }, ...faceOf(deck));
      tile.firstElementChild.append(make('small', { textContent: deck.topic ?? 'Your own' }));
      tile.style.background = lookFor(deck).colour;
      if (starred(deck)) {
        tile.append(icon(STAR));
        tile.lastElementChild.classList.add('starred');
        tile.setAttribute('aria-label', `${deck.name}, ${deck.topic ?? 'your own'}, favourite`);
      }
      tile.addEventListener('click', () => openDeck(deck.id));
      return tile;
    }),
  );
  const typed = $('find').value.trim();
  const hid = asked && all().some((d) => kept.hidden.includes(d.id) && fits(d));
  $('none').hidden = shown.length > 0 && !hid;
  $('none').querySelector('p').textContent = hid
    ? `“${typed}” matches a deck you hid. Bring it back from the menu.`
    : asked
      ? `No deck matches “${typed}”.`
      : 'Every deck is hidden. Bring them back from the menu.';
  $('none-clear').hidden = !asked;
  $('empty').hidden = kept.met;
  showBoard();
}
const STAR = 'M12 3l2.7 5.8 6.3.8-4.6 4.4 1.2 6.3L12 17.2l-5.6 3.1 1.2-6.3L3 9.6l6.3-.8z';
$('find').addEventListener('input', showDecks);
$('none-clear').addEventListener('click', () => {
  $('find').value = '';
  showDecks();
  $('find').focus();
});

function goHome() {
  showDecks();
  only('home');
}

let openId = '';
function openDeck(id) {
  const deck = deckOf(id);
  if (!deck) return;
  openId = id;
  $('deck').style.setProperty('--deck', lookFor(deck).colour);
  $('deck-face').replaceChildren(...faceOf(deck, 'h2', 'deck-name'));
  $('deck-about').textContent = deck.about ?? 'A deck of your own.';
  const left = unseen(deck.cards, kept.seen[id] ?? []).length;
  const few = deck.cards.length < 10 ? ' That is a short round: ten or more play better.' : '';
  $('deck-left').textContent = (left < deck.cards.length ? `${left} of ${plural(deck.cards.length, 'card', 'cards')} not seen yet.` : `${plural(left, 'card', 'cards')}, none seen yet.`) + few;
  $('refresh').hidden = left === deck.cards.length;
  $('edit').hidden = !deck.record;
  const starred = kept.stars.includes(id);
  $('star').setAttribute('aria-pressed', String(starred));
  $('star').textContent = starred ? 'First in line' : 'Favourite';
  $('start').textContent = kept.teams.count ? `${kept.teams.names[kept.teams.turn % kept.teams.count]}, go` : 'Start';
  if (!$('deck').open) $('deck').showModal();
}
$('start').addEventListener('click', () => start(openId));
$('star').addEventListener('click', () => {
  kept.stars = kept.stars.includes(openId) ? kept.stars.filter((id) => id !== openId) : [...kept.stars, openId];
  store();
  openDeck(openId);
  showDecks();
  say(kept.stars.includes(openId) ? 'Moved to the front.' : 'Back in its place.');
});
$('refresh').addEventListener('click', () => {
  delete kept.seen[openId];
  store();
  openDeck(openId);
});
$('hide').addEventListener('click', () => {
  const deck = deckOf(openId);
  kept.hidden.push(deck.id);
  store();
  $('deck').close();
  showDecks();
  toast(`${deck.name} is hidden.`, () => unhide(deck.id));
});
const unhide = (id) => {
  kept.hidden = kept.hidden.filter((h) => h !== id);
  store();
  showDecks();
};
$('edit').addEventListener('click', () => openWrite(deckOf(openId).record));

/** A row of choices, one of them taken. */
function choices(fieldset, options, now, pick) {
  const name = fieldset.id;
  fieldset.querySelector('div')?.remove();
  const row = make('div', { className: 'choices' });
  for (const [value, label] of options) {
    const input = make('input', { type: 'radio', name, value: String(value), checked: value === now });
    input.addEventListener('change', () => pick(value));
    row.append(make('label', {}, input, make('span', { textContent: label })));
  }
  fieldset.append(row);
}
choices(
  $('length'),
  LENGTHS.map((s) => [s, `${s} s`]),
  kept.seconds,
  (s) => {
    kept.seconds = s;
    store();
  },
);

// ---- teams ----

const TEAM_COLOURS = ['#ff2e7e', '#00c2ff', '#c4f000', '#ff7a00'];
/** The teams with their scores, the one in front marked, as chips. */
function standings(tag) {
  const { count, names, scores, turn } = kept.teams;
  const most = Math.max(...scores.slice(0, count));
  const leads = scores.slice(0, count).filter((n) => n === most).length === 1;
  return names.slice(0, count).map((name, i) => {
    const chip = make(tag, { className: 'team' }, make('span', { textContent: name }), make('b', { textContent: String(scores[i]) }));
    chip.style.setProperty('--team', TEAM_COLOURS[i]);
    const is = [i === turn % count && 'next', leads && scores[i] === most && 'in front'].filter(Boolean).join(', ');
    if (is) chip.firstElementChild.append(make('small', { textContent: ` ${is}` }));
    return chip;
  });
}
function showBoard() {
  $('board').hidden = !kept.teams.count;
  $('board').replaceChildren(...standings('button'));
  for (const chip of $('board').children) chip.addEventListener('click', openTeams);
}
function openTeams() {
  const { teams } = kept;
  choices(
    $('team-count'),
    [
      [0, 'None'],
      [2, '2'],
      [3, '3'],
      [4, '4'],
    ],
    teams.count,
    (n) => {
      teams.count = n;
      // The same team still plays next, unless it is gone.
      if (teams.turn >= n) teams.turn = 0;
      store();
      openTeams();
      showBoard();
      $('team-count').querySelector(`[value="${n}"]`).focus();
    },
  );
  $('team-names').replaceChildren(
    ...teams.names.slice(0, teams.count).map((name, i) => {
      const input = make('input', { value: name, maxLength: 16, autocomplete: 'off' });
      input.setAttribute('aria-label', `Name of team ${i + 1}`);
      input.style.setProperty('--team', TEAM_COLOURS[i]);
      input.addEventListener('input', () => {
        teams.names[i] = input.value.trim() || `Team ${i + 1}`;
        store();
        showBoard();
      });
      return make('li', {}, input, make('b', { textContent: String(teams.scores[i]) }));
    }),
  );
  $('scores-clear').hidden = !teams.scores.some(Boolean);
  if (!$('teams').open) $('teams').showModal();
}
$('teams-open').addEventListener('click', openTeams);
$('scores-clear').addEventListener('click', () => {
  const before = { scores: kept.teams.scores, turn: kept.teams.turn };
  Object.assign(kept.teams, { scores: [0, 0, 0, 0], turn: 0 });
  store();
  $('teams').close();
  showBoard();
  toast('Scores are back to zero.', () => {
    Object.assign(kept.teams, before);
    store();
    showBoard();
  });
});

// ---- writing a deck ----

/** The record being changed, or null for a new deck. */
let editing = null;
function openWrite(record = null, text = null) {
  $('deck').close();
  editing = record;
  const from = text ?? (record ? { name: record.data.name, cards: record.data.cards.join('\n') } : (kept.draft ?? { name: '', cards: '' }));
  $('write-title').textContent = record ? 'Edit deck' : 'Write a deck';
  $('write-name').value = from.name;
  $('write-cards').value = from.cards;
  $('write-delete').hidden = !record;
  wrong('');
  countCards();
  $('write').showModal();
}
function wrong(words, field) {
  $('write-wrong').textContent = words;
  for (const id of ['write-name', 'write-cards']) $(id).setAttribute('aria-invalid', String(id === field));
  if (field) $(field).focus();
}
function countCards() {
  const n = readCards($('write-cards').value).length;
  $('write-count').textContent = !n ? 'Ten or more make a good round.' : `${plural(n, 'card', 'cards')}.${n < 10 ? ' Ten or more make a good round.' : ''}`;
}
for (const id of ['write-name', 'write-cards'])
  $(id).addEventListener('input', () => {
    countCards();
    if (editing) return;
    kept.draft = { name: $('write-name').value, cards: $('write-cards').value };
    store();
  });
$('write-open').addEventListener('click', () => openWrite());
// A new deck half written is kept as it is. Changes to an old one are not, and can be gone back to.
$('write').addEventListener('close', () => {
  const record = editing;
  const text = { name: $('write-name').value, cards: $('write-cards').value };
  editing = null;
  if (record && (text.name !== record.data.name || text.cards !== record.data.cards.join('\n'))) toast('Your changes were not saved.', () => openWrite(record, text), false, 'Go back');
});
$('write')
  .querySelector('form')
  .addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('write-name').value.trim();
    const cards = readCards($('write-cards').value);
    const long = cards.find((card) => card.length > LONGEST);
    if (!name) return wrong('Give the deck a name, like “Our family”.', 'write-name');
    if (!cards.length) return wrong('Write at least one card.', 'write-cards');
    if (long) return wrong(`“${long.slice(0, 24)}…” is too long to read across a room. Keep a card to ${LONGEST} letters.`, 'write-cards');
    if (cards.length > MOST_CARDS) return wrong(`A deck holds ${MOST_CARDS} cards. This one has ${cards.length}.`, 'write-cards');
    $('write-save').disabled = true;
    try {
      const { record } = editing ? await handroll.records.update(editing.id, { name, cards }, editing.version) : await handroll.records.create('deck', { name, cards });
      if (!editing) kept.draft = null;
      store();
      editing = null;
      $('write').close();
      await readOwn();
      openDeck(record.id);
    } catch (error) {
      if (error.current) editing = error.current;
      wrong(error.current ? 'Someone changed this deck meanwhile. Save again to keep yours.' : `Not saved: ${error.message}`);
    } finally {
      $('write-save').disabled = false;
    }
  });
$('write-delete').addEventListener('click', async () => {
  const { id, version, data } = editing;
  try {
    const { event_id } = await handroll.records.remove(id, version);
    editing = null;
    $('write').close();
    await readOwn();
    toast(`${data.name} is deleted.`, async () => {
      // Not sent yet, there is nothing to undo: the same deck is written again.
      await (event_id ? handroll.undo(event_id) : handroll.records.create('deck', data)).catch((error) => toast(`Not brought back: ${error.message}`, null, true));
      await readOwn();
    });
  } catch (error) {
    wrong(`Not deleted: ${error.message}`);
  }
});

// ---- the menu, dialogs and toasts ----

$('menu-open').addEventListener('click', () => {
  const hidden = all().filter((d) => kept.hidden.includes(d.id));
  $('hidden-decks').hidden = !hidden.length;
  $('hidden-decks')
    .querySelector('ul')
    .replaceChildren(
      ...hidden.map((deck) => {
        const back = make('button', { type: 'button', textContent: 'Bring back' });
        back.setAttribute('aria-label', `Bring back ${deck.name}`);
        const item = make('li', {}, make('span', { textContent: deck.name }), back);
        back.addEventListener('click', () => {
          unhide(deck.id);
          item.remove();
          $('hidden-decks').hidden = !kept.hidden.length;
        });
        return item;
      }),
    );
  $('menu').showModal();
  $('menu').scrollTop = 0;
});
$('sound').checked = sound.effectsOn;
$('sound').addEventListener('change', () => {
  sound.effectsOn = $('sound').checked;
  sound.play('right');
});
const byNote = () => ($('by-note').textContent = kept.by === 'tilt' ? 'Nod down for got it, tip up for pass.' : 'Tap the right half for got it, the left half for pass.');
choices(
  $('by'),
  [
    ['tilt', 'Tilting'],
    ['touch', 'Tapping'],
  ],
  kept.by,
  (by) => {
    kept.by = by;
    store();
    byNote();
  },
);
byNote();

for (const dialog of document.querySelectorAll('dialog')) {
  dialog.addEventListener('click', (e) => (e.target === dialog || e.target.closest('.close')) && dialog.close());
}

let toastEnd = 0;
function toast(words, undo, stay = false, label = 'Undo') {
  clearTimeout(toastEnd);
  const close = () => $('toast').replaceChildren();
  const button = make('button', { type: 'button', textContent: undo ? label : 'Close' });
  button.addEventListener('click', () => {
    close();
    undo?.();
  });
  $('toast').replaceChildren(make('span', { textContent: words }), button);
  if (!stay) toastEnd = setTimeout(close, 8000);
}

// ---- start ----

const bytes = Uint8Array.from(atob(anton), (c) => c.charCodeAt(0));
new FontFace('Anton', bytes)
  .load()
  .then((font) => {
    document.fonts.add(font);
    layout();
  })
  .catch(() => {}); // The phone's own narrow letters serve.

goHome();
if (kept.round) showPaused(kept.round);
else if (kept.result) showResult();
void readOwn();
