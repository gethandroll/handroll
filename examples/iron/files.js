// The log from another app's file, and Iron's own as a file. Two forms are known, each by the names in its first line: one
// row for each set, with a start and an end time, or with a date and a length. Nothing is written here: `readLog` says what
// it found, the person looks at it, and `packed` makes the records.
import { FIELDS, kilos, missing, newKey, numberOf, weightIn } from './rules.js';

/** The rows of a file of values split by commas, semicolons or tabs, quoted or not. */
export function rowsOf(text) {
  text = text.replace(/^\uFEFF/, '');
  const head = text.slice(0, (text.search(/[\r\n]/) + 1 || text.length + 1) - 1);
  const split = [',', ';', '\t'].map((c) => [head.split(c).length, c]).sort((a, b) => b[0] - a[0])[0][1];
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i <= text.length; i++) {
    const c = text[i];
    if (quoted && c !== undefined) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === split || c === '\n' || c === undefined) {
      row.push(cell.replace(/\r$/, ''));
      cell = '';
      if (c !== split) {
        if (row.some(Boolean)) rows.push(row);
        row = [];
      }
    } else cell += c;
  }
  return rows;
}

const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
/** `22 Dec 2025, 07:45`, `Dec 22, 2025, 7:45 AM` or `2025-12-22 07:45:10`, as a time on this device's clock; NaN for anything else. */
export function timeOf(text = '') {
  const t = text.trim();
  let m = /^(\d{4})-(\d\d?)-(\d\d?)(?:[T ]+(\d\d?):(\d\d)(?::(\d\d))?)?/.exec(t);
  if (m && /(Z|[+-]\d\d:?\d\d)$/.test(t)) return Date.parse(t.replace(' ', 'T'));
  let parts = m && [m[1], m[2] - 1, m[3], m[4], m[5], m[6]];
  if (!m && (m = /^(\d\d?)\.? ([a-z]{3})[a-z]*\.?,? (\d{4}),? *(?:(\d\d?):(\d\d)(?::(\d\d))?)? *([ap]m)?/i.exec(t))) parts = [m[3], MONTHS.indexOf(m[2].toLowerCase()), m[1], m[4], m[5], m[6], m[7]];
  if (!m && (m = /^([a-z]{3})[a-z]*\.? (\d\d?),? (\d{4}),? *(?:(\d\d?):(\d\d)(?::(\d\d))?)? *([ap]m)?/i.exec(t))) parts = [m[3], MONTHS.indexOf(m[1].toLowerCase()), m[2], m[4], m[5], m[6], m[7]];
  if (!parts || parts[1] < 0) return NaN;
  const hour = Number(parts[3] ?? 12);
  const half = parts[6]?.toLowerCase();
  return new Date(Number(parts[0]), parts[1], Number(parts[2]), half ? (hour % 12) + (half === 'pm' ? 12 : 0) : hour, Number(parts[4] ?? 0), Number(parts[5] ?? 0)).getTime();
}
/** `1h 5m`, `48min` or a number of seconds, in milliseconds. */
export function lengthOf(text = '') {
  if (/^\d+$/.test(text.trim())) return Number(text) * 1000;
  const of = (unit) => Number(new RegExp(`(\\d+) *${unit}`, 'i').exec(text)?.[1] ?? 0);
  return (of('h') * 3600 + of('m') * 60 + of('s') * 1) * 1000;
}

const plain = (name) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').sort().join(' ');

const TYPES = { w: 'warmup', warmup: 'warmup', 'warm up': 'warmup', d: 'drop', dropset: 'drop', drop: 'drop', f: 'failure', failure: 'failure' };

/**
 * Reads a file. `list` is every exercise Iron knows, `here` the workouts already in the log, `unit` and `far` what a weight
 * and a distance with no unit are in. Gives `{workouts, exercises, known, twice, skipped, unit, from, to, sets}`, or throws
 * an Error that says what is wrong with the file. `unit` is null when the file does not say.
 */
export function readLog(text, { list, here = [], unit = 'kg', far = 'km' }) {
  const [head = [], ...rows] = rowsOf(text);
  const names = head.map((h) => h.trim().toLowerCase().replace(/[\s_]+/g, ' '));
  const col = (...options) => names.findIndex((n) => options.includes(n));
  const at = {
    title: col('title', 'workout name'),
    start: col('start time', 'date'),
    end: col('end time'),
    exact: col('start utc'),
    length: col('duration', 'workout duration', 'duration (sec)'),
    note: col('description', 'workout notes'),
    exercise: col('exercise title', 'exercise name'),
    pair: col('superset id'),
    remark: col('exercise notes', 'notes'),
    type: col('set type', 'set order'),
    weight: names.findIndex((n) => /^weight(\b|$)(?! unit)/.test(n)),
    unit: col('weight unit'),
    reps: col('reps'),
    far: names.findIndex((n) => /^distance(\b|$)(?! unit)/.test(n)),
    farUnit: col('distance unit'),
    seconds: col('duration seconds', 'seconds'),
  };
  if (at.start < 0 || at.exercise < 0 || at.reps < 0) throw new Error('This file has no columns for a date, an exercise and reps. Export your workouts as a CSV file from the other app, and choose that file.');
  const unitIn = (s) => (/lb|pound/i.test(s ?? '') ? 'lb' : /kg|kilo/i.test(s ?? '') ? 'kg' : null);
  const farIn = (s) => (/mi/i.test(s ?? '') ? 'mi' : /km|kilom/i.test(s ?? '') ? 'km' : /\bm\b|met/i.test(s ?? '') ? 'm' : null);
  const headUnit = unitIn(names[at.weight]);
  const stated = headUnit ?? unitIn(rows.find((r) => unitIn(r[at.unit]))?.[at.unit]);
  const byName = new Map();
  for (const e of list) for (const n of new Set([e.name, ...(e.also ?? [])].map(plain))) byName.set(n, [...(byName.get(n) ?? []), e]);

  const found = new Map();
  let skipped = 0;
  for (const row of rows) {
    const cell = (k) => (at[k] < 0 ? '' : (row[at[k]] ?? '').trim());
    // Iron's own file says the moment too, which is the same wherever the clock is set.
    const said = timeOf(cell('start'));
    const start = timeOf(cell('exact')) || said;
    const name = cell('exercise');
    const kind = cell('type').toLowerCase();
    if (kind === 'rest timer' || kind === 'note') continue;
    if (!name || !Number.isFinite(start)) {
      skipped++;
      continue;
    }
    const n = (k, top) => numberOf(cell(k), top) ?? 0;
    const set = { key: newKey(), done: start };
    if (TYPES[kind]) set.type = TYPES[kind];
    const [weight, reps, away, seconds] = [n('weight', 5000), Math.round(n('reps', 10_000)), n('far', 1_000_000), Math.round(n('seconds', 86_400))];
    const farUnit = farIn(names[at.far]) ?? farIn(cell('farUnit')) ?? far;
    if (!weight && !reps && !away && !seconds) {
      skipped++;
      continue;
    }
    if (weight) Object.assign(set, { weight, unit: headUnit ?? unitIn(cell('unit')) ?? unit });
    if (reps) set.reps = reps;
    if (seconds) set.seconds = seconds;
    if (away) set.metres = Math.min(1_000_000, Math.round(away * { km: 1000, mi: 1609.344, m: 1 }[farUnit]));
    const id = `${start} ${cell('title')}`;
    if (!found.has(id)) {
      const end = Number.isFinite(timeOf(cell('end'))) ? timeOf(cell('end')) + start - said : start + lengthOf(cell('length'));
      found.set(id, { stated: cell('start').slice(0, 40), start, end: Math.max(start, end), name: (cell('title') || 'Workout').slice(0, 80), note: cell('note').slice(0, 2000), rows: [] });
    }
    const w = found.get(id);
    const last = w.rows.at(-1);
    if (last?.name === name && last.sets.length < 60) last.sets.push(set);
    else w.rows.push({ name: name.slice(0, 120), pair: cell('pair').slice(0, 60), note: cell('remark').slice(0, 500), sets: [set] });
  }
  if (!found.size) throw new Error('There are no sets in this file.');

  // An exercise the list does not have becomes one of the person's own, and holds what its sets in the file do.
  const fresh = new Map();
  const known = new Set();
  const sample = new Map();
  for (const w of found.values()) for (const r of w.rows) sample.set(r.name, [...(sample.get(r.name) ?? []), ...r.sets]);
  for (const [name, sets] of sample) {
    const has = (f) => sets.some((s) => s[f]);
    const holds = { weight: has('reps') && !has('metres'), body: has('reps') && !has('metres'), assisted: has('reps') && !has('metres'), time: has('seconds') && !has('metres'), distance: has('metres') || has('seconds') };
    const tracks = has('metres') ? 'distance' : /assist/i.test(name) && has('reps') ? 'assisted' : has('reps') ? (has('weight') ? 'weight' : 'body') : 'time';
    // Of two with this name, one can be the person's own from an earlier file, made because the other holds something else.
    const named = byName.get(plain(name)) ?? [];
    const e = named.find((x) => x.tracks === tracks) ?? named.find((x) => holds[x.tracks]);
    if (e) {
      known.add(name);
      fresh.set(name, { exercise: e.id, name: e.name, tracks: e.tracks });
    } else {
      fresh.set(name, { exercise: crypto.randomUUID(), name, tracks, own: true });
    }
  }
  // By the moment, or by what the file says: the same words are another moment where the clock is another.
  const stamps = new Set(here.flatMap(({ data: w }) => [`${Math.floor(w.start / 60_000)} ${w.name}`, ...(w.stated ? [`${w.stated} ${w.name}`] : [])]));
  let twice = 0;
  const workouts = [];
  for (const w of [...found.values()].sort((a, b) => a.start - b.start)) {
    if (stamps.has(`${Math.floor(w.start / 60_000)} ${w.name}`) || stamps.has(`${w.stated} ${w.name}`)) {
      twice++;
      continue;
    }
    const exercises = w.rows.flatMap((r) => {
      const { exercise, name, tracks } = fresh.get(r.name);
      const fields = new Set(['key', 'type', 'done', ...FIELDS[tracks], ...(FIELDS[tracks].includes('weight') ? ['unit'] : [])]);
      const sets = r.sets.map((s) => Object.fromEntries(Object.entries({ ...(['weight', 'assisted'].includes(tracks) && s.reps && { weight: 0, unit }), ...s }).filter(([f]) => fields.has(f)))).filter((s) => !missing(tracks, s));
      // A lift tried and missed has a weight and no reps: it is no set here.
      skipped += r.sets.length - sets.length;
      return sets.length ? [{ key: newKey(), exercise, name, tracks, ...(r.pair && { pair: r.pair }), ...(r.note && { note: r.note }), sets }] : [];
    });
    if (!exercises.length) continue;
    workouts.push({ key: newKey(), name: w.name, stated: w.stated, start: w.start, end: w.end, ...(w.note && { note: w.note }), exercises });
  }
  const used = new Set(workouts.flatMap((w) => w.exercises.map((e) => e.exercise)));
  return {
    workouts,
    exercises: [...fresh.values()].filter((e) => e.own && used.has(e.exercise)),
    known: known.size,
    twice,
    skipped,
    unit: stated,
    sets: workouts.reduce((n, w) => n + w.exercises.reduce((m, e) => m + e.sets.length, 0), 0),
    from: workouts[0]?.start,
    to: workouts.at(-1)?.start,
  };
}

/** The records of a file read: its workouts, many to a record so that years of them are sent in a minute, and its new exercises. */
export function packed(read, source, at) {
  const batch = crypto.randomUUID();
  const history = [];
  let size = Infinity;
  for (const w of read.workouts) {
    const more = JSON.stringify(w).length;
    if (size + more > 90_000) {
      history.push({ batch, source: source.slice(0, 200), at, workouts: [] });
      size = 0;
    }
    history.at(-1).workouts.push(w);
    size += more;
  }
  return { batch, history, exercises: read.exercises.map(({ exercise, name, tracks }) => ({ id: exercise, data: { name, group: tracks === 'distance' ? 'cardio' : 'other', tracks, batch } })) };
}

const quoted = (v) => {
  const s = String(v ?? '');
  // A sheet runs a cell that begins like a formula: a space before it keeps it text.
  const safe = /^[=+\-@\t]/.test(s) && !/^-?\d/.test(s) ? ` ${s}` : s;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};
const stamp = (t) => {
  const d = new Date(t);
  const two = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
};
/** The whole log as a file, a row for each set, in the columns Iron and other gym logs read. */
export function asFile(workouts) {
  const rows = [['title', 'start_time', 'end_time', 'description', 'exercise_title', 'superset_id', 'exercise_notes', 'set_index', 'set_type', 'weight_kg', 'reps', 'distance_km', 'duration_seconds', 'weight_typed', 'start_utc']];
  for (const { data: w } of [...workouts].sort((a, b) => a.data.start - b.data.start))
    for (const e of w.exercises)
      e.sets.forEach((s, i) => {
        if (!s.done) return;
        rows.push([w.name, stamp(w.start), stamp(w.end ?? w.start), w.note, e.name, e.pair, e.note, i, s.type ?? 'normal', s.weight === undefined ? '' : s.unit === 'lb' ? Math.round(kilos(s) * 1000) / 1000 : weightIn(s, 'kg'), s.reps, s.metres === undefined ? '' : s.metres / 1000, s.seconds, s.weight === undefined ? '' : `${s.weight} ${s.unit}`, new Date(w.start).toISOString()]);
      });
  return `\uFEFF${rows.map((r) => r.map(quoted).join(',')).join('\r\n')}\r\n`;
}
