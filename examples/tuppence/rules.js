// What was spent and what is left, worked out from the records. The list, the calendar, the chart and the bars all read
// `monthOf`, so they cannot disagree.
//
// Two things are not written down as entries but worked out each time: a cost that repeats, from its rule, and what came
// in with a file, from the file's rows. Each has a name of its own, such as `rent:2027-02-28`. To change or drop one of
// them, an entry with that name in `of` stands in for it. So a rent can come only once a month, on however many phones
// the app is opened, and nothing has to run for it.
import { plain, share } from './money.js';

// ---- days, as `2027-02-28` ----

const pad = (n, to = 2) => String(n).padStart(to, '0');
export const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && addDays(s, 0) === s;
const utc = (date) => Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10));
const fromUtc = (ms) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (date, n) => {
  const ms = utc(date) + n * 86_400_000;
  return Number.isFinite(ms) ? fromUtc(ms) : '';
};
export const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / 86_400_000);
/** The day on this phone's wall. */
export const dayOf = (ms) => {
  const d = new Date(ms);
  return `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const lastDay = (year, month) => new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
/** The `day` of the month `n` months after the month of `date`, or that month's last day if it is shorter. */
export function dayInMonth(date, n, day) {
  const m = +date.slice(0, 4) * 12 + +date.slice(5, 7) - 1 + n;
  const [year, month] = [Math.floor(m / 12), m % 12];
  return `${pad(year, 4)}-${pad(month + 1)}-${pad(Math.min(day, lastDay(year, month)))}`;
}
export const weekday = (date) => new Date(utc(date)).getUTCDay();

/** The month `date` falls in when months start on `start`: `{from, to, key}`. The key is its first day. */
export function periodOf(date, start = 1) {
  let from = dayInMonth(date, 0, start);
  if (from > date) from = dayInMonth(date, -1, start);
  return { key: from, from, to: addDays(dayInMonth(from, 1, start), -1) };
}
export const stepPeriod = (period, n, start = 1) => periodOf(dayInMonth(period.from, n, start), start);

// ---- costs that repeat ----

/** The `k`th day of a rule: months are counted from its first, so the 31st comes back after a short month. */
function nth(rule, k) {
  const n = k * Math.max(1, rule.every || 1);
  if (rule.unit === 'day') return addDays(rule.from, n);
  if (rule.unit === 'week') return addDays(rule.from, 7 * n);
  return dayInMonth(rule.from, rule.unit === 'year' ? 12 * n : n, rule.day || +rule.from.slice(8, 10));
}

/** The days a repeat falls on up to `to`, each with the terms in force: `[{due, terms}]`. */
export function dues(repeat, to) {
  const out = [];
  const terms = (repeat.terms ?? []).filter((t) => isDate(t.from)).sort((a, b) => (a.from < b.from ? -1 : 1));
  terms.forEach((rule, i) => {
    const next = terms[i + 1]?.from;
    // A hundred years of days: one from longer ago is no repeat.
    for (let k = 0; k < 40_000; k++) {
      const due = nth(rule, k);
      if (due < rule.from) continue;
      if (due > to || (next && due >= next) || (rule.ends && due > rule.ends) || (repeat.until && due > repeat.until)) break;
      out.push({ due, terms: rule });
    }
  });
  return out;
}
/** The terms of a repeat as they were up to `kept`, a day, and `term` from its own first day on: nothing falls in between. */
export function changedFrom(terms, kept, term) {
  const before = terms.filter((t) => t.from <= kept).sort((a, b) => (a.from < b.from ? -1 : 1));
  const last = before.pop();
  return [...before, ...(last ? [{ ...last, ends: last.ends && last.ends < kept ? last.ends : kept }] : []), term];
}
/** The day of the `n`th time from the start, to end after a number of payments. */
export const lastOf = (rule, n) => nth(rule, Math.max(1, n) - 1);
/** When a repeat comes next, after `date`: the first day that `open` lets through. */
export function nextDue(repeat, date, open = () => true) {
  // Its last terms may begin years from now, and it is looked for a whole round past that.
  const terms = (repeat.terms ?? []).filter((t) => isDate(t.from));
  const from = terms.reduce((last, t) => (t.from > last ? t.from : last), date);
  return dues(repeat, addDays(from, 400 * Math.max(1, ...terms.map((t) => t.every ?? 1)))).find((d) => d.due > date && open(d.due));
}

// ---- the records ----

/**
 * One of each key. Two phones with no signal can both write the first change to the same category; each wrote only what
 * it changed, so the fields are laid over one another, the latest last. `record` is the one to change next.
 */
export function keyed(records) {
  const out = new Map();
  for (const r of [...records].sort((a, b) => a.updated - b.updated || (a.id < b.id ? -1 : 1))) {
    if (typeof r.data.key !== 'string') continue;
    out.set(r.data.key, { ...out.get(r.data.key), ...r.data, record: r.id });
  }
  return out;
}

/** What can be counted: a real day and a whole amount. */
export const sound = (d) => isDate(d.date) && Number.isSafeInteger(d.cents) && ['spent', 'income', 'transfer'].includes(d.type);

/** The fields of an entry that terms, or a row, give it. */
const FIELDS = ['type', 'cents', 'category', 'account', 'to', 'arrived', 'worth', 'foreign', 'parts', 'note'];
export const entryFields = (d) => Object.fromEntries(FIELDS.filter((k) => d[k] !== undefined).map((k) => [k, d[k]]));

/**
 * Every entry there is, with those a repeat makes up to `to`: `{id, of?, record?, data, waiting, by, ...}`, newest first. `id` names it for good;
 * `record` is there when it is a record of its own. `bad` counts what could not be read.
 */
export function ledger({ entries = [], repeats = [], files = [] }, to) {
  const out = [];
  let bad = 0;
  const stands = new Map(); // what stands in for something worked out, the latest if there are two
  for (const r of [...entries].sort((a, b) => a.updated - b.updated || (a.id < b.id ? -1 : 1))) if (r.data.of) stands.set(r.data.of, r);
  const add = (id, data, from) => {
    const r = stands.get(id);
    if (r) stands.delete(id);
    if (r?.data.skip) return;
    // It keeps the name it had, so a change to it does not move it to another place.
    const whole = r ? r.data : data;
    if (!sound(whole)) return void bad++;
    out.push({ id, of: id, record: r?.id, data: whole, waiting: !!(r ?? from.record).pending, by: (r ?? from.record).created_by, at: whole.at ?? 0, ...from.more });
  };
  const seen = new Map(); // each repeat and file by its key, with the day a repeat was ended
  const byAge = (a, b) => a.created - b.created || (a.id < b.id ? -1 : 1);
  for (const record of [...repeats].sort(byAge)) {
    const { key } = record.data;
    if (!key || seen.has(key)) continue;
    seen.set(key, record.data.until);
    // One changed by hand is there however far ahead it is, and is still one of its repeat.
    const far = [...stands.keys()].filter((of) => of.startsWith(`${key}:`)).map((of) => of.slice(key.length + 1)).filter(isDate).sort().at(-1) ?? '';
    for (const { due, terms } of dues(record.data, far > to ? far : to)) if (due <= to || stands.has(`${key}:${due}`)) add(`${key}:${due}`, { ...entryFields(terms), date: due }, { record, more: { repeat: key, due } });
  }
  for (const record of [...files].sort(byAge)) {
    const { key, rows } = record.data;
    if (!key || seen.has(key) || !Array.isArray(rows)) continue;
    seen.set(key);
    rows.forEach((row, i) => add(`${key}:${i}`, row, { record, more: { file: key } }));
  }
  for (const r of entries) {
    if (r.data.of && stands.get(r.data.of) !== r) continue;
    // What stood in for something that is no longer there stands by itself.
    if (r.data.skip) continue;
    // One changed by hand, of a repeat that was ended before its day, does not come either, unless it was paid before the end.
    const [, of, due] = /^(.*):([^:]*)$/.exec(r.data.of ?? '') ?? [];
    const until = seen.get(of);
    if (until && due > until && r.data.date > until) continue;
    if (!sound(r.data)) {
      bad++;
      continue;
    }
    out.push({ id: r.data.of ?? r.id, of: r.data.of, record: r.id, data: r.data, waiting: !!r.pending, by: r.created_by, at: r.data.at ?? r.created });
  }
  out.sort((a, b) => (a.data.date < b.data.date ? 1 : a.data.date > b.data.date ? -1 : b.at - a.at || (a.id < b.id ? 1 : -1)));
  return { all: out, bad };
}

// ---- what an entry counts for ----

/** What an entry comes to in the home currency, or null when nobody said: it is then left out of the totals, and said to be. */
export function homeOf(d, accounts, home) {
  if ((accounts.get(d.account)?.currency || home) === home) return d.cents;
  return d.worth?.currency === home && Number.isSafeInteger(d.worth.cents) ? d.worth.cents : null;
}

/** An entry's amount by category, `[{category, cents}]`, in the currency of `total`. The parts always add up to it. */
export function partsOf(d, total = d.cents) {
  const parts = (d.parts ?? []).filter((p) => Number.isSafeInteger(p?.cents) && p.cents !== 0);
  if (!parts.length) return [{ category: d.category, cents: total }];
  const given = parts.reduce((n, p) => n + p.cents, 0);
  const all = given === d.cents ? parts : [...parts, { category: d.category, cents: d.cents - given }];
  if (total === d.cents) return all;
  const shares = share(Math.abs(total), all.map((p) => Math.abs(p.cents)));
  const mixed = all.some((p) => p.cents < 0 !== d.cents < 0);
  // Parts of both signs do not share out: the first takes what is over.
  if (mixed) return [{ category: all[0].category, cents: total }];
  return all.map((p, i) => ({ category: p.category, cents: shares[i] * (total < 0 ? -1 : 1) }));
}

const bump = (map, key, n) => map.set(key, (map.get(key) ?? 0) + n);

/**
 * One month. Money spent up to today is `spent`; what is dated later is `coming`, and becomes spent on its day. A
 * transfer is in neither. `uncounted` holds what is in another currency with no rate, by currency. With `only`, a test of
 * a category's key, just those parts of the entries are counted.
 */
export function monthOf(all, period, { today, accounts, home, only }) {
  const m = { spent: 0, income: 0, coming: 0, comingIn: 0, byCategory: new Map(), incomeBy: new Map(), comingBy: new Map(), byDay: new Map(), comingDay: new Map(), incomeDay: new Map(), uncounted: new Map(), missing: 0, entries: [] };
  for (const e of all) {
    const d = e.data;
    if (d.date < period.from || d.date > period.to) continue;
    m.entries.push(e);
    if (d.type === 'transfer') continue;
    const later = d.date > today;
    let cents = homeOf(d, accounts, home);
    const parts = partsOf(d, cents ?? d.cents).filter((p) => !only || only(p.category));
    if (only) cents = cents === null ? null : parts.reduce((n, p) => n + p.cents, 0);
    if (cents === null) {
      m.missing++;
      const code = accounts.get(d.account)?.currency || home;
      const its = m.uncounted.get(code) ?? { spent: 0, income: 0 };
      if (!later) its[d.type] += parts.reduce((n, p) => n + p.cents, 0);
      m.uncounted.set(code, its);
      continue;
    }
    if (d.type === 'income') {
      if (later) m.comingIn += cents;
      else {
        m.income += cents;
        bump(m.incomeDay, d.date, cents);
        for (const p of parts) bump(m.incomeBy, p.category, p.cents);
      }
      continue;
    }
    if (later) m.coming += cents;
    else m.spent += cents;
    bump(later ? m.comingDay : m.byDay, d.date, cents);
    for (const p of parts) bump(later ? m.comingBy : m.byCategory, p.category, p.cents);
  }
  return m;
}

/** Amounts by category gathered under the main categories: `[{key, cents, subs: [{key, cents}]}]`, the largest first. */
export function gathered(by, categories) {
  const out = new Map();
  for (const [key, cents] of by) {
    const parent = categories.get(key)?.parent;
    const top = parent && categories.has(parent) ? parent : key;
    const its = out.get(top) ?? { key: top, cents: 0, subs: [] };
    its.cents += cents;
    its.subs.push({ key, cents });
    out.set(top, its);
  }
  for (const its of out.values()) its.subs.sort((a, b) => b.cents - a.cents);
  return [...out.values()].sort((a, b) => b.cents - a.cents);
}

/** What there is to spend in a month: the budget for everything if one is set, else the categories' budgets together. */
export const budgetOf = (settings, categories) => settings.budget || [...categories.values()].reduce((n, c) => n + (c.hidden || c.parent || c.income ? 0 : c.budget || 0), 0);

/** What is in each account today, in its own currency: what it held at the start, and all that went in and out since. */
export function balances(all, accounts, today) {
  const out = new Map([...accounts].map(([key, a]) => [key, a.opening || 0]));
  for (const { data: d } of all) {
    if (d.date > today) continue;
    bump(out, d.account, d.type === 'income' ? d.cents : -d.cents);
    if (d.type === 'transfer') bump(out, d.to, Number.isSafeInteger(d.arrived) ? d.arrived : d.cents);
  }
  return out;
}

// ---- finding ----

const loose = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** The entries that hold every word typed, in the note, a category, an account or the amount. */
export function found(all, text, { categories, accounts, home, category = '', account = '' }) {
  const words = loose(text).split(/\s+/).filter(Boolean);
  const under = (key) => key === category || categories.get(key)?.parent === category;
  return all.filter(({ data: d }) => {
    if (account && d.account !== account && d.to !== account) return false;
    const parts = partsOf(d);
    if (category && !(d.type !== 'transfer' && parts.some((p) => under(p.category)))) return false;
    if (!words.length) return true;
    const names = parts.flatMap((p) => [categories.get(p.category)?.name, categories.get(categories.get(p.category)?.parent)?.name]);
    const hay = loose([d.note, ...names, accounts.get(d.account)?.name, accounts.get(d.to)?.name, d.date, plain(Math.abs(d.cents), accounts.get(d.account)?.currency || home), d.type === 'transfer' ? 'moved' : ''].join(' '));
    return words.every((w) => hay.includes(w.replace(/^[£$€]/, '')));
  });
}

/** What was bought again and again lately, for one tap: `[{note, category, account, cents}]`, the most often first. */
export function usual(all, today, most = 3) {
  const since = addDays(today, -45);
  const count = new Map();
  for (const { data: d, repeat, file } of all) {
    if (d.date < since || d.date > today || d.type !== 'spent' || d.cents <= 0 || repeat || file || d.parts || d.foreign || d.worth) continue;
    const key = [d.cents, d.category, d.account, loose(d.note)].join('|');
    const its = count.get(key) ?? { n: 0, data: d };
    its.n++;
    count.set(key, its);
  }
  return [...count.values()].filter((c) => c.n > 1).sort((a, b) => b.n - a.n).slice(0, most).map((c) => c.data);
}
