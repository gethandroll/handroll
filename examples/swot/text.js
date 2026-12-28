// The words on a card: what is written on it, the pictures and sounds in it, and whether two cards say the same.
//
// A side is plain text. **Two stars** make words bold, and a picture or a sound stands where it belongs as
// [picture:<file id>] or [sound:<file id>].

/** Stars make words bold when they stand around them, and not between numbers and names: `a**2 + b**2` is a sum. */
const LETTER = '[\\p{N}\\p{Script=Latin}\\p{Script=Greek}\\p{Script=Cyrillic}_)\\]]';
const BOLD = `(?<!${LETTER})\\*\\*(?=[^\\s*])([^*\\n]*?[^*\\s])\\*\\*(?!${LETTER.replace(')\\]', '(')})`;
const bold = new RegExp(BOLD, 'u');
const everyBold = new RegExp(BOLD, 'gu');
const FILE = /\[(picture|sound):([^\][\s]+)\]/g;

/** A side in parts, in order: `{text}`, `{bold}`, `{picture}` or `{sound}`. */
export function partsOf(side) {
  const parts = [];
  const words = (text) => {
    for (const [i, piece] of text.split(bold).entries()) if (piece) parts.push(i % 2 ? { bold: piece } : { text: piece });
  };
  let from = 0;
  for (const m of side.matchAll(FILE)) {
    words(side.slice(from, m.index));
    parts.push({ [m[1]]: m[2] });
    from = m.index + m[0].length;
  }
  words(side.slice(from));
  return parts;
}

/** A side as words alone, for a list and for searching. */
export const plain = (side) => side.replace(FILE, ' ').replace(everyBold, '$1').replace(/\s+/g, ' ').trim();
/** A side in one line: its words, and `[picture]` or `[sound]` for what else is on it. */
export const named = (side) => [plain(side), ...new Set(filesIn(side).map((f) => `[${f.kind}]`))].filter(Boolean).join(' ');
/** What a form changed: of the fields it was opened with, those that are different now. The rest are left to whoever changed them meanwhile. */
export const changes = (was, now) => Object.fromEntries(Object.entries(now).filter(([key, value]) => (value ?? '') !== (was[key] ?? '')));
/** The files a side holds, as they are written in it. */
export const filesIn = (...sides) => sides.flatMap((side) => [...side.matchAll(FILE)].map((m) => ({ kind: m[1], id: m[2], mark: m[0] })));
/** A side without its files, for typing in. */
export const typedIn = (side) => side.replace(FILE, '').replace(/\n{3,}/g, '\n\n').trim();

/** The same for two sides that say the same, whatever their capitals, stops and spaces. */
export function sameness(side) {
  const words = plain(side).normalize('NFKC').toLowerCase();
  // Signs count when they are all there is: "+" and "−" are two cards.
  const bare = words.replace(/[^\p{L}\p{M}\p{N}+−×÷=<>%°€$£#/*^-]+/gu, ' ').trim() || words;
  return [bare, ...filesIn(side).map((f) => f.id)].join('|');
}

/** Where a line stands in the notes, however it was wrapped or spaced there: `[from, to]`, or null when it is not in them. */
export function findLine(notes, line) {
  const letters = [];
  const places = [];
  for (const [i, c] of [...notes.matchAll(/[\p{L}\p{M}\p{N}]/gu)].map((m) => [m.index, m[0]])) {
    letters.push(c.toLowerCase());
    places.push([i, i + c.length]);
  }
  const wanted = [...line.matchAll(/[\p{L}\p{M}\p{N}]/gu)].map((m) => m[0].toLowerCase());
  if (!wanted.length) return null;
  outer: for (let at = 0; at + wanted.length <= letters.length; at++) {
    for (let i = 0; i < wanted.length; i++) if (letters[at + i] !== wanted[i]) continue outer;
    return [places[at][0], places[at + wanted.length - 1][1]];
  }
  return null;
}

/**
 * Cards from lines of "question, tab, answer", as Anki, Quizlet and a spreadsheet write them; commas and semicolons
 * do too, when nearly every line has one. Gives `{cards: [{front, back}], left}`, `left` the lines that hold no card.
 */
export function cardsFromLines(text) {
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const named = /^#separator:(\S+)/im.exec(lines)?.[1].toLowerCase();
  const body = lines.replace(/^#[a-z ]+:.*\n?/gim, '');
  const full = body.split('\n').filter((l) => l.trim());
  const mark =
    { tab: '\t', comma: ',', semicolon: ';', pipe: '|' }[named] ??
    ['\t', ';', ','].find((c) => full.length && full.filter((l) => l.includes(c)).length >= full.length * (c === '\t' ? 0.5 : 0.8)) ??
    '\t';
  const rows = [];
  let row = [''];
  let quoted = false;
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (quoted) {
      if (c !== '"') row[row.length - 1] += c;
      else if (body[i + 1] === '"') row[row.length - 1] += body[++i];
      else quoted = false;
    } else if (c === '"' && row.at(-1) === '') quoted = true;
    else if (c === mark) row.push('');
    else if (c === '\n') {
      rows.push(row);
      row = [''];
    } else row[row.length - 1] += c;
  }
  rows.push(row);
  const html = /^#html:true/im.test(lines);
  const clean = (side = '') => (html ? fromHtml(side) : side).trim();
  const filled = rows.map((r) => ({ front: clean(r[0]), back: clean(r[1]) })).filter((c) => c.front || c.back);
  const cards = filled.filter((c) => c.front && c.back);
  return { cards, left: filled.length - cards.length };
}

const NAMED = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", hellip: '…', ndash: '–', mdash: '—', middot: '·', bull: '•', deg: '°', times: '×', divide: '÷', plusmn: '±', rarr: '→', larr: '←', harr: '↔', uarr: '↑', darr: '↓', laquo: '«', raquo: '»', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', euro: '€', pound: '£', sect: '§', micro: 'µ', alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', Delta: 'Δ', lambda: 'λ', mu: 'μ', pi: 'π', sigma: 'σ', omega: 'ω', le: '≤', ge: '≥', ne: '≠', infin: '∞', sup2: '²', sup3: '³', frac12: '½', shy: '', zwj: '\u200d', zwnj: '\u200c', ensp: ' ', emsp: ' ', thinsp: ' ' };
const point = (n) => (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '');
const decoded = (text) =>
  text.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec, hex, name) => (dec ? point(Number(dec)) : hex ? point(parseInt(hex, 16)) : (NAMED[name] ?? all)));

/** Takes out comments and what is no text of a page. By searching and not by a pattern: a file can hold anything, and patterns that look back take minutes over some of it. */
function bare(html) {
  const low = html.toLowerCase();
  const open = new Set(); // what is never closed from here on, so is not looked for again
  let out = '';
  let from = 0;
  for (let at = low.indexOf('<'); at >= 0; at = low.indexOf('<', at)) {
    const end = low.startsWith('<!--', at) ? '-->' : /^<(style|script|title|head)[\s>]/.exec(low.slice(at, at + 8))?.[1];
    const close = end && !open.has(end) ? low.indexOf(end === '-->' ? end : `</${end}`, at) : -1;
    if (close < 0) {
      if (end) open.add(end);
      at++;
      continue;
    }
    out += html.slice(from, at);
    const last = low.indexOf('>', close);
    from = at = last < 0 ? html.length : last + 1;
  }
  return out + html.slice(from);
}

/** A side written in HTML as this app writes one. `file(name, kind)` gives what stands for a picture or a sound. */
export function fromHtml(html, file = () => '') {
  const text = bare(html)
    .replace(/[ \r\n\t\u00a0]+/g, ' ')
    .replace(/\[sound:([^\][]+)\]/g, (_, name) => file(decoded(name), 'sound'))
    .replace(/<img\b[^<>]*>/gi, (tag) => {
      const [, a, b, c] = /\ssrc ?= ?(?:"([^"]*)"|'([^']*)'|([^ >]+))/i.exec(tag) ?? [];
      return file(decoded(a ?? b ?? c ?? ''), 'picture');
    })
    .replace(/<(?:b|strong)(?: [^<>]*)?>([^<*]*)<\/(?:b|strong)>/gi, (all, inside, at, whole) => {
      const words = inside.trim();
      if (!words) return inside;
      const out = inside.replace(words, () => `**${words}**`);
      // Part of a word cannot be bold here: its letters are kept, without stars. A tag beside it ends a word.
      const beside = (c = ' ') => (c === '<' || c === '>' ? ' ' : c);
      return bold.test(beside(whole[at - 1]) + out + beside(whole[at + all.length])) ? out : inside;
    })
    .replace(/<rt\b[^<>]*>([^<]*)<\/rt>/gi, '($1)')
    .replace(/<li\b[^<>]*>/gi, '\n• ')
    .replace(/<\/t[dh]> ?<t[dh]\b[^<>]*>/gi, ' | ')
    .replace(/<(?:br|hr|\/?(?:p|div|ul|ol|tr|table|h[1-6]|blockquote|pre|section))\b[^<>]*>/gi, '\n')
    .replace(/<\/?[a-z][^<>]*>/gi, '');
  return decoded(text)
    .replace(/[ \u00a0]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
