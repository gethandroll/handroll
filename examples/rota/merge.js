// One person's change to a record, laid over what the record says now. A change names the fields it sets and what they said
// when it was made, so two people who changed different things both have theirs, and where both changed the same thing the
// one that is there stays and the difference is handed back to be asked about.

/** Fields that only make sense together count as one: a date without its rule, a colour without its shape. */
const TOGETHER = {
  person: [['colour', 'shape']],
  away: [['from', 'to']],
  chore: [['repeat', 'start']],
  done: [['day', 'at']],
};

const sorted = (x) => (Array.isArray(x) ? x.map(sorted) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).filter((k) => x[k] !== undefined && x[k] !== null).sort().map((k) => [k, sorted(x[k])])) : (x ?? null));
/** The same value, whatever order its fields are in; one left out is the same as null. */
export const same = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
const part = (data, fields) => Object.fromEntries(fields.map((f) => [f, data?.[f] ?? null]));

/** A list of people changed by two: whoever either added is in, whoever either took out is out. Null where only the order differs. */
function joined(now, was, want) {
  const added = want.filter((x) => !was.includes(x));
  const out = was.filter((x) => !want.includes(x));
  if (!added.length && !out.length) return null;
  return [...now.filter((x) => !out.includes(x)), ...added.filter((x) => !now.includes(x))];
}

const groupOf = (kind, field) => TOGETHER[kind]?.find((group) => group.includes(field)) ?? [field];

/** What changed between two versions of a record's data, as a change to make: `{set, was}`, null for a field taken out. */
export function change(kind, was, want) {
  const differ = [...new Set([...Object.keys(was), ...Object.keys(want)])].filter((f) => !same(was[f], want[f]));
  const fields = [...new Set(differ.flatMap((f) => groupOf(kind, f)))];
  return { set: part(want, fields), was: part(was, fields) };
}

/** A change made on `data`: `{data, crossed}`, `crossed` being what somebody else had changed too: `{fields, theirs, mine}`. */
export function apply(kind, data, { set, was }) {
  const next = { ...data };
  const crossed = [];
  const left = new Set(Object.keys(set));
  while (left.size) {
    const [field] = left;
    const fields = groupOf(kind, field);
    fields.forEach((f) => left.delete(f));
    const seen = part(was, fields);
    const mine = part(set, fields);
    const theirs = part(data, fields);
    if (same(theirs, mine)) continue;
    let take = same(theirs, seen) ? mine : null;
    if (!take && field === 'turns') {
      const all = joined(theirs.turns ?? [], seen.turns ?? [], mine.turns ?? []);
      take = all && { turns: all };
    }
    if (!take) {
      crossed.push({ fields, theirs, mine });
      continue;
    }
    for (const f of fields) {
      if (take[f] === null) delete next[f];
      else next[f] = take[f];
    }
  }
  return { data: next, crossed };
}
