// A slow game between two phones. Nothing is ever changed: each thing a player does is a new `turn` record, so two people
// never write the same one. The game is worked out from those records, in the order Handroll received them, by the rules
// below. Both phones have the same records in the same order, so both see the same game, whatever arrived twice or late.
import { Game, other } from './rules.js';

/** A person's id as a record holds it. Handroll gives the owner of the app no id. */
export const whoIs = (id) => id ?? 'owner';

/** The order the records count in. A write not sent yet comes last: Handroll dates it when it arrives. */
export const inOrder = (turns) => [...turns].sort((a, b) => Boolean(a.pending) - Boolean(b.pending) || a.created - b.created || (a.id < b.id ? -1 : 1));

/** How many days a player may be waited for before the other can close the game with no loss to either. */
export const PATIENCE = 14;
const DAY = 86_400_000;

/**
 * The game a `match` record and its `turn` records make.
 *   game     the board, from rules.js
 *   end      { how, winner } once it is over, or null
 *   offer    the side that offers a draw and waits for an answer, or null; `asked` is the id of its record
 *   declined the side whose offer was turned down, until the next move
 *   refused  records that did not count, with why: 'twice' (that move was already made), 'late' (the game was over)
 *   waiting  whether something of it is still to be sent. An end is not sure until it is: the other may have ended it first
 *   since    when the last thing that counted happened
 */
export function follow(match, turns) {
  const { white, black } = match.data;
  const game = new Game();
  const state = { game, end: null, offer: null, asked: null, declined: null, refused: [], waiting: Boolean(match.pending), since: match.created };
  const sideOf = (who) => (who === white ? 'w' : who === black ? 'b' : null);
  for (const turn of inOrder(turns)) {
    // Who did it is what Handroll says, not what the record says, so nobody can move for the other.
    const side = sideOf(whoIs(turn.created_by));
    const { act, number, move } = turn.data;
    // An answer is to one offer, so that a late one says nothing to an offer made since.
    const answers = state.offer === other(side) && turn.data.offer === state.asked;
    if (!side) continue;
    if (state.end) {
      state.refused.push({ turn, why: 'late' });
      continue;
    }
    let counts = false;
    if (act === 'move') {
      // The number says which move it is: a move made twice, or on two phones at once, has a number already taken.
      counts = number === game.moves.length && side === game.turn && game.add(move);
      if (!counts) state.refused.push({ turn, why: 'twice' });
      else {
        state.declined = null;
        if (state.offer === other(side)) {
          state.offer = null; // moving on is a no
          state.declined = other(side);
        }
        state.end = game.end;
      }
    } else if (act === 'resign') {
      counts = true;
      state.end = { how: 'resign', winner: other(side) };
    } else if (act === 'offer') {
      counts = !state.offer;
      if (counts) Object.assign(state, { offer: side, asked: turn.id });
    } else if (act === 'accept' && answers) {
      counts = true;
      state.end = { how: 'agreed', winner: null };
    } else if (act === 'decline' && answers) {
      counts = true;
      state.offer = null;
      state.declined = other(side);
    } else if (act === 'close' && mayClose(state, side, turn.created)) {
      counts = true;
      state.end = { how: 'closed', winner: null };
    }
    if (counts) {
      state.since = turn.created;
      state.waiting ||= Boolean(turn.pending);
    }
  }
  if (state.end) state.offer = null;
  return state;
}

/** Whether a side may close the game with nobody losing: before both have moved, or when the other has not for two weeks. */
export const mayClose = ({ game, since }, side, now) => game.moves.length < 2 || (game.turn !== side && now - since >= PATIENCE * DAY);

/** Everybody a person can start a game with: those in the app who have not left. */
export const friendsOf = (people, me) => people.filter((p) => !p.left && whoIs(p.id) !== me);
