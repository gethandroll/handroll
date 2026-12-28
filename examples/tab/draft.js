// What is being filled in, before it is an entry. A draft holds the words as they were typed, so it survives a refresh and an
// app that was closed, and `compile` says at any moment what it comes to and what is still missing.
import { convert, money, plainAmount, readAmount, readNumber, readRate } from './money.js';
import { check, isDay, judge } from './rules.js';

const MINUS = { minus: true };

/** An empty form. Its entry's id is made now: the odd penny shown here is then the one that will be saved. */
export const blank = (kind, tab, currency, more = {}) => ({
  kind,
  tab,
  id: crypto.randomUUID(),
  amount: '',
  currency,
  what: '',
  date: null, // today, whichever day that is when it is saved
  note: '',
  refund: false,
  payer: null, // whoever fills it in
  payers: null, // when more than one paid: what each did
  how: 'equal',
  follows: null, // of several who paid, the one whose part is what is left
  in: null, // everyone who has not moved out; else those it was for
  n: { exact: {}, shares: {}, percent: {}, adjust: {} },
  rate: { by: 'one', text: '' },
  from: null,
  to: null,
  ...more,
});

/** The form filled in from a record, to change it. */
export function draftOf(record, separator) {
  const { kind, data } = record;
  const { currency, rate, split = {}, payers = [] } = data;
  const show = (n) => plainAmount(Math.abs(n), currency, separator);
  const draft = blank(kind, data.tab, currency, { id: record.id, amount: show(data.amount), what: data.what ?? '', date: data.date, note: data.note ?? '', refund: data.amount < 0, from: data.from, to: data.to, before: data });
  if (payers.length > 1) draft.payers = Object.fromEntries(payers.map((p) => [p.person, show(p.amount ?? 0)]));
  else draft.payer = payers[0]?.person ?? null;
  if (split.how) {
    draft.how = split.how;
    draft.in = Object.fromEntries(split.parts.map((p) => [p.person, true]));
    const sign = data.amount < 0 ? -1 : 1;
    const text = { exact: show, adjust: (n) => (n ? plainAmount(n * sign, currency, separator) : ''), shares: String, percent: (n) => hundredths(n, separator), equal: null }[split.how];
    if (text) draft.n[split.how] = Object.fromEntries(split.parts.map((p) => [p.person, text(p.n ?? 0)]));
  }
  if (rate) {
    const local = (r) => r.replace('.', separator);
    if (rate.of === '1') draft.rate = { by: 'one', text: local(rate.is) };
    else if (rate.is === '1') draft.rate = { by: 'home', text: local(rate.of) };
    else if (rate.of === plainAmount(Math.abs(data.amount), currency)) draft.rate = { by: 'all', text: local(rate.is) };
    else draft.rate = { by: 'kept', text: '', kept: rate };
  }
  return draft;
}
export const hundredths = (n, separator) => plainAmount(n, 'USD', separator).replace(/[.,]?0+$/, '') || '0';

const REASONS = {
  empty: 'Enter an amount.',
  number: 'That is not an amount.',
  minus: 'Leave out the minus. If it went the other way, swap the two.',
  large: 'That is more than an entry can hold.',
};
/**
 * What to say of an amount that cannot be used as typed: `{text, choices}`, a choice being what to put in the field, or for
 * the amount of the entry (`whole`) what to change in the draft. `refund` is that amount without its minus.
 */
function amountTrouble(read, currency, separator, whole = false, refund = null) {
  if (read.ask) return { text: read.ask.length > 1 ? 'Which one is it?' : 'Is it this?', choices: read.ask.map((a) => [money(a, currency), plainAmount(a, currency, separator)]) };
  if (read.error === 'currency') return { text: `That is in ${read.currency}, and this is in ${currency}.`, choices: whole ? [[`Change it to ${read.currency}`, { currency: read.currency, amount: read.rest }]] : [] };
  if (read.error === 'minus' && refund) return { text: 'Did the money come back?', choices: [['Yes, money came back', { refund: true, amount: refund }], ['No', { amount: refund }]] };
  if (read.error === 'decimals') return { text: `Too many figures after the point for ${currency}.` };
  return { text: REASONS[read.error] ?? 'Enter an amount above zero.' };
}

function rateOf({ rate }, amount, currency, home, separator) {
  if (rate.by === 'kept') return { rate: rate.kept };
  if (rate.by === 'all') {
    const read = readAmount(rate.text, home, { separator });
    if (!(read.amount > 0)) return { trouble: read.error === 'empty' ? { text: `Enter what it came to in ${home}.` } : amountTrouble(read, home, separator) };
    return { rate: { of: plainAmount(amount, currency), is: plainAmount(read.amount, home), in: home } };
  }
  const read = readRate(rate.text, separator);
  if (read.ask) return { trouble: { text: 'Which one is it?', choices: read.ask.map((r) => [new Intl.NumberFormat(undefined, { maximumFractionDigits: 9 }).format(r), r.replace('.', separator)]) } };
  if (!read.rate) return { trouble: { text: read.error === 'empty' ? 'Enter the rate, or what it came to in all.' : 'That is not a rate.' } };
  return { rate: rate.by === 'one' ? { of: '1', is: read.rate, in: home } : { of: read.rate, is: '1', in: home } };
}

/**
 * What a draft comes to. `ctx` is `{home, ids, away, me, today, separator, near}`: the tab's currency, the people it can name and
 * those of them who moved out, the one who is filling it in, the day, and the currencies used in the tab. Gives `{data, amount, worth, home, owed, errors, left, unpaid}`: `data` only when nothing is
 * wrong; `worth` the amount at the rate; `home` and `owed` as `judge` has them; `errors` by field, each `{text, choices,
 * person}`; `left` and `unpaid` what is still to give out, in the split and
 * among those who paid; `payers` what each of them paid, as typed or as it follows.
 */
export function compile(draft, { home, ids, away = new Set(), me, today, separator, near = [] }) {
  const { kind, currency, how } = draft;
  const errors = {};
  const sign = draft.refund ? -1 : 1;
  const read = readAmount(draft.amount, currency, { separator, near });
  const amount = read.amount > 0 ? read.amount : null;
  if (!amount) errors.amount = amountTrouble(read, currency, separator, true, kind === 'expense' && draft.amount.replace(/[-−–]/g, ''));
  const data = { tab: draft.tab, date: draft.date ?? today, amount: amount * sign, currency, note: draft.note.trim() || null, rate: null };
  if (!isDay(data.date)) errors.date = { text: 'Choose a day.' };
  if (currency !== home) {
    const { rate, trouble } = rateOf(draft, amount ?? 0, currency, home, separator);
    if (rate) data.rate = rate;
    else errors.rate = trouble;
  }
  const out = { errors, amount };
  if (amount && data.rate) out.worth = convert(amount, currency, data.rate, home);
  /** The numbers typed beside people, `{person: whole number}`; what cannot be read is an error of that person's. */
  const typed = (texts, reads, field) =>
    ids
      .filter((id) => String(texts[id] ?? '').trim())
      .map((person) => {
        const one = reads(String(texts[person]));
        if (one.trouble) errors[field] ??= { ...one.trouble, person };
        return { person, n: one.n ?? 0 };
      });
  const asMoney = (options) => (text) => {
    const one = readAmount(text, currency, { separator, near, ...options });
    return one.amount === undefined ? { trouble: amountTrouble(one, currency, separator) } : { n: one.amount };
  };

  if (kind === 'payment') {
    Object.assign(data, { from: draft.from, to: draft.to });
    if (!ids.includes(draft.from) || !ids.includes(draft.to)) errors.who = { text: 'Choose who paid whom.' };
    else if (draft.from === draft.to) errors.who = { text: 'Choose two different people.' };
  } else {
    data.what = draft.what.trim() || null;
    if (draft.payers) {
      out.payers = { ...draft.payers };
      // The one whose part nobody has typed paid what the others did not.
      if (draft.follows) {
        out.payers[draft.follows] = '';
        const others = typed(out.payers, asMoney(), 'payers').reduce((sum, p) => sum + p.n, 0);
        if (amount > others) out.payers[draft.follows] = plainAmount(amount - others, currency, separator);
      }
      const paid = typed(out.payers, asMoney(), 'payers').filter((p) => p.n);
      data.payers = paid.length === 1 && paid[0].n === amount ? [{ person: paid[0].person }] : paid.map((p) => ({ person: p.person, amount: p.n * sign }));
      out.unpaid = (amount ?? 0) - paid.reduce((sum, p) => sum + p.n, 0);
      if (out.unpaid || !paid.length) errors.payers ??= { left: out.unpaid };
    } else {
      const payer = draft.payer ?? me;
      if (ids.includes(payer)) data.payers = [{ person: payer }];
      else errors.payers = { text: draft.refund ? 'Choose who got it.' : 'Choose who paid.' };
    }
    const chosen = ids.filter((id) => (draft.in ? draft.in[id] : !away.has(id)));
    let parts;
    if (how === 'equal') parts = chosen.map((person) => ({ person }));
    else if (how === 'exact') parts = typed(draft.n.exact, asMoney(), 'split').filter((p) => p.n);
    else if (how === 'adjust') {
      const more = new Map(typed(draft.n.adjust, asMoney(MINUS), 'split').map((p) => [p.person, p.n]));
      parts = chosen.map((person) => ({ person, n: more.get(person) ?? 0 }));
    } else {
      const decimals = how === 'percent' ? 2 : 0;
      const reads = (text) => {
        const { ways, error, sure } = readNumber(text.replace('%', ''), decimals, separator);
        if (error || ways[0].minus || sure === false || ways[0].whole.length > 5) return { trouble: { text: how === 'percent' ? 'Enter a percentage, like 33.33.' : 'Shares are whole numbers: for one and a half to one, 3 and 2.' } };
        return { n: Number(ways.at(-1).whole + ways.at(-1).part.padEnd(decimals, '0')) };
      };
      const texts = how === 'shares' ? Object.fromEntries(ids.map((id) => [id, draft.n.shares[id] ?? (chosen.includes(id) ? '1' : '0')])) : draft.n.percent;
      parts = typed(texts, reads, 'split').filter((p) => p.n);
    }
    const signed = (n) => (how === 'exact' || how === 'adjust' ? n * sign || 0 : n);
    data.split = { how, parts: parts.map((p) => (how === 'equal' ? p : { person: p.person, n: signed(p.n) })) };
    const { left, odd } = parts.length || how === 'equal' ? check(data) : { left: how === 'percent' ? 10_000 : how === 'exact' ? data.amount : 0, odd: how === 'shares' ? ['noshares'] : null };
    out.left = how === 'percent' ? left : left * sign;
    if (left) errors.split ??= { left: out.left };
    if (odd) errors.split ??= { text: { nobody: 'Choose who it was for.', noshares: 'Give somebody a share.', below: 'that leaves a part below zero.', over: 'What some owe on top comes to more than the whole.' }[odd[0]] ?? 'This split does not work.', person: odd[1] };
  }
  // What each one owes, as soon as the amount and the split are right: it does not wait for the rest of the form.
  if (amount && !errors.split && !errors.rate) {
    const one = judge({ kind, id: draft.id, data: { ...data, date: today, payers: [{ person: ids[0] }], ...(errors.who && { from: ids[0], to: ids[1] }) } }, home, (id) => ids.includes(id));
    if (!one.problem) Object.assign(out, { home: one.home, owed: one.owed });
    else if (one.problem[0] === 'amount') errors.amount ??= { text: REASONS.large };
  }
  if (!Object.keys(errors).length) out.data = data;
  return out;
}
