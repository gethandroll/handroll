// Who owes whom. Everything here is worked out anew from the records, the same on every phone and in whatever order they
// arrive: an entry keeps how it was split, never the result. An entry that cannot be right counts for nobody and says
// why, so the balances of a tab always add up to zero.
import { MOST, convert } from './money.js';

/** A number that is the same for the same text everywhere, spread well enough that small changes give far ones. */
function mix(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * Divides a whole amount by weights, `[[person, weight]]`, into whole parts that add up to it exactly. Everyone first gets
 * their part rounded down, and what is left goes out one unit at a time to those who lost most by that. Between equals it
 * is the entry's id (`seed`) that decides: the same on every phone, and another person the next time.
 */
export function divide(total, weights, seed) {
  const all = weights.reduce((sum, [, w]) => sum + BigInt(w), 0n);
  if (!all) return new Map(weights.map(([person]) => [person, 0]));
  const size = BigInt(Math.abs(total));
  const rows = weights.map(([person, w]) => {
    const share = size * BigInt(w);
    return { person, part: Number(share / all), rest: share % all, turn: mix(`${person}:${seed}`) };
  });
  let left = Number(size) - rows.reduce((sum, r) => sum + r.part, 0);
  for (const row of [...rows].sort((a, b) => (a.rest === b.rest ? a.turn - b.turn || (a.person < b.person ? -1 : 1) : a.rest > b.rest ? -1 : 1))) {
    if (left <= 0) break;
    row.part++;
    left--;
  }
  return new Map(rows.map((r) => [r.person, total < 0 ? -r.part || 0 : r.part]));
}

export const WAYS = ['equal', 'exact', 'shares', 'percent', 'adjust'];
const sum = (list) => list.reduce((total, n) => total + n, 0);
const whole = Number.isSafeInteger;

/**
 * How far a split is from being right: `{left}`, what is still to give out (below zero: too much is), or `{odd}`, what is
 * wrong with it. `parts` is `[{person, n}]`. A refund is the same with every amount below zero.
 */
export function check({ amount, split }) {
  const parts = split?.parts ?? [];
  if (!WAYS.includes(split?.how)) return { odd: ['how'] };
  if (!parts.length) return { odd: ['nobody'] };
  const n = parts.map((p) => p.n ?? 0);
  if (split.how !== 'equal' && !n.every(whole)) return { odd: ['how'] };
  const sign = amount < 0 ? -1 : 1;
  const least = (by) => parts.reduce((a, b) => ((b.n ?? 0) * by < (a.n ?? 0) * by ? b : a)).person;
  switch (split.how) {
    case 'exact':
      if (n.some((x) => x * sign < 0)) return { odd: ['below', least(sign)] };
      return { left: amount - sum(n) };
    case 'shares':
      if (n.some((x) => x < 0)) return { odd: ['below', least(1)] };
      return sum(n) ? { left: 0 } : { odd: ['noshares'] };
    case 'percent': {
      if (n.some((x) => x < 0)) return { odd: ['below', least(1)] };
      const left = 10_000 - sum(n);
      // Three times 33.33 is as near to all of it as three equal percentages get.
      return { left: sum(n) && Math.abs(left) < parts.length ? 0 : left };
    }
    case 'adjust': {
      // What is over once everybody's extra is out is divided equally, and nobody's "less" may be more than their part.
      const each = Math.floor(((amount - sum(n)) * sign) / parts.length);
      if (each < 0) return { odd: ['over'] };
      if (n.some((x) => each + x * sign < 0)) return { odd: ['below', least(sign)] };
      return { left: 0 };
    }
    default:
      return { left: 0 };
  }
}

/** The weights that `total` is divided by for a split that is right. */
function weightsOf({ amount, split }, seed) {
  const { how, parts } = split;
  if (how === 'equal') return parts.map((p) => [p.person, 1]);
  if (how !== 'adjust') return parts.map((p) => [p.person, Math.abs(p.n ?? 0)]);
  const rest = divide(amount - sum(parts.map((p) => p.n ?? 0)), parts.map((p) => [p.person, 1]), seed);
  return parts.map((p) => [p.person, Math.abs(rest.get(p.person) + (p.n ?? 0))]);
}

const twice = (ids) => ids.find((id, i) => ids.indexOf(id) !== i);
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Whether text is a day there is: 2026-02-31 is not. */
export const isDay = (text) => {
  if (!DAY.test(text ?? '')) return false;
  const time = Date.parse(`${text}T00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(text);
};

/** The amount in the tab's own currency, or what stands in the way. */
function home(data, currency) {
  const { amount, rate } = data;
  if (!whole(amount) || Math.abs(amount) > MOST) return { problem: ['amount'] };
  if (!data.currency) return { problem: ['currency'] };
  if (data.currency === currency) return { value: amount };
  if (!rate) return { problem: ['rate', data.currency, currency] };
  if (rate.in !== currency) return { problem: ['rate', data.currency, currency] };
  if (![rate.of, rate.is].every((r) => /^\d{1,13}(\.\d{1,9})?$/.test(r) && /[1-9]/.test(r))) return { problem: ['rate', data.currency, currency] };
  const value = convert(amount, data.currency, rate, currency);
  return Math.abs(value) > MOST ? { problem: ['amount'] } : { value };
}

/**
 * One expense or payment made into numbers: `{home, paid, owed, odd}`, two maps from person to an amount in the tab's
 * currency that each add up to `home`; or `{problem}` when it cannot be counted. `odd` is what looks wrong but changes no
 * balance. `has(id)` says whether a person is in the tab.
 */
export function judge(record, currency, has) {
  const { kind, id, data } = record;
  const odd = isDay(data.date) ? null : ['date', data.date];
  const { problem, value } = home(data, currency);
  if (problem) return { problem };
  if (data.amount === 0) return { problem: ['zero'] };
  if (kind === 'payment') {
    if (data.amount < 0) return { problem: ['amount'] };
    if (!has(data.from) || !has(data.to)) return { problem: ['who'] };
    if (data.from === data.to) return { problem: ['self'] };
    return { home: value, paid: new Map([[data.from, value]]), owed: new Map([[data.to, value]]), odd };
  }
  const payers = data.payers ?? [];
  const ids = payers.map((p) => p.person);
  const others = (data.split?.parts ?? []).map((p) => p.person);
  if (!payers.length) return { problem: ['nopayer'] };
  if (![...ids, ...others].every(has)) return { problem: ['who'] };
  const double = twice(ids) ?? twice(others);
  if (double) return { problem: ['twice', double] };
  const amounts = payers.map((p) => p.amount ?? (payers.length === 1 ? data.amount : NaN));
  if (!amounts.every(whole) || amounts.some((a) => a * data.amount < 0)) return { problem: ['payers', NaN] };
  if (sum(amounts) !== data.amount) return { problem: ['payers', sum(amounts)] };
  const { left, odd: wrong } = check(data);
  if (wrong) return { problem: ['split', ...wrong] };
  if (left) return { problem: ['left', left, data.split.how] };
  return {
    home: value,
    // The whole is converted once and then divided, so the parts add up to what the tab counts.
    paid: divide(value, payers.map((p, i) => [p.person, Math.abs(amounts[i])]), id),
    owed: divide(value, weightsOf(data, id), id),
    odd,
  };
}

const live = (r) => !r.data.removed;
const byAge = (a, b) => a.created - b.created || (a.id < b.id ? -1 : 1);

/**
 * All there is to know of one tab, from all the records: its people in the order they came, its entries newest day first,
 * each with what `judge` says, and each person's balance: above zero they get that much back, below zero they owe it.
 */
export function sheet(tab, records) {
  const { currency } = tab.data;
  const mine = records.filter((r) => r.data.tab === tab.id);
  const entries = mine.filter((r) => r.kind === 'expense' || r.kind === 'payment');
  const named = new Set(entries.filter(live).flatMap((r) => [r.data.from, r.data.to, ...(r.data.payers ?? []), ...(r.data.split?.parts ?? [])].map((p) => p?.person ?? p)));
  // Taken out on one phone while another entered something with them: they are still in what they owe.
  const people = mine.filter((r) => r.kind === 'person' && (live(r) || named.has(r.id))).sort(byAge);
  const ids = new Set(people.map((p) => p.id));
  const list = entries
    .filter(live)
    .map((record) => ({ record, ...judge(record, currency, (id) => ids.has(id)) }))
    .sort((a, b) => (dayOf(a.record) < dayOf(b.record) ? 1 : dayOf(a.record) > dayOf(b.record) ? -1 : byAge(b.record, a.record)));
  const balance = new Map(people.map((p) => [p.id, 0]));
  let spent = 0;
  for (const e of list) {
    if (e.problem) continue;
    for (const [id, n] of e.paid) balance.set(id, balance.get(id) + n);
    for (const [id, n] of e.owed) balance.set(id, balance.get(id) - n);
    if (e.record.kind === 'expense') spent += e.home;
  }
  return { tab, currency, people, entries: list, gone: entries.filter((r) => !live(r)), balance, spent, named, look: list.filter((e) => e.problem || e.odd) };
}
const dayOf = (r) => (isDay(r.data.date) ? r.data.date : '');

/** What one entry does to a person's balance. */
export const effect = (entry, person) => (entry.problem ? 0 : (entry.paid.get(person) ?? 0) - (entry.owed.get(person) ?? 0));

/**
 * An entry written down while the phone was still taken for that of `was`, by whoever turned out to hold it: `now`, or null
 * when they have not said who they are in the tab. "You" stood for the wrong one meanwhile. With `mine` nobody was chosen as
 * the payer, so it is put right: `{data}`. Where the wrong one may have been meant as "you" elsewhere, `ask` is true.
 */
export function handOver(kind, data, was, now, mine) {
  if (kind === 'payment') return { data, ask: [data.from, data.to].includes(was) };
  const payers = mine && now ? [{ person: now }] : (data.payers ?? []);
  const parts = data.split?.parts ?? [];
  const has = (list, id) => list.some((p) => p.person === id);
  // An equal split says the same of both when both are in it, or neither. In any other, one part was read as one's own.
  const alike = data.split?.how === 'equal' && has(parts, was) === has(parts, now);
  return { data: { ...data, payers }, ask: has(payers, was) || !alike };
}

/** Names to show, by person: two people called Sam are "Sam" and "Sam (2)", everywhere alike. "You" is whoever looks, so nobody else is. */
export function namesOf(people) {
  const used = new Map([['you', 1]]);
  return new Map(
    people.map((p) => {
      const name = p.data.name?.trim() || 'No name';
      const n = (used.get(name.toLowerCase()) ?? 0) + 1;
      used.set(name.toLowerCase(), n);
      return [p.id, n > 1 ? `${name} (${n})` : name];
    }),
  );
}

// ---- settling up ----

const EXACT = 16; // people looked at in every combination: 65,536 of them

/**
 * The fewest payments that bring every balance to zero: `[{from, to, amount}]`. People whose balances add up to zero among
 * themselves can settle on their own, with one payment less than there are of them, so the fewest payments come from
 * the most such groups. That is found exactly for up to 16 people with a balance, once equal and opposite pairs are out.
 */
export function settle(balance) {
  let open = [...balance].filter(([, n]) => n).sort(([a], [b]) => (a < b ? -1 : 1));
  const out = [];
  // Two who cancel out are always a group of some best answer.
  for (const [id, n] of open) {
    const pair = n > 0 && open.find(([other, m]) => m === -n && !out.some((p) => p.from === other));
    if (pair) out.push({ from: pair[0], to: id, amount: n });
  }
  const done = new Set(out.flatMap((p) => [p.from, p.to]));
  open = open.filter(([id]) => !done.has(id));
  for (const group of open.length <= EXACT ? groups(open) : [open]) out.push(...within(group));
  return out.sort((a, b) => b.amount - a.amount || (a.from + a.to < b.from + b.to ? -1 : 1));
}

/** Divides people into as many groups as possible that each add up to zero. */
function groups(open) {
  const all = 2 ** open.length;
  const total = new Float64Array(all); // of the people in a set, one bit each
  const most = new Int8Array(all); // groups that a set can be taken apart into, one person after another
  const last = new Int8Array(all); // the person taken last on the way to that
  for (let set = 1; set < all; set++) {
    const low = 31 - Math.clz32(set & -set);
    total[set] = total[set ^ (1 << low)] + open[low][1];
    let best = -1;
    for (let i = low; i < open.length; i++) {
      if (!(set & (1 << i)) || most[set ^ (1 << i)] <= best) continue;
      best = most[set ^ (1 << i)];
      last[set] = i;
    }
    most[set] = best + (total[set] === 0 ? 1 : 0);
  }
  const out = [];
  let group = [];
  for (let set = all - 1; set; ) {
    if (total[set] === 0 && group.length) {
      out.push(group);
      group = [];
    }
    group.push(open[last[set]]);
    set ^= 1 << last[set];
  }
  if (group.length) out.push(group);
  return out;
}

/** Settles one group, the one who owes most paying the one who gets most back: each payment brings at least one of them to zero. */
function within(group) {
  const left = new Map(group);
  const out = [];
  const far = (sign) => [...left].reduce((best, [id, n]) => (n * sign > (best ? left.get(best) * sign : 0) ? id : best), null);
  for (let from, to; (from = far(-1)) && (to = far(1)); ) {
    const amount = Math.min(-left.get(from), left.get(to));
    out.push({ from, to, amount });
    left.set(from, left.get(from) + amount);
    left.set(to, left.get(to) - amount);
  }
  return out;
}

// ---- the same thing entered twice ----

const daysApart = (a, b) => Math.abs(Date.parse(`${a}T00:00Z`) - Date.parse(`${b}T00:00Z`)) / 86_400_000;
const author = (r) => r.created_by ?? null;
const payersOf = ({ payers, from, to }) => JSON.stringify(payers ? payers.map((p) => p.person).sort() : [from, to]);
/**
 * The entry that `data` probably repeats: two friends who each write down the same dinner, or each mark the same payment as
 * paid. The same people paid the same amount within a day. Only entries by different accounts are asked about, since one person knows what they entered. `by` is the
 * account that wrote it.
 */
export function twinOf({ kind, id, data, by }, entries) {
  if (!isDay(data.date) || data.removed) return null;
  const said = (a, b) => (a.data.not_same ?? []).includes(b);
  return (
    entries.find(
      ({ record: r }) =>
        r.kind === kind &&
        r.id !== id &&
        !r.data.removed &&
        author(r) !== (by ?? null) &&
        r.data.amount === data.amount &&
        r.data.currency === data.currency &&
        isDay(r.data.date) &&
        daysApart(r.data.date, data.date) <= 1 &&
        payersOf(r.data) === payersOf(data) &&
        !said(r, id) &&
        !said({ data }, r.id),
    )?.record ?? null
  );
}
/** Each pair in a tab that looks like one thing entered twice, the later one first. */
export function twins(entries) {
  const out = [];
  const seen = new Set();
  for (const { record } of entries) {
    if (seen.has(record.id)) continue;
    const twin = twinOf({ ...record, by: author(record) }, entries);
    if (!twin || seen.has(twin.id)) continue;
    seen.add(record.id).add(twin.id);
    out.push(byAge(record, twin) > 0 ? [record, twin] : [twin, record]);
  }
  return out;
}

/** The entries whose words, people, amounts or notes hold every word looked for. */
export function find(entries, text, wordsOf) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  return words.length ? entries.filter((e) => words.every((w) => wordsOf(e).toLowerCase().includes(w))) : entries;
}
