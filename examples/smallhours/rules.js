// What Small Hours knows about its records, with no page and no network: what each tap does to an entry, how two
// phones' taps meet, and how time adds up. Every time is a moment in unix milliseconds, so a length is a subtraction
// and is right over midnight and over a change of the clocks. Only days and clock readings ask the phone's time zone.

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;

// ---- entries ----

/** Feeds at the breast and sleeps run from a start to an end. Everything else happens at one moment. */
export const timed = (d) => d.type === 'sleep' || (d.type === 'feed' && d.how === 'breast');
export const running = (d) => timed(d) && d.end === undefined;

/**
 * Milliseconds nursed on one side, or both, with the side still running counted to `now`. Of a feed that names no side, as an
 * agent may write one, all that is known is its start and its end.
 */
export function nursed(d, now, side) {
  if (!side && d.end !== undefined && [d.left, d.right, d.side].every((v) => v === undefined)) return Math.max(0, d.end - d.start);
  const live = d.since !== undefined ? Math.max(0, now - d.since) : 0;
  const left = (d.left ?? 0) + (d.side === 'left' ? live : 0);
  const right = (d.right ?? 0) + (d.side === 'right' ? live : 0);
  return side === 'left' ? left : side === 'right' ? right : left + right;
}

/** How long an entry lasted: a feed's time at the breast without its pauses, a sleep's from start to end. */
export const lasted = (d, now) => (d.type === 'sleep' ? Math.max(0, (d.end ?? now) - d.start) : timed(d) ? nursed(d, now) : 0);

/** The nursing timer's side closed at `at`, its minutes added up. */
function closed(d, at) {
  if (d.since === undefined) return d;
  const { since, ...rest } = d;
  return { ...rest, [d.side]: (d[d.side] ?? 0) + Math.max(0, at - since) };
}

/** When the nursing timer was last tapped. A tap keeps the one it was made on as `seen`, to tell whether it still is. */
export const mark = (d) => Math.max(d.since ?? 0, d.paused ?? 0);

/**
 * What a tap does to an entry, or the entry itself when it does nothing. A tap says what was meant ("stopped at 3:05",
 * "it began at 2:40"), never what the timer becomes, so it can be made on what the other phone saved meanwhile, and made
 * twice with the result of once.
 */
export function apply(d, op) {
  if (op.do === 'start') return op.only && d.start !== op.was ? d : moved(d, op.at, op.grow);
  if (op.do === 'set') return tidy(d, set(d, op));
  if (op.do === 'merge') return tidy(d, { ...merged(d, op.with), ...op.fields });
  // Taken back only while everything the tap changed is as it left it.
  if (op.do === 'back') return holds(d, op.from) ? tidy(d, { ...d, ...op.to }) : d;
  if (!running(d)) return d;
  // The other phone has tapped the timer since: this tap was about what is over. One made on the timer as it is always
  // counts, though the two phones' clocks differ.
  if (op.at < mark(d) && op.seen !== mark(d)) return d;
  const at = Math.max(op.at, d.start, mark(d));
  if (op.do === 'stop') return { ...closed(d, at), end: at };
  if (op.do === 'pause') return d.since === undefined ? d : { ...closed(d, at), paused: at };
  if (op.do === 'side') {
    if (d.since !== undefined && d.side === op.side) return d;
    const { paused, ...rest } = closed(d, at);
    return { ...rest, side: op.side, since: at };
  }
  return d;
}

function set(d, op) {
  const next = { ...d, ...op.fields };
  if (d.how !== 'breast' || !('left' in op.fields || 'right' in op.fields)) return next;
  // Minutes typed for a finished feed say nothing of one that goes on again.
  if (running(d)) return { ...next, left: d.left, right: d.right };
  if (!next[next.side]) next.side = next.right ? 'right' : 'left';
  next.end = Math.min(d.start + (next.left ?? 0) + (next.right ?? 0), Math.max(op.at ?? Infinity, d.start));
  return next;
}

/** `next` without the fields that are empty, or `d` itself when it is the same. An entry never ends before it began. */
function tidy(d, next) {
  for (const [k, v] of Object.entries(next)) if (v === null || v === undefined) delete next[k];
  if (next.end !== undefined && next.end < next.start) next.end = next.start;
  return same(d, next) ? d : next;
}
const holds = (d, fields) => Object.entries(fields).every(([k, v]) => (d[k] ?? null) === (v ?? null));

/** Whether an entry a tap does nothing to is as the tap wanted it. If not, the other parent has changed it since. */
export function met(d, op) {
  if (op.do === 'start') return d.start === op.at;
  if (op.do === 'set') return holds(d, op.fields);
  if (op.do === 'back') return holds(d, op.to);
  if (op.do === 'stop') return d.end === op.at;
  if (op.do === 'pause') return running(d) && d.since === undefined;
  if (op.do === 'side') return running(d) && d.since !== undefined && d.side === op.side;
  return true;
}

/** Whether the other parent has changed the very fields a tap changes, to something else. The later one stands. */
export const crossed = (d, op) => {
  const wants = op.do === 'start' ? { start: op.at } : (op.fields ?? {});
  const from = op.do === 'start' ? { start: op.was } : (op.from ?? {});
  return Object.keys(from).some((k) => (d[k] ?? null) !== (from[k] ?? null) && (d[k] ?? null) !== (wants[k] ?? null));
};

/**
 * An entry with its start moved. A feed at the breast that was going on (`grow`) gets the time on the side it began with,
 * also when the other parent has finished it since. A finished one moves whole, its minutes as they were.
 */
export function moved(d, start, grow = false) {
  if (d.type !== 'feed' || d.how !== 'breast') return tidy(d, { ...d, start });
  if (!running(d) && !grow) return tidy(d, { ...d, start, end: d.end + start - d.start });
  const next = { ...d, start: Math.min(start, d.end ?? Infinity) };
  const first = d.first ?? d.side;
  const had = d[first] ?? 0;
  const longer = d.start - next.start;
  next[first] = Math.max(0, had + longer) || undefined;
  const cut = -longer - had; // what the side's own minutes could not give
  if (cut > 0 && d.since !== undefined && d.side === first) next.since = d.since + cut;
  if (next.since < next.start) next.since = next.start;
  return tidy(d, next);
}

/**
 * The taps a form makes: what was changed in it, each as what it means. `form` is `{start, end, fields}`, with the fields
 * it holds, `end` left out for a feed at the breast and for a timer it leaves running.
 */
export function edits(was, form, now) {
  const ops = [];
  if (form.start !== was.start) ops.push({ do: 'start', at: form.start, was: was.start, grow: running(was) });
  if (form.end !== undefined && running(was)) ops.push({ do: 'stop', at: form.end, seen: mark(ops.reduce(apply, was)) });
  const fields = {};
  if (form.end !== undefined && !running(was) && form.end !== was.end) fields.end = form.end;
  for (const [k, v] of Object.entries(form.fields)) if ((v ?? null) !== (was[k] ?? null)) fields[k] = v ?? null;
  // Wet and dirty are one answer: half of one parent's and half of the other's would be a third.
  if ('wet' in fields || 'dirty' in fields) Object.assign(fields, { wet: form.fields.wet ?? null, dirty: form.fields.dirty ?? null });
  if (Object.keys(fields).length) ops.push({ do: 'set', fields, from: pick(was, fields), at: now });
  return ops;
}
const pick = (d, fields) => Object.fromEntries(Object.keys(fields).map((k) => [k, d[k] ?? null]));

/** Whether two entries hold the same: no field of an entry is a list or an object. */
export const same = (a, b) => {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].every((k) => a[k] === b[k]);
};

/** The tap that takes a tap on `d` back, on what the entry is by then. */
export function undoing(d, op) {
  const next = apply(d, op);
  if (op.do === 'start') {
    const back = { do: 'start', at: d.start, was: next.start, grow: op.grow, only: true };
    if (same(apply(next, back), d)) return back;
  }
  const changed = Object.fromEntries([...new Set([...Object.keys(d), ...Object.keys(next)])].filter((k) => d[k] !== next[k]).map((k) => [k, true]));
  // Done finishes what the tap was about, and leaves the fields the tap changed as they were.
  if (op.do === 'side' || op.do === 'pause') changed.end = true;
  return { do: 'back', from: pick(next, changed), to: pick(d, changed) };
}

/** Beyond this a number is no moment, and no clock can show it. */
const LAST = 8.64e15;
const real = (d) => [d.start, d.end, d.since, d.paused].every((t) => t === undefined || Math.abs(t) < LAST);

/**
 * Who logged an entry: an id, null for the owner, or undefined when nobody can say. The server says so of what it has.
 * Until then it is who held the phone at the tap, who need not be who holds it now.
 */
export const authorOf = ({ record, by }) => (record ? (record.created_by ?? null) : by);

/**
 * The log as this phone shows it: what the server has, with the taps it has not taken made on top. An entry is known by its
 * record's id, and by nothing it says of itself: two an agent wrote can say the same. Newest start first.
 */
export function view(records, ops, kind = 'entry') {
  const by = new Map();
  for (const r of records) if (r.kind === kind && !r.deleted) by.set(r.id, { key: r.id, record: r, data: r.data, waiting: false });
  for (const op of ops) {
    if (op.kind !== kind) continue;
    const e = by.get(op.id);
    const more = { waiting: true, refused: !!(op.refused || e?.refused) };
    if (op.do === 'create') {
      if (!e) by.set(op.id, { key: op.id, record: null, by: op.by, data: op.data, ...more });
    } else if (op.do === 'restore') by.set(op.id, { key: op.id, record: op.record, data: op.record.data, ...more });
    else if (op.do === 'remove') {
      // One the server would not delete is still there.
      if (!op.refused) by.delete(op.id);
    } else if (e) by.set(op.id, { ...e, data: apply(e.data, op), ...more });
  }
  return [...by.values()].filter((e) => real(e.data)).sort((a, b) => b.data.start - a.data.start || (a.key < b.key ? 1 : -1));
}

/** An entry that has begun, by this phone's clock and a little: the other phone's may be ahead by that. An agent can write down a dose for tomorrow. */
export const begun = (e, now) => e.data.start <= now + 2 * MINUTE;

/** The timers of one sort still running, the earliest first: two parents can each have started one. */
export const timers = (entries, type) => entries.filter((e) => e.data.type === type && running(e.data)).sort((a, b) => a.data.start - b.data.start);

// ---- the same thing logged twice ----

const SAME_NAPPY = 5 * MINUTE;
const SAME_BOTTLE = 10 * MINUTE;

/**
 * Pairs that look like one thing two people logged, [the earlier, the later]. A person decides: two nappies in five
 * minutes do happen. Sleeps and feeds at the breast overlap or do not, whoever logged them.
 */
export function doubles(entries, now) {
  const found = [];
  const byStart = [...entries].sort((a, b) => a.data.start - b.data.start);
  const last = {};
  for (const e of byStart) {
    const d = e.data;
    const sort = d.type === 'feed' ? d.how : d.type;
    const p = last[sort];
    if (p) {
      const gap = d.start - p.data.start;
      const [one, other] = [authorOf(e), authorOf(p)];
      const two = one !== undefined && other !== undefined && one !== other;
      if (timed(d) ? d.start < (p.data.end ?? now) : two && ((sort === 'nappy' && gap <= SAME_NAPPY) || (sort === 'bottle' && gap <= SAME_BOTTLE))) found.push([p, e]);
    }
    // Of two that overlap, the one that ends last is the one the next can overlap.
    if (!p || !timed(d) || (d.end ?? Infinity) >= (p.data.end ?? Infinity)) last[sort] = e;
  }
  return found;
}

/** What two entries of one thing disagree on, that only a person can say: an amount, or the milk. */
export const differ = (a, b) => ['ml', 'milk'].some((k) => a[k] !== undefined && b[k] !== undefined && a[k] !== b[k]);

/** The earlier of a pair with what the later one knows. The later one is then removed. */
export function merged(a, b) {
  const next = { ...a };
  for (const k of ['ml', 'milk', 'text']) next[k] ??= b[k];
  if (b.wet) next.wet = true;
  if (b.dirty) next.dirty = true;
  const ends = [a.end, b.end].filter((t) => t !== undefined);
  if (timed(a) && ends.length) {
    const end = Math.max(...ends);
    Object.assign(next, closed(a, end), { note: next.note, end });
    delete next.since;
  }
  // Both phones timed the same feed: the longer of the two on each side.
  if (a.how === 'breast') for (const side of ['left', 'right']) if ((b[side] ?? 0) > (next[side] ?? 0)) next[side] = b[side];
  if (b.note && !a.note?.includes(b.note)) next.note = a.note ? `${a.note}. ${b.note}` : b.note;
  return next;
}

// ---- days and totals ----

/** The midnight a moment's day began at, on this phone's clock. */
export function dayStart(t) {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}
/** The start of the day `n` days on. It counts days and not 24 hours: a day the clocks change on has 23 or 25. */
export function addDays(t, n) {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime();
}

/** The stretches asleep between two moments, cut to them and joined where they overlap: a baby sleeps once at a time. */
export function sleeps(entries, from, to, now) {
  const cut = entries
    .filter((e) => e.data.type === 'sleep')
    .map((e) => [Math.max(from, e.data.start), Math.min(to, e.data.end ?? now)])
    .filter(([a, b]) => b > a)
    .sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const [a, b] of cut) {
    const p = out.at(-1);
    if (p && a <= p[1]) p[1] = Math.max(p[1], b);
    else out.push([a, b]);
  }
  return out;
}

/**
 * What happened from one moment to another. Sleep is cut at both, so a night is shared between its two days. A feed is
 * counted once, whole, where it began.
 */
export function totals(entries, from, to, now) {
  const t = { feeds: 0, ml: 0, nursing: 0, solids: 0, wet: 0, dirty: 0, nappies: 0, pumped: 0, sleep: 0 };
  for (const { data: d } of entries) {
    if (d.start < from || d.start >= to) continue;
    if (d.type === 'feed') {
      t.feeds++;
      if (d.how === 'bottle') t.ml += d.ml ?? 0;
      if (d.how === 'breast') t.nursing += nursed(d, now);
      if (d.how === 'solids') t.solids++;
    }
    if (d.type === 'nappy') {
      t.nappies++;
      if (d.wet) t.wet++;
      if (d.dirty) t.dirty++;
    }
    if (d.type === 'pump') t.pumped += d.ml ?? 0;
  }
  for (const [a, b] of sleeps(entries, from, to, now)) t.sleep += b - a;
  return t;
}

/**
 * The answer to "when was the last one": the entry, whether its timer is running, and the time to say. That is how long
 * it has run, how long the baby has been awake, or how long ago it began. The last sleep is the one that ended last: a nap
 * noted inside a longer sleep woke nobody.
 */
export function glance(entries, type, now) {
  const on = timers(entries, type)[0];
  if (on) return { entry: on, on: true, ms: lasted(on.data, now) };
  const of = entries.filter((e) => e.data.type === type);
  const entry = type === 'sleep' ? of.reduce((a, b) => (a && a.data.end >= b.data.end ? a : b), undefined) : of[0];
  return { entry, on: false, ms: entry && now - (type === 'sleep' ? entry.data.end : entry.data.start) };
}
export const lastSide = (entries) => entries.find((e) => e.data.type === 'feed' && e.data.how === 'breast')?.data.side;

// ---- millilitres and ounces ----

export const ML_PER_OZ = 29.5735;
/** An amount is kept in millilitres and shown in the phone's unit, everywhere: to 5 ml or a tenth of an ounce, no finer. */
export const toMl = (n, unit) => (unit === 'oz' ? Math.round(n * ML_PER_OZ * 10) / 10 : Math.round(n));
export const fromMl = (ml, unit) => (unit === 'oz' ? Math.round((ml / ML_PER_OZ) * 10) / 10 : Math.round(ml));
/** What a person typed: "120", "4.5" or "4,5". Null when it is not an amount. */
export function amount(text) {
  const n = Number(String(text).trim().replace(',', '.'));
  return String(text).trim() && Number.isFinite(n) && n > 0 && n <= 2000 ? n : null;
}

/** The bottle sizes to offer: the last four different ones given, filled up from common round ones. */
export function sizes(entries, unit) {
  const out = [];
  const add = (ml) => {
    const n = fromMl(ml, unit);
    if (n > 0 && out.length < 4 && !out.includes(n)) out.push(n);
  };
  for (const { data: d } of entries) if (d.type === 'feed' && d.how === 'bottle' && d.ml) add(d.ml);
  for (const n of unit === 'oz' ? [2, 3, 4, 5] : [60, 90, 120, 150]) if (out.length < 4 && !out.includes(n)) out.push(n);
  return out.sort((a, b) => a - b);
}

// ---- words and clock readings ----

/** "2 h 05", "14 min": a length of time in words short enough to read half asleep. */
export function length(ms) {
  const m = Math.floor(Math.max(0, ms) / MINUTE);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
}
/** A running timer to the second: "4:07", "1:04:07". */
export function ticking(ms) {
  const s = Math.floor(Math.max(0, ms) / 1000);
  const pad = (n) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  return `${h ? `${h}:${pad(Math.floor(s / 60) % 60)}` : Math.floor(s / 60)}:${pad(s % 60)}`;
}

const two = (n) => String(n).padStart(2, '0');
/** A moment as a date and time field holds it, on this phone's clock. */
export function toField(t) {
  const d = new Date(t);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`;
}
/**
 * The moment a date and time field means. A field left as it was keeps its moment to the second. In the hour that comes
 * twice when the clocks go back a reading means two moments: the first, unless that is before `after`.
 */
export function fromField(text, was, after) {
  if (was !== undefined && toField(was) === text) return was;
  const t = new Date(text).getTime();
  if (Number.isNaN(t)) return null;
  if (after !== undefined && t < after && toField(t + HOUR) === text) return t + HOUR;
  return t;
}

/** Whether the screen is dark at a time of day: from eight in the evening to seven in the morning. */
export const night = (t) => {
  const h = new Date(t).getHours();
  return h >= 20 || h < 7;
};

// ---- a file to keep ----

const cell = (v) => {
  let s = String(v ?? '');
  // A spreadsheet runs a cell that starts with one of these as a formula.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};
/** The log as a spreadsheet file, oldest first, with clock readings and lengths in minutes. */
export function csv(entries, unit, nameOf, now) {
  const minutes = (ms) => (ms ? Math.round(ms / MINUTE) : '');
  const at = (t) => (t === undefined ? '' : toField(t).replace('T', ' '));
  const rows = [...entries].reverse().map((e) => {
    const d = e.data;
    const what = d.type === 'feed' ? d.how : d.type === 'nappy' ? [d.wet && 'wet', d.dirty && 'dirty'].filter(Boolean).join(' and ') : (d.text ?? '');
    const time = timed(d);
    return [d.type, what, at(d.start), time ? at(d.end) : '', time ? minutes(lasted(d, now)) : '', minutes(d.left), minutes(d.right), d.ml === undefined ? '' : fromMl(d.ml, unit), d.milk, d.type === 'feed' && d.text ? [d.text, d.note].filter(Boolean).join('. ') : d.note, nameOf(e)];
  });
  return [['Type', 'What', 'Start', 'End', 'Minutes', 'Left minutes', 'Right minutes', `Amount (${unit})`, 'Milk', 'Note', 'Logged by'], ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
}
