// The score book as numbers: a finished game as a record, any record as a game that can be shown, and what the family's
// games say taken together. Records may be written by hand from an old paper book, with totals alone, so nothing is taken
// for granted here, and nothing is claimed that the records do not show.
import { BOXES, scoreOf, standing, totalsOf, turnText } from './rules.js';

/** A finished game as the record of it. */
export function recordOf(game) {
  const { sheets } = standing(game);
  return {
    date: game.date,
    players: game.players.map((player, i) => ({ ...player, total: sheets[i].total, boxes: sheets[i].boxes, extras: sheets[i].extras })),
    turns: game.turns.map(turnText),
    seal: game.seal,
    seed: game.seed,
  };
}

/** Whether any five dice score this in the box. */
const POSSIBLE = Object.fromEntries(BOXES.map(({ id }) => [id, new Set()]));
for (let n = 0; n < 6 ** 5; n++) {
  const dice = [0, 1, 2, 3, 4].map((i) => (Math.floor(n / 6 ** i) % 6) + 1);
  if (dice.every((d, i) => !i || d >= dice[i - 1])) for (const { id } of BOXES) POSSIBLE[id].add(scoreOf(id, dice));
}

/** A name as it is compared: Ada, ADA and " ada " are one person. */
export const keyOf = (name) => name.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('en');

const whole = (n) => Number.isSafeInteger(n) && n >= 0;
/** A date as YYYY-MM-DD, when there is such a day. */
const dayOf = (text) => {
  if (!/^\d{4}-\d\d-\d\d$/.test(text ?? '')) return null;
  const day = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(text) ? text : null;
};

/**
 * A record as a game to show, or null when it holds no player with a total. Of a player, `boxes` are the scores that dice
 * can make, `full` says that the sheet is whole, and `total` is what counts: what a whole sheet adds up to, else what was
 * written down. `wrote` is what was written down when that is something else. `label` is the name as the book shows it: the
 * phone's has its level, since a person can be called Phone too.
 */
export function readGame({ id, data, created = 0, version = 0, pending = false }) {
  const players = (Array.isArray(data?.players) ? data.players : []).flatMap((player) => {
    const name = typeof player?.name === 'string' ? player.name.trim() : '';
    const boxes = Object.fromEntries(BOXES.flatMap(({ id: box }) => (POSSIBLE[box].has(player?.boxes?.[box]) ? [[box, player.boxes[box]]] : [])));
    const full = Object.keys(boxes).length === BOXES.length;
    const extras = whole(player?.extras) && (!full || boxes.five_bones === 50) ? player.extras : 0;
    const total = full ? totalsOf(boxes, extras).total : player?.total;
    if (!whole(total)) return [];
    return [{ name: name || 'No name', label: `${name || 'No name'}${player.phone ? ` (${player.phone})` : ''}`, key: keyOf(name), phone: player.phone, total, boxes, full, extras, wrote: whole(player.total) && player.total !== total ? player.total : null }];
  });
  if (!players.length) return null;
  const most = Math.max(...players.map((p) => p.total));
  return {
    id,
    created,
    version,
    pending,
    date: dayOf(data.date),
    players: players.map((p) => ({ ...p, won: players.length > 1 && p.total === most })),
    turns: Array.isArray(data.turns) ? data.turns : [],
    seed: data.seed,
    seal: data.seal,
  };
}

/** The newest first: by the day it was played, then by when it was written down. Those with no day come last. */
export const inOrder = (games) => games.toSorted((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || b.created - a.created || (a.id < b.id ? 1 : -1));

/** Whoever holds the most of something: all who do, the first of the games it was done in, and how many those are. */
function top(entries) {
  if (!entries.length) return null;
  const most = Math.max(...entries.map((e) => e.score));
  const holders = entries.filter((e) => e.score === most);
  return { score: most, names: [...new Map(holders.map((e) => [e.key, e.name])).values()], game: holders[0].game, times: new Set(holders.map((e) => e.game)).size };
}

/**
 * What the games say taken together. The phone's own scores count for nothing here. A win is a game with two people or
 * more in it, and a tie is a win for each: beating the phone is counted by itself.
 */
export function familyOf(games) {
  const people = new Map();
  const all = [];
  for (const game of inOrder(games)) {
    const persons = game.players.filter((p) => !p.phone && p.key);
    const most = Math.max(...persons.map((p) => p.total));
    const several = new Set(persons.map((p) => p.key)).size > 1;
    for (const [i, player] of persons.entries()) {
      all.push({ ...player, game });
      const { key, name, total } = player;
      if (!people.has(key)) people.set(key, { key, name, games: 0, shared: 0, wins: 0, scores: [], against: 0, beat: 0 });
      const person = people.get(key);
      person.scores.push(total);
      // One name twice on a sheet is still one game.
      if (persons.findIndex((p) => p.key === key) !== i) continue;
      const mine = Math.max(...persons.filter((p) => p.key === key).map((p) => p.total));
      const phones = game.players.filter((p) => p.phone);
      person.games++;
      if (several) person.shared++;
      if (several && mine === most) person.wins++;
      if (phones.length) person.against++;
      if (phones.length && phones.every((p) => mine > p.total)) person.beat++;
    }
  }
  const mean = (scores) => scores.reduce((a, b) => a + b, 0) / scores.length;
  return {
    games: games.length,
    best: top(all.map((p) => ({ ...p, score: p.total }))),
    boxes: Object.fromEntries(BOXES.map(({ id }) => [id, top(all.filter((p) => p.boxes[id] !== undefined).map((p) => ({ ...p, score: p.boxes[id] })))])),
    people: [...people.values()]
      .map(({ scores, ...person }) => ({ ...person, average: mean(scores), best: Math.max(...scores) }))
      .sort((a, b) => b.wins - a.wins || b.average - a.average),
  };
}

