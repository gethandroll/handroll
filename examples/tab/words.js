// The words around the numbers, one place for each thing said about people and money.
import { money } from './money.js';
import { LOG, isMade } from './merge.js';
import { isDay } from './rules.js';

const plural = new Intl.PluralRules('en');
export const count = (n, one, many = `${one}s`) => `${n.toLocaleString()} ${plural.select(n) === 'one' ? one : many}`;
export const listed = (names) => new Intl.ListFormat('en-GB').format(names);
export const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

// ---- days ----

/** The day it is where this phone is, as YYYY-MM-DD. */
export const dayOf = (time) => {
  const d = new Date(time);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const utc = (day) => new Date(`${day}T00:00Z`);
const format = (options) => new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', ...options });
/** A day in words: today, yesterday, "Tue 3 Jun", with its year when that is another. */
export function dayWords(day, today) {
  if (!isDay(day)) return day ? `${day}, which is no day` : 'No date';
  const ago = Math.round((utc(today) - utc(day)) / 86_400_000);
  if (ago === 0) return 'Today';
  if (ago === 1) return 'Yesterday';
  return format({ weekday: 'short', day: 'numeric', month: 'short', ...(day.slice(0, 4) !== today.slice(0, 4) && { year: 'numeric' }) }).format(utc(day));
}
export const monthWords = (day) => (isDay(day) ? format({ month: 'long', year: 'numeric' }).format(utc(day)) : 'No date');
export const shortMonth = (day) => format({ month: 'short' }).format(utc(day));
/** A moment, on this phone's clock. */
export const momentWords = (time) => new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', ...(new Date(time).getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) }).format(time);

// ---- entries ----

export const titleOf = ({ kind, data }) => (kind === 'payment' ? 'Payment' : data.what?.trim() || (data.amount < 0 ? 'Money back' : 'Expense with no name'));
/** An amount that may be missing or nonsense, as a record can hold it. It never reads like an amount of some currency when it has none. */
export const amountWords = (data) => {
  if (!Number.isSafeInteger(data.amount)) return 'no amount';
  if (!/^[A-Z]{3}$/.test(data.currency ?? '')) return `${data.amount} of no currency`;
  return money(data.amount, data.currency);
};

/** Why an entry is not counted, and what is odd about it. `name(id)` names a person. */
export function problemWords([what, a, b], { data }, name) {
  switch (what) {
    case 'amount':
      return 'Its amount cannot be counted.';
    case 'zero':
      return 'Its amount is zero.';
    case 'currency':
      return 'It does not say which currency it is in.';
    case 'rate':
      return `It is in ${a}, and there is no rate to ${b}.`;
    case 'who':
      return 'It names somebody who is not in this tab.';
    case 'self':
      return 'Somebody pays themselves.';
    case 'nopayer':
      return 'It does not say who paid.';
    case 'twice':
      return `It names ${name(a)} twice.`;
    case 'payers':
      return Number.isFinite(a) ? `What was paid adds up to ${money(a, data.currency)}, not ${amountWords(data)}.` : 'It does not say what each of them paid.';
    case 'left':
      return b === 'percent' ? `The percentages come to ${(10_000 - a) / 100}%.` : `The parts add up to ${money(data.amount - a, data.currency)}, not ${amountWords(data)}.`;
    case 'split':
      return { nobody: 'It does not say who it was for.', below: `The part of ${name(b)} is below zero.`, over: 'What some owe on top comes to more than the whole.', noshares: 'Nobody has a share in it.' }[a] ?? 'It does not say how it is split.';
    case 'date':
      return a ? `Its date, ${a}, is no day. It is counted all the same.` : 'It has no date. It is counted all the same.';
    default:
      return 'Something in it does not add up.';
  }
}

export const HOW = { equal: 'equally', exact: 'by amounts', shares: 'by shares', percent: 'by percent', adjust: 'equally, with more or less for some' };

// ---- what happened ----

/** One line of a record's log, or of its making, as a sentence without its subject: "changed Dinner from … to …". */
function deed(record, { by, fields, was }, now, name, account) {
  const { kind } = record;
  const own = kind === 'expense' ? titleOf({ kind, data: { ...now, what: was.what ?? now.what } }) : kind === 'payment' ? `the payment from ${name(now.from)} to ${name(now.to)}` : (was.name ?? now.name);
  if (fields.includes('removed')) return now.removed ? `deleted ${own}${now.amount ? `, ${amountWords(now)}` : ''}` : `put back ${own}`;
  if (fields.includes('moved_out')) return now.moved_out ? `said that ${own} moved out` : `said that ${own} is back`;
  if (fields.includes('account')) return now.account === by ? `joined as ${own}` : now.account ? `gave ${own} the account ${account(now.account)}` : `gave ${own} no account`;
  const said = [];
  const before = { ...now, ...was };
  if (fields.includes('amount') || fields.includes('currency')) said.push(`changed ${own} from ${amountWords({ ...before })} to ${amountWords(now)}`);
  const also = [
    ['what', () => `now “${now.what ?? 'no name'}”`],
    ['name', () => `now “${now.name}”`],
    ['date', () => `moved to ${isDay(now.date) ? format({ day: 'numeric', month: 'short', year: 'numeric' }).format(utc(now.date)) : 'no day'}`],
    ['payers', () => 'who paid'],
    ['split', () => 'how it is split'],
    ['rate', () => 'the rate'],
    ['from', () => 'who paid'],
    ['to', () => 'who got it'],
    ['note', () => (now.note ? 'the note' : 'the note taken out')],
    ['archived', () => (now.archived ? 'put away' : 'brought back')],
    ['not_same', () => 'said to be another than one like it'],
  ]
    .filter(([field]) => fields.includes(field))
    .map(([, words]) => words());
  if (!said.length) return `changed ${own}: ${listed(also)}`;
  return also.length ? `${said[0]}, and ${listed(also)}` : said[0];
}

/** Whether a record was not entered in this app: nobody but the owner has an agent here, and the app's own first line is missing. */
export const fromOutside = (record) => !record.created_by && !isMade(record.data.log?.[0]);

/**
 * Everything that happened in a tab, newest first: `{at, by, words, record, outside, until}`, `by` an account as records name
 * it. Handroll signs what an agent writes as its owner, so the one is told from the other here: what is entered in this app
 * leaves a line in the log, and what has none is `outside`, the owner's or their agent's. For a change nobody can say more
 * than that it was made by the time of the last (`until`).
 */
export function historyOf(records, name, account = String) {
  const out = [];
  for (const record of records) {
    let now = record.data;
    const log = now.log ?? [];
    const made = isMade(log[0]);
    // Each write is a version, and each of this app's a line.
    if (log.length < LOG && record.version > log.length + (made ? 0 : 1)) out.push({ at: record.updated, by: 'owner', words: `changed ${record.kind === 'expense' || record.kind === 'payment' ? titleOf(record) : now.name} from outside this app`, record, outside: true, until: true });
    for (const line of log.slice(made ? 1 : 0).reverse()) {
      const at = Date.parse(line.at);
      out.push({ at: Number.isNaN(at) ? record.updated : at, by: line.by, words: deed(record, line, now, name, account), record });
      now = { ...now, ...Object.fromEntries(line.fields.map((field) => [field, line.was[field]])) };
    }
    const words = {
      tab: () => `opened ${now.name}`,
      person: () => `added ${now.name}`,
      expense: () => `added ${titleOf({ kind: 'expense', data: now })}, ${amountWords(now)}`,
      payment: () => `recorded that ${name(now.from)} paid ${name(now.to)} ${amountWords(now)}`,
    }[record.kind]();
    out.push({ at: record.created, by: record.created_by ?? 'owner', words, record, outside: fromOutside(record) });
  }
  return out.sort((a, b) => b.at - a.at);
}
