// What the app knows, worked out once whenever a record changes, and the few ways to change one.
import { handroll } from '/_handroll/client.js';
import { convert, guessCurrency, money } from './money.js';
import { workedOut } from './amounts.js';
import * as R from './rules.js';
import { createStore, patched } from './store.js';

const NAME = 'tuppence.';
/** What this phone keeps for itself. With no storage it forgets, and all else works. */
export const local = {
  get(name, or) {
    try {
      return JSON.parse(localStorage.getItem(NAME + name)) ?? or;
    } catch {
      return or;
    }
  },
  set(name, value) {
    try {
      localStorage.setItem(NAME + name, JSON.stringify(value));
    } catch {}
  },
};

const CATEGORIES = [
  { key: 'groceries', name: 'Groceries', picture: 'basket', ink: 8 },
  { key: 'eating', name: 'Eating out', picture: 'food', ink: 0 },
  { key: 'transport', name: 'Transport', picture: 'bus', ink: 5 },
  { key: 'bills', name: 'Bills', picture: 'bolt', ink: 4 },
  { key: 'home', name: 'Home', picture: 'house', ink: 6 },
  { key: 'fun', name: 'Fun', picture: 'ticket', ink: 2 },
  { key: 'health', name: 'Health', picture: 'heart', ink: 3 },
  { key: 'other', name: 'Other', picture: 'shapes', ink: 9 },
  { key: 'coffee', name: 'Coffee', parent: 'eating', picture: 'cup' },
  { key: 'lunch', name: 'Lunch', parent: 'eating', picture: 'sandwich' },
  { key: 'takeaway', name: 'Takeaway', parent: 'eating', picture: 'bag' },
  { key: 'fares', name: 'Fares', parent: 'transport', picture: 'ticket' },
  { key: 'fuel', name: 'Fuel', parent: 'transport', picture: 'fuel' },
  { key: 'taxi', name: 'Taxi', parent: 'transport', picture: 'taxi' },
  { key: 'rent', name: 'Rent', parent: 'bills', picture: 'key' },
  { key: 'energy', name: 'Energy', parent: 'bills', picture: 'bolt' },
  { key: 'phone', name: 'Phone', parent: 'bills', picture: 'phone' },
  { key: 'salary', name: 'Salary', income: true, picture: 'case', ink: 7 },
  { key: 'gift', name: 'Gift', income: true, picture: 'gift', ink: 2 },
  { key: 'income', name: 'Other income', income: true, picture: 'coins', ink: 5 },
].map((c, i) => ({ order: i * 10, ...c }));
const ACCOUNTS = [
  { key: 'card', name: 'Card', picture: 'card', order: 0, ink: 5 },
  { key: 'cash', name: 'Cash', picture: 'cash', order: 10, ink: 8 },
];

/** Everything the screens draw. */
export const S = {
  today: R.dayOf(Date.now()),
  settings: {}, home: guessCurrency(navigator.language), start: 1,
  categories: new Map(), accounts: new Map(), all: [], bad: 0, repeats: [], files: [],
  period: null, // the month on screen; null is this one
  people: [], me: null,
  queued: 0, live: true, failure: null, signedOut: false, lost: local.get('lost', []),
};

/** Handroll's answer to who is asking, read to its end: a request whose body is left unread stays open. */
async function live() {
  try {
    const res = await fetch('/api/me', { cache: 'no-store', signal: AbortSignal.timeout(6000) });
    const body = await res.json().catch(() => null);
    if (body?.people) Object.assign(S, { people: body.people, me: body.me?.id ?? null });
    S.live = res.status < 500;
    return res.ok;
  } catch {
    return (S.live = false);
  }
}

/** As `handroll.records.create`, but under the id the store gave with the tap: however often it is sent, it is made once. */
async function create(kind, id, data) {
  let res;
  try {
    res = await fetch('/api/records', { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': id }, body: JSON.stringify({ kind, data, id }) });
  } catch {
    throw Object.assign(new Error('There is no connection.'), { status: 0, code: 'offline' });
  }
  const answer = await res.json().catch(() => null);
  if (res.status === 202) return { record: { id, kind, data, version: 1, created: answer.at, updated: answer.at, deleted: null, pending: true }, queued: true };
  if (!res.ok) throw Object.assign(new Error(), { message: `HTTP ${res.status}` }, answer?.error, { status: res.status });
  return answer;
}

let draw = () => {};
let asked = false;
let dirty = true;
/** Draws again, once for all that changed together. */
export function redraw() {
  if (asked) return;
  asked = true;
  queueMicrotask(() => {
    asked = false;
    work();
    draw();
  });
}
export const onDraw = (fn) => (draw = fn);
const changed = (error) => {
  S.failure = error ?? null;
  dirty = true;
  redraw();
};

// What was refused, kept on the phone with what was typed until the person has seen to it. Every open window shows the one
// list, so it is read again before it is changed; and only the person whose save it was sees it, on a phone two share.
const keptLost = () => local.get('lost', S.lost);
const lose = (list) => (local.set('lost', (S.lost = list.slice(-20))), redraw());
export const lost = () => S.lost.filter((l) => !l.by || l.by === S.me);
const lostNew = (id) => keptLost().find((l) => l.op?.do === 'create' && l.op.id === id);
export const isLost = (id) => S.lost.some((l) => l.op?.id === id);
export function wordsOf({ op, why }) {
  const d = op?.data ?? op?.patch;
  const what = d?.cents !== undefined ? ` (${money(d.cents, currencyOf(d.account))}${d.note ? `, ${d.note}` : ''})` : '';
  return why === null ? `Something you changed was deleted on another phone meanwhile${what}.` : `A change was not saved${what}: ${why}`;
}
/** It can be saved again, if there is still something to save it to. */
export const canRetry = ({ op }) => !!op && (op.do === 'create' || !!store.get(op.kind, op.id));
export function retry(id) {
  const op = keptLost().find((l) => l.id === id)?.op;
  forgetLost(id);
  if (!op) return; // another window has seen to it
  if (op.do === 'create') store.create(op.kind, op.data);
  else if (op.do === 'patch') store.patch(op.kind, op.id, op.patch);
  else store.remove(op.kind, op.id);
}
export const forgetLost = (id) => lose(keptLost().filter((l) => l.id !== id));
addEventListener('storage', (e) => e.key === `${NAME}lost` && ((S.lost = keptLost()), redraw()));

export const store = createStore(handroll, {
  create,
  kinds: ['setting', 'account', 'category', 'repeat', 'file', 'entry'],
  changed,
  trouble: (error, op) =>
    lose([...keptLost(), { id: crypto.randomUUID(), by: S.me, why: error.code === 'gone' ? null : error.message, ...(op && { op: { do: op.do, kind: op.kind, id: op.id, data: op.data, patch: op.patch } }) }]),
  live,
  storage: (() => {
    try {
      return localStorage;
    } catch {
      return null;
    }
  })(),
  locks: navigator.locks,
  heard: (fn) => addEventListener('storage', (e) => fn(e.key)),
});

const { patch, remove: drop } = store;
/** A change to something new that was refused is made to what is kept of it, for there is nothing else to change. */
store.patch = (kind, id, with_) => {
  const l = lostNew(id);
  if (l) lose(keptLost().map((x) => (x.id === l.id ? { ...x, op: { ...x.op, data: patched(x.op.data, with_) } } : x)));
  else patch(kind, id, with_);
};
store.remove = (kind, id) => {
  const l = lostNew(id);
  if (l) forgetLost(l.id);
  else drop(kind, id);
};
const make = store.create;
store.create = (kind, data) => {
  if (kind !== 'setting' && !S.settings.currency && !local.get('seen', null)) local.set('seen', S.home);
  return make(kind, data);
};

/** Built in, with what was changed of them, and what the person made; in their order. */
function named(builtin, records) {
  const own = R.keyed(records);
  const out = new Map(builtin.map((b) => [b.key, { ...b, ...own.get(b.key) }]));
  for (const [key, v] of own) if (!out.has(key)) out.set(key, { name: 'No name', ...v });
  return new Map([...out].sort(([, a], [, b]) => (a.order ?? 1e6) - (b.order ?? 1e6) || (a.name < b.name ? -1 : 1)));
}

let horizon = '';
function work() {
  const today = R.dayOf(Date.now());
  if (today !== S.today) {
    S.today = today;
    dirty = true;
  }
  const shown = S.period?.to ?? '';
  const to = [R.addDays(today, 62), shown].sort().at(-1);
  if (!dirty && to <= horizon) return;
  dirty = false;
  horizon = to;
  S.settings = R.keyed(store.all('setting')).get('settings') ?? {};
  const seen = local.get('seen', null); // the currency of what was first saved here, until it is written down
  S.home = S.settings.currency || seen || guessCurrency(navigator.language);
  S.start = Math.min(31, Math.max(1, S.settings.month_start || 1));
  S.categories = named(CATEGORIES, store.all('category'));
  for (const c of S.categories.values()) {
    const top = S.categories.get(c.parent);
    c.ink ??= top?.ink ?? 9;
  }
  S.accounts = named(ACCOUNTS, store.all('account'));
  const entries = store.all('entry');
  S.repeats = store.all('repeat').filter((r) => Array.isArray(r.data.terms) && r.data.terms.length);
  S.files = store.all('file');
  const { all, bad } = R.ledger({ entries, repeats: S.repeats, files: S.files }, to);
  S.all = all;
  S.bad = bad;
  // An account or a category that only an entry names still counts, and shows.
  for (const { data: d } of all) {
    for (const key of [d.account, d.type === 'transfer' ? d.to : d.account]) if (!S.accounts.has(key)) S.accounts.set(key, { key, name: key || 'No account', picture: 'bank', ink: 9, stray: true });
    if (d.type === 'transfer') continue;
    for (const { category } of R.partsOf(d)) if (!S.categories.has(category)) S.categories.set(category, { key: category, name: category || 'No category', picture: 'tag', ink: 9, income: d.type === 'income', stray: true });
  }
  if (S.period) S.period = R.periodOf(R.addDays(S.period.from, 14), S.start);
  // Amounts mean nothing without their currency, so what a person saved first fixes it: the one they had before them. A
  // phone that only reads fixes nothing, for its guess is its own.
  if (seen && S.settings.currency) local.set('seen', null);
  else if (seen && store.settled()) setting({ currency: seen });
}

export const period = () => S.period ?? R.periodOf(S.today, S.start);
export const isNow = () => period().key === R.periodOf(S.today, S.start).key;
export function show(p) {
  S.period = p && p.key !== R.periodOf(S.today, S.start).key ? p : null;
  redraw();
}
const memo = { all: null };
/** A month as every screen shows it. */
export function month(p = period()) {
  if (memo.all !== S.all || memo.today !== S.today) Object.assign(memo, { all: S.all, today: S.today, months: new Map() });
  if (!memo.months.has(p.key)) memo.months.set(p.key, R.monthOf(S.all, p, S));
  return memo.months.get(p.key);
}
export const currencyOf = (account) => S.accounts.get(account)?.currency || S.home;
export const nameOf = (key) => S.categories.get(key)?.name ?? (key || 'No category');
export const fullName = (key) => (S.categories.get(key)?.parent ? `${nameOf(S.categories.get(key).parent)}, ${nameOf(key)}` : nameOf(key));
export const accountName = (key) => S.accounts.get(key)?.name ?? (key || 'No account');
export const offered = (map, test = () => true) => [...map.values()].filter((x) => !x.hidden && !x.stray && test(x));
export const spending = () => offered(S.categories, (c) => !c.income && !c.parent);
export const incomes = () => offered(S.categories, (c) => c.income && !c.parent);
export const subsOf = (key) => offered(S.categories, (c) => c.parent === key);
export const defaultAccount = () => {
  // The one used last today; on another day the one most used lately, so one evening paid in cash does not stick.
  const { key, day } = local.get('account', {}) ?? {};
  if (day === S.today && S.accounts.has(key) && !S.accounts.get(key).hidden) return key;
  const count = new Map();
  for (const { data: d, repeat } of S.all) if (d.type === 'spent' && !repeat && d.date <= S.today && d.date >= R.addDays(S.today, -60)) count.set(d.account, (count.get(d.account) ?? 0) + 1);
  const all = offered(S.accounts);
  return [...all].sort((a, b) => (count.get(b.key) ?? 0) - (count.get(a.key) ?? 0))[0]?.key ?? 'card';
};

// ---- changing things ----

const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ''));
/** Changes a category, an account or the settings: on the record there is, or on a first one that holds only the change. */
function change(kind, map, key, patch) {
  const record = map.get(key)?.record;
  if (record && store.get(kind, record)) store.patch(kind, record, patch);
  // An empty field is a change too: Coffee under nothing, where it was built in under Eating out.
  else store.create(kind, { key, ...patch });
}
/** Every figure among the settings is in the home currency, so the first of them says which that is. */
export const setting = (patch) => change('setting', new Map([['settings', S.settings]]), 'settings', { ...(!S.settings.currency && { currency: S.home }), ...patch });
export const setCategory = (key, patch) => change('category', S.categories, key, patch);
export const setAccount = (key, patch) => change('account', S.accounts, key, patch);

const byId = (id) => S.all.find((e) => e.id === id);
/** Saves a new entry. Gives what takes it back. */
export function add(data) {
  const id = store.create('entry', clean({ at: Date.now(), ...data }));
  local.set('account', { key: data.account, day: S.today });
  return { id, undo: () => store.remove('entry', id) };
}
/** Changes an entry to `data`, whole. One that was worked out gets an entry to stand in for it. Gives what puts it back. */
export function edit(entry, data) {
  const next = clean(data);
  const now = byId(entry.id) ?? entry;
  if (!now.record) {
    const id = store.create('entry', { ...next, at: now.at || Date.now(), of: now.id });
    return () => store.remove('entry', id);
  }
  const old = store.get('entry', now.record)?.data ?? now.data;
  const patch = {};
  for (const k of new Set([...Object.keys(old), ...Object.keys(next)])) if (!['at', 'of', 'skip'].includes(k) && JSON.stringify(old[k]) !== JSON.stringify(next[k])) patch[k] = next[k] ?? null;
  // The amount, its parts and what it is worth are one thing: they are never put together from two phones.
  if (['cents', 'parts', 'worth', 'foreign', 'account', 'arrived'].some((k) => k in patch)) for (const k of ['cents', 'parts', 'worth', 'foreign', 'account', 'arrived']) if (k in old || k in next) patch[k] = next[k] ?? null;
  if (!Object.keys(patch).length) return () => {};
  store.patch('entry', now.record, patch);
  return () => store.patch('entry', now.record, Object.fromEntries(Object.keys(patch).map((k) => [k, old[k] ?? null])));
}
/** Deletes an entry; one that was worked out is dropped by an entry that says so. Gives what brings it back. */
export function remove(entry) {
  const now = byId(entry.id) ?? entry;
  if (now.of && (now.repeat || now.file)) {
    if (now.record) return store.patch('entry', now.record, { skip: true }), () => store.patch('entry', now.record, { skip: null });
    const id = store.create('entry', { type: now.data.type, cents: now.data.cents, date: now.data.date, of: now.id, skip: true });
    return () => store.remove('entry', id);
  }
  const { data } = store.get('entry', now.record) ?? now;
  store.remove('entry', now.record);
  return () => store.create('entry', data);
}

/** The amounts of an entry from what was paid, at the person's own rates (`workedOut`); `to` is the other account of a transfer. */
export const amountsFor = (paid, account, { to, given, was } = {}) => workedOut({ paid, left: currencyOf(account), arrived: to ? currencyOf(to) : null, given, was, rates: S.settings.rates ?? {}, home: S.home });

/** Who saved an entry, when more than one person is in the app. */
export const authorOf = (e) => {
  if (S.people.length < 2) return '';
  const id = e.waiting ? S.me : (e.by ?? null);
  return id === S.me ? 'you' : (S.people.find((p) => p.id === id)?.name ?? 'someone who left');
};

// ---- words for days ----

const formats = new Map();
const day = (date, options) => {
  const key = JSON.stringify(options);
  if (!formats.has(key)) formats.set(key, new Intl.DateTimeFormat(undefined, { ...options, timeZone: 'UTC' }));
  return formats.get(key).format(new Date(`${date}T00:00Z`));
};
export const say = {
  day: (date) => (date === S.today ? 'Today' : date === R.addDays(S.today, -1) ? 'Yesterday' : date === R.addDays(S.today, 1) ? 'Tomorrow' : say.date(date)),
  date: (date) => day(date, { weekday: 'short', day: 'numeric', month: 'short', ...(date.slice(0, 4) !== S.today.slice(0, 4) && { year: 'numeric' }) }),
  short: (date) => day(date, { day: 'numeric', month: 'short' }),
  letter: (date) => day(date, { weekday: 'narrow' }),
  weekday: (date) => day(date, { weekday: 'long' }),
  month: (p, style = 'long') => day(p.from.slice(8) === '01' ? p.from : R.addDays(p.from, 14), { month: style, ...(style === 'long' && p.from.slice(0, 4) !== S.today.slice(0, 4) && { year: 'numeric' }) }),
  range: (p) => (p.from.slice(8) === '01' ? '' : `${say.short(p.from)} to ${say.short(p.to)}`),
  count: (n, one, many) => `${new Intl.NumberFormat().format(n)} ${new Intl.PluralRules('en').select(n) === 'one' ? one : many}`,
};
export const yesterday = () => R.addDays(S.today, -1);
/** What an amount in another currency comes to at a rate. */
export const worthAt = (cents, rate, code) => convert(cents, rate, code, S.home);
/** Runs `fn` once what was just changed is on the screen's side. */
export const settled = (fn) => queueMicrotask(() => queueMicrotask(fn));
export const step = (n) => R.stepPeriod(period(), n, S.start);
export const isNewDay = () => R.dayOf(Date.now()) !== S.today;
