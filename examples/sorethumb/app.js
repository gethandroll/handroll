// Sore Thumb on the screen: who plays, the phone going round, the vote, the reveal, and the packs. What a round is stands
// in round.js and which word comes in deal.js; neither knows of anything here.
import { handroll } from '/_handroll/client.js';
import { createSound } from '/_handroll/lib/sound@1.0.0/index.js';
import { fist, row, thumb } from './art.js';
import { HELPS, LONGEST, MOST_WORDS, draw, helpFor, packOf, readWords, unseen } from './deal.js';
import { fit } from './fit.js';
import titan from './font-titan.js';
import { load, mine, save, signedIn } from './keep.js';
import { PACKS } from './packs.js';
import { FEWEST, MOST, TWO_FROM, accuse, afterReveal, caught, guess, namesOf, newRound, order, pass, pointsOf, voteAgain } from './round.js';

const $ = (id) => document.getElementById(id);
let kept = load();
const store = () => save(kept);
const rules = new Intl.PluralRules('en');
const plural = (n, one, many) => `${n} ${rules.select(n) === 'one' ? one : many}`;
const and = (names) => new Intl.ListFormat('en').format(names);
const make = (tag, props = {}, ...children) => {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children);
  return el;
};
const say = (text) => void ($('say').textContent = text);

// ---- sound and buzz ----

// Nothing sounds while somebody looks at their card: a sound of any kind would be one more thing to tell them apart by.
const sound = createSound({
  count: { hz: 330, s: 0.16, wave: 'triangle', gain: 0.45, hold: 0.4 },
  point: { hz: [523, 784], s: 0.4, wave: 'square', gain: 0.22, hold: 0.6 },
  drum: { hz: 120, to: 60, s: 0.12, noise: 0.35, gain: 0.4 },
  pop: { hz: 180, to: 900, s: 0.24, wave: 'triangle', gain: 0.5, hold: 0.5 },
  caught: { hz: [523, 659, 784, 1047], s: 0.7, wave: 'triangle', gain: 0.45, hold: 0.7 },
  away: { hz: [392, 370, 349, 262], s: 0.9, wave: 'sawtooth', gain: 0.2, hold: 0.7 },
  nope: { hz: 220, to: 110, s: 0.4, wave: 'sawtooth', gain: 0.25, hold: 0.4 },
  time: { hz: [784, 0.01, 784, 0.01, 784], s: 0.9, wave: 'square', gain: 0.2, hold: 0.9 },
});
const buzz = (pattern) => {
  if (kept.buzz && navigator.vibrate && navigator.userActivation?.hasBeenActive) navigator.vibrate(pattern);
};

// ---- presses meant for something else ----

let unlocking = 0;
/** Nothing on the screen can be pressed for `ms`: a second tap must not press what has just appeared. */
function lock(ms) {
  clearTimeout(unlocking);
  document.body.classList.add('locked');
  unlocking = setTimeout(() => document.body.classList.remove('locked'), ms);
}
for (const type of ['pointerdown', 'click', 'keydown'])
  addEventListener(
    type,
    (e) => {
      if (!document.body.classList.contains('locked')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    { capture: true },
  );

// ---- the packs ----

/** @type {any[]} Packs people wrote, or an assistant did for them: records of the kind `pack`. */
let own = [];
const all = () => [...own, ...PACKS];
const isOn = (pack) => !kept.off.includes(pack.id);
const playable = () => all().filter((p) => isOn(p) && p.words.length);

/** Whether `own` is what the server had, so that a pack that is not in it is gone. */
let known = false;
let reads = 0;
async function readOwn() {
  const turn = ++reads;
  let found = [];
  let failed = false;
  try {
    let cursor;
    do {
      const page = await handroll.records.list({ kind: 'pack', limit: 100, cursor });
      found.push(...page.records);
      cursor = page.cursor;
    } while (cursor);
  } catch {
    failed = true;
  }
  if (turn !== reads) return; // a later read says more
  if (failed) notice('The packs you wrote could not be read.', 'Try again', readOwn);
  else {
    own = found.map((record) => ({ ...packOf(record), record }));
    known = true;
    notice('');
    letGo();
  }
  showHome();
  if ($('packs').open) showPacks();
}
handroll.on('change', () => {
  void identify();
  void readOwn();
});
// The first time the app is open, its packs were read before anything kept them for when there is no signal.
navigator.serviceWorker?.addEventListener('controllerchange', () => void readOwn());
handroll.on('write-failed', (error) => {
  const { method, path, body } = error.request ?? {};
  if (body?.data) {
    // Refused after it waited for a signal. What was typed since is newer, and stays; neither has seen a later version.
    const id = method === 'POST' ? body.id : decodeURIComponent(path.split('/').at(-1));
    const text = kept.texts[id] ?? textOf(body);
    kept.texts[id] = { ...text, version: Math.min(text.version ?? Infinity, body.version ?? 1) };
    store();
    if (open?.id === id) notSaved(id, error);
    else toast(`A change to a pack was not saved: ${whyNot(error)}`, () => openWrite(id), true, 'Open it');
  } else toast(`A change to a pack was not saved: ${whyNot(error)}`, null, true);
  void readOwn();
});
handroll.on('auth-required', () => notice('This phone is signed out. Your packs wait here until you sign in.', 'Sign in', () => (location.href = '/install')));

/** Another person on the same phone has their own players, points and words seen. */
async function identify() {
  try {
    const { me } = await handroll.me();
    if (signedIn(me?.id)) {
      kept = load();
      resume();
    }
  } catch {
    // Not known now: whoever was here last goes on.
  }
}
// Another window of the app wrote something: this one goes on from there, and does not write over it.
addEventListener('storage', (e) => {
  if (!mine(e.key)) return;
  hide();
  kept = load();
  resume();
});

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

// ---- the first screen ----

function showHome() {
  const { players, points } = kept;
  $('empty').hidden = kept.met;
  $('players-title').textContent = plural(players.length, 'player', 'players');
  $('fewer').disabled = players.length <= FEWEST;
  $('more').disabled = players.length >= MOST;
  // What is being typed stays as it is.
  const fields = [...$('players').querySelectorAll('input')];
  if (fields.map((f) => f.dataset.id).join() !== players.map((p) => p.id).join()) $('players').replaceChildren(...players.map(playerField));
  const names = namesOf(players);
  const scored = players.some((p) => points[p.id]);
  for (const [i, li] of [...$('players').children].entries()) {
    const input = li.querySelector('input');
    if (input !== document.activeElement) input.value = players[i].name;
    input.placeholder = `Player ${i + 1}`;
    li.querySelector('b').textContent = scored ? String(points[players[i].id] ?? 0) : '';
    li.querySelector('b').hidden = !scored;
    li.querySelector('button').disabled = players.length <= FEWEST;
    li.querySelector('button').setAttribute('aria-label', `Take out ${names[i]}`);
  }
  const on = playable().length;
  $('packs-open').querySelector('span').textContent = on ? `${on} of ${all().length} on` : 'None is on';
  $('rules-open').querySelector('span').textContent = [
    kept.help === 'none' ? 'No help' : HELPS.find(([id]) => id === kept.help)[1],
    thumbCount() === 2 ? '2 thumbs' : '1 thumb',
    ...(kept.minutes ? [`${kept.minutes} min`] : []),
  ].join(', ');
}
const thumbCount = () => (kept.players.length >= TWO_FROM ? kept.thumbs : 1);

function playerField({ id }) {
  const input = make('input', { maxLength: 16, autocomplete: 'off', enterKeyHint: 'next', spellcheck: false });
  input.dataset.id = id;
  input.setAttribute('autocapitalize', 'words');
  const place = () => kept.players.findIndex((p) => p.id === id);
  input.addEventListener('input', () => {
    kept.players[place()].name = input.value.trim();
    store();
    showHome();
  });
  input.addEventListener('focus', () => input.setAttribute('aria-label', `Name of player ${place() + 1}`));
  input.setAttribute('aria-label', `Name of player ${place() + 1}`);
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing) return;
    const next = $('players').children[place() + 1]?.querySelector('input');
    if (next) next.focus();
    else input.blur();
  });
  const cross = make('button', { type: 'button', className: 'cross' });
  cross.append(icon('M6 6l12 12M18 6L6 18'));
  cross.addEventListener('click', () => takeOut(place()));
  return make('li', {}, input, make('b'), cross);
}
function takeOut(place) {
  if (kept.players.length <= FEWEST) return;
  const name = namesOf(kept.players)[place];
  const [gone] = kept.players.splice(place, 1);
  store();
  showHome();
  // Somebody with neither a name nor points is only a number.
  if (gone.name || kept.points[gone.id])
    toast(`${name} is out.`, () => {
      if (kept.players.length >= MOST || kept.players.some((p) => p.id === gone.id)) return;
      kept.players.splice(place, 0, gone);
      store();
      showHome();
    });
}
$('fewer').addEventListener('click', () => takeOut(kept.players.length - 1));
$('more').addEventListener('click', () => {
  if (kept.players.length >= MOST) return;
  kept.players.push({ id: kept.next++, name: '' });
  store();
  showHome();
});
$('start').addEventListener('click', () => deal());

/** The one screen shown, from its top. */
function only(id) {
  for (const screen of ['home', 'deal', 'talk', 'vote', 'reveal', 'guess', 'end']) $(screen).hidden = screen !== id;
  document.documentElement.dataset.screen = id;
  $(id).scrollTop = 0;
}
function goHome() {
  stopClock();
  handroll.wakeLock.release();
  showHome();
  only('home');
  scrollTo(0, 0);
}

// ---- a round ----

function deal() {
  const drawn = draw(playable(), kept.seen);
  if (!drawn) {
    openPacks();
    return say('Turn on a pack to play with.');
  }
  handroll.count('round');
  const { pack, word, seen } = drawn;
  kept.seen[pack.id] = seen;
  kept.round = newRound({
    players: kept.players,
    word,
    pack: pack.name,
    help: helpFor(kept.help, pack, word),
    thumbs: thumbCount(),
    minutes: kept.minutes,
  });
  store();
  showRound();
}

/** The screen of the step the round is at. */
function showRound() {
  const { round } = kept;
  if (!round) return goHome();
  hide();
  again = null;
  stopClock();
  void handroll.wakeLock.request();
  ({ deal: showDeal, talk: showTalk, vote: showVote, reveal: showReveal, guess: showGuess, end: showEnd })[round.phase]();
}
/** After the app was opened, or another window went on. */
function resume() {
  for (const dialog of document.querySelectorAll('#round-menu[open]')) dialog.close();
  if (kept.round) showRound();
  else goHome();
}

// ---- the card ----

/** Whoever looks a second time while the others talk, by their place, or null. */
let again = null;
/** Who can look now. */
const looker = () => again ?? kept.round.at;
let reading = 0;

function showDeal() {
  const { round } = kept;
  const name = round.players[looker()].name;
  const next = round.players[round.at + 1]?.name;
  $('deal-count').textContent = again === null ? `${round.at + 1} of ${round.players.length}` : 'Once more';
  $('deal-to').textContent = again === null && !round.looked ? 'Pass the phone to' : 'Only for';
  bigDealt(name);
  $('hold-word').textContent = 'Hold to look';
  $('hold-note').textContent = 'Let go to hide it';
  const onward = again !== null ? 'Back to the table' : next ? `Pass to ${next}` : 'Everybody has looked';
  $('pass').textContent = onward;
  // On one line whatever the name, so that the card above has the same size for everybody.
  $('pass').style.fontSize = `min(1.65rem, ${Math.floor((Math.min(innerWidth, 540) - 80) / measure(onward))}px)`;
  $('pass').classList.toggle('waits', !round.looked && again === null);
  $('pass').disabled = !round.looked && again === null;
  cover();
  only('deal');
}

/** The card face down. Nothing of the word or of who the thumb is stays in the page. */
function cover() {
  const card = $('card');
  card.classList.remove('up');
  if (card.dataset.face === 'down') return;
  card.dataset.face = 'down';
  card.replaceChildren(row(3));
}

/** What a player sees: the same three lines in the same places for everybody, whatever they say. */
function faceOf(round, place) {
  const { word, help, thumbs } = round;
  const isThumb = thumbs.includes(place);
  const all = help?.label === 'Pack' ? `Pack: ${help.text}` : 'Say something true of it';
  return isThumb
    ? { top: thumbs.length > 1 ? 'Bluff! You are a' : 'Bluff! You are the', word: 'Sore Thumb', foot: help ? `${help.label}: ${help.text}` : 'Nobody else knows. Fit in' }
    : { top: 'The word is', word, foot: all };
}

function uncover() {
  if ($('deal').hidden || $('card').dataset.face === 'up') return;
  const { top, word, foot } = faceOf(kept.round, looker());
  const card = $('card');
  card.dataset.face = 'up';
  card.classList.add('up');
  const line = make('b', { className: 'word' });
  card.replaceChildren(make('span', { textContent: top }), line, make('span', { className: 'foot-line', textContent: foot }));
  const box = getComputedStyle(line);
  const [width, height] = [parseFloat(box.width), parseFloat(box.height)];
  // The most ink that a word of ten letters can use on one line across the card.
  const ink = (width * width) / measure('SORE THUMB');
  const { size, lines } = fit(word.toLocaleUpperCase(), { width, height, ink }, measure, 1.1);
  line.style.fontSize = `${Math.floor(size)}px`;
  line.append(...lines.map((text) => make('span', { textContent: text })));
  $('hold').classList.add('held');
  $('hold-word').textContent = 'Let go to hide';
  $('hold-note').textContent = 'Keep it to yourself';
  // A finger that slips has not looked. Whoever holds as long as it takes to read has, and the phone may die right after.
  reading = setTimeout(() => {
    const { round } = kept;
    if (again !== null || round?.phase !== 'deal' || round.looked) return;
    round.looked = true;
    store();
  }, 350);
}

/** The card is turned face down, whatever the reason. */
function hide() {
  $('hold').classList.remove('held');
  if ($('card').dataset.face !== 'up') return;
  clearTimeout(reading);
  const { round } = kept;
  if (round && !$('deal').hidden) {
    showDeal();
    if ($('pass').disabled) $('hold-note').textContent = 'Hold it a little longer';
  } else cover();
}

const ruler = document.createElement('canvas').getContext('2d');
const FONT = "'Titan One', 'Arial Black', 'Arial Rounded MT Bold', system-ui, sans-serif";
const measure = (text) => {
  ruler.font = `400 100px ${FONT}`;
  return ruler.measureText(text).width / 100;
};

/**
 * Words as large as their line allows. Those too long for that go on several lines, at a size to be read across a table,
 * unless one word alone is wider: no word is cut.
 */
function big(el, text, { most = 76, least = '1.9rem', margin = 44 } = {}) {
  el.textContent = text;
  const wide = Math.min(innerWidth, 560) - margin;
  const longest = Math.max(...text.split(' ').map(measure));
  el.style.fontSize = `max(${Math.floor(Math.min(most, wide / measure(text)))}px, min(${least}, ${Math.floor(wide / longest)}px))`;
}

/** Whose turn it is, on a screen that must hold the card and the button without scrolling. */
const bigDealt = (name) => big($('deal-name'), name, { most: Math.min(76, Math.floor(innerHeight / 10)), least: '1px' });

const hold = $('hold');
let finger = null;
hold.addEventListener('pointerdown', (e) => {
  if (e.button || finger !== null) return;
  finger = e.pointerId;
  // The finger may wander off the button and still hold.
  hold.setPointerCapture(e.pointerId);
  uncover();
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
  hold.addEventListener(type, (e) => {
    if (e.pointerId !== finger) return;
    finger = null;
    hide();
  });
hold.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false }); // no magnifying glass, no menu
$('deal').addEventListener('contextmenu', (e) => e.preventDefault());
let keyed = false;
hold.addEventListener('keydown', (e) => {
  if (e.key !== ' ' && e.key !== 'Enter') return;
  e.preventDefault();
  if (e.repeat) return;
  keyed = true;
  uncover();
});
hold.addEventListener('keyup', (e) => {
  if (e.key !== ' ' && e.key !== 'Enter') return;
  e.preventDefault();
  keyed = false;
  hide();
});
// A screen reader presses without holding: once to show the card, which it can then read, and once more to hide it.
hold.addEventListener('click', (e) => {
  if (e.detail !== 0 || keyed) return;
  if ($('card').dataset.face === 'up') hide();
  else uncover();
});
// A call, a locked phone, the app switcher, another window: the card is down before the phone takes its picture.
const putDown = () => {
  finger = null;
  keyed = false;
  hide();
};
addEventListener('blur', putDown);
addEventListener('pagehide', putDown);
document.addEventListener('visibilitychange', () => document.hidden && putDown());
hold.addEventListener('blur', putDown);

$('pass').addEventListener('click', () => {
  hide();
  if (again !== null) return showRound();
  if (!pass(kept.round)) return;
  store();
  lock(450);
  showRound();
  say(kept.round.phase === 'deal' ? `Pass the phone to ${kept.round.players[kept.round.at].name}` : '');
});

// ---- the talk ----

const thumbWords = ({ thumbs }) => (thumbs.length > 1 ? 'Two sore thumbs' : 'One sore thumb');
const toldWords = ({ help }) => (help ? { Pack: 'told the pack', Hint: 'given a hint', 'A near word': 'told a near word', 'Same pack': 'told another word of the pack' }[help.label] : 'no help');

function showTalk() {
  const { round } = kept;
  const names = order(round).map((i) => round.players[i].name);
  $('talk-thumbs').textContent = `${thumbWords(round)}, ${toldWords(round)}`;
  big($('talk-first'), names[0]);
  $('talk-order').textContent = `Then ${and(names.slice(1))}`;
  only('talk');
  $('to-vote').textContent = round.thumbs.length > 1 ? 'Point at the thumbs' : 'Point at the thumb';
  if (round.ends) {
    clock = setInterval(tick, 250);
    timeWas = Math.ceil((round.ends - Date.now()) / 1000);
    tick();
  } else $('talk-time').textContent = '';
}
let clock = 0;
let timeWas = 0;
const stopClock = () => clearInterval(clock);
function tick() {
  const left = Math.max(0, Math.ceil((kept.round.ends - Date.now()) / 1000));
  $('talk-time').textContent = left ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : 'Time is up. Point!';
  $('talk-time').classList.toggle('late', left <= 10);
  if (left) return void (timeWas = left);
  stopClock();
  // Not again when the app is opened long after.
  if (timeWas <= 0) return;
  timeWas = 0;
  sound.play('time');
  buzz([120, 80, 120]);
  say('Time is up');
}
$('to-vote').addEventListener('click', () => {
  if (kept.round.phase !== 'talk') return;
  kept.round.phase = 'vote';
  store();
  lock(300);
  showRound();
});

// ---- the vote ----

/** The places tapped, or null for a tie. */
let tapped = [];
/** With two thumbs: whether only one is accused, because the second place is a tie. */
let alone = false;

function showVote() {
  const { round } = kept;
  tapped = [];
  alone = false;
  const two = round.thumbs.length > 1;
  $('vote-title').textContent = 'Who is accused?';
  $('vote-note').textContent = two ? 'After the count, everybody points at one person. Then tap the two who got most.' : 'After the count, everybody points at one person. Then tap who got most.';
  const suspects = round.players.map(({ name }, i) => {
    const button = make('button', { type: 'button' }, fist(), make('span', { textContent: name }));
    button.dataset.place = i;
    button.addEventListener('click', () => tap(i));
    return button;
  });
  const tie = make('button', { type: 'button', className: 'tie' });
  tie.addEventListener('click', () => tap(null));
  // Without the fists there is room for a long name on one line.
  $('suspects').classList.toggle('long', round.players.some(({ name }) => name.split(' ').some((part) => part.length > 9)));
  $('suspects').replaceChildren(...suspects, tie);
  showTapped();
  only('vote');
}
function tap(place) {
  const most = kept.round.thumbs.length;
  if (place === null) {
    if (most > 1 && tapped?.length === 1) alone = !alone;
    else tapped = tapped === null ? [] : null;
  } else {
    alone = false;
    tapped ??= [];
    // One more than there are thumbs takes the place of the first.
    tapped = tapped.includes(place) ? tapped.filter((i) => i !== place) : [...tapped, place].slice(-most);
  }
  showTapped();
}
function showTapped() {
  const { players, thumbs } = kept.round;
  const two = thumbs.length > 1;
  for (const button of $('suspects').children) {
    const isTie = button.dataset.place === undefined;
    if (isTie) button.textContent = two ? (tapped?.length === 1 ? 'A tie for second place' : 'Three or more tie for first') : 'It is a tie';
    button.setAttribute('aria-pressed', String(isTie ? tapped === null || alone : Boolean(tapped?.includes(Number(button.dataset.place)))));
  }
  const ready = tapped === null || alone || tapped.length === thumbs.length;
  $('accuse').disabled = !ready;
  $('accuse').textContent = tapped === null ? 'A tie: accuse nobody' : !ready ? (tapped.length ? 'Tap one more' : 'Tap a name') : tapped.length > 1 ? 'Accuse these two' : `Accuse ${alone ? 'only ' : ''}${players[tapped[0]].name}`;
}
$('accuse').addEventListener('click', () => {
  if (!accuse(kept.round, tapped ?? [])) return;
  store();
  lock(400);
  showRound();
});
$('talk-on').addEventListener('click', () => {
  if (kept.round.phase !== 'vote') return;
  kept.round.phase = 'talk';
  kept.round.ends = null;
  store();
  showRound();
});

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
$('count-in').addEventListener('click', async () => {
  const el = $('counting');
  el.hidden = false;
  lock(2900);
  for (const word of ['3', '2', '1', 'Point!']) {
    el.replaceChildren(make('b', { textContent: word }));
    say(word);
    sound.play(word === 'Point!' ? 'point' : 'count');
    buzz(word === 'Point!' ? 150 : 40);
    await wait(700);
  }
  el.hidden = true;
});

// ---- the reveal ----

/** Goes up with each reveal, so that an old one stops when the round has gone on. */
let scene = 0;

async function showReveal() {
  const { round } = kept;
  const mine = ++scene;
  const names = round.accused.map((i) => round.players[i].name);
  const held = caught(round);
  $('reveal-on').hidden = $('reveal-back').hidden = true;
  $('reveal-is').textContent = '';
  $('reveal-fists').replaceChildren(row(Math.max(1, names.length)));
  $('reveal-fists').className = 'beat';
  big($('reveal-title'), names.length ? and(names) : 'A tie');
  only('reveal');
  if (names.length) {
    $('reveal-is').textContent = names.length > 1 ? 'are…' : 'is…';
    for (let i = 0; i < 6; i++) {
      sound.play('drum', { gain: 0.6 + i * 0.12 });
      await wait(300);
      if (mine !== scene || round !== kept.round || round.phase !== 'reveal') return;
    }
  }
  $('reveal-fists').className = '';
  $('reveal-fists').replaceChildren(names.length ? make('div', { className: 'fists' }, ...round.accused.map((i) => (held.includes(i) ? thumb() : fist()))) : row(2));
  const is = !names.length
    ? 'Nobody is caught.'
    : names.length === 1
      ? held.length
        ? round.thumbs.length > 1
          ? 'is a sore thumb!'
          : 'is the sore thumb!'
        : 'is not a sore thumb.'
      : held.length === 2
        ? 'are the sore thumbs!'
        : held.length
          ? `Only ${round.players[held[0]].name} is a sore thumb.`
          : 'are not sore thumbs.';
  $('reveal-is').textContent = is;
  $('reveal').classList.toggle('hit', held.length > 0);
  sound.play(held.length ? 'pop' : 'nope');
  buzz(held.length ? [60, 40, 160] : 200);
  say(`${names.length ? and(names) : 'A tie'} ${is}`);
  $('reveal-on').textContent = held.length ? held.length > 1 ? 'Now they guess the word' : 'Now guess the word' : round.thumbs.length > 1 ? 'Show the sore thumbs' : 'Show the sore thumb';
  $('reveal-on').hidden = $('reveal-back').hidden = false;
  lock(500);
}
$('reveal-on').addEventListener('click', () => {
  if (!afterReveal(kept.round)) return;
  if (kept.round.phase === 'end') count();
  store();
  lock(400);
  showRound();
});

/** Back to the vote. A round that had ended gives back its points. */
function pointAgain() {
  if (kept.round.phase === 'end') count(-1);
  if (!voteAgain(kept.round)) return;
  ended = null; // its end is a new one
  store();
  lock(400);
  showRound();
}
$('reveal-back').addEventListener('click', pointAgain);
$('end-back').addEventListener('click', pointAgain);

// ---- the guess ----

function showGuess() {
  const { round } = kept;
  const held = caught(round);
  const names = held.map((i) => round.players[i].name);
  big($('guess-title'), and(names));
  $('guess-note').textContent = round.shown
    ? 'The word was'
    : names.length > 1
      ? 'What is the word? On three, both say it out loud.'
      : 'What is the word? Say it out loud, once.';
  $('guess-word').hidden = !round.shown;
  if (round.shown) big($('guess-word'), round.word.toLocaleUpperCase(), { most: 60, margin: 72 });
  else $('guess-word').textContent = '';
  $('guess-show').hidden = round.shown;
  $('guess-asks').replaceChildren(...(round.shown ? held.map((i) => ask(i, names.length > 1)) : []));
  only('guess');
}
function ask(place, several) {
  const { round } = kept;
  const name = round.players[place].name;
  const answer = (named, words) => {
    const button = make('button', { type: 'button', className: 'go', textContent: words });
    button.setAttribute('aria-pressed', String(round.guesses[place] === named));
    button.addEventListener('click', () => {
      if (round !== kept.round || round.phase !== 'guess' || !guess(round, place, named)) return;
      if (round.phase === 'end') count();
      store();
      lock(400);
      showRound();
    });
    return button;
  };
  const box = make('div', { className: 'ask' }, ...(several ? [make('b', { textContent: name })] : []), answer(true, 'Got it right'), answer(false, 'Got it wrong'));
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', `Did ${name} say it?`);
  return box;
}
$('guess-show').addEventListener('click', () => {
  kept.round.shown = true;
  store();
  lock(500);
  showRound();
});

// ---- the end ----

/** Adds what the round came to, once: it is written in the same go as the round's end. `sign` -1 takes it back. */
function count(sign = 1) {
  const { round, points } = kept;
  pointsOf(round).forEach((n, i) => {
    const { id } = round.players[i];
    points[id] = (points[id] ?? 0) + sign * n;
  });
  kept.met = true;
}

/** What the round was, in a word or two. */
function headline(round) {
  const held = caught(round);
  const stolen = held.filter((i) => round.guesses[i]).length;
  if (!held.length) return round.thumbs.length > 1 ? 'They got away!' : 'Got away!';
  if (stolen) return stolen === held.length ? 'Stolen!' : 'One stole it!';
  return held.length < round.thumbs.length ? 'One caught!' : 'Caught!';
}

let ended = null;
function showEnd() {
  const { round, points } = kept;
  const names = round.thumbs.map((i) => round.players[i].name);
  $('end-title').textContent = headline(round);
  $('end-fists').replaceChildren(row(3, 1));
  $('end-who').textContent = `${and(names)} ${names.length > 1 ? 'were the sore thumbs' : 'was the sore thumb'}`;
  big($('end-word').querySelector('b'), round.word.toLocaleUpperCase(), { most: 52, margin: 72 });
  const got = pointsOf(round);
  const rows = round.players.map(({ id, name }, i) => ({ name, all: points[id] ?? 0, got: got[i], thumb: round.thumbs.includes(i) }));
  rows.sort((a, b) => b.all - a.all);
  $('scores').replaceChildren(
    ...rows.map((r) => {
      const item = make('li', { className: r.thumb ? 'was' : '' }, make('span', { textContent: r.name }), make('small', { textContent: r.got ? `+${r.got}` : '' }), make('b', { textContent: String(r.all) }));
      return item;
    }),
  );
  $('end-fix').replaceChildren(
    ...caught(round).map((i) => {
      const { name } = round.players[i];
      const named = round.guesses[i];
      const button = make('button', { type: 'button', textContent: named ? `Wrong? ${name} did not name it` : `Wrong? ${name} did name it` });
      button.addEventListener('click', () => {
        count(-1);
        guess(round, i, !named);
        count();
        store();
        showEnd();
        say(`${headline(round)} The points are changed.`);
      });
      return button;
    }),
  );
  only('end');
  // The scene plays once, not again after a correction.
  $('end').classList.toggle('fresh', ended !== round);
  if (ended === round) return;
  ended = round;
  const won = caught(round).some((i) => !round.guesses[i]);
  sound.play(won ? 'caught' : 'away');
  buzz(won ? [60, 50, 60, 50, 200] : [300]);
  say(`${headline(round)} ${$('end-who').textContent}. The word was ${round.word}.`);
  lock(900);
}
// The round stays until another is dealt: with every pack off there is none.
$('again').addEventListener('click', () => deal());
$('end-home').addEventListener('click', () => {
  kept.round = null;
  store();
  goHome();
});

// ---- the menu of a round ----

for (const button of document.querySelectorAll('.round-open'))
  button.addEventListener('click', () => {
    hide();
    const { round } = kept;
    $('look-again').hidden = !['talk', 'vote'].includes(round.phase);
    $('look-who').hidden = true;
    showHush();
    $('round-menu').showModal();
  });
$('look-again').addEventListener('click', () => {
  $('look-who').hidden = false;
  $('look-who').replaceChildren(
    ...kept.round.players.map(({ name }, i) => {
      const button = make('button', { type: 'button', textContent: name });
      button.addEventListener('click', () => {
        $('round-menu').close();
        again = i;
        stopClock();
        showDeal();
      });
      return button;
    }),
  );
  $('look-who').querySelector('button').focus();
});
$('deal-again').addEventListener('click', () => {
  $('round-menu').close();
  lock(400);
  deal();
});
$('leave').addEventListener('click', () => {
  $('round-menu').close();
  kept.round = null;
  store();
  goHome();
});
function showHush() {
  const on = sound.effectsOn || (kept.buzz && Boolean(navigator.vibrate));
  $('hush').firstElementChild.textContent = on ? 'Go quiet' : 'Make noise again';
  $('hush').lastElementChild.textContent = on ? 'No sound and no buzz' : 'Sound and buzz on';
  $('hush').onclick = () => {
    sound.effectsOn = !on;
    kept.buzz = !on;
    store();
    showHush();
    showSwitches();
  };
}

// ---- choosing packs ----

function openPacks() {
  showPacks();
  if (!$('packs').open) $('packs').showModal();
  $('packs').scrollTop = 0;
}
let drawn = '';
function showPacks() {
  const packs = all();
  const on = playable();
  const left = on.reduce((n, p) => n + unseen(p.words, kept.seen[p.id]).length, 0);
  $('packs-note').textContent = on.length ? `${plural(left, 'word', 'words')} you have not seen yet. None comes back until its pack is used up.` : 'Every pack is off. Turn one on to play.';
  $('packs-note').classList.toggle('wrong', !on.length);
  $('packs-all').disabled = packs.every(isOn);
  $('packs-none').disabled = !packs.some(isOn);
  const items = [
    ...lost().map(([id, text]) => {
      const name = text.name.trim() || 'A pack with no name';
      return make('li', {}, make('p', {}, make('b', { textContent: name }), make('small', { textContent: 'Not saved, and its pack is gone' })), opener('Open', name, id));
    }),
    ...packs.map((pack) => {
      const box = make('input', { type: 'checkbox', checked: isOn(pack) });
      box.dataset.pack = pack.id;
      box.addEventListener('change', () => {
        kept.off = box.checked ? kept.off.filter((id) => id !== pack.id) : [...kept.off, pack.id];
        store();
        showPacks();
        showHome();
      });
      const words = pack.words.length;
      const count = !words ? 'No words yet' : `${unseen(pack.words, kept.seen[pack.id]).length} of ${plural(words, 'word', 'words')} left`;
      const text = pack.own && kept.texts[pack.id];
      const about = [pack.about, count, text && !same(text, textOf(pack.record)) ? 'Your changes are not saved' : '', pack.left ? `${plural(pack.left, 'word', 'words')} too long to show` : ''].filter(Boolean).join('. ');
      const item = make('li', {}, make('label', {}, box, make('span', {}, make('b', { textContent: pack.name }), make('small', { textContent: about }))));
      if (pack.own) {
        item.append(opener('Edit', pack.name, pack.id));
      }
      return item;
    }),
  ];
  // The packs are read again at any moment, mostly to say the same: a button under a finger must not be put out for its twin.
  const now = JSON.stringify([items.map((item) => item.innerHTML), packs.map(isOn)]);
  if (now === drawn) return;
  drawn = now;
  const { tagName, dataset } = document.activeElement ?? {};
  $('pack-list').replaceChildren(...items);
  if (dataset?.pack) $('pack-list').querySelector(`${tagName}[data-pack="${CSS.escape(dataset.pack)}"]`)?.focus();
}
function opener(label, name, id) {
  const button = make('button', { type: 'button', textContent: label });
  button.setAttribute('aria-label', `${label} ${name}`);
  button.dataset.pack = id;
  button.addEventListener('click', () => openWrite(id));
  return button;
}
$('packs-open').addEventListener('click', openPacks);
for (const [id, off] of [
  ['packs-all', () => []],
  ['packs-none', () => all().map((p) => p.id)],
])
  $(id).addEventListener('click', () => {
    kept.off = off();
    store();
    showPacks();
    showHome();
  });

// ---- how the round goes ----

const HELP_NOTES = {
  none: 'The sore thumb sees only that they are it.',
  pack: 'Everybody sees which pack the word is from.',
  hint: 'Only the thumb sees a hint, as “It is very tall”. For a pack of your own it is the name of the pack.',
  near: 'Only the thumb sees another word that is close to it. The easiest for the thumb. For a pack of your own it is any other word of the pack.',
};
/** A row of choices, one of them taken. */
function choices(fieldset, options, now, pick) {
  fieldset.querySelector('div')?.remove();
  const box = make('div', { className: 'choices' });
  for (const [value, label, off] of options) {
    const input = make('input', { type: 'radio', name: fieldset.id, value: String(value), checked: value === now, disabled: Boolean(off) });
    input.addEventListener('change', () => {
      pick(value);
      store();
      showRules();
      showHome();
    });
    box.append(make('label', {}, input, make('span', { textContent: label })));
  }
  fieldset.append(box);
}
function showRules() {
  const focused = document.activeElement;
  const back = focused?.type === 'radio' && $('rules').contains(focused) ? `[name="${focused.name}"][value="${focused.value}"]` : null;
  choices($('help'), HELPS, kept.help, (v) => (kept.help = v));
  $('help-note').textContent = HELP_NOTES[kept.help];
  const few = kept.players.length < TWO_FROM;
  choices(
    $('thumbs'),
    [
      [1, 'One'],
      [2, 'Two', few],
    ],
    thumbCount(),
    (v) => (kept.thumbs = v),
  );
  $('thumbs-note').textContent = few ? `Two from ${TWO_FROM} players on.` : 'Two do not know each other. Everybody still points at one person, and the two who got most are accused.';
  choices(
    $('minutes'),
    [
      [0, 'No limit'],
      [2, '2 min'],
      [3, '3 min'],
      [5, '5 min'],
    ],
    kept.minutes,
    (v) => (kept.minutes = v),
  );
  if (back) $('rules').querySelector(back)?.focus();
}
$('rules-open').addEventListener('click', () => {
  showRules();
  $('rules').showModal();
  $('rules').scrollTop = 0;
});

// ---- writing a pack ----

// What is typed is written to the phone at once, in `kept.texts`. It is let go only when the pack on the server holds exactly
// that, or when it is dropped by hand: not by a save that waits for a signal, a pack that is deleted, or the form closing.

const textOf = ({ data }) => ({ name: String(data?.name ?? ''), words: Array.isArray(data?.words) ? data.words.join('\n') : '' });
const dataOf = ({ name, words }) => ({ name: name.trim(), words: readWords(words) });
const same = (a, b) => JSON.stringify(dataOf(a)) === JSON.stringify(dataOf(b));
const recordOf = (id) => own.find((p) => p.id === id)?.record;
/** Texts whose pack is gone, each to be opened as a new one. */
const lost = () => Object.entries(known ? kept.texts : {}).filter(([id]) => id !== 'new' && !recordOf(id));

/** Lets go of what the server has. A new pack has no id here yet, or its answer never came: any pack that holds it will do. */
function letGo() {
  let gone = false;
  for (const [id, text] of Object.entries(kept.texts)) {
    const there = own.some((p) => (id === 'new' || p.id === id) && !p.record.pending && same(text, textOf(p.record)));
    if (!there && (id !== 'new' || text.name || text.words)) continue;
    delete kept.texts[id];
    gone = true;
  }
  // Only then: what another window wrote a moment ago is not to be written over after each read.
  if (gone) store();
}

/** What the form is open on: the pack's id or `new`, the version typed over, and whether a save makes a new pack. */
let open = null;
function openWrite(id = 'new') {
  const record = recordOf(id);
  const text = kept.texts[id];
  const saved = record ? textOf(record) : { name: '', words: '' };
  const from = text ?? saved;
  // Typed over an older version, it is saved over that one, so that what somebody else wrote meanwhile is not lost unseen.
  const waits = !text || same(text, saved);
  open = { id, isNew: !record && (known || id === 'new'), version: (waits ? null : text.version) ?? record?.version };
  $('write-again').hidden = waits;
  $('write-title').textContent = record ? 'Edit pack' : 'Write a pack';
  $('write-name').value = from.name;
  $('write-words').value = from.words;
  $('write-delete').hidden = !record;
  wrong('');
  countWords();
  if (!$('write').open) $('write').showModal();
}
const typed = () => ({ name: $('write-name').value, words: $('write-words').value });
function wrong(words, field) {
  $('write-wrong').textContent = words;
  for (const id of ['write-name', 'write-words']) $(id).setAttribute('aria-invalid', String(id === field));
  if (field) $(field).focus();
}
function whyNot({ status, current, message }) {
  if (status === 404 || current?.deleted) return 'the pack was deleted meanwhile.';
  return current ? 'someone changed the pack meanwhile.' : message;
}
function countWords() {
  const n = readWords($('write-words').value).length;
  $('write-count').textContent = `${n ? `${plural(n, 'word', 'words')}. ` : ''}${n < 20 ? 'Twenty or more last an evening.' : ''}`;
}
const keepTyped = () => (kept.texts[open.id] = { ...typed(), version: open.version });
for (const id of ['write-name', 'write-words'])
  $(id).addEventListener('input', () => {
    countWords();
    keepTyped();
    store();
    letGo();
  });
$('write-old').addEventListener('click', () => {
  delete kept.texts[open.id];
  store();
  openWrite(open.id);
  $('write-name').focus();
});
$('write-open').addEventListener('click', () => openWrite());
$('write').addEventListener('close', () => {
  const id = open?.id;
  open = null;
  const text = kept.texts[id];
  const record = recordOf(id);
  if (text && !(record && same(text, textOf(record)))) toast('What you typed is kept, but not saved yet.', () => openWrite(id), false, 'Go back');
  if ($('packs').open) showPacks();
});
$('write')
  .querySelector('form')
  .addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = typed();
    const data = dataOf(text);
    const { name, words } = data;
    const long = words.find((word) => word.length > LONGEST);
    if (!name) return wrong('Give the pack a name, like “Our family”.', 'write-name');
    if (!words.length) return wrong('Write at least one word.', 'write-words');
    if (long) return wrong(`“${long.slice(0, 24)}…” is too long for the card. Keep a word to ${LONGEST} letters.`, 'write-words');
    if (words.length > MOST_WORDS) return wrong(`A pack holds ${MOST_WORDS} words. This one has ${words.length}.`, 'write-words');
    const { id, isNew, version } = open;
    $('write-save').disabled = true;
    keepTyped();
    store();
    try {
      // The last try may have arrived with its answer lost.
      if (isNew) await readOwn();
      const there = isNew && own.find((p) => same(text, textOf(p.record)))?.record;
      const { record } = there ? { record: there } : await (isNew ? handroll.records.create('pack', data) : handroll.records.update(id, data, version));
      saved(id, text, record);
    } catch (error) {
      notSaved(id, error);
    } finally {
      $('write-save').disabled = false;
    }
  });
/** `text` was taken as `record`, or waits to be sent. What was typed while it was on its way is a change to that. */
function saved(id, text, answer) {
  // At once in the packs here: what is typed next is held against this, and not against what it replaced.
  const record = { ...recordOf(id), data: dataOf(text), ...answer };
  own = [{ ...packOf(record), record }, ...own.filter((p) => p.id !== record.id)];
  const now = kept.texts[id];
  delete kept.texts[id];
  const more = now && !same(now, text);
  if (now && (more || record.pending)) kept.texts[record.id] = { ...now, version: record.version };
  store();
  if (open?.id === id) {
    if (more) {
      open = { id: record.id, isNew: false, version: record.version };
      $('write-title').textContent = 'Edit pack';
      wrong('Saved, but not what you typed since. Save again.');
    } else {
      open = null;
      $('write').close();
    }
  }
  void readOwn();
  if (!more) toast(`${text.name.trim()} is in your packs.`);
}
function notSaved(id, error) {
  const why = whyNot(error);
  // The form was closed meanwhile, and may be open on another pack.
  if (open?.id !== id) return toast(`Not saved: ${why}`, () => openWrite(id), true, 'Open it');
  const gone = !open.isNew && (error.status === 404 || error.current?.deleted);
  if (gone) {
    open.isNew = true;
    $('write-title').textContent = 'Write a pack';
    $('write-delete').hidden = true;
  } else if (error.current) open.version = error.current.version;
  keepTyped();
  store();
  wrong(gone ? 'This pack was deleted meanwhile. Save again to make it a new one.' : error.current ? 'Someone changed this pack meanwhile. Save again to keep yours.' : `Not saved: ${why}`);
  void readOwn();
}
$('write-delete').addEventListener('click', async () => {
  const { id } = open;
  const record = recordOf(id);
  if (!record) return wrong('This pack is deleted already.');
  try {
    const { event_id } = await handroll.records.remove(id, record.version);
    // Nothing in it that the pack did not have: there is nothing to keep apart from it.
    if (kept.texts[id] && same(kept.texts[id], textOf(record))) delete kept.texts[id];
    store();
    if (open?.id === id) {
      open = null;
      $('write').close();
    }
    await readOwn();
    toast(`${packOf(record).name} is deleted.`, () => bringBack(record, event_id));
  } catch (error) {
    wrong(`Not deleted: ${whyNot(error)}`);
    void readOwn();
  }
});
async function bringBack({ id, data, version }, event) {
  try {
    // Not sent yet, there is nothing to undo: the same pack is written again.
    const { record } = await (event ? handroll.undo(event) : handroll.records.create('pack', data));
    const text = kept.texts[id];
    if (text) {
      delete kept.texts[id];
      kept.texts[record.id] = { ...text, version: text.version === version ? record.version : text.version };
      store();
    }
  } catch (error) {
    toast(`Not brought back: ${error.message}`, null, true);
  }
  await readOwn();
}

// ---- the menu, dialogs and toasts ----

function icon(d) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}

function showSwitches() {
  $('sound').checked = sound.effectsOn;
  $('buzz').checked = kept.buzz;
  $('buzz-row').hidden = !navigator.vibrate;
  $('points-clear').hidden = Boolean(kept.round) || !Object.values(kept.points).some(Boolean);
}
for (const id of ['menu-open', 'how'])
  $(id).addEventListener('click', () => {
    $('round-menu').close();
    showSwitches();
    $('menu').showModal();
    $('menu').scrollTop = 0;
  });
$('sound').addEventListener('change', () => {
  sound.effectsOn = $('sound').checked;
  sound.play('pop');
});
$('buzz').addEventListener('change', () => {
  kept.buzz = $('buzz').checked;
  store();
  buzz(60);
});
$('points-clear').addEventListener('click', () => {
  const before = kept.points;
  kept.points = {};
  store();
  $('menu').close();
  showHome();
  toast('Everybody is at zero.', () => {
    kept.points = before;
    store();
    showHome();
  });
});

for (const dialog of document.querySelectorAll('dialog')) {
  dialog.addEventListener('click', (e) => (e.target === dialog || e.target.closest('.close')) && dialog.close());
  dialog.addEventListener('close', placeToast);
}

let toastEnd = 0;
/** In the sheet that is on top, if one is: what is outside it lies under it and cannot be pressed. */
function placeToast() {
  const home = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body;
  if ($('toast').parentElement !== home) home.append($('toast'));
}
function toast(words, undo, stay = false, label = 'Undo') {
  clearTimeout(toastEnd);
  const close = () => $('toast').replaceChildren();
  const button = make('button', { type: 'button', textContent: undo ? label : 'Close' });
  button.addEventListener('click', () => {
    close();
    undo?.();
  });
  $('toast').replaceChildren(make('span', { textContent: words }), button);
  placeToast();
  if (!stay) toastEnd = setTimeout(close, 8000);
}

// ---- start ----

const bytes = Uint8Array.from(atob(titan), (c) => c.charCodeAt(0));
new FontFace('Titan One', bytes)
  .load()
  .then((font) => {
    document.fonts.add(font);
    // Names are measured by its letters.
    if ($('card').dataset.face !== 'up' && ['deal', 'talk'].includes(kept.round?.phase)) showRound();
  })
  .catch(() => {}); // The phone's own heavy letters serve.

$('poster').replaceChildren(row(5, 2));
resume();
void identify();
void readOwn();
