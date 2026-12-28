// What a person shows a boss or a client: the hours of some days as text, as a file for a spreadsheet, or as an
// invoice draft. All of it is made from the rows of the ledger, so it always says what the screen says.
import { clockIn, dateIn, dayNumber, payFor, sumOf } from './rules.js';

/** "7:30": minutes as hours and minutes. */
export const hm = (minutes) => `${minutes < 0 ? '-' : ''}${Math.floor(Math.abs(minutes) / 60)}:${String(Math.abs(minutes) % 60).padStart(2, '0')}`;

/** Hours with two places, as timesheets and invoices ask for them: 450 minutes are "7.50". */
export const decimal = (minutes) => (Math.round((minutes * 100) / 60) / 100).toFixed(2);

/** How the person's language writes days, times and money. `currency` is a code such as "EUR". */
export function words(currency, locale) {
  const money = new Intl.NumberFormat(locale, { style: 'currency', currency });
  const digits = money.resolvedOptions().maximumFractionDigits;
  const sign = money.formatToParts(1.5).find((part) => part.type === 'decimal')?.value ?? new Intl.NumberFormat(locale).formatToParts(1.5).find((part) => part.type === 'decimal')?.value;
  const point = sign === ',' ? ',' : '.';
  const say = (options) => {
    const format = new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' });
    return (date) => format.format(dayNumber(date) * 864e5);
  };
  const range = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const clock = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
  return {
    digits,
    money: (cents) => money.format(cents / 10 ** digits),
    /** Bare, for a spreadsheet: "93.75". */
    plain: (cents) => (cents / 10 ** digits).toFixed(digits),
    day: say({ weekday: 'short', day: 'numeric', month: 'short' }),
    dayLong: say({ weekday: 'long', day: 'numeric', month: 'long' }),
    dayYear: say({ day: 'numeric', month: 'short', year: 'numeric' }),
    weekday: say({ weekday: 'long' }),
    range: ({ from, to }) => range.formatRange(dayNumber(from) * 864e5, dayNumber(to) * 864e5),
    /** For a field the person types in, as `centsOf` reads it with `point`. */
    typed: (cents) => (cents / 10 ** digits).toFixed(digits).replace('.', point),
    point,
    /** The time on the wall where the shift was, whatever zone the phone is in now. */
    time: (time) => clock.format(Date.parse(`${time.slice(0, 16)}Z`)),
  };
}

const finished = (rows) => rows.filter((row) => row.shift.end);
const nightsOf = (shift) => dayNumber(dateIn(shift.end)) - dayNumber(dateIn(shift.start));

/** The hours as text, ready to paste into a message. A shift still running is left out, and the text says so. */
export function timesheetText(rows, { range, jobName, say, pay = true }) {
  const list = finished(rows);
  const several = new Set(list.map((row) => row.shift.job)).size > 1;
  const out = [`Timesheet, ${say.range(range)}`];
  if (list.length && !several) out.push(jobName(list[0].shift.job));
  out.push('');
  for (const row of list) {
    const { shift } = row;
    const nights = nightsOf(shift);
    out.push(
      [
        `${say.day(row.date)}  ${say.time(shift.start)} to ${say.time(shift.end)}${nights ? ` (+${nights} ${nights > 1 ? 'days' : 'day'})` : ''}`,
        ...(several ? [jobName(shift.job)] : []),
        ...(row.unpaid ? [`break ${hm(row.unpaid)}`] : []),
        `${hm(row.minutes)} h${row.over ? ` (${hm(row.over)} overtime)` : ''}`,
        ...(pay ? [say.money(row.cents)] : []),
      ].join(', ') + (shift.note ? `\n  ${shift.note}` : ''),
    );
  }
  const sum = sumOf(list);
  if (several)
    out.push('', ...[...byJob(list)].map(([job, part]) => `${jobName(job)}: ${hm(sumOf(part).minutes)} h${pay ? `, ${say.money(sumOf(part).cents)}` : ''}`));
  out.push('', `Total: ${hm(sum.minutes)} h${sum.over ? `, ${hm(sum.over)} of it overtime` : ''}${pay ? `, ${say.money(sum.cents)}` : ''}`);
  if (list.length < rows.length) out.push('A shift still running is not counted here.');
  return out.join('\n');
}

export function byJob(rows) {
  const jobs = new Map();
  for (const row of rows) jobs.set(row.shift.job, [...(jobs.get(row.shift.job) ?? []), row]);
  return jobs;
}

/** One cell. Text that a spreadsheet would run as a formula is made plain with an apostrophe. */
const cell = (value) => {
  const text = typeof value === 'string' && /^[=+\-@\t\r]/.test(value) ? `'${value}` : String(value);
  return /[",;\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

/** The hours as a file for a spreadsheet, a row for each finished shift. */
export function timesheetCsv(rows, { jobName, say, currency, pay = true }) {
  const head = ['Date', 'Job', 'Start', 'End date', 'End', 'Unpaid break (min)', 'Worked (min)', 'Worked (h:mm)', 'Worked (hours)', 'Overtime (min)'];
  const lines = finished(rows).map((row) => {
    const { shift } = row;
    return [
      row.date, jobName(shift.job), clockIn(shift.start), dateIn(shift.end), clockIn(shift.end),
      row.unpaid, row.minutes, hm(row.minutes), decimal(row.minutes), row.over,
      ...(pay ? [say.plain(shift.terms?.rate ?? 0), say.plain(row.extra), say.plain(row.cents)] : []),
      shift.note ?? '',
    ];
  });
  const all = [[...head, ...(pay ? [`Rate (${currency})`, `Extras (${currency})`, `Pay (${currency})`] : []), 'Note'], ...lines];
  // The mark at the start tells Excel the letters are UTF-8.
  return `\ufeff${all.map((line) => line.map(cell).join(',')).join('\r\n')}\r\n`;
}

// ---- invoice drafts ----

/**
 * What an invoice for some rows charges for: a line for each job and rate, overtime and extras in lines of their own.
 * The amount of a line is its hours at its rate, so a client can check it. Each shift is paid in whole cents, so their sum
 * can be a few cents off that: the difference has a line too, and the total is what the shifts say.
 */
export function invoiceLines(rows, { jobName, say }) {
  const lines = new Map();
  const add = (key, line) => {
    const old = lines.get(key);
    lines.set(key, { ...line, minutes: line.minutes + (old?.minutes ?? 0), extra: line.extra + (old?.extra ?? 0) });
  };
  const list = finished(rows);
  for (const { shift, minutes, over, extra } of list) {
    const { rate = 0, over: percent = 150 } = shift.terms ?? {};
    const name = jobName(shift.job);
    add(`${shift.job} ${rate}`, { text: `${name}, ${say.money(rate)} an hour`, minutes: minutes - over, extra: 0, pay: (n) => payFor(rate, n) });
    if (over) add(`${shift.job} ${rate} ${percent}`, { text: `${name}, overtime at ${percent / 100} times ${say.money(rate)}`, minutes: over, extra: 0, pay: (n) => payFor(rate, 0, n, percent) });
    if (extra) add(`${shift.job} extra`, { text: `${name}, extras`, minutes: 0, extra, pay: () => 0 });
  }
  const out = [...lines.values()].map(({ text, minutes, extra, pay }) => ({ text, cents: pay(minutes) + extra, ...(minutes && { minutes }) })).filter((line) => line.cents || line.minutes);
  const rest = sumOf(list).cents - out.reduce((n, line) => n + line.cents, 0);
  return rest ? [...out, { text: 'Rounding, as each shift is paid in whole cents', cents: rest }] : out;
}

/**
 * Whether a draft still says what the entries say: 'same', 'sum' when its lines do not add up to its total, 'changed'
 * when the hours or the money of its days are others now.
 */
export function invoiceState(invoice, rows) {
  const { from, to, job, lines, total } = invoice;
  if (lines.reduce((n, line) => n + line.cents, 0) !== total) return 'sum';
  const sum = sumOf(finished(rows).filter((row) => row.date >= from && row.date <= to && (!job || row.shift.job === job)));
  return sum.cents === total && sum.minutes === lines.reduce((n, line) => n + (line.minutes ?? 0), 0) ? 'same' : 'changed';
}

export function invoiceText(invoice, say) {
  return [
    `Invoice ${invoice.number ?? '(draft)'}`,
    ...(invoice.sender ? ['', 'From', invoice.sender] : []),
    ...(invoice.client ? ['', 'To', invoice.client] : []),
    '',
    `Work done ${say.range(invoice)}`,
    ...invoice.lines.map((line) => `${line.text}${line.minutes ? `: ${hm(line.minutes)} h` : ''}: ${say.money(line.cents)}`),
    '',
    `Total: ${say.money(invoice.total)}`,
    ...(invoice.note ? ['', invoice.note] : []),
  ].join('\n');
}

/** A name for a file: letters, digits and dashes. */
export const fileName = (...parts) => parts.join(' ').normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').toLowerCase();
