// The one number a phone field surely holds, or null. People and mails write two numbers, an extension or opening hours into
// it, and the digits of all that run together ring a stranger.

// Numbers of these countries keep their leading 0 after the country code; elsewhere it is dialled only at home.
const KEEPS_ZERO = ['39', '378', '379', '225', '229', '241', '242'];

// The most digits a number has after the country code, where that is one length for the whole country.
const LONGEST = { 1: 10, 7: 10, 30: 10, 31: 9, 33: 9, 34: 9, 41: 9, 44: 10, 45: 8, 47: 8, 48: 9, 61: 9, 91: 10, 351: 9, 353: 9, 354: 7, 420: 9 };

/** `{dial, shown}`: what is rung, and the same number as it is written there. */
export function numberOf(text) {
  const written = (text ?? '')
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '')
    .trim();
  if (/[\n\r\t]|\s{2}/.test(written)) return null;
  // +44 (0)20: the 0 is for calls inside the country.
  const trunk = /^\+\s?(\d{1,3})\s?\(0\)\s?/.exec(written);
  if (trunk && KEEPS_ZERO.includes(trunk[1])) return null;
  const shown = trunk ? `+${trunk[1]} ${written.slice(trunk[0].length)}` : written;
  // One area code in brackets, near the start, and nothing but what stands between the digits of a number.
  if (!/^\+?\s?[\d\s.\-\u2010-\u2013]*(\(\d{1,5}\)[\d\s.\-\u2010-\u2013]*\d)?$/.test(shown) || !/\d$/.test(shown)) return null;
  if (/\(0\)/.test(shown)) return null;
  // Two numbers with a dash between them, and 0000-02 for the numbers up to 02.
  if (/\s[-\u2010-\u2013]+\s/.test(shown) || /(\d{4}|\s\d{1,2})[-\u2010-\u2013]\d{1,2}$/.test(shown)) return null;
  const abroad = /^\+\s?(\d{1,3})[\s.\-\u2010-\u2013]+\(?0/.exec(shown);
  if (abroad && !KEEPS_ZERO.includes(abroad[1])) return null;
  // After a space, an extension or the hours it is answered look like more of the number.
  const groups = shown.match(/\d+/g);
  const country = shown.startsWith('+') ? 1 : /^(00|011)$/.test(groups[0]) ? 2 : 0;
  const more = groups.slice(country);
  if (country === 1 && more.length && groups[0].length > 3) return null;
  if (more.some((g, i) => i > 1 && g.length === 1) || (more.length > 1 && more.at(-1).length < 3 && more.at(-2).length > 2)) return null;
  if (groups.some((g, i) => i > 0 && g.length < 3 && groups[i - 1].length > 3) || /(\b\d\d\b\D){3}\d{3,}$/.test(shown)) return null;
  if (country && more.join('').length > (LONGEST[Number(groups[country - 1])] ?? 15)) return null;
  const digits = shown.replace(/\D/g, '');
  const plus = shown.startsWith('+');
  const [least, most] = plus ? [7, 15] : /^(00|011)/.test(digits) ? [9, 18] : [3, 11];
  return digits.length >= least && digits.length <= most ? { dial: (plus ? '+' : '') + digits, shown } : null;
}
