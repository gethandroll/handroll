// Money as whole numbers of a currency's smallest unit: pence, cents, yen. No sum here ever passes through a fraction.

/** Where each currency is used, for a first guess from the phone's language. */
const USED = {
  USD: 'US EC SV PR', EUR: 'AT BE CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK', GBP: 'GB', AUD: 'AU', BRL: 'BR', CAD: 'CA', CHF: 'CH LI', CLP: 'CL', CNY: 'CN',
  COP: 'CO', CZK: 'CZ', DKK: 'DK', HKD: 'HK', HUF: 'HU', IDR: 'ID', ILS: 'IL', INR: 'IN', ISK: 'IS', JPY: 'JP', KRW: 'KR', KWD: 'KW', MAD: 'MA', MXN: 'MX', MYR: 'MY', NGN: 'NG',
  NOK: 'NO', NZD: 'NZ', PHP: 'PH', PKR: 'PK', PLN: 'PL', RON: 'RO', SAR: 'SA', SEK: 'SE', SGD: 'SG', THB: 'TH', TRY: 'TR', TWD: 'TW', UAH: 'UA', VND: 'VN', ZAR: 'ZA', AED: 'AE',
  BGN: 'BG', EGP: 'EG', KES: 'KE', PEN: 'PE', ARS: 'AR',
};
export const CURRENCIES = Object.keys(USED);
export function guessCurrency(language) {
  let region;
  try {
    region = new Intl.Locale(language).maximize().region;
  } catch {}
  return CURRENCIES.find((c) => USED[c].split(' ').includes(region)) ?? 'USD';
}
export const isCurrency = (code) => /^[A-Z]{3}$/.test(code ?? '');

const digitsOf = new Map();
/** How many decimals a currency has: 2 for the pound, 0 for the yen, 3 for the Kuwaiti dinar. */
export function digits(currency) {
  if (!digitsOf.has(currency)) {
    let n = 2;
    try {
      n = new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits;
    } catch {}
    digitsOf.set(currency, n);
  }
  return digitsOf.get(currency);
}

/** The amount as plain decimal text, `-12.50`, for a file or a field. */
export function plain(cents, currency) {
  const n = digits(currency);
  const s = String(Math.abs(cents)).padStart(n + 1, '0');
  return `${cents < 0 ? '-' : ''}${n ? `${s.slice(0, -n)}.${s.slice(-n)}` : s}`;
}

const formats = new Map();
/** The amount as the person writes money. `plus` puts a + before what came in; `short` leaves out .00. */
export function money(cents, currency, { plus = false, short = false } = {}) {
  const n = short && cents % 10 ** digits(currency) === 0 ? 0 : digits(currency);
  const key = `${currency} ${n} ${plus}`;
  if (!formats.has(key)) {
    const options = { minimumFractionDigits: n, maximumFractionDigits: n, signDisplay: plus ? 'exceptZero' : 'negative' };
    let f;
    try {
      f = new Intl.NumberFormat(undefined, { style: 'currency', currency, currencyDisplay: 'narrowSymbol', ...options });
    } catch {
      f = new Intl.NumberFormat(undefined, options);
    }
    formats.set(key, f);
  }
  // Given as text, so that a large amount is not rounded on its way.
  return formats.get(key).format(plain(cents, currency)).replace('-', '−');
}
/** The sign a currency goes by: £. */
export function sign(currency) {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).formatToParts(0).find((p) => p.type === 'currency').value;
  } catch {
    return currency;
  }
}

/** The largest amount taken: sums of thousands of these are still exact. */
export const MOST = 999_999_999_999;

/**
 * An amount read from text, in the smallest unit, or null when it is none. `decimal` says which mark stands before the
 * decimals; without it, the last mark does, unless three digits follow it and it could as well part the thousands.
 */
export function readMoney(text, currency, decimal) {
  let s = String(text ?? '').replace(/[\s\u00a0\u202f'’]/g, '').replace(/[−–]/g, '-');
  // A dot can end a word (Rs. 500, 500 Kč.), and a dash can stand for no cents (500.-). Neither parts the amount or takes it off.
  s = s.replace(/^([^\d.,]*\p{L}[^\d.,\s]*)[.,](?=-?\d)/u, '$1').replace(/(\d[^\d]*\p{L})\.$/u, '$1').replace(/[.,]-+$/, '');
  const minus = /^\(.*\)$/.test(s) || /^[^\d]*-/.test(s) || s.endsWith('-') || /dr$/i.test(s);
  s = s.replace(/^[^\d.,]+|[^\d.,]+$/g, '');
  if (!/^[\d.,]*\d[\d.,]*$/.test(s)) return null;
  const n = digits(currency);
  let mark = decimal;
  if (!mark) {
    const last = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
    mark = last < 0 ? '.' : s[last];
    const alone = s.split(mark).length === 2 && !s.includes(mark === '.' ? ',' : '.');
    if (last >= 0 && (s.split(mark).length > 2 || (alone && s.length - last === 4 && n !== 3 && last > 0 && last <= 3 && s[0] !== '0'))) mark = mark === '.' ? ',' : '.';
  }
  const parts = s.replaceAll(mark === '.' ? ',' : '.', '').split(mark);
  if (parts.length > 2) return null;
  const [whole, part = ''] = parts;
  if (part.length > n && /[1-9]/.test(part.slice(n))) return null; // more decimals than the currency has
  const cents = Number((whole || '0') + part.slice(0, n).padEnd(n, '0'));
  return cents > MOST ? null : minus && cents ? -cents : cents;
}

/** Rounded to a whole unit, halves away from zero. A product such as 1.005 × 100 comes out a hair under its half: that is put right first. */
const whole = (n) => (n < 0 ? -1 : 1) * Math.round(Number(Math.abs(n).toPrecision(15)));
/** An amount in another currency, at a rate that says how much of it one whole unit is worth. */
export const convert = (cents, rate, from, to) => whole(cents * rate * 10 ** (digits(to) - digits(from)));
/** The same figure in another currency: 1,200 stays 1,200, though pounds have pence and yen have none. */
export const sameFigure = (cents, from, to) => convert(cents, 1, from, to);

/**
 * A rate as typed, or null. A comma or point before three last digits parts the thousands, as in 1,380 won to the dollar,
 * unless it is `point`, this phone's own decimal mark, or the figure starts with a nought.
 */
export function readRate(text, point) {
  let s = String(text ?? '').replace(/[\s\u00a0\u202f'’]/g, '');
  if (!/^[\d.,]*\d[\d.,]*$/.test(s)) return null;
  const last = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
  if (last >= 0) {
    const mark = s[last];
    const parts = s.split(mark);
    const thousands = parts.length > 2 || (mark !== point && !s.includes(mark === '.' ? ',' : '.') && /^[1-9]\d{0,2}$/.test(parts[0]) && parts[1].length === 3);
    s = thousands ? s.replace(/[.,]/g, '') : `${s.slice(0, last).replace(/[.,]/g, '')}.${s.slice(last + 1)}`;
  }
  const rate = Number(s);
  return rate > 0 && rate < 1e9 ? rate : null;
}

/** A whole amount shared out in proportion to `weights`: the shares always add up to it. */
export function share(total, weights) {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!sum) return weights.map((_, i) => (i ? 0 : total));
  let [given, seen] = [0, 0];
  return weights.map((w) => {
    seen += w;
    const upTo = Math.round((total * seen) / sum);
    const its = upTo - given;
    given = upTo;
    return its;
  });
}
