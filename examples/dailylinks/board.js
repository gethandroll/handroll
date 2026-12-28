// Daily Links board: who stands where among the people in a shared app. No page and no clock: the records, the people as
// `handroll.me()` names them, and the day come in, and rows to show come out.
//
// The rules. A person's round for a day is their first to reach Handroll, so playing the course again never helps. A day
// is the date where the player is: it is what the course is made from, so everybody who plays "March 14" plays the same
// nine holes, whenever their March 14 is. Equal scores share a place.

/** How many days, the last one included, the longer table looks back over. */
export const DAYS = 30;

/** The date `n` days before `day`, both as YYYY-MM-DD. */
export function daysBefore(day, n) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - n)).toISOString().slice(0, 10);
}

/** Whether a round is one nine holes could give: whoever may write a round can write one that does not add up, or is too long for the table. */
const whole = ({ date, strokes, total }) =>
  /^\d{4}-\d\d-\d\d$/.test(date) && strokes.length === 9 && strokes.every((n) => n >= 1 && n <= 999) && strokes.reduce((a, b) => a + b, 0) === total;

/**
 * The rounds that count, as `{by, date, total}`: `by` is the person's id, null for the owner. A round marked `made_here` is
 * this person's, whose name the server has yet to give; it comes after those the server has dated.
 */
export function counted(records, me) {
  const first = new Map();
  const order = (a, b) => Boolean(a.made_here) - Boolean(b.made_here) || a.created - b.created || (a.id < b.id ? -1 : 1);
  for (const r of [...records].sort(order)) {
    const by = r.made_here ? me : (r.created_by ?? null);
    const key = `${r.data.date} ${by}`;
    if (whole(r.data) && !first.has(key)) first.set(key, { by, date: r.data.date, total: r.data.total });
  }
  return [...first.values()];
}

/** Everybody in the app now, and whoever else has one of `rounds`: a person who left keeps what they played. */
function players(rounds, people, me) {
  const ids = new Set([...people.filter((p) => !p.left).map((p) => p.id), ...rounds.map((r) => r.by)]);
  return [...ids].map((id) => {
    const person = people.find((p) => p.id === id);
    const name = person ? person.name + (person.left ? ' (left)' : '') : 'Someone who left';
    return { id, you: id === me, name: id === me ? 'You' : name };
  });
}

/** Sorts rows by `score`, lowest first and those with none last, and gives each its place: 1, 2, 2, 4. */
function placed(rows, score, then = () => 0) {
  const key = (r) => score(r) ?? Infinity;
  rows.sort((a, b) => (key(a) === key(b) ? 0 : key(a) - key(b)) || then(a, b) || a.name.localeCompare(b.name));
  for (const r of rows) {
    if (score(r) === null) continue;
    r.place = 1 + rows.filter((o) => key(o) < key(r)).length;
    r.tied = rows.filter((o) => key(o) === key(r)).length > 1;
  }
  return rows;
}

/** One day's table: `{id, name, you, total, place, tied}` each, `total` null for a person still to play. */
export function dayTable(rounds, people, me, day) {
  const today = rounds.filter((r) => r.date === day);
  const rows = players(today, people, me).map((p) => ({ ...p, total: today.find((r) => r.by === p.id)?.total ?? null }));
  return placed(rows, (r) => r.total);
}

/**
 * The table over the last DAYS days: `{id, name, you, won, played, average, place, tied}` each. A day two or more people
 * played is won by its fewest strokes, and by each of those who share them. `average` is a round's strokes over par, null
 * for a person with no round. Until a day is won nobody has a place. `parOf(date)` gives a day's par.
 */
export function longTable(rounds, people, me, day, parOf) {
  const from = daysBefore(day, DAYS - 1);
  const recent = rounds.filter((r) => r.date >= from && r.date <= day);
  const rows = players(recent, people, me).map((p) => ({ ...p, won: 0, played: 0, average: null }));
  for (const date of new Set(recent.map((r) => r.date))) {
    const played = recent.filter((r) => r.date === date);
    const par = parOf(date);
    const best = Math.min(...played.map((r) => r.total));
    for (const { by, total } of played) {
      const row = rows.find((r) => r.id === by);
      row.average = ((row.average ?? 0) * row.played + total - par) / (row.played + 1);
      row.played++;
      if (played.length > 1 && total === best) row.won++;
    }
  }
  const begun = rows.some((r) => r.won);
  return placed(
    rows,
    (r) => (begun && r.played ? -r.won : null),
    (a, b) => (a.average ?? 1e9) - (b.average ?? 1e9), // those with no round last
  );
}

const ORDINALS = { one: 'st', two: 'nd', few: 'rd', other: 'th' };
const ordinal = (n) => n + ORDINALS[new Intl.PluralRules('en', { type: 'ordinal' }).select(n)];
const strokes = (n) => `${n} ${n === 1 ? 'stroke' : 'strokes'}`;

/** A sentence on where this person's round leaves them in a day's table, or '' with nobody else in it or no round. */
export function standing(rows) {
  const mine = rows.find((r) => r.you);
  if (rows.length < 2 || !mine?.place) return '';
  const others = rows.filter((r) => r.place && !r.you);
  if (!others.length) return 'First in today. More to come.';
  const best = Math.min(...others.map((r) => r.total));
  if (mine.place === 1) return mine.tied ? 'Level at the top today.' : `You lead today, by ${strokes(best - mine.total)}.`;
  return `${mine.tied ? 'Level ' : ''}${ordinal(mine.place)} of ${others.length + 1} today, ${strokes(mine.total - best)} behind the lead.`;
}
