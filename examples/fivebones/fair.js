// Where the dice come from, and how anyone can check them. Before the first throw of a game the phone draws a secret, and
// shows its seal: the SHA-256 of the secret, which fits no other. Every throw is worked out from the secret and the
// throw's number alone, and when the game is over the secret is shown. So the dice were settled before the first throw,
// and nothing done since could change one. What this does not show is in the app's own words, on the page that checks.
import { standing, turnRead } from './rules.js';

const text = new TextEncoder();
const hex = (bytes) => Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');

/** A secret: 32 random bytes, written as 64 letters and digits. */
export const newSeed = () => hex(crypto.getRandomValues(new Uint8Array(32)));

/** The seal of a secret: the SHA-256 of its 64 characters. */
export const sealOf = async (seed) => hex(await crypto.subtle.digest('SHA-256', text.encode(seed)));

/**
 * The five dice of a throw: the bytes of the HMAC-SHA-256 of its number, under the secret. A byte from 252 up is passed
 * over, because 256 is no multiple of six and the low faces would come up more often; any other gives its remainder by
 * six, plus one. Of 32 bytes one in 64 is passed over: never 28 of them.
 *
 * All five are worked out, also for dice that are kept: a die's value does not hang on what is done with the others.
 */
export async function diceFor(seed, number) {
  const key = await crypto.subtle.importKey('raw', text.encode(seed), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return facesOf(new Uint8Array(await crypto.subtle.sign('HMAC', key, text.encode(String(number)))));
}

export const facesOf = (bytes) => Array.from(bytes.filter((b) => b < 252).subarray(0, 5), (b) => (b % 6) + 1);

/**
 * Works a finished game out again from its secret. `sealed`: the secret fits the seal. `throws`: each throw in order,
 * with the dice as written down, the places kept, the `box` it filled and whether it is `right`: what was thrown is what the
 * secret gives. `scores`: the totals written down are the ones these dice make. Null when the game holds no throws to check.
 */
export async function check({ seed, seal, players, turns }) {
  if (!seed || !seal || !turns?.length) return null;
  const read = turns.map(turnRead);
  if (read.includes(null)) return null;
  const throws = [];
  for (const [i, turn] of read.entries())
    for (const [t, { dice, kept }] of turn.throws.entries()) {
      const given = await diceFor(seed, throws.length + 1);
      const right = dice.every((d, j) => kept.includes(j) || d === given[j]);
      throws.push({ who: i % players.length, dice, kept, right, box: t === turn.throws.length - 1 ? turn.box : null });
    }
  const { over, sheets } = standing({ players, turns: read });
  return { sealed: (await sealOf(seed)) === seal, throws, scores: over && sheets.every((sheet, i) => sheet.total === players[i].total) };
}
