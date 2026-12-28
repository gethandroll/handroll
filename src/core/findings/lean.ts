import { LIMITS, type Finding, type WrittenFile } from '../../contract';
import { BUILT_LINE } from './js';

// A page of one file, as a finished game often is, passes what the rules may parse by the pictures and models written in
// it, or by one bundled engine. Neither is what the rules look for, so a big page is checked without them. Both steps
// read the text once from end to end, whatever is in it, and parse nothing.

/** A run of base64 this long, at the start of a string or after `;base64,`, is data. Anywhere else it may be code: a long number, say. */
const DATA_RUN = 1000;
/** Scripts and styles left out of one page at most, each with a note, and the least one is: many small ones are a page too big all the same. */
const CUTS = 5;
const CUT_CHARS = 10_000;
/** What is left of a big page to parse, less than of a small one, since its whole text is in memory beside it. */
const LEFT = LIMITS.findings_file_bytes / 2;
/** The most `<` in a page the rules parse. Each may open an element, and the tree of 200,000 takes all of a Worker's memory. */
const TAGS = 50_000;
const BASE64 = new Uint8Array(128);
for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/') BASE64[c.charCodeAt(0)] = 1;

/** The text with only the start of its long runs of base64, enough that a line a tool wrote still looks like one. A loop, since a regular expression runs out of stack on a run of megabytes. */
function withoutData(text: string): string {
  let out = '';
  let from = 0;
  let run = 0;
  for (let i = 0; i <= text.length; i++) {
    const code = text.charCodeAt(i); // NaN at the end
    if (code < 128 && BASE64[code]) run++;
    else {
      if (run >= DATA_RUN && /(?:["'`]|;base64,)$/i.test(text.slice(Math.max(0, i - run - 8), i - run))) {
        out += text.slice(from, i - run + BUILT_LINE);
        from = i;
      }
      run = 0;
    }
  }
  return out + text.slice(from);
}

interface Body {
  tag: string;
  start: number;
  end: number;
}

/** Where the text of each long script and style of a page stands. One that is not plain to read is left out, and so stays in the page. */
function bodiesOf(text: string): Body[] {
  const open = /<!--|<(script|style)\b([^<>]*)>/gi;
  const bodies: Body[] = [];
  for (let m = open.exec(text); m; m = open.exec(text)) {
    let end: number;
    if (m[1] === undefined) end = text.indexOf('-->', open.lastIndex);
    else {
      const close = new RegExp(`</${m[1]}`, 'gi');
      close.lastIndex = open.lastIndex;
      end = close.exec(text)?.index ?? -1;
    }
    if (end === -1) break;
    // An import map is read for its names, and a script with `<!--` in it may not end at its first end tag.
    if (m[1] !== undefined && end - open.lastIndex >= CUT_CHARS && !/importmap|\/$/i.test(m[2]!) && !text.slice(open.lastIndex, end).includes('<!--'))
      bodies.push({ tag: m[1].toLowerCase(), start: open.lastIndex, end });
    open.lastIndex = end;
  }
  return bodies;
}

/** How often `mark`, one character, stands in a part of a text. */
const count = (mark: string, text: string, from = 0, to = text.length) => {
  let n = 0;
  for (let at = text.indexOf(mark, from); at !== -1 && at < to; at = text.indexOf(mark, at + 1)) n++;
  return n;
};

/**
 * A file as the rules can read it. A page over `LIMITS.findings_file_bytes` comes without its embedded data and then,
 * while it is still too big, without its largest scripts and styles, each of which a note names. Every line keeps its
 * number. A page no rule may parse even so comes without its text, and any other file as it was.
 */
export function lean(file: WrittenFile): { file: WrittenFile; notes: Finding[] } {
  if (file.text === undefined || !/\.html$/i.test(file.path)) return { file, notes: [] };
  const unread = { file: { path: file.path, size: file.size }, notes: [] };
  if (file.size > LIMITS.findings_page_bytes) return unread;
  if (file.size <= LIMITS.findings_file_bytes) return count('<', file.text) > TAGS ? unread : { file, notes: [] };
  const text = withoutData(file.text);
  let size = text.length;
  const cut: Body[] = [];
  if (size > LEFT) {
    for (const body of bodiesOf(text)
      .sort((a, b) => b.end - b.start - (a.end - a.start))
      .slice(0, CUTS)) {
      if (size <= LEFT) break;
      cut.push(body);
      size -= body.end - body.start;
    }
    if (size > LEFT) return unread;
  }
  const notes: Finding[] = [];
  const big = (bytes: number) => (bytes < 1_000_000 ? `${Math.round(bytes / 1000)} kB` : `${(bytes / 1_000_000).toFixed(1)} MB`);
  let out = '';
  let from = 0;
  let line = 1;
  for (const { tag, start, end } of cut.sort((a, b) => a.start - b.start)) {
    line += count('\n', text, from, start);
    notes.push({
      file: file.path,
      line,
      rule: 'not-checked',
      message: `This <${tag}> of ${big(end - start)} was not checked: ${file.path} is too big to check whole. The rest of it was. Look for its errors in the preview${tag === 'script' ? ', and for a `style="…"` in markup it writes, which the page\'s policy refuses' : ''}.`,
    });
    const lines = count('\n', text, start, end);
    out += text.slice(from, start) + '\n'.repeat(lines);
    line += lines;
    size += lines;
    from = end;
  }
  const left = out + text.slice(from);
  return size > LEFT || count('<', left) > TAGS ? unread : { file: { path: file.path, text: left, size }, notes };
}
