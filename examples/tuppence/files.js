// Files in and out: a table read from a CSV or Excel file, what its columns seem to mean, the entries it would make and
// which of them are here already, and everything written out again. Nothing in here saves anything.
import { amount, amountsOf, fieldsOf } from './amounts.js';
import { digits, isCurrency, plain, readMoney } from './money.js';
import { addDays, isDate, partsOf } from './rules.js';

// ---- a file to rows of text ----

/** Text split into rows and cells, by the mark that parts the most columns evenly. */
export function readTable(text) {
  text = text.replace(/^\ufeff/, '');
  let mark = /^sep=(.)\r?\n/i.exec(text)?.[1];
  if (mark) text = text.slice(text.indexOf('\n') + 1);
  mark ??= [',', ';', '\t', '|']
    .map((m) => {
      const widths = split(text.slice(0, 20_000), m).slice(0, 30).map((r) => r.length);
      const most = Math.max(0, ...widths);
      return { m, score: most < 2 ? 0 : widths.filter((w) => w === most).length * Math.min(most, 12) };
    })
    .sort((a, b) => b.score - a.score)[0].m;
  return split(text, mark).filter((r) => r.some((c) => c.trim()));
}
function split(text, mark) {
  const rows = [[]];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (c === '"' && !cell.trim()) {
      quoted = true;
      cell = '';
    } else if (c === mark) {
      rows.at(-1).push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      rows.at(-1).push(cell);
      cell = '';
      rows.push([]);
    } else cell += c;
  }
  rows.at(-1).push(cell);
  return rows;
}

function decode(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** The files inside a zip, by name, unpacked when asked for. */
function unzip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('This Excel file is damaged. Save it again, or as CSV.');
  const files = new Map();
  let at = view.getUint32(end + 16, true);
  for (let n = view.getUint16(end + 10, true); n > 0; n--) {
    const [method, size, name, extra, comment, start] = [view.getUint16(at + 10, true), view.getUint32(at + 20, true), view.getUint16(at + 28, true), view.getUint16(at + 30, true), view.getUint16(at + 32, true), view.getUint32(at + 42, true)];
    files.set(new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + name)), async () => {
      const from = start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true);
      const body = new Blob([bytes.subarray(from, from + size)]);
      return new Response(method ? body.stream().pipeThrough(new DecompressionStream('deflate-raw')) : body).text();
    });
    at += 46 + name + extra + comment;
  }
  return files;
}
const unescaped = (s) => s.replace(/&(?:#x([\da-f]+)|#(\d+)|(lt|gt|quot|apos|amp));/gi, (_, hex, dec, name) => (name ? { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' }[name.toLowerCase()] : String.fromCodePoint(hex ? parseInt(hex, 16) : +dec)));
const textIn = (xml) => [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => unescaped(m[1])).join('');

/** The first sheet of an .xlsx file that holds anything. Its days are numbers: which ones, the cell's style says. */
async function readExcel(bytes) {
  const files = unzip(bytes);
  const open = async (name) => (files.has(name) ? files.get(name)() : '');
  const shared = [...(await open('xl/sharedStrings.xml')).matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)].map((m) => textIn(m[1] ?? ''));
  const styles = await open('xl/styles.xml');
  const custom = new Map([...styles.matchAll(/<numFmt\b[^>]*?numFmtId="(\d+)"[^>]*?formatCode="([^"]*)"/g)].map((m) => [+m[1], m[2].replace(/\[[^\]]*\]|&quot;.*?&quot;/g, '')]));
  const isDay = [...(/<cellXfs[\s\S]*?<\/cellXfs>/.exec(styles)?.[0] ?? '').matchAll(/<xf\b[^>]*?numFmtId="(\d+)"/g)].map(([, id]) => (+id >= 14 && +id <= 22) || /[dy]/i.test(custom.get(+id) ?? ''));
  for (const name of [...files.keys()].filter((n) => /^xl\/worksheets\/[^/]+\.xml$/.test(n)).sort((a, b) => a.length - b.length || (a < b ? -1 : 1))) {
    const rows = [...(await open(name)).matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)].map(([, row]) => {
      const cells = [];
      for (const [, head, body = ''] of row.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const letters = /\br="([A-Z]+)/.exec(head)?.[1];
        const col = letters ? [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1 : cells.length;
        const type = /\bt="(\w+)"/.exec(head)?.[1];
        const v = /<v[^>]*>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? '';
        let value = type === 's' ? (shared[+v] ?? '') : type === 'inlineStr' ? textIn(body) : unescaped(v);
        // A number can come as 12.300000000000001: written as people do.
        if (!type || type === 'n') {
          if (v && isDay[+(/\bs="(\d+)"/.exec(head)?.[1] ?? -1)]) value = addDays('1899-12-30', Math.floor(+v));
          else if (v) value = String(+(+v).toFixed(6));
        }
        cells[col] = value;
      }
      return Array.from(cells, (c) => c ?? '');
    });
    const full = rows.filter((r) => r.some((c) => c.trim()));
    if (full.length > 1) return full;
  }
  return [];
}

/** The rows of a file. Throws words for the person when it cannot be read. */
export async function readFile(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return readExcel(bytes);
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw new Error('This is an old Excel file. Open it and save it as .xlsx or CSV, then choose that.');
  const text = decode(bytes);
  if (/^\s*(<|%PDF|\{)/.test(text)) throw new Error('This is not a table. Choose a CSV or Excel file.');
  return readTable(text);
}

// ---- what the columns mean ----

/** What a column can be, in the order they are looked for, with the names other apps and banks give it. */
const NAMES = [
  ['entry', /^entry id$/i],
  ['date', /^(date|transaction date|completed date|started date|booking date|posted date|posting date|buchungstag|datum|fecha|data|value date|period|day)\b/i],
  ['type', /^(income\/expense|type|transaction type|kind|debit\/credit|credit\/debit)$/i],
  ['sub', /^sub.?category$/i],
  ['category', /^(category|category name|kategorie|categor[ií]a|cat[eé]gorie)$/i],
  ['worth', /^worth$/i],
  ['home', /^worth in$/i],
  ['arrived', /^arrived$/i],
  ['arrivedIn', /^arrived in$/i],
  ['state', /^(state|status)$/i],
  ['paid', /^paid$/i],
  ['paidIn', /^paid in currency$/i],
  ['out', /^(money out|paid out|debit|debit amount|withdrawals?|outflow|spent|out|ausgang)\b/i],
  ['in', /^(money in|paid in|credit|credit amount|deposits?|inflow|received|in|eingang)\b/i],
  ['amount', /^(amount|betrag|importe|montant|sum|value|transaction amount|amount \(.*\))/i],
  ['currency', /^(currency|ccy|währung|moneda|devise)$/i],
  ['to', /^(to account|to)$/i],
  ['account', /^(account|account name|wallet|konto|cuenta|compte)$/i],
  ['note', /^(note|notes|description|payee|merchant|name|memo|details|reference|narrative|transaction description|verwendungszweck|concepto|libell[eé]|counter party)\b/i],
];
export const COLUMNS = NAMES.map(([key]) => key);

const PLAIN = /^(income|expenses?|exp\.?|spent|in|out|debit|credit|dr|cr|(transfer|moved)([- ]?(in|out))?|einnahmen?|ausgaben?|ingresos?|gastos?)$/i;

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** The three numbers of a day as written, and which is the year; null when it is no day. */
function daySplit(text) {
  const s = String(text ?? '').trim();
  let m = /^(\d{4})(\d{2})(\d{2})(?:\D|$)/.exec(s);
  if (m) return { ymd: [+m[1], +m[2], +m[3]] };
  m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
  if (m) return { ymd: [+m[1], +m[2], +m[3]] };
  m = /^(\d{1,2})[-/.]\s?(\d{1,2})[-/.]\s?(\d{2}|\d{4})(?!\d)/.exec(s);
  const year = (y) => (y.length === 2 ? 2000 + +y : +y);
  if (m) return { a: +m[1], b: +m[2], y: year(m[3]) };
  m = /^(?:\w{3,9},?\s+)?(\d{1,2})[-\s.]+([a-z]{3})[a-z]*\.?[-\s,]+(\d{2,4})/i.exec(s) ?? null;
  if (m && MONTHS.includes(m[2].toLowerCase())) return { ymd: [year(m[3]), MONTHS.indexOf(m[2].toLowerCase()) + 1, +m[1]] };
  m = /^(?:\w{3,9},?\s+)?([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/i.exec(s);
  if (m && MONTHS.includes(m[1].toLowerCase())) return { ymd: [+m[3], MONTHS.indexOf(m[1].toLowerCase()) + 1, +m[2]] };
  return null;
}
export function readDay(text, monthFirst) {
  const d = daySplit(text);
  if (!d) return null;
  const [y, m, day] = d.ymd ?? (monthFirst ? [d.y, d.a, d.b] : [d.y, d.b, d.a]);
  const date = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return isDate(date) ? date : null;
}

/**
 * A first reading of a table: where its heads are, what each column seems to be, and how days and amounts are written.
 * `sure` is false for the day order when no day in the file settles it: the person is then asked. `currency` is the one
 * its amounts are in where the file does not say.
 */
export function guess(table, monthFirst = false, currency = 'USD') {
  const named = (row) => row.map((cell) => NAMES.find(([, name]) => name.test(cell.trim()))?.[0]);
  let head = -1;
  let best = 1;
  table.slice(0, 25).forEach((row, i) => {
    const hits = new Set(named(row).filter(Boolean)).size;
    if (hits > best && !row.some((c) => daySplit(c))) {
      best = hits;
      head = i;
    }
  });
  const body = table.slice(head + 1);
  const width = Math.max(...table.map((r) => r.length));
  const columns = {};
  if (head >= 0) {
    named(table[head]).forEach((key, i) => {
      if (key && columns[key] === undefined) columns[key] = i;
    });
    // A name that promises an amount, over a column that has none (a second Account that holds figures), is not taken.
    const empty = (i) => !body.some((r) => /\d/.test(r[i] ?? ''));
    for (const key of ['amount', 'out', 'in', 'worth', 'arrived']) if (columns[key] !== undefined && empty(columns[key])) delete columns[key];
    // Money Manager has both a note and a description: the note is what was bought.
    const note = table[head].findIndex((c) => /^notes?$/i.test(c.trim()));
    if (note >= 0 && body.some((r) => r[note]?.trim())) columns.note = note;
  }
  // A bank's own words for a payment (TOPUP, DD) say less than its minus signs. Only plain ones are gone by.
  if (body.some((r) => (r[columns.type] ?? '').trim() && !PLAIN.test(r[columns.type].trim()))) delete columns.type;
  const share = (i, test) => body.slice(0, 50).filter((r) => test(r[i] ?? '')).length / Math.min(50, body.length || 1);
  const free = () => Array.from({ length: width }, (_, i) => i).filter((i) => !Object.values(columns).includes(i));
  if (columns.date === undefined) columns.date = free().find((i) => share(i, (c) => !!daySplit(c)) > 0.7);
  if (columns.amount === undefined && columns.out === undefined && columns.in === undefined)
    columns.amount = free().find((i) => share(i, (c) => /\d/.test(c) && !daySplit(c) && readMoney(c, 'KWD') !== null) > 0.7);
  if (head < 0 && columns.note === undefined)
    columns.note = free()
      .filter((i) => share(i, (c) => /\p{L}{2}/u.test(c)) > 0.5)
      .sort((a, b) => body.slice(0, 50).reduce((n, r) => n + (r[b]?.length ?? 0) - (r[a]?.length ?? 0), 0))[0];
  for (const key of Object.keys(columns)) if (columns[key] === undefined) delete columns[key];

  const days = body.map((r) => daySplit(r[columns.date])).filter((d) => d?.a);
  const dayFirst = days.some((d) => d.a > 12);
  const month = days.some((d) => d.b > 12);
  const how = { head, columns, monthFirst: month || (!dayFirst && monthFirst), sure: !days.length || dayFirst !== month };
  return Object.assign(how, marksOf(table, how, currency));
}

/**
 * How the amounts of the columns chosen are written: the mark before the decimals, whether any has a minus, and what a
 * minus says. Asked again when another column is chosen, for it can be written another way.
 */
export function marksOf(table, { head, columns }, currency) {
  const rows = table.slice(head + 1).map((row) => ({ code: (row[columns.currency] ?? '').trim().toUpperCase(), cells: ['amount', 'out', 'in'].map((k) => (row[columns[k]] ?? '').trim()).filter(Boolean) }));
  const amounts = rows.flatMap((r) => r.cells);
  const signed = columns.amount !== undefined && amounts.some((a) => readMoney(a, 'KWD') < 0);
  // With no minus anywhere and no other sign of which way money went, everything is spending.
  const way = { signed, minusIsSpent: signed || columns.type === undefined };
  if (columns.entry !== undefined) return { ...way, decimal: '.' }; // written by Tuppence
  // Each amount speaks for the mark it has: one or two digits after it, or as many as its currency has, are decimals; three
  // are thousands, as in 25.000 rupiah.
  const votes = { '.': 0, ',': 0 };
  for (const { code, cells } of rows)
    for (const cell of cells) {
      const [, first, mark, rest] = /(\d[\d.,\s'’]*)([.,])(\d+)\D*$/.exec(cell) ?? [];
      if (!mark) continue;
      const other = mark === '.' ? ',' : '.';
      const three = rest.length === 3 && digits(isCurrency(code) ? code : currency) !== 3 && !/^0+$/.test(first) && !first.includes(other);
      votes[three || first.includes(mark) ? other : mark]++;
    }
  return { ...way, decimal: votes[','] > votes['.'] ? ',' : '.' };
}

const TRANSFER = /^(transfer|moved)/i;
const INCOME = /^(income|credit|cr$|in$|einnahme|ingreso)/i;

const loose = (s) => String(s ?? '').trim().toLowerCase();
/** What a bank says of a payment that was never made. */
const UNPAID = /declin|revert|fail|cancel|reject|refus/i;

/** The currency each account of a file is in, by its name: the one most of its rows are in, or what arrived in it. */
function fileCurrencies(body, cell) {
  const votes = new Map();
  const vote = (name, code) => {
    if (!name || !isCurrency(code)) return;
    const its = votes.get(loose(name)) ?? votes.set(loose(name), new Map()).get(loose(name));
    its.set(code, (its.get(code) ?? 0) + 1);
  };
  for (const row of body) {
    vote(cell(row, 'account'), cell(row, 'currency').toUpperCase());
    vote(cell(row, 'to'), cell(row, 'arrivedIn').toUpperCase());
  }
  return new Map([...votes].map(([name, its]) => [name, [...its].sort((a, b) => b[1] - a[1])[0][0]]));
}

/**
 * What a table says, row by row, before any of it is matched with what is here: `{rows, bad, currencies}`. A row has its
 * amounts, each with its currency (`left`, `paid`, `arrived`, `worth`), and the names of its category and accounts as
 * written (`names`); `line` says where it came from. `bad` lists what could not be read, and why. `currencyOf` gives the
 * currency of an account that is here by its name, or nothing.
 */
export function readRows(table, how, { currencyOf, home }) {
  const { columns: c } = how;
  const cell = (row, key) => (c[key] === undefined ? '' : (row[c[key]] ?? '').trim());
  const body = table.slice(how.head + 1);
  const currencies = fileCurrencies(body, cell);
  const accountIn = (name) => currencyOf(name) ?? currencies.get(loose(name)) ?? home;
  const rows = [];
  const bad = [];
  const halves = []; // the other halves of transfers, which say what arrived
  // Some apps write what was spent with a minus as well as with a word, and others keep the minus for money back.
  const minus = { spent: [0, 0], income: [0, 0] };
  const split = new Map(); // the rows of one entry that was split, by its id
  body.forEach((row, i) => {
    const line = how.head + 2 + i;
    const text = row.filter(Boolean).join(' · ');
    const no = (why) => void bad.push({ line, why, text });
    const date = readDay(cell(row, 'date'), how.monthFirst);
    if (!date) return no('no date');
    if (UNPAID.test(cell(row, 'state'))) return no(`never paid: ${loose(cell(row, 'state'))}`);
    const code = cell(row, 'currency').toUpperCase();
    const its = isCurrency(code) ? code : accountIn(cell(row, 'account'));
    const read = (key) => readMoney(cell(row, key), its, how.decimal);
    /** An amount Tuppence wrote, with its currency in the column beside it. */
    const written = (key, inKey) => {
      const other = cell(row, inKey).toUpperCase();
      const n = isCurrency(other) ? readMoney(cell(row, key), other, '.') : null;
      return n === null ? undefined : amount(other, n);
    };
    let cents = null;
    let type = null;
    if (c.out !== undefined || c.in !== undefined) {
      const [out, into] = [read('out'), read('in')];
      if (into) [cents, type] = [Math.abs(into), 'income'];
      if (out) [cents, type] = [Math.abs(out), 'spent'];
    }
    if (cents === null && c.amount !== undefined) cents = read('amount');
    if (cents === null) return no('no amount');
    if (!cents) return no('nothing was paid');
    const kind = cell(row, 'type');
    if ((TRANSFER.test(kind) && (cell(row, 'to') || cell(row, 'category'))) || (cell(row, 'to') && !kind)) type = 'transfer';
    else if (!type && kind) {
      type = INCOME.test(kind) ? 'income' : 'spent';
      minus[type][cents < 0 ? 1 : 0]++;
    } else if (!type) {
      type = how.signed ? (cents < 0 === how.minusIsSpent ? 'spent' : 'income') : how.minusIsSpent ? 'spent' : 'income';
      cents = Math.abs(cents);
    }
    if (type === 'transfer' && c.entry === undefined) cents = Math.abs(cents);
    let [category, sub] = [cell(row, 'category'), cell(row, 'sub')];
    if (!sub && category.includes('/') && c.sub === undefined) [category, sub] = category.split('/', 2).map((s) => s.trim());
    const entry = { type, date, line, text, worded: !!kind && type !== 'transfer' && c.out === undefined, left: amount(its, cents), names: { category, sub, account: cell(row, 'account'), to: cell(row, 'to') } };
    const note = cell(row, 'note').replace(/^'(?=[=+@\t\r-])/, '').trim().slice(0, 500);
    if (note) entry.note = note;
    if (type === 'transfer') {
      // Money Manager names the account it went to where the category stands.
      entry.names.to ||= category;
      entry.names.category = entry.names.sub = '';
      entry.when = cell(row, 'date');
      entry.arrived = written('arrived', 'arrivedIn');
      if (/transfer.?in\b/i.test(kind)) return void halves.push(entry);
    }
    for (const [name, a] of [['worth', written('worth', 'home')], ['paid', written('paid', 'paidIn')]]) if (a) entry[name] = a;
    const id = cell(row, 'entry');
    const first = id && split.get(id);
    if (first) {
      first.parts ??= [{ names: first.names, cents: first.left.cents }];
      first.parts.push({ names: entry.names, cents });
      for (const name of ['left', 'worth', 'paid']) if (first[name] && entry[name]) first[name].cents += entry[name].cents;
      return;
    }
    if (id) split.set(id, entry);
    rows.push(entry);
  });
  // What Tuppence wrote itself has a minus only for money back.
  for (const row of rows)
    if (c.entry === undefined && row.worded && minus[row.type][1] > minus[row.type][0]) row.left.cents = -row.left.cents;
  // Money Manager writes a transfer twice, as it left one account and as it came into the other. One without its first
  // half stands for the whole.
  for (const half of halves) {
    const { account: into, to: from } = half.names;
    const whole = rows.find((r) => r.type === 'transfer' && !r.arrived && r.when === half.when && loose(r.names.account) === loose(from) && loose(r.names.to) === loose(into));
    if (whole) whole.arrived = half.left;
    else if (accountIn(from) !== half.left.currency) bad.push({ line: half.line, why: 'what left the other account is not said', text: half.text });
    else rows.push({ ...half, arrived: half.left, names: { ...half.names, account: from, to: into } });
  }
  return { rows, bad, currencies };
}

/**
 * The entries of `read` with the person's own accounts and categories: `{rows, bad, fresh}`. A name that is not here yet
 * gets a key of its own that starts with `new `, and stands in `fresh` to be made. `into` is the account of rows that name
 * none; `filed` holds what the person chose for rows without a category, by `payeeOf`.
 */
export function matchRows({ rows: read, bad: unread, currencies }, { accounts, categories, all, home, into, filed = new Map() }) {
  const fresh = { categories: new Map(), accounts: new Map() };
  const before = new Map(); // what a note was filed under before
  for (const { data: d } of all) if (d.type !== 'transfer' && d.note && !d.parts && !before.has(payeeOf(d))) before.set(payeeOf(d), d.category);
  const account = (text) => {
    if (!text) return into;
    const known = [...accounts.values()].find((a) => loose(a.name) === loose(text) || a.key === text);
    if (known) return known.key;
    const key = `new ${loose(text)}`;
    if (!fresh.accounts.has(key)) fresh.accounts.set(key, { key, name: text.slice(0, 60), currency: currencies.get(loose(text)) ?? home });
    return key;
  };
  const currencyOf = (key) => accounts.get(key)?.currency || fresh.accounts.get(key)?.currency || home;
  const category = (names, row) => {
    const income = row.type === 'income';
    const its = [...categories.values(), ...fresh.categories.values()].filter((c) => !!c.income === income);
    const find = (text, parent) => its.find((c) => loose(c.name) === loose(text) && (parent === undefined || (c.parent || '') === parent));
    if (!names.category) return filed.get(payeeOf(row)) ?? before.get(payeeOf(row)) ?? (income ? 'income' : 'other');
    const make = (text, parent = '') => {
      const c = { key: `new ${row.type} ${parent} ${loose(text)}`, name: text.slice(0, 60), parent, income };
      fresh.categories.set(c.key, c);
      its.push(c);
      return c;
    };
    const top = find(names.category, '') ?? find(names.category) ?? make(names.category);
    if (!names.sub) return top.key;
    return (find(names.sub, top.parent || top.key) ?? make(names.sub, top.parent || top.key)).key;
  };
  const rows = [];
  const bad = [...unread];
  for (const r of read) {
    const no = (why) => void bad.push({ line: r.line, why, text: r.text });
    const row = { type: r.type, date: r.date, line: r.line, account: account(r.names.account), ...(r.note && { note: r.note }) };
    // An amount in another currency than its account's cannot be added to it: how much of the account it took is not known.
    if (r.left.currency !== currencyOf(row.account)) {
      no(`in ${r.left.currency}, and its account is in ${currencyOf(row.account)}`);
      continue;
    }
    let { arrived } = r;
    if (r.type === 'transfer') {
      row.to = account(r.names.to);
      const there = currencyOf(row.to);
      if (row.to === row.account) {
        no('it goes to the account it comes from');
        continue;
      }
      if (!arrived && there === r.left.currency) arrived = r.left;
      if (arrived?.currency !== there) {
        no(`what arrived is not said in ${there}`);
        continue;
      }
    } else {
      row.category = category((r.parts?.[0] ?? r).names, row);
      if (!r.names.category) row.open = true;
      if (r.parts) row.parts = r.parts.map((p) => ({ category: category(p.names, row), cents: p.cents }));
    }
    rows.push({ ...row, ...fieldsOf({ left: r.left, paid: r.paid, arrived, worth: r.worth }) });
  }
  return { rows: markDoubles(rows, all), bad, fresh, currencyOf };
}
/** Rows with the same words are filed together. */
export const payeeOf = ({ type, note }) => `${type} ${loose(note)}`;

// ---- which of them are here already ----

const word = (s) => String(s ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/**
 * Marks each row: `same` when an entry of that day, amount, way, account and note is here, and `near` when one differs in
 * its note, or was typed by hand within three days of it: the person is then asked. Each entry here answers for one row, so
 * two coffees on one day stay two. A bank knows nothing of transfers and refunds: they are held against each other by what
 * went in or out of the account, so cash taken out by hand is found again in the bank's file as money spent.
 */
export function markDoubles(rows, all) {
  const flows = (d) => [`${d.account} ${d.type === 'income' ? d.cents : -d.cents}`, ...(d.type === 'transfer' ? [`${d.to} ${d.arrived ?? d.cents}`] : [])];
  const here = new Map();
  for (const e of all) {
    const its = { e, used: false };
    for (const key of flows(e.data)) (here.get(key) ?? here.set(key, []).get(key)).push(its);
  }
  const take = (row, test) => {
    const list = flows(row).flatMap((key) => here.get(key) ?? []).filter((x) => !x.used && test(x.e));
    const hit = list.find((x) => word(x.e.data.note) === word(row.note)) ?? list[0];
    if (hit) hit.used = true;
    return hit?.e;
  };
  for (const row of rows) row.same = row.near = undefined;
  // The surest first: the same words too, then the same day, then the days around.
  for (const row of rows) row.same = take(row, (e) => e.data.type === row.type && e.data.to === row.to && e.data.date === row.date && word(e.data.note) === word(row.note));
  for (const row of rows) if (!row.same) row.near = take(row, (e) => e.data.date === row.date);
  for (const row of rows) if (!row.same && !row.near) row.near = take(row, (e) => !e.file && e.data.date >= addDays(row.date, -3) && e.data.date <= addDays(row.date, 3));
  return rows;
}

/** A name for what a file holds, so that the same rows brought in on two phones count once. */
export function nameOf(rows) {
  let [a, b] = [0x811c9dc5, 0x1000193];
  for (const ch of JSON.stringify(rows)) {
    a = Math.imul(a ^ ch.charCodeAt(0), 0x01000193) >>> 0;
    b = (Math.imul(b, 31) + ch.charCodeAt(0)) >>> 0;
  }
  return `f${a.toString(36)}${b.toString(36)}`;
}
/** Rows in lots that each fit one record. */
export function lots(rows, most = 150_000) {
  const out = [[]];
  let size = 0;
  for (const row of rows) {
    const n = new TextEncoder().encode(JSON.stringify(row)).length + 1;
    if (size + n > most) {
      out.push([]);
      size = 0;
    }
    out.at(-1).push(row);
    size += n;
  }
  return out;
}

// ---- out again ----

export const HEADS = ['Date', 'Type', 'Category', 'Subcategory', 'Note', 'Amount', 'Currency', 'Account', 'To account', 'Arrived', 'Arrived in', 'Worth', 'Worth in', 'Paid', 'Paid in currency', 'Entry ID'];
/** A cell as text a spreadsheet will not take for a formula. */
const quoted = (s) => {
  const text = /^[=+@\t\r]|^-(?!\d)/.test(s) ? `'${s}` : s;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};
const WORDS = { spent: 'Spent', income: 'Income', transfer: 'Transfer' };
/** Every entry as CSV, oldest first. A split one is a row for each part, with the same Entry ID. */
export function toCsv(all, { categories, accounts, home }) {
  const name = (map, key) => map.get(key)?.name ?? '';
  const lines = [...all].reverse().flatMap(({ id, data: d }) => {
    const { left, paid, arrived, worth } = amountsOf(d, (key) => accounts.get(key)?.currency || home);
    const code = left.currency;
    // Two cells for each amount: the figure, and the currency it is in.
    const cells = (a) => (a ? [plain(a.cents, a.currency), a.currency] : ['', '']);
    const shares = (a) => (a ? partsOf(d, a.cents).map((p) => amount(a.currency, p.cents)) : []);
    const worths = shares(worth);
    const paids = shares(paid === left ? null : paid);
    return partsOf(d).map((p, i) => {
      const parent = categories.get(p.category)?.parent;
      return [
        d.date, WORDS[d.type],
        d.type === 'transfer' ? '' : name(categories, parent || p.category), d.type !== 'transfer' && parent ? name(categories, p.category) : '',
        d.note ?? '', plain(p.cents, code), code, name(accounts, d.account),
        d.type === 'transfer' ? name(accounts, d.to) : '',
        ...cells(arrived), ...cells(worths[i]), ...cells(paids[i]), id,
      ];
    });
  });
  return `\ufeff${[HEADS, ...lines].map((l) => l.map((c) => quoted(String(c))).join(',')).join('\r\n')}\r\n`;
}
