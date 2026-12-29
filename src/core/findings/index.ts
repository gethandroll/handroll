import {
  HOST_SERVED_PATHS,
  IMAGE_SITES,
  LIBRARY_PREFIX,
  LIMITS,
  PLATFORM_PATHS,
  type Finding,
  type Findings,
  type RetiringLibraries,
  type WrittenFile,
} from '../../contract';
import { css } from './css';
import { html, importNames, type ImportNames } from './html';
import { js, newestId } from './js';
import { lean } from './lean';
import { retiringLibrary } from './retiring';
import { size } from './size';

// What a write says about the files it just stored. Findings never refuse a file: a page that breaks is better
// told to the agent that wrote it, in the answer of the write, than found later in a browser.

// The findings import nothing that only the Worker build gives, so core loads in plain Node (the e2e seeds) as well:
// the served libraries and the retiring ones are arguments, which the MCP tools pass from src/libraries.ts.

/** The served libraries, by id (`<name>@<exact version>`), each with the URLs of its files, as `LIBRARY_INDEX` holds them. */
export type Libraries = Readonly<Record<string, readonly { url: string }[]>>;

/** A finding as a rule gives it: `note` when this one is a thing to check, though the rule's others are breaks. */
export interface Found extends Finding {
  note?: true;
}

/**
 * One rule module: what is wrong with a file, given the path of every file the draft holds, the served libraries and
 * the names the import maps of the app's pages give. A finding must be right, since a false one costs its reader a
 * round trip: what a rule cannot be sure of it leaves out.
 */
export type Rule = (file: WrittenFile, paths: ReadonlySet<string>, libraries: Libraries, names?: ImportNames) => Found[];

const SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/** An address as a browser reads it: without the line ends in it, and with `\\` for `/`, up to its query. */
const asRead = (ref: string) =>
  ref
    .trim()
    .replace(/[\t\n\r]/g, '')
    .replace(/^[^?#]*/, (path) => path.replaceAll('\\', '/'));

/**
 * The draft path a reference names, with no leading slash, or null when it names none. `/x.js` is from the root; `./x.js`,
 * `../x.js` and `x.js` are from the folder of `from`, the draft path of the file that holds the reference. A query and
 * a hash are dropped. Null for another host, any URL with a scheme (`data:`, `blob:` and an absolute URL on the app's own
 * host included), a bare specifier (`react`, `lodash/fp`, `@scope/pkg`: a name with no extension and no leading `/` or
 * `./`), a `../` that climbs above the root, and a reference to a folder. A null can only miss a finding, never invent one.
 */
export function resolve(ref: string, from: string): string | null {
  if (SCHEME.test(ref.trimStart())) return null;
  const target = asRead(ref).split(/[?#]/, 1)[0]!;
  if (target === '' || target.startsWith('//')) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(target);
  } catch {
    return null;
  }
  const rooted = decoded.startsWith('/');
  const segments = decoded.split('/');
  const last = segments.at(-1)!;
  if (!rooted && !decoded.startsWith('./') && !decoded.startsWith('../') && !last.includes('.')) return null;
  if (last === '' || last === '.' || last === '..') return null;
  const out = rooted ? [] : from.split('/').slice(0, -1);
  for (const segment of segments) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') {
      if (out.pop() === undefined) return null;
    } else out.push(segment);
  }
  return out.join('/');
}

const LIBRARY_FOLDER = LIBRARY_PREFIX.slice(1);

/** Whether a request for `path` finds something: a draft path, a file the platform serves under `_handroll/`, or a path the app's host serves itself. */
export function held(path: string, paths: ReadonlySet<string>, libraries: Libraries): boolean {
  if (path.startsWith(LIBRARY_FOLDER)) {
    const id = path.slice(LIBRARY_FOLDER.length).split('/', 1)[0]!;
    return Object.hasOwn(libraries, id) && libraries[id]!.some((f) => f.url === `/${path}`);
  }
  return paths.has(path) || ([...HOST_SERVED_PATHS, ...PLATFORM_PATHS] as readonly string[]).includes(path);
}

/** Why a request for `path` finds nothing and what to do, or null when it is `held`. */
export function missing(path: string, paths: ReadonlySet<string>, libraries: Libraries): string | null {
  if (held(path, paths, libraries)) return null;
  if (path.startsWith(LIBRARY_FOLDER)) {
    const id = path.slice(LIBRARY_FOLDER.length).split('/', 1)[0]!;
    if (Object.hasOwn(libraries, id)) return `${id} has no file at /${path}. /_handroll/libraries.json lists its files.`;
    const newest = newestId(id.replace(/@[^@]*$/, ''), libraries);
    return `Handroll does not serve ${id}. ${newest ? `Use ${LIBRARY_PREFIX}${newest}/index.js.` : 'Pick a library from /_handroll/libraries.json.'}`;
  }
  if (path.startsWith('_handroll/')) return `Handroll serves no /${path}. Its files are ${PLATFORM_PATHS.map((p) => `/${p}`).join(', ')}.`;
  return `The app has no file ${path}. Upload it or correct the path.`;
}

/** What to say of a script that is written in a language no browser runs, or null. The file is only its author's source until a page or a script loads it. */
export const notServed = (path: string) =>
  /\.(?:[cm]?tsx?|jsx)$/.test(path)
    ? `A browser does not run ${path.endsWith('x') ? 'JSX' : 'TypeScript'}, and the host does not compile it. Write ${path} as plain .js, or build it to .js, and load that.`
    : null;

/**
 * Whether a reference is on a host other than the app's. An app host's name is `<slug>--<user>.<domain>`, and a page does
 * not know its own domain, so a name with `--` in its first label is taken to be the app's own, and let pass.
 */
export function otherHost(ref: string): boolean {
  if (!/^\s*(?:https?:)?[\\/]{2}/i.test(ref)) return false;
  ref = asRead(ref);
  try {
    return !new URL(ref.startsWith('//') ? `https:${ref}` : ref).hostname.split('.')[0]!.includes('--');
  } catch {
    return false;
  }
}

const SHOWN_CHARS = 100; // of an address in a message, which must keep room for what to do

/**
 * What to say of a picture that the page's policy refuses for the site it is on, or null for any other address. One of a
 * listed site over plain http is let pass: whether it loads is up to the browser.
 */
export function outsidePicture(ref: string): string | null {
  if (!otherHost(ref)) return null;
  const address = asRead(ref);
  const { hostname } = new URL(address, 'https://app.invalid');
  if (IMAGE_SITES.includes(hostname)) return null;
  const shown = address.length > SHOWN_CHARS ? `${address.slice(0, SHOWN_CHARS)}…` : address;
  return `Save this picture: a record's with \`import_pictures\`, any other as a file of the app. It stays blank as it is, because the page's policy refuses its site: ${shown}. Pictures load only from the app and from ${IMAGE_SITES.join(', ')}.`;
}

/** The line, from 1, of an offset in a text. */
export function linesOf(text: string): (offset: number) => number {
  let starts: number[] | undefined;
  return (offset) => {
    if (!starts) {
      starts = [0];
      for (let at = text.indexOf('\n'); at !== -1; at = text.indexOf('\n', at + 1)) starts.push(at + 1);
    }
    let [low, high] = [0, starts.length];
    while (low < high) {
      const middle = (low + high) >> 1;
      if (starts[middle]! <= offset) low = middle + 1;
      else high = middle;
    }
    return low;
  };
}

/** The files the rules parse. */
export const PARSED = /\.(?:html|css|m?js)$/i;

/**
 * The rules whose finding is a note: the file works as it is, or something else in the app may make up for what the rule
 * saw, so it is a thing to check. A break is said only of what nothing else on the page can make work.
 */
const NOTES = new Set<string>(['large-file', 'not-checked', 'outside-picture', 'refused-load', 'retiring-library', 'written-handler', 'written-style']);

/** The rules whose break can stop a script of the page. */
export const STOPS: ReadonlySet<string> = new Set(['js-syntax', 'html-syntax', 'missing-path', 'bare-import', 'other-host']);

/** What is left out first when an answer has too many: a note, then a break that stops no script. */
const isNote = ({ rule, note }: Found) => note === true || NOTES.has(rule);
const weight = (f: Found) => (isNote(f) ? 2 : STOPS.has(f.rule) ? 0 : 1);

/** The app's server script. It runs on the server and no page loads it, so of the rules for a page only its syntax holds: it may fetch any host it was granted. */
const SCRIPT: Rule = (...args) => js(...args).filter((f) => f.rule === 'js-syntax');

const NOT_CHECKED: Rule = ({ path }) => [
  {
    file: path,
    line: 1,
    rule: 'not-checked',
    message: `${path} was stored but not checked: it is too big, or came with too much else. Look for its errors in the preview.`,
  },
];

const byPlace = (a: Finding, b: Finding) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line);

/**
 * One line of what an app says of itself: nothing in it that ends the line, hides, or turns the text around it from
 * right to left.
 */
export function clean(text: string, max: number) {
  const line = text.replace(/\s+/g, ' ').replace(/\p{C}/gu, '');
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

/**
 * The findings of the files a call wrote, given the draft's whole file list after the call. `pages` are pages of the draft
 * the call did not write, read for their import maps alone; null when one could not be read. Sorted by file, then line, and the lightest left out first; at most `LIMITS.findings_per_file` a file and
 * `LIMITS.findings_max` in all, and `cut` counts what was left out. Reads nothing from storage, and runs nothing of the files.
 */
export function check(
  written: WrittenFile[],
  paths: ReadonlySet<string>,
  libraries: Libraries,
  retiring: RetiringLibraries,
  pages: WrittenFile[] | null = [],
): Findings {
  const found: Found[] = [];
  const read = written.map(lean);
  const given = importNames([...read.map((r) => r.file), ...(pages ?? [])]);
  const names = pages ? given : { ...given, complete: false };
  let parsed = 0;
  for (const [i, whole] of written.entries()) {
    const { file, notes } = read[i]!;
    const rules: Rule[] = [() => size(whole, paths, libraries), () => retiringLibrary(whole, retiring)];
    if (PARSED.test(file.path)) {
      if (file.text === undefined || file.size > LIMITS.findings_file_bytes || parsed + file.size > LIMITS.findings_call_bytes) rules.push(NOT_CHECKED);
      else {
        parsed += file.size;
        rules.push(() => notes, ...(file.path === 'script.js' ? [SCRIPT] : [html, css, js]));
      }
    }
    for (const rule of rules) {
      // A rule that fails is a bug in the rule, and the write it follows has succeeded: say so in the log, not in the answer.
      try {
        found.push(...rule(file, paths, libraries, names));
      } catch (error) {
        console.error('findings rule failed', file.path, error);
      }
    }
  }
  found.sort((a, b) => weight(a) - weight(b) || byPlace(a, b));

  const findings: Findings = { breaks: [], notes: [], cut: 0 };
  const perFile = new Map<string, number>();
  let kept = 0;
  for (const finding of found) {
    const n = perFile.get(finding.file) ?? 0;
    if (n >= LIMITS.findings_per_file || kept >= LIMITS.findings_max) {
      findings.cut++;
      continue;
    }
    perFile.set(finding.file, n + 1);
    kept++;
    const { file, line, rule, message } = finding;
    (isNote(finding) ? findings.notes : findings.breaks).push({ file, line, rule, message: clean(message, LIMITS.finding_chars) });
  }
  findings.breaks.sort(byPlace);
  findings.notes.sort(byPlace);
  return findings;
}
