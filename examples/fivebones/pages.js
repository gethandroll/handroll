// The screens to read: the score book, one game's sheet, the check of its dice, how to play. They show records, which
// anyone may have written, so every word of them goes in as text.
import { familyOf } from './book.js';
import { $, dayText, listed, make, number, plural, toast } from './dom.js';
import { check } from './fair.js';
import { diceRow, pictureOf } from './pictures.js';
import { BONUS, BONUS_AT, BOXES, EXTRA, NUMBERS, SHAPES, THROWS, boxOf, standing } from './rules.js';

const SHOWN = 30; // games in the list before "Show more"
const mean = new Intl.NumberFormat('en', { maximumFractionDigits: 1 });

/** A table of sheets: a row a box, a column a player. `players` are { name, boxes, extras, total, full }. */
export function drawSheets(table, players) {
  const row = (head, cells, className = '') => make('tr', { className }, make('th', { scope: 'row' }, ...head), ...cells.map((cell) => make('td', { textContent: cell })));
  const boxRow = (box) => row([pictureOf(box), make('span', { textContent: box.name })], players.map((p) => p.boxes[box.id] ?? '–'));
  const sum = (p, boxes) => boxes.reduce((all, { id }) => all + (p.boxes[id] ?? 0), 0);
  // The sums under a sheet that is not whole would say less than was scored.
  const when = (p, value) => (p.full ? value : '–');
  const name = make('th', { scope: 'col' }, make('span', { className: 'unseen', textContent: 'Box' }));
  table.replaceChildren(
    make('thead', {}, make('tr', {}, name, ...players.map((p) => make('th', { scope: 'col' }, make('span', { textContent: p.label ?? p.name }))))),
    make(
      'tbody',
      {},
      ...NUMBERS.map(boxRow),
      row([`Bonus from ${BONUS_AT}`], players.map((p) => when(p, sum(p, NUMBERS) >= BONUS_AT ? BONUS : 0)), 'sum'),
      ...SHAPES.map(boxRow),
      row(['Five alike again'], players.map((p) => when(p, p.extras * EXTRA)), 'sum'),
      row(['Total'], players.map((p) => number(p.total)), 'total'),
    ),
  );
}

export function drawHelp() {
  const entry = (picture, name, rule) => make('div', {}, make('dt', {}, picture, make('span', { textContent: name })), make('dd', { textContent: `Scores ${rule}.` }));
  $('boxes').replaceChildren(entry(diceRow([1, 2, 3, 4, 5, 6]), 'Ones to Sixes', 'every die with that number'), ...SHAPES.map((box) => entry(pictureOf(box), box.name, box.rule)));
}

/** Each player with the total, the most points first. */
export const totals = (players) =>
  players.toSorted((a, b) => b.total - a.total).map((p) => make('li', { className: p.won ? 'won' : '' }, make('span', { textContent: p.label }), ' ', make('b', { textContent: number(p.total) })));

const winners = (game) => {
  const won = game.players.filter((p) => p.won).map((p) => p.label);
  if (!won.length) return '';
  return won.length > 1 ? `Tie: ${listed(won)}` : `${won[0]} won`;
};

/** The score book, one game of it, and the check. `open(where)` goes to another screen. */
export function createPages({ store, open }) {
  let more = SHOWN;

  function drawBook() {
    const games = store.games();
    const { state } = store;
    const unread = store.unread();
    const words = {
      reading: games.length ? '' : 'Opening the book …',
      failed: 'The score book could not be read. Check the connection.',
      part: 'Only a part of the book could be read, so the bests are left out.',
      whole: games.length ? '' : 'No games yet. Finish one and it is written here. Games from an old paper book can go in too: ask your assistant to write them.',
    };
    const lost = unread ? `${plural(unread, 'entry holds', 'entries hold')} no player with a score, and ${unread === 1 ? 'is' : 'are'} not shown.` : '';
    $('book-state').textContent = [words[state], lost].filter(Boolean).join(' ');
    $('book-retry').hidden = state !== 'failed' && state !== 'part';

    const family = familyOf(games);
    // Bests are only bests when every game was read.
    $('family').hidden = state !== 'whole' || !family.best;
    if (!$('family').hidden) {
      const { best, people, boxes } = family;
      const [, points, who] = $('best').children;
      points.textContent = number(best.score);
      who.textContent = `${listed(best.names)}, ${best.times > 1 ? `in ${plural(best.times, 'game', 'games')}` : dayText(best.game.date)}`;
      $('people').replaceChildren(
        ...people.map((p) => {
          const won = p.shared ? `Won ${number(p.wins)} of ${number(p.shared)}` : '';
          const facts = [plural(p.games, 'game', 'games'), `average ${mean.format(p.average)}`, `best ${number(p.best)}`, p.against ? `beat the phone in ${number(p.beat)} of ${number(p.against)}` : ''];
          return make('li', {}, make('b', { textContent: p.name }), ' ', make('b', { className: 'wins', textContent: won }), ' ', make('span', { textContent: facts.filter(Boolean).join(' · ') }));
        }),
      );
      $('ties').hidden = !people.some((p) => p.shared);
      $('bests').replaceChildren(
        ...BOXES.map((box) => {
          const holder = boxes[box.id];
          return make('div', { className: 'tile full' }, pictureOf(box), make('span', { className: 'name', textContent: box.name }), make('b', { textContent: holder ? holder.score : '–' }), make('small', { textContent: !holder ? 'Nobody yet' : holder.names.length > 2 ? `${holder.names[0]} and ${number(holder.names.length - 1)} more` : listed(holder.names) }));
        }),
      );
    }

    $('games').hidden = !games.length;
    $('games').children[0].textContent = state === 'whole' ? plural(games.length, 'game', 'games') : 'Games';
    $('games').children[1].replaceChildren(
      ...games.slice(0, more).map((game) => {
        const several = game.players.length > 1;
        const button = make(
          'button',
          { type: 'button', className: 'played' },
          make('small', { textContent: [dayText(game.date), several && winners(game).startsWith('Tie') ? 'Tie' : '', game.sent ? '' : 'on this phone only'].filter(Boolean).join(' · ') }),
          make('span', { className: 'line' }, ...game.players.map((p) => make('span', { className: p.won ? 'won' : '' }, make('span', { textContent: p.label }), ' ', make('b', { textContent: number(p.total) })))),
        );
        if (several) button.append(make('span', { className: 'unseen', textContent: `. ${winners(game)}` }));
        button.addEventListener('click', () => open(`game/${game.id}`));
        return make('li', {}, button);
      }),
    );
    $('more').hidden = games.length <= more;
    $('more').textContent = `Show ${number(Math.min(SHOWN, games.length - more))} more`;
  }
  $('more').addEventListener('click', () => {
    const from = more;
    more += SHOWN;
    drawBook();
    $('games').querySelectorAll('.played')[from]?.focus();
  });
  $('book-retry').addEventListener('click', () => store.load());

  // ---- one game ----

  let looked = null; // the game on the screen
  function drawGame(id) {
    const game = store.games().find((g) => g.id === id);
    looked = game ?? null;
    const [title] = $('game').getElementsByTagName('h1');
    title.textContent = game ? dayText(game.date) : 'Game';
    $('game-note').textContent = game ? winners(game) : store.state === 'reading' ? 'Opening the book …' : store.state === 'whole' ? 'This game is not in the book.' : 'This game could not be read. Check the connection.';
    $('game-totals').hidden = $('game-sheet').hidden = $('game-remove').hidden = !game;
    $('game-check').hidden = !game?.seed || !game.seal || !game.turns.length;
    if (!game) return void $('game-notes').replaceChildren();
    // From an old paper book there may be nothing but totals: then they are the page, and not the foot of an empty sheet.
    const bare = game.players.every((p) => !Object.keys(p.boxes).length);
    $('game-sheet').hidden = bare;
    $('game-totals').hidden = !bare;
    if (bare) $('game-totals').replaceChildren(...totals(game.players));
    else drawSheets($('game-sheet'), game.players);
    const notes = bare ? ['Only the totals of this game were written down.'] : [];
    if (!game.sent) notes.push(game.why ? `The score book did not take it: ${game.why}` : store.signedOut ? 'Only on this phone until you sign in again.' : store.full ? `Only on this phone until there is room. ${store.full}` : 'Only on this phone so far. It goes into the book by itself once there is a connection.');
    for (const p of game.players) {
      if (bare) break;
      if (p.wrote !== null) notes.push(`${p.label} was written down with ${number(p.wrote)}. The boxes add up to ${number(p.total)}, which counts here.`);
      else if (!p.full) notes.push(Object.keys(p.boxes).length ? `${p.label}’s sheet is not whole, so the total is as it was written down.` : `Only the total was written down for ${p.label}.`);
    }
    if ($('game-check').hidden) notes.push('The dice of this game were not kept, so they cannot be checked.');
    $('game-notes').replaceChildren(...notes.map((textContent) => make('li', { textContent })));
    // One that is on its way to the book can be taken out once it is there.
    $('game-remove').hidden = !game.sent && !game.why;
  }
  $('game-check').addEventListener('click', () => looked && open(`check/${looked.id}`));
  $('game-remove').addEventListener('click', async () => {
    if (!looked) return;
    const back = store.remove(looked.id);
    history.back();
    const undo = await back;
    if (undo)
      toast('Game removed.', 'Undo', async () => {
        try {
          await undo();
        } catch {
          toast('Not brought back: that needs a connection. You can undo it in Handroll, under Activity.');
        }
      });
  });

  // ---- the dice of a game ----

  let checking = 0;
  /** `game` as the book holds it, or the one being played, which has no secret to show yet. */
  async function drawCheck(game, playing) {
    const mine = ++checking;
    const [head, note] = $('verdict').children;
    $('verdict').className = '';
    $('seal').textContent = game?.seal ?? '';
    $('secret').textContent = playing ? 'Opens when the game is over' : (game?.seed ?? '');
    $('copy').hidden = !game?.seal;
    $('throws').hidden = true;
    const open = !playing && game?.seed;
    $('how').textContent = `On a Mac or on Linux, paste these into a terminal${open ? ': the secret is in them already' : ', with the secret in place of SECRET once it is open'}. The first gives the seal. The second gives throw 1: for another throw, put its number in place of the 1.`;
    $('how-seal').textContent = `printf ${open || 'SECRET'} | openssl dgst -sha256`;
    $('how-throw').textContent = `printf 1 | openssl dgst -sha256 -hmac ${open || 'SECRET'}`;
    const seal = [...$('check').querySelectorAll('h2')].slice(0, 2);
    for (const node of [...seal, $('seal'), $('secret')]) node.hidden = !game;
    if (!game) {
      head.textContent = 'Sealed before you throw';
      note.textContent = 'Every game here is settled before its first throw, and can be checked after its last.';
      return;
    }
    if (playing) {
      const { thrown } = standing(game);
      head.textContent = 'Sealed';
      note.textContent = thrown ? `${plural(thrown, 'throw', 'throws')} made. They can be checked when the game is over.` : 'No throw is made yet. Write down the first letters of the seal now, and no die can be changed on you.';
      return;
    }
    head.textContent = 'Checking …';
    note.textContent = '';
    const found = await check(game);
    if (mine !== checking) return;
    if (!found) {
      head.textContent = 'Cannot be checked';
      note.textContent = 'The throws of this game were not written down in a way that can be worked out again.';
      return;
    }
    const { sealed, throws, scores } = found;
    const right = throws.filter((t) => t.right).length;
    const good = sealed && scores && right === throws.length;
    $('verdict').className = good ? 'good' : 'bad';
    head.textContent = good ? 'It all fits' : 'It does not fit';
    note.textContent = [
      sealed ? 'The secret fits the seal.' : 'The secret does not fit the seal.',
      `${number(right)} of ${plural(throws.length, 'throw is', 'throws are')} what the secret gives.`,
      scores ? 'The scores are what these dice make.' : 'The scores are not what these dice make.',
    ].join(' ');
    $('throws').hidden = false;
    $('throws').children[0].textContent = plural(throws.length, 'throw', 'throws');
    const rows = (list) =>
      $('throws').children[1].replaceChildren(
        ...list.map((t) => {
          const row = make('li', {}, make('b', { textContent: throws.indexOf(t) + 1 }), ' ', make('span', { className: 'unseen', textContent: `${t.dice.join(' ')}${t.kept.length ? `, kept ${t.kept.map((i) => t.dice[i]).join(' ')}` : ''}. ` }), diceRow(t.dice, (i) => t.kept.includes(i)));
          row.append(make('span', { textContent: `${t.right ? '' : 'Does not fit. '}${game.players[t.who].label}${t.box ? `: ${boxOf(t.box).name}` : ''}` }));
          row.className = t.right ? '' : 'wrong';
          return row;
        }),
      );
    rows(throws.slice(0, 2 * THROWS));
    $('throws-more').hidden = throws.length <= 2 * THROWS;
    $('throws-more').onclick = () => {
      rows(throws);
      $('throws-more').hidden = true;
      $('throws').children[1].children[2 * THROWS].scrollIntoView({ block: 'nearest' });
    };
  }
  $('copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText($('seal').textContent);
      toast('Seal copied.');
    } catch {
      getSelection().selectAllChildren($('seal'));
      toast('The seal is marked. Copy it from there.');
    }
  });

  return { drawBook, drawGame, drawCheck };
}
