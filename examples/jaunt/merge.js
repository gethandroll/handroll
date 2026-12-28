// Two people, one record. A change is kept as the fields it changed (`patch`, null for one taken away) and what they were
// when it was made (`was`). Laid on the record as it is now, a field somebody else has changed since is left as they put it.

/** Fields that mean something only together: a time without its zone is no time. */
const UNITS = [
  ['start', 'start_zone'],
  ['end', 'end_zone'],
  ['cost', 'currency'],
];
const unitOf = (field, fields) => UNITS.find((unit) => unit.includes(field))?.filter((f) => fields.includes(f)) ?? [field];

/** The same whatever order an object's keys are in. */
export const flat = (value) =>
  JSON.stringify(value ?? null, (_, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
const same = (a, b) => flat(a) === flat(b);

/** Data without the fields that hold nothing. */
export const clean = (data) => Object.fromEntries(Object.entries(data).filter(([, v]) => v !== null && v !== undefined && v !== ''));

/** What makes `after` of `before`: `{patch, was}`, or null when they are the same. A time brings its zone along. */
export function changeOf(before, after) {
  const fields = [...new Set([...Object.keys(before), ...Object.keys(after)])];
  const changed = fields.filter((f) => unitOf(f, fields).some((one) => !same(before[one], after[one])));
  if (!changed.length) return null;
  const pick = (data) => Object.fromEntries(changed.map((f) => [f, data[f] ?? null]));
  return { patch: pick(after), was: pick(before) };
}

/** The change laid on `data`: `{data, clashes}`, each clash the fields that stay as somebody else put them. */
export function lay(data, { patch, was = {} }) {
  const out = { ...data };
  const clashes = [];
  const seen = new Set();
  const fields = Object.keys(patch);
  for (const field of fields) {
    if (seen.has(field)) continue;
    const unit = unitOf(field, fields);
    unit.forEach((f) => seen.add(f));
    if (unit.every((f) => same(data[f], patch[f]))) continue;
    // Ids that lead to one record only ever come together, never go.
    if (field === 'also') {
      out.also = [...new Set([...(data.also ?? []), ...(patch.also ?? [])])];
      continue;
    }
    // The later of two datings holds.
    if (field === 'as_of' && data.as_of >= patch.as_of) continue;
    if (field === 'as_of') {
      out.as_of = patch.as_of ?? data.as_of;
      continue;
    }
    // A key is only given to what has none.
    if (field === 'key' && !was.key && data.key) continue;
    // Two who both packed the socks agree, whoever ticked first.
    if (field === 'ticked' && data.ticked && patch.ticked) continue;
    if (unit.every((f) => same(data[f], was[f]))) for (const f of unit) out[f] = patch[f];
    else clashes.push(unit);
  }
  return { data: clean(out), clashes };
}
