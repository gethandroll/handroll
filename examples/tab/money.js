// Money as whole numbers: an amount is an integer of its currency's smallest unit, never a fraction, so that nothing is
// lost by rounding on the way. A rate is a pair of decimals kept as text. Products go through BigInt, since an amount
// times a rate can pass what a number holds exactly.

/**
 * Decimals of the currencies that do not have two, from ISO 4217. The browser's own table is not used to store an amount:
 * it differs between versions (the Iraqi dinar has three there or none), and 1500 must be the same money on every phone.
 */
const DECIMALS = {
  0: 'BIF CLP DJF GNF ISK JPY KMF KRW PYG RWF UGX UYI VND VUV XAF XOF XPF',
  3: 'BHD IQD JOD KWD LYD OMR TND',
  4: 'CLF UYW',
};
const known = new Map(Object.entries(DECIMALS).flatMap(([n, codes]) => codes.split(' ').map((code) => [code, Number(n)])));
export const decimalsOf = (currency) => known.get(currency) ?? 2;

/** The largest amount an entry may have. Thousands of them still add up exactly. */
export const MOST = 1_000_000_000_000;

// ---- reading what was typed ----

const EASTERN = /[\u0660-\u0669\u06f0-\u06f9]/g; // Arabic and Persian digits
const plain = (text) =>
  String(text)
    .replace(EASTERN, (c) => String(c.charCodeAt(0) & 15))
    .replace(/[\u2212\u2013]/g, '-')
    .replace(/\u066b/g, '.')
    .replace(/[\s\u066c'’]/g, '');

/** What this locale writes between units and tenths. */
export const separatorOf = (locale) => (new Intl.NumberFormat(locale, { numberingSystem: 'latn' }).formatToParts(1.5).find((p) => p.type === 'decimal')?.value === ',' ? ',' : '.');

/**
 * A number as people type it, with a point or a comma: `{ways}`, each `{minus, whole, part}` in text. One way is what was
 * meant; two mean it can be read both as thousands and as a fraction, and the person is asked. `{error}` otherwise:
 * 'empty', 'number' (not one) or 'decimals' (more of them than `decimals`). `separator` is the locale's own.
 */
export function readNumber(text, decimals, separator = '.') {
  let s = plain(text);
  if (!s) return { error: 'empty' };
  const minus = s.startsWith('-');
  s = s.replace(/^[-+]/, '');
  if (!/^[\d.,]*\d[\d.,]*$/.test(s)) return { error: 'number' };
  const way = (whole, part = '') => ({ minus, whole: whole.replace(/^0+(?=\d)/, '') || '0', part });
  const fraction = (whole, part) => {
    const kept = part.replace(/0+$/, '');
    return kept.length > decimals ? { error: 'decimals' } : { ways: [way(whole, kept)] };
  };
  const grouped = (whole, by) => new RegExp(`^\\d{1,3}(\\${by}\\d{2,3})*\\${by}\\d{3}$`).test(whole);
  const marks = s.replace(/\d/g, '');
  if (!marks) return { ways: [way(s)] };
  const last = marks.at(-1);
  const other = last === '.' ? ',' : '.';
  if (marks.includes(other)) {
    // Both signs: the last one comes before the fraction, and the other groups the thousands.
    const [whole, part, more] = s.split(last);
    return more === undefined && grouped(whole, other) ? fraction(whole.replaceAll(other, ''), part) : { error: 'number' };
  }
  if (marks.length > 1) return grouped(s, last) ? { ways: [way(s.replaceAll(last, ''))] } : { error: 'number' };
  const [whole, part] = s.split(last);
  // "1,234" and "1.234": three digits after one sign, which half of the world reads as a thousand and the rest does not.
  if (part.length === 3 && /^[1-9]\d{0,2}$/.test(whole)) {
    const thousands = way(whole + part);
    // A fraction of three figures is only for a currency, or a rate, that has as many.
    if (!decimals || (decimals < 3 && last !== separator)) return { ways: [thousands] };
    if (decimals < 3) return { ways: [thousands], sure: false };
    const small = fraction(whole, part).ways;
    return { ways: last === separator ? small : [thousands, ...small] };
  }
  return fraction(whole, part);
}

/** The other currency an amount was typed with, and the amount without it. */
function marked(text, near) {
  const rest = text.replace(/[^\d.,\s'’-]/g, '').trim();
  const mark = text.replace(/[\d.,\s'’-]/g, '').toUpperCase();
  if (!mark || !/\d/.test(rest)) return null;
  const signs = (code) => [code, symbolOf(code), symbolOf(code, 'en-GB'), symbolOf(code, 'en', 'narrowSymbol')];
  const currency = [...near, ...HOMES.split(' ').map((pair) => pair.slice(3)), 'EUR', ...known.keys()].find((code) => signs(code).some((sign) => sign.toUpperCase() === mark));
  return currency ? { error: 'currency', currency, rest } : null;
}

const scaled = ({ whole, part }, decimals) => Number(whole + part.padEnd(decimals, '0'));

/**
 * An amount as typed: `{amount}`, `{ask: [amounts]}` when it can mean more than one thing, or `{error}`: as `readNumber`
 * says, or 'minus' or 'large'. The currency's own sign or code may stand beside it; any other is refused, since the
 * amount would be saved in the wrong money: `{error: 'currency', currency, rest}` says which one it is, those in `near`
 * first where a sign such as "$" is that of many.
 */
export function readAmount(text, currency, { separator, minus = false, near = [] } = {}) {
  const own = [currency, ...[undefined, 'en', 'en-GB'].map((locale) => symbolOf(currency, locale)), symbolOf(currency, 'en', 'narrowSymbol')].sort((a, b) => b.length - a.length);
  let s = String(text).trim();
  for (const mark of own) if (s.toUpperCase().includes(mark.toUpperCase())) s = s.replace(new RegExp(mark.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), '');
  const decimals = decimalsOf(currency);
  const read = readNumber(s, decimals, separator);
  if (read.error) return (read.error === 'number' && marked(s, near)) || read;
  if (read.ways[0].minus && !minus) return { error: 'minus' };
  const amounts = read.ways.map((w) => scaled(w, decimals) * (w.minus ? -1 : 1) || 0);
  if (amounts.some((a) => Math.abs(a) > MOST)) return { error: 'large' };
  return amounts.length > 1 || read.sure === false ? { ask: amounts } : { amount: amounts[0] };
}

/** One side of a rate as typed: `{rate}` as text, `{ask: [rates]}` or `{error}`. */
export function readRate(text, separator) {
  const read = readNumber(text, 9, separator);
  if (read.error) return read;
  const rates = read.ways.map(({ whole, part }) => (part ? `${whole}.${part}` : whole));
  if (read.ways[0].minus || rates.some((r) => !/[1-9]/.test(r))) return { error: 'number' };
  if (read.ways.some((w) => w.whole.length > 9)) return { error: 'large' };
  return rates.length > 1 ? { ask: rates } : { rate: rates[0] };
}

/** An amount as it goes in a field or a table: digits and one separator, with no currency. */
export function plainAmount(amount, currency, separator = '.') {
  const decimals = decimalsOf(currency);
  const s = String(Math.abs(amount)).padStart(decimals + 1, '0');
  return (amount < 0 ? '-' : '') + (decimals ? `${s.slice(0, -decimals)}${separator}${s.slice(-decimals)}` : s);
}

// ---- changing currency ----

const ratio = (text) => {
  const [whole, part = ''] = text.split('.');
  return [BigInt(whole + part), 10n ** BigInt(part.length)];
};

/**
 * A whole amount in another currency, rounded to the nearest smallest unit, half away from zero. `rate` says that `of` in
 * `from` is `is` in `to`: both ends are kept as typed, so "1.16 euros to the pound" is not first turned into a rounded inverse.
 */
export function convert(amount, from, rate, to) {
  const [of, ofBase] = ratio(rate.of);
  const [is, isBase] = ratio(rate.is);
  const over = of * isBase * 10n ** BigInt(decimalsOf(from));
  const value = BigInt(Math.abs(amount)) * is * ofBase * 10n ** BigInt(decimalsOf(to));
  const whole = Number((2n * value + over) / (2n * over));
  return amount < 0 ? -whole || 0 : whole;
}

// ---- showing it ----

const formats = new Map();
function formatOf(currency, locale, display = 'symbol') {
  const key = `${currency} ${locale} ${display}`;
  let format = formats.get(key);
  if (!format) {
    const n = decimalsOf(currency);
    // Latin digits everywhere, since those are what the keys and the large numerals have.
    format = new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay: display, minimumFractionDigits: n, maximumFractionDigits: n, numberingSystem: 'latn' });
    formats.set(key, format);
  }
  return format;
}
const symbolOf = (currency, locale, display) => formatOf(currency, locale, display).formatToParts(1).find((p) => p.type === 'currency')?.value ?? currency;

const signOf = (amount, sign) => (amount < 0 ? '−' : sign && amount > 0 ? '+' : '');

/** An amount with its currency in parts: `{sign, before, whole, part, after}`, `part` with its point. `sign` puts a plus on what is above zero. */
export function moneyParts(amount, currency, { sign = false, locale } = {}) {
  const parts = formatOf(currency, locale).formatToParts(Math.abs(amount) / 10 ** decimalsOf(currency));
  const at = parts.findIndex((p) => p.type === 'integer');
  const end = parts.findLastIndex((p) => ['integer', 'group', 'decimal', 'fraction'].includes(p.type)) + 1;
  const point = parts.findIndex((p) => p.type === 'decimal');
  const text = (from, to) => parts.slice(from, to).map((p) => p.value).join('');
  const split = point < 0 ? end : point;
  return { sign: signOf(amount, sign), before: text(0, at), whole: text(at, split), part: text(split, end), after: text(end) };
}

/** An amount in words for a sentence, always with its currency. */
export function money(amount, currency, options) {
  const { sign, before, whole, part, after } = moneyParts(amount, currency, options);
  return sign + before + whole + part + after;
}

// ---- which currencies there are ----

const EURO = 'AD AT BE BG CY DE EE ES FI FR GR HR IE IT LT LU LV MC ME MT NL PT SI SK SM VA XK';
const HOMES = 'GB:GBP US:USD CA:CAD AU:AUD NZ:NZD JP:JPY CH:CHF SE:SEK NO:NOK DK:DKK PL:PLN CZ:CZK HU:HUF RO:RON IN:INR CN:CNY KR:KRW BR:BRL MX:MXN ZA:ZAR SG:SGD HK:HKD TW:TWD TH:THB ID:IDR MY:MYR PH:PHP VN:VND TR:TRY IL:ILS AE:AED SA:SAR KW:KWD BH:BHD QA:QAR EG:EGP NG:NGN KE:KES AR:ARS CL:CLP CO:COP UA:UAH IS:ISK MA:MAD PK:PKR BD:BDT LK:LKR';
/** What people in this locale most likely pay with. */
export function currencyOf(locale) {
  const region = new Intl.Locale(locale).maximize().region;
  if (EURO.split(' ').includes(region)) return 'EUR';
  return HOMES.split(' ').find((pair) => pair.startsWith(`${region}:`))?.slice(3) ?? 'USD';
}
/** Every currency the browser can name, as `[code, name]` by name. */
export function currencies(locale) {
  const names = new Intl.DisplayNames(locale, { type: 'currency' });
  const codes = Intl.supportedValuesOf?.('currency') ?? [...new Set(['USD', 'EUR', ...HOMES.split(' ').map((pair) => pair.slice(3))])];
  return codes.map((code) => [code, names.of(code) ?? code]).sort((a, b) => a[1].localeCompare(b[1], locale));
}
