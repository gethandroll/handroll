// A tab taken out of the app: a summary to send, and a table for a spreadsheet.
import { money, plainAmount } from './money.js';
import { settle } from './rules.js';
import { amountWords, count, dayOf, problemWords, titleOf } from './words.js';

/** The summary as text: who gets back and who owes, the fewest payments that settle it, and what is not counted. */
export function summary(sheet, names, now = Date.now()) {
  const { currency, balance, entries, look, spent, tab } = sheet;
  const name = (id) => names.get(id) ?? 'somebody';
  const say = (n) => money(n, currency);
  const counted = entries.filter((e) => !e.problem);
  const missing = look.filter((e) => e.problem);
  const payments = settle(balance);
  const open = [...balance].filter(([, n]) => n).sort((a, b) => b[1] - a[1]);
  return [
    `${tab.data.name}, ${new Intl.DateTimeFormat(undefined, { dateStyle: 'long' }).format(now)}`,
    `${say(spent)} spent, ${count(counted.length, 'entry', 'entries')}`,
    '',
    ...(open.length ? open.map(([id, n]) => (n > 0 ? `${name(id)} gets back ${say(n)}` : `${name(id)} owes ${say(-n)}`)) : ['Everyone is settled up.']),
    ...(payments.length ? ['', 'To settle up:', ...payments.map((p) => `${name(p.from)} pays ${name(p.to)} ${say(p.amount)}`)] : []),
    ...(missing.length ? ['', 'Not counted:', ...missing.map((e) => `${titleOf(e.record)}, ${amountWords(e.record.data)}: ${problemWords(e.problem, e.record, name)}`)] : []),
  ].join('\n');
}

// A spreadsheet takes text that begins with one of these for a formula.
const cell = (value) => {
  const text = typeof value === 'string' && /^[=+\-@\t\r]/.test(value) ? `'${value}` : String(value ?? '');
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};
/** A number for a spreadsheet, which reads it as one: a class of its own, so that a minus is not taken for a formula. */
const num = (amount, currency) => ({ toString: () => plainAmount(amount, currency) });

/** Every entry as a row, oldest first, with what it does to each person's balance; the last row is the balances. */
export function csv(sheet, names) {
  const { currency, people, entries, balance } = sheet;
  const ids = people.map((p) => p.id);
  const name = (id) => names.get(id) ?? 'somebody';
  const rows = [['Date', 'Type', 'What', 'Amount', 'Currency', 'Rate', `Amount in ${currency}`, 'Paid by', ...ids.map((id) => `${name(id)} (${currency})`), 'Note', 'Not counted because']];
  for (const e of [...entries].reverse()) {
    const { kind, data } = e.record;
    const payers = kind === 'payment' ? [data.from] : (data.payers ?? []).map((p) => p.person);
    rows.push([
      data.date,
      kind === 'payment' ? 'Payment' : data.amount < 0 ? 'Refund' : 'Expense',
      kind === 'payment' ? `${name(data.from)} to ${name(data.to)}` : (data.what ?? ''),
      Number.isSafeInteger(data.amount) && data.currency ? num(data.amount, data.currency) : '',
      data.currency,
      data.rate ? `${data.rate.of} ${data.currency} = ${data.rate.is} ${data.rate.in}` : '',
      e.problem ? '' : num(e.home, currency),
      (data.payers?.length > 1 ? data.payers.map((p) => `${name(p.person)} ${data.currency && Number.isSafeInteger(p.amount) ? plainAmount(p.amount, data.currency) : '?'}`) : payers.map(name)).join(' + '),
      ...ids.map((id) => (e.problem ? '' : num((e.paid.get(id) ?? 0) - (e.owed.get(id) ?? 0), currency))),
      data.note,
      e.problem ? problemWords(e.problem, e.record, name) : '',
    ]);
  }
  rows.push(['', 'Balance', '', '', '', '', '', '', ...ids.map((id) => num(balance.get(id), currency)), '', '']);
  // The mark in front tells a spreadsheet that the letters are UTF-8.
  return `\ufeff${rows.map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`;
}
export const fileName = (tab, ending) => `${(tab.data.name.normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '') || 'tab').toLowerCase()}-${dayOf(Date.now())}.${ending}`;
