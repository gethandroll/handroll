// An amount is a figure and its currency together, `{currency, cents}`: 1500 is fifteen pounds or fifteen hundred yen, and
// only its currency says which. Whatever types, reads, converts or writes an amount passes it whole. An entry as saved
// leaves out the currencies its accounts already say; `amountsOf` puts them back, and `fieldsOf` leaves them out again.
import { convert } from './money.js';
import { partsOf } from './rules.js';

export const amount = (currency, cents) => ({ currency, cents });
const by = (a, sign) => amount(a.currency, a.cents * sign);

/**
 * The amounts of an entry: `left`, what left its account (or came into it); `paid`, what the till asked, the same unless
 * it was in another currency; `arrived`, in the other account of a transfer; `worth`, in the home currency.
 * `currencyOf` says an account's currency.
 */
export function amountsOf(d, currencyOf) {
  const left = amount(currencyOf(d.account), d.cents);
  return {
    left,
    paid: d.foreign ?? left,
    ...(d.type === 'transfer' && { arrived: amount(currencyOf(d.to), d.arrived ?? d.cents) }),
    ...(d.worth && { worth: d.worth }),
  };
}
/** The fields an entry keeps of its amounts. */
export const fieldsOf = ({ left, paid, arrived, worth }) => ({
  cents: left.cents,
  ...(paid && paid.currency !== left.currency && { foreign: paid }),
  ...(arrived && (arrived.currency !== left.currency || arrived.cents !== left.cents) && { arrived: arrived.cents }),
  ...(worth && worth.currency !== left.currency && { worth }),
});

/** An amount in another currency at the rates given, each worth one unit of `home`; null when a rate is missing. */
function at(a, currency, { rates, home }) {
  const one = (code) => (code === home ? 1 : rates[code]);
  const rate = a.currency === currency ? 1 : one(a.currency) / one(currency);
  return rate > 0 ? amount(currency, convert(a.cents, rate, a.currency, currency)) : null;
}
/** The currency whose rate is missing between two. */
const missing = (a, b, { rates, home }) => [a, b].find((code) => code !== home && !(rates[code] > 0));

/**
 * The rest of an entry's amounts from what was `paid`, in the currencies of its accounts: `left`, `arrived` (or null for
 * no transfer) and whether it is to have a `worth`. What was typed for one of them is in `given` and stands. An entry that
 * is changed gives the amounts it `was`: between the same two currencies its own rate goes on, so an amount that did not
 * change comes out as it went in. But where the figure there was only what the rates make of it, they are asked again: it
 * was rounded, and a cent that came to a penny is no rate. Else the rates decide. `need` is the currency of a rate that is missing; a missing worth
 * needs none, for such an entry is counted apart.
 */
export function workedOut({ paid, left, arrived = null, worth = true, given = {}, was = null, rates = {}, home }) {
  const book = { rates, home };
  const from = (name, base, currency, wasBase) => {
    if (given[name]) return given[name];
    const old = was?.[name];
    const rated = base.currency === currency ? base : at(base, currency, book);
    if (old?.currency !== currency || wasBase?.currency !== base.currency || !wasBase.cents) return rated;
    if (base.cents === wasBase.cents) return old;
    if (rated && currency !== base.currency && at(wasBase, currency, book).cents === old.cents) return rated;
    return amount(currency, convert(old.cents, base.cents / wasBase.cents, currency, currency));
  };
  const out = { paid, left: from('left', paid, left, was?.paid) };
  if (!out.left) return { ...out, need: missing(paid.currency, left, book) };
  if (arrived) {
    out.arrived = from('arrived', out.left, arrived, was?.left);
    if (!out.arrived) return { ...out, need: missing(left, arrived, book) };
  } else if (worth && left !== home) {
    const its = from('worth', paid, home, was?.paid) ?? from('worth', out.left, home, was?.left);
    if (its) out.worth = its;
  }
  return out;
}

/** The parts of a split entry as they were paid, in the currency of the till: `[{category, cents}]`. */
export const paidParts = (d) => (d.parts ? partsOf(d, d.foreign?.cents ?? d.cents) : null);
/**
 * Parts typed in the currency of the till, as parts of what left the account. Those of an entry whose amounts did not
 * change stay to the last unit what they were: sharing out and back again could move one.
 */
export function leftParts(parts, { paid, left }, d) {
  if (paid.currency === left.currency) return parts;
  const old = d && paidParts(d);
  if (old && d.cents === left.cents && old.length === parts.length && d.parts.length === parts.length && old.every((p, i) => p.cents === parts[i].cents)) return parts.map((p, i) => ({ category: p.category, cents: d.parts[i].cents }));
  return partsOf({ cents: paid.cents, parts }, left.cents);
}

/** An entry with every amount the other way round: money back is typed without its minus. */
export const turned = (d) => ({
  ...d,
  cents: -d.cents,
  ...(d.foreign && { foreign: by(d.foreign, -1) }),
  ...(d.worth && { worth: by(d.worth, -1) }),
  ...(d.arrived !== undefined && { arrived: -d.arrived }),
  ...(d.parts && { parts: d.parts.map((p) => ({ ...p, cents: -p.cents })) }),
});
