// Long Game: chess against the phone, puzzles, and a slow game with a friend. This file starts it, and has the first
// screen, the choice of player, the list of past games and the settings. Each other screen has a file of its own.
import './font.js';
import { handroll } from '/_handroll/client.js';
import { LEVELS, level } from './levels.js';
import { faceEl, pieceEl } from './pieces.js';
import { $, back, go, make, note, on, openScreens, plural, screen, showing, sound } from './page.js';
import { games, here, keep, lessons, look, meet, nameOf, onNews, people, vouch } from './store.js';
import { begin, beginTogether, follow, goBack, readAgain, saveLeft } from './play.js';
import { puzzleState } from './solve.js';
import { againstOf, foeOf, titleOf } from './review.js';
import { badge, drawFriends, keepFinished, standingGames } from './friends.js';

for (const b of document.querySelectorAll('[data-back]')) b.addEventListener('click', back);
$('crown').append(pieceEl('K'), pieceEl('q'));
for (const [id, piece] of [['go-play', 'N'], ['go-puzzles', 'R'], ['go-friends', 'b']]) $(id).append(pieceEl(piece));

// ---------- The first screen ----------

let friendly = [];
function drawNow() {
  const g = here.game;
  const cards = [];
  for (const { match, foe, state } of friendly.filter((f) => f.mine).slice(0, 3)) {
    const name = nameOf(foe);
    const b = make('button', { type: 'button', className: 'slab hot' }, make('i', { className: 'initial', textContent: [...name][0].toUpperCase() }), make('b', { textContent: state.offer ? `${name} offers a draw` : `Your turn against ${name}` }), make('span', { textContent: state.game.moves.length ? `${name} played ${state.game.written[state.game.moves.length - 1]}` : 'You start' }));
    b.addEventListener('click', () => go(`friend/${match.id}`));
    cards.push(b);
  }
  if (g) {
    const n = Math.floor(g.moves.length / 2) + 1;
    const b = make('button', { type: 'button', className: 'slab ink' }, g.level ? faceEl(level(g.level).id) : make('i', { className: 'initial', textContent: '2' }), make('b', { textContent: g.level ? `Go on against ${level(g.level).name}` : 'Go on, two of you' }), make('span', { textContent: `Move ${n}` }));
    b.addEventListener('click', () => go('play'));
    cards.push(b);
  }
  $('now').replaceChildren(...cards);
}

screen('home', {
  async show() {
    $('empty').hidden = here.start !== null;
    $('doors').hidden = here.start === null;
    $('play-says').textContent = `${plural(LEVELS.length, 'player')}, from ${LEVELS[0].strength} to ${LEVELS[LEVELS.length - 1].strength}`;
    $('puzzles-say').textContent ||= '3,000 of them';
    $('friends-say').textContent ||= 'Each on your own phone';
    drawNow();
    void puzzleState().then((s) => {
      const due = s.due.filter((d) => d.when <= Date.now()).length;
      $('puzzles-say').textContent = s.done ? `You are at ${s.rating}${due ? ` · ${due} to try again` : ''}` : '3,000 of them';
    }, () => {});
    try {
      const list = await standingGames();
      if (!showing('home')) return;
      friendly = list;
      drawNow();
      const open = list.filter((f) => !f.state.end).length;
      $('friends-say').textContent = open ? `${plural(open, 'game')} going` : 'Each on your own phone';
      void badge(list);
      await keepFinished(list);
    } catch {
      // Without a connection and nothing kept yet: the first screen still works.
    }
  },
});
for (const b of $('empty').querySelectorAll('button'))
  b.addEventListener('click', () => {
    keep({ start: Number(b.dataset.start), level: b.dataset.level });
    go('choose');
  });
on('go-play', () => go('choose'));
on('go-puzzles', () => go('puzzle'));
on('go-friends', () => go('friends'));
on('go-games', () => go('games'));

// ---------- Who to play ----------

let picked = here.level;
let score = {};
function drawChoice() {
  $('players').replaceChildren(
    ...LEVELS.map((l) => {
      const b = make('button', { type: 'button', role: 'radio', className: 'player' }, faceEl(l.id), make('b', { textContent: l.name }), make('span', { textContent: String(l.strength) }));
      b.setAttribute('aria-checked', String(l.id === picked));
      b.addEventListener('click', () => {
        picked = l.id;
        drawChoice();
      });
      return b;
    }),
  );
  const l = level(picked);
  const s = score[l.name];
  $('about-player').replaceChildren(make('p', { textContent: l.about }), make('p', { className: 'small', textContent: s ? `You have won ${s.won ?? 0}, lost ${s.lost ?? 0} and drawn ${s.draw ?? 0}.` : `Strength ${l.strength}. You have not met yet.` }));
  for (const b of $('side').children) b.setAttribute('aria-pressed', String(b.dataset.side === here.side));
  $('begin').textContent = `Play ${l.name}`;
}
screen('choose', {
  show() {
    picked = here.level;
    drawChoice();
    void games().then((all) => {
      score = {};
      for (const { data } of all) if (data.against) (score[data.against] ??= {})[data.result] = (score[data.against][data.result] ?? 0) + 1;
      if (showing('choose')) drawChoice();
    }, () => {});
  },
});
for (const b of $('side').children)
  b.addEventListener('click', () => {
    keep({ side: b.dataset.side });
    drawChoice();
  });
on('begin', () => begin(picked, here.side));
on('together', beginTogether);

// ---------- Past games ----------

/** How a game went, as a small filled line: the higher, the better for the one who played it. */
function course({ chances, played }) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'course');
  const path = document.createElementNS(NS, 'path');
  const high = chances.map((c) => (played === 'black' ? c : 100 - c));
  path.setAttribute('d', `M0 100${high.map((y, i) => `L${((100 * i) / (high.length - 1)).toFixed(1)} ${y}`).join('')}L100 100Z`);
  svg.append(path);
  return svg;
}

screen('games', {
  async show() {
    const past = $('past');
    $('aside').replaceChildren(
      ...here.aside.map((g) => {
        const b = make('button', { type: 'button', className: 'game' }, g.level ? faceEl(g.level) : make('i', { className: 'initial', textContent: '2' }), make('b', { textContent: g.level ? `Go on against ${level(g.level).name}` : 'Go on, two of you' }), make('span', { textContent: `Not finished · ${plural(Math.ceil(g.moves.length / 2), 'move')}` }));
        b.addEventListener('click', () => goBack(g.key));
        return b;
      }),
    );
    try {
      const all = await games();
      if (!showing('games')) return;
      past.replaceChildren(
        ...all.map(({ id, data, created }) => {
          const l = LEVELS.find((x) => x.name === data.against);
          const plies = data.moves.split(' ').length;
          const about = [data.opening, plural(Math.ceil(plies / 2), 'move'), new Date(created).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })].filter(Boolean).join(' · ');
          const b = make('button', { type: 'button', className: 'game' }, l ? faceEl(l.id) : make('i', { className: 'initial', textContent: data.friend ? [...nameOf(data.friend)][0].toUpperCase() : '2' }), make('b', { textContent: `${titleOf(data)}${data.mode === 'together' ? '' : ` · ${foeOf(data)}`}` }), make('span', { textContent: data.mode === 'together' ? `${againstOf(data)} · ${about}` : about }));
          if (data.chances?.length > 1) b.append(course(data));
          b.addEventListener('click', () => go(`review/${id}`));
          return make('li', {}, b);
        }),
      );
      if (!all.length) past.replaceChildren(make('li', { className: 'slab ink' }, make('h2', { textContent: 'No finished games yet' }), make('p', { textContent: 'Every game you finish is kept here, with the moments that decided it.' })));
    } catch (error) {
      if (showing('games')) past.replaceChildren(make('li', { className: 'slab ink' }, make('p', { textContent: `Your games could not be read: ${error.message}` })));
    }
    try {
      const all = await lessons();
      if (!showing('games')) return;
      $('lessons').replaceChildren(
        ...all.slice(0, 5).map(({ data }) => {
          const el = make(data.game ? 'button' : 'div', { className: 'lesson' }, make('b', { textContent: data.title }), make('p', { textContent: data.text }));
          if (data.game) el.addEventListener('click', () => go(`review/${data.game}`));
          return el;
        }),
      );
    } catch {
      // The games are there; lessons come when they can be read.
    }
  },
});

// ---------- Settings, and what the platform says ----------

$('strengths').textContent = 'Each player’s number was measured in games against programs of known strength, in steps from the strongest down. Someone who has just learned is near 500, a steady club player near 1500. The six up to Badger learned what to go for, and what to miss, from games real people played.';
on('go-settings', async () => {
  $('sound').checked = sound.effectsOn;
  $('settings').showModal();
  await drawPush();
});
$('sound').addEventListener('change', () => {
  sound.effectsOn = $('sound').checked;
  sound.play('lay');
});
async function drawPush(did) {
  const status = did ?? (await handroll.push.status().catch(() => 'unsupported'));
  $('notify').hidden = status === 'unsupported';
  $('push').checked = status === 'on';
  $('push').disabled = status === 'blocked';
  $('push-says').textContent = status === 'blocked' ? 'Notifications are off for this app in your browser’s settings.' : 'The assistant you use with Handroll has to switch these messages on first: Play a friend has the words to send it.';
}
$('push').addEventListener('change', async () => {
  try {
    await drawPush(await ($('push').checked ? handroll.push.enable() : handroll.push.disable()));
  } catch (error) {
    note(`Not changed: ${error.message}`);
    await drawPush();
  }
});

/** Another window has changed what is kept here. */
function news() {
  if (showing('play')) follow();
  else if (showing('home')) drawNow();
}
onNews(news);
handroll.on('change', async ({ why }) => {
  void meet().then(open, () => {});
  if (why === 'synced') saveLeft();
  look(); // a window that slept may not have been told
  news();
  if (showing('friend')) void readAgain();
  else if (showing('friends')) void drawFriends();
  else if (showing('home')) void standingGames().then((list) => showing('home') && ((friendly = list), drawNow(), badge(list)), () => {});
});
handroll.on('write-failed', (error) => {
  // A finished game is still here, and is sent anew.
  if (here.unsaved.some((d) => d.key === error.request?.body?.data?.key)) saveLeft();
  else note(`One thing was not saved: ${error.message}`);
  void readAgain();
});
handroll.on('auth-required', () => note('Sign in again to save your games.', 'Sign in', () => location.assign('/install')));

// Who is here comes first, since what is kept is theirs: nothing of it shows before Handroll has said so, or the person has.
function open() {
  if (people.shown) return;
  people.shown = true;
  $('who').hidden = true;
  $('start').hidden = false;
  openScreens();
}
function askWho() {
  if (people.shown) return;
  $('it-is-me').textContent = `I am ${here.name}, go on`;
  $('it-is-me').hidden = !here.name;
  $('who').hidden = false;
}
on('it-is-me', () => {
  vouch();
  open();
});
setTimeout(askWho, 1500);
void meet().then(
  () => {
    open();
    saveLeft();
  },
  // Without an answer, and nothing kept of anybody, there is nothing to guard.
  () => (here.name ? askWho() : open()),
);
