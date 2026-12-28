// The rules of Five Bones: what each box takes, what a sheet adds up to, and a game as the list of its turns. No page, no
// clock and no chance in here: the dice are given to it. A game is never changed in place: each move gives a new one.

/** The thirteen boxes, in the order of the sheet. `rule` finishes "Scores ...". */
export const BOXES = [
  { id: 'ones', name: 'Ones', face: 1, rule: 'every one' },
  { id: 'twos', name: 'Twos', face: 2, rule: 'every two' },
  { id: 'threes', name: 'Threes', face: 3, rule: 'every three' },
  { id: 'fours', name: 'Fours', face: 4, rule: 'every four' },
  { id: 'fives', name: 'Fives', face: 5, rule: 'every five' },
  { id: 'sixes', name: 'Sixes', face: 6, rule: 'every six' },
  { id: 'trio', name: 'Trio', rule: 'all five dice, if three are alike' },
  { id: 'quartet', name: 'Quartet', rule: 'all five dice, if four are alike' },
  { id: 'trio_duo', name: 'Trio & Duo', rule: '25 for three alike and two alike' },
  { id: 'short_run', name: 'Short run', rule: '30 for four in a row' },
  { id: 'long_run', name: 'Long run', rule: '40 for five in a row' },
  { id: 'five_bones', name: 'Five Bones', rule: '50 for all five alike' },
  { id: 'anything', name: 'Anything', rule: 'all five dice, whatever they show' },
];
export const boxOf = (id) => BOXES.find((box) => box.id === id);
export const NUMBERS = BOXES.slice(0, 6);
export const SHAPES = BOXES.slice(6);

export const THROWS = 3;
/** This many points in the six number boxes, three of each number, earn the bonus. */
export const BONUS_AT = 63;
export const BONUS = 35;
/** For each five alike after the Five Bones box has its 50, whatever box the turn then fills. */
export const EXTRA = 50;

const sum = (numbers) => numbers.reduce((a, b) => a + b, 0);

/** What five dice score in a box. Five alike is also a Quartet, a Trio and a Trio & Duo. */
export function scoreOf(id, dice) {
  const { face } = boxOf(id);
  if (face) return face * dice.filter((d) => d === face).length;
  const counts = [1, 2, 3, 4, 5, 6].map((f) => dice.filter((d) => d === f).length);
  const most = Math.max(...counts);
  const run = Math.max(...counts.map((_, i) => counts.slice(i).findIndex((c) => !c)).map((n, i) => (n < 0 ? 6 - i : n)));
  if (id === 'trio') return most >= 3 ? sum(dice) : 0;
  if (id === 'quartet') return most >= 4 ? sum(dice) : 0;
  if (id === 'trio_duo') return most === 5 || (most === 3 && counts.includes(2)) ? 25 : 0;
  if (id === 'short_run') return run >= 4 ? 30 : 0;
  if (id === 'long_run') return run >= 5 ? 40 : 0;
  if (id === 'five_bones') return most === 5 ? 50 : 0;
  return sum(dice);
}

/** Whether these dice, on this sheet, earn the extra 50. */
export const isExtra = (dice, boxes) => boxes.five_bones === 50 && dice.every((d) => d === dice[0]);

/** What a sheet adds up to. `boxes` holds the boxes filled so far; `extras` counts the later five alikes. */
export function totalsOf(boxes, extras = 0) {
  const numbers = sum(NUMBERS.map(({ id }) => boxes[id] ?? 0));
  const shapes = sum(SHAPES.map(({ id }) => boxes[id] ?? 0));
  const bonus = numbers >= BONUS_AT ? BONUS : 0;
  return { numbers, bonus, shapes, extra: extras * EXTRA, total: numbers + bonus + shapes + extras * EXTRA };
}

/**
 * A game: `id`, `date`, `seed` and `seal` (fair.js), `players` ({ name, phone? }) and `turns`, which go round the players
 * in order. A turn is `throws`, each the five `dice` as they then lay and the places `kept` from the throw before, and the
 * `box` it filled. `held` are the places the player keeps now, and `ready` is whether the player has taken the phone.
 */
export const newGame = ({ id, date, seed, seal, players }) => ({ id, date, seed, seal, players, turns: [], held: [], ready: true });

/** Where a game stands: everything the table shows, worked out from its turns. */
export function standing(game) {
  const { players, turns } = game;
  const sheets = players.map(() => ({ boxes: {}, extras: 0 }));
  let thrown = 0;
  turns.forEach(({ throws, box }, i) => {
    thrown += throws.length;
    if (!box) return;
    const sheet = sheets[i % players.length];
    const { dice } = throws.at(-1);
    if (isExtra(dice, sheet.boxes)) sheet.extras++;
    sheet.boxes[box] = scoreOf(box, dice);
  });
  for (const sheet of sheets) Object.assign(sheet, totalsOf(sheet.boxes, sheet.extras));
  const last = turns.at(-1);
  const open = last && !last.box ? last : null;
  const done = turns.length - (open ? 1 : 0);
  const over = done === players.length * BOXES.length;
  return {
    sheets,
    thrown, // throws made in the whole game: the next has this number and one
    over,
    who: over ? null : done % players.length,
    round: Math.min(BOXES.length, Math.floor(done / players.length) + 1),
    throws: open ? open.throws.length : 0,
    dice: open ? open.throws.at(-1).dice : null,
    left: over ? 0 : THROWS - (open ? open.throws.length : 0),
  };
}

/** The game after a throw. `values` are the five the seed gives for it: a die that is kept keeps its own. */
export function thrown(game, values) {
  const { over, left, dice, throws } = standing(game);
  const kept = throws ? game.held : [];
  if (over || !left || kept.length === 5) return null;
  const next = { dice: values.map((value, i) => (kept.includes(i) ? dice[i] : value)), kept: [...kept] };
  const turns = throws ? [...game.turns.slice(0, -1), { throws: [...game.turns.at(-1).throws, next] }] : [...game.turns, { throws: [next] }];
  return { ...game, turns, held: [...kept], ready: true };
}

/** The game after a die is kept, or let go for the next throw. */
export function toggled(game, place) {
  const { dice, left } = standing(game);
  if (!dice || !left) return null;
  const held = game.held.includes(place) ? game.held.filter((i) => i !== place) : [...game.held, place].sort();
  return { ...game, held };
}

/** The game after a box is filled, which ends the turn. With others to play, the next has to take the phone first. */
export function filled(game, box) {
  const { dice, who, sheets } = standing(game);
  if (!dice || sheets[who].boxes[box] !== undefined) return null;
  const turns = [...game.turns.slice(0, -1), { ...game.turns.at(-1), box }];
  return { ...game, turns, held: [], ready: game.players.filter((p) => !p.phone).length < 2 };
}

/** The places in `totals` of the highest: more than one when it is a tie. */
export const winnersOf = (totals) => totals.flatMap((total, i) => (total === Math.max(...totals) ? [i] : []));

// ---- a turn in one line of text, as the score book keeps it ----

/** "36251 [--6--] 12643 > trio": the dice as they lay, the ones kept from them in brackets, the next throw, the box. */
export const turnText = ({ throws, box }) =>
  `${throws.map(({ dice, kept }, i) => (i ? `[${throws[i - 1].dice.map((d, j) => (kept.includes(j) ? d : '-')).join('')}] ` : '') + dice.join('')).join(' ')} > ${box}`;

/** The turn a line of text tells of, or null when it is not one. */
export function turnRead(text) {
  const found = /^([1-6]{5})((?: \[[1-6-]{5}\] [1-6]{5}){0,2}) > ([a-z_]+)$/.exec(text);
  if (!found || !boxOf(found[3])) return null;
  const throws = [{ dice: [...found[1]].map(Number), kept: [] }];
  for (const [, marks, dice] of found[2].matchAll(/\[(.{5})\] (.{5})/g))
    throws.push({ dice: [...dice].map(Number), kept: [...marks].flatMap((mark, i) => (mark === '-' ? [] : [i])) });
  // What is in the brackets is what lay there before and lies there after.
  const marks = [...found[2].matchAll(/\[(.{5})\]/g)].map(([, m]) => m);
  const true_ = marks.every((mark, t) => throws[t + 1].kept.every((i) => Number(mark[i]) === throws[t].dice[i] && throws[t].dice[i] === throws[t + 1].dice[i]));
  return true_ ? { throws, box: found[3] } : null;
}
