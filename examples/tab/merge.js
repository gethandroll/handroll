// How a change meets what is there. A change names the fields it sets and what they were when it was made. Fields that
// mean something only together, such as an amount and how it is split, are one group. A group nobody else touched takes the
// change; one that somebody else changed meanwhile keeps what they made of it, and the person is asked. Every change
// leaves a line in the record's `log`: it is the history people read, and it is how a phone that never heard an answer
// finds out that its change had arrived.

const MONEY = ['amount', 'currency', 'rate', 'payers', 'split'];
export const GROUPS = {
  tab: { name: ['name'], currency: ['currency'], archived: ['archived'], removed: ['removed'] },
  person: { name: ['name'], account: ['account'], moved_out: ['moved_out'], removed: ['removed'] },
  expense: { what: ['what'], date: ['date'], money: MONEY, note: ['note'], removed: ['removed'], not_same: ['not_same'] },
  payment: { date: ['date'], money: ['from', 'to', 'amount', 'currency', 'rate'], note: ['note'], removed: ['removed'], not_same: ['not_same'] },
};
export const LOG = 20; // lines a record keeps

const flat = (v) =>
  JSON.stringify(v ?? null, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
export const same = (a, b) => flat(a) === flat(b);

/** A group's fields as they are in a record, null for one it does not have. */
export const pick = (kind, group, data) => Object.fromEntries(GROUPS[kind][group].map((field) => [field, data[field] ?? null]));

/** Data without the fields that are null or undefined: a record never holds those. */
export const tidy = (data) => Object.fromEntries(Object.entries(data).filter(([, v]) => v !== null && v !== undefined));

/** What has to be set to make `before` into `after`: `{set, was}` by group, or null when that is nothing. */
export function difference(kind, before, after) {
  const groups = Object.keys(GROUPS[kind]).filter((group) => !same(pick(kind, group, before), pick(kind, group, after)));
  if (!groups.length) return null;
  const of = (data) => Object.fromEntries(groups.map((group) => [group, pick(kind, group, data)]));
  return { set: of(after), was: of(before) };
}

/** The first line of a record entered in this app, which sets nothing. One that an agent wrote has none. */
export const madeHere = (op) => ({ id: op.id, at: new Date(op.at).toISOString(), by: op.who, fields: [], was: {} });
export const isMade = (line) => line?.fields.length === 0;

export const landed = (data, op) => !!data.log?.some((line) => line.id === op.id);

/**
 * Makes a change on the data a record has now: `{data, clashes}`. `data` is the same object when there is nothing to
 * write. `clashes` are the groups that somebody else changed too, which stay as they are.
 */
export function apply(kind, data, op) {
  if (landed(data, op)) return { data, clashes: [] };
  const clashes = [];
  const next = { ...data };
  const fields = [];
  const was = {};
  for (const [group, mine] of Object.entries(op.set)) {
    const now = pick(kind, group, data);
    if (same(now, mine)) continue;
    // An entry is taken out as it was seen: corrected by somebody since, it stays until they have been asked.
    const other = !same(now, op.was[group]) || (group === 'removed' && mine.removed && op.seen && !same(pick(kind, 'money', data), op.seen));
    if (other) {
      clashes.push(group);
      continue;
    }
    for (const field of GROUPS[kind][group]) {
      if (same(now[field], mine[field])) continue;
      fields.push(field);
      if (now[field] !== null) was[field] = now[field];
      next[field] = mine[field];
    }
  }
  if (!fields.length) return { data, clashes };
  const log = data.log ?? [];
  const first = log.slice(0, isMade(log[0]) ? 1 : 0); // how it began is kept, however long the rest gets
  next.log = [...first, ...[...log.slice(first.length), { id: op.id, at: new Date(op.at).toISOString(), by: op.who, fields, was }].slice(first.length - LOG)];
  return { data: tidy(next), clashes };
}
