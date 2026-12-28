// The list of friends' games, and beginning a new one.
import { handroll } from '/_handroll/client.js';
import { follow, friendsOf } from './friend.js';
import { $, copy, go, make, menu, note, plural, screen, showing, visit } from './page.js';
import { pieceEl } from './pieces.js';
import { addMatch, games, kept, matches, meet, nameOf, people } from './store.js';
import { finishedMatch, saveOnce } from './play.js';

/** What to say to one's own agent, which can ask for the script the notifications need. */
const ASK = 'Turn on "your turn" messages in Long Game: make its file your-turn.js the app\'s script.js and ask me for what it needs, as the top of that file says.';

/** Friends' games as the page shows them, those that wait for me first. */
export async function standingGames() {
  const all = (await matches()).map(({ match, turns }) => {
    const state = follow(match, turns);
    const side = match.data.white === people.me ? 'w' : 'b';
    return { match, turns, state, side, foe: match.data[side === 'w' ? 'black' : 'white'], mine: !state.end && (state.offer ? state.offer !== side : state.game.turn === side) };
  });
  return all.sort((a, b) => Number(b.mine) - Number(a.mine) || Number(Boolean(a.state.end)) - Number(Boolean(b.state.end)) || b.state.since - a.state.since);
}

/** Keeps the friends' games that ended while the app was closed as finished games, so each player's agent can read them. */
export async function keepFinished(list) {
  const ended = list.filter(({ match, state }) => state.end && !state.waiting && state.game.moves.length > 1 && !kept.has(match.id));
  if (!ended.length) return;
  const have = new Set((await games()).map((r) => r.data.match));
  for (const { match, turns, state } of ended) {
    if (!have.has(match.id)) await saveOnce(finishedMatch({ match, state }));
    kept.set(match.id, turns);
  }
}

const ago = (t) => {
  const minutes = Math.round((Date.now() - t) / 60_000);
  if (minutes < 2) return 'just now';
  const [n, unit] = minutes < 60 ? [minutes, 'minute'] : minutes < 1440 ? [Math.round(minutes / 60), 'hour'] : [Math.round(minutes / 1440), 'day'];
  return new Intl.RelativeTimeFormat('en').format(-n, unit);
};

export function wordsFor({ state, side, mine }) {
  if (state.waiting) return 'Not sent yet';
  if (state.end) return state.end.winner ? (state.end.winner === side ? 'You won' : 'You lost') : state.end.how === 'closed' ? 'Closed, nobody lost' : 'A draw';
  if (state.offer && mine) return 'Offers you a draw';
  return mine ? 'Your turn' : 'Their turn';
}

function pick(friend) {
  const id = friend.id ?? 'owner';
  const start = (white) => async () => {
    const still = visit();
    try {
      const match = await addMatch(white ? people.me : id, white ? id : people.me);
      if (still()) go(`friend/${match.id}`);
    } catch (error) {
      note(`The game did not start: ${error.message}`);
    }
  };
  menu(`Against ${friend.name}`, [
    { text: 'Play White, and start', act: start(true) },
    { text: `Play Black, ${friend.name} starts`, act: start(false) },
    { text: 'Let chance decide', act: () => start(Math.random() < 0.5)() },
  ]);
}

export async function drawFriends() {
  await meet().catch(() => {});
  const others = friendsOf(people.all, people.me);
  const invite = $('invite');
  if (!others.length) {
    invite.replaceChildren(
      make('h2', { textContent: people.me === 'owner' ? 'Bring a friend in' : 'Nobody else is here yet' }),
      make('p', { textContent: 'Open this app’s page in Handroll and choose Share. Your friend opens the link on their own phone, and appears here.' }),
    );
  } else {
    invite.replaceChildren(
      make('h2', { textContent: 'New game with' }),
      ...others.map((friend) => {
        const b = make('button', { type: 'button', textContent: friend.name });
        b.addEventListener('click', () => pick(friend));
        return b;
      }),
      make('p', { className: 'small', textContent: 'Handroll can send a message when it is your turn. The assistant you use with Handroll, such as Claude, has to switch that on once.' }),
    );
    const tell = make('button', { type: 'button', className: 'plain', textContent: 'Copy the words to send it' });
    tell.addEventListener('click', () => void copy(ASK, 'Copied. Paste it to the assistant you use with Handroll.'));
    if (people.me === 'owner') invite.append(tell);
  }
  let list;
  try {
    list = await standingGames();
  } catch (error) {
    if (showing('friends')) $('matches').replaceChildren(make('p', { textContent: `Your games could not be read: ${error.message}` }));
    return;
  }
  if (!showing('friends')) return;
  if (!list.length)
    return $('matches').replaceChildren(
      make('div', { className: 'none' }, make('div', {}, pieceEl('N'), pieceEl('n')), make('h2', { textContent: 'A move when you have a minute' }), make('p', { textContent: 'Each of you plays on your own phone, whenever you like. A game can last a lunch or a month, and it waits when one of you is offline.' })),
    );
  $('matches').replaceChildren(
    ...list.map((one) => {
      const { match, state, foe, mine } = one;
      const name = nameOf(foe);
      const b = make(
        'button',
        { type: 'button', className: `match${mine ? ' mine' : ''}${state.end ? ' over' : ''}` },
        make('i', { className: 'initial', textContent: [...name][0].toUpperCase() }),
        make('b', { textContent: name }),
        make('span', { textContent: wordsFor(one) }),
        make('small', { textContent: `${state.game.moves.length ? plural(Math.ceil(state.game.moves.length / 2), 'move') : 'Not begun'} · ${ago(state.since)}` }),
      );
      b.addEventListener('click', () => go(`friend/${match.id}`));
      return b;
    }),
  );
  void keepFinished(list).catch(() => {});
}

screen('friends', { show: () => void drawFriends() });

/** The count on the app's icon: how many friends wait for me. */
export const badge = (list) => handroll.badge.set(list.filter((g) => g.mine).length);
