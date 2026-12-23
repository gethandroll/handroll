import { HOST_SERVED_PATHS, LIMITS, type Finding, type Findings, type RetiringLibraries, type WrittenFile } from '../../contract';
import { css } from './css';
import { html } from './html';
import { js } from './js';
import { retiringLibrary } from './retiring';
import { size } from './size';

// What a write says about the files it just stored. Findings never refuse a file: a page that breaks is better
// told to the agent that wrote it, in the answer of the write, than found later in a browser.

// The findings import nothing that only the Worker build gives, so core loads in plain Node (the e2e seeds) as well:
// the served libraries and the retiring ones are arguments, which the MCP tools pass from src/libraries.ts.

/** The served libraries, by id (`<name>@<exact version>`), as `LIBRARY_INDEX` holds them. */
export type Libraries = Readonly<Record<string, unknown>>;

/** One rule module: what is wrong with a file, given the path of every file the draft holds and the served libraries. */
export type Rule = (file: WrittenFile, paths: ReadonlySet<string>, libraries: Libraries) => Finding[];

const SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/**
 * The draft path a reference names, with no leading slash, or null when it names none. `/x.js` is from the root; `./x.js`,
 * `../x.js` and `x.js` are from the folder of `from`, the draft path of the file that holds the reference. A query and
 * a hash are dropped. Null for another host, any URL with a scheme (`data:`, `blob:` and an absolute URL on the app's own
 * host included), a bare specifier (`react`, `lodash/fp`, `@scope/pkg`: a name with no extension and no leading `/` or
 * `./`), a `../` that climbs above the root, and a reference to a folder. A null can only miss a finding, never invent one.
 */
export function resolve(ref: string, from: string): string | null {
  const target = ref.trim().split(/[?#]/, 1)[0]!;
  if (target === '' || SCHEME.test(target) || target.startsWith('//')) return null;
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

/** Whether a request for `path` finds something: a draft path, anything the platform serves under `_handroll/`, or a path the app's host serves itself. */
export function held(path: string, paths: ReadonlySet<string>): boolean {
  return paths.has(path) || path.startsWith('_handroll/') || (HOST_SERVED_PATHS as readonly string[]).includes(path);
}

/** The rules whose finding is a note: the file works as it is. Every other rule's is a break. */
const NOTES = new Set<string>(['large-file', 'retiring-library']);

/** The app's server script. It runs on the server and no page loads it, so of the rules for a page only its syntax holds: it may fetch any host it was granted. */
const SCRIPT: Rule = (...args) => js(...args).filter((f) => f.rule === 'js-syntax');

const byPlace = (a: Finding, b: Finding) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line);

/**
 * The findings of the files a call wrote, given the draft's whole file list after the call. Sorted by file, then line; at most `LIMITS.findings_per_file` a file and
 * `LIMITS.findings_max` in all, and `cut` counts what was left out. Reads nothing from storage.
 */
export function check(written: WrittenFile[], paths: ReadonlySet<string>, libraries: Libraries, retiring: RetiringLibraries): Findings {
  const found: Finding[] = [];
  for (const file of written) {
    const rules: Rule[] = [...(file.path === 'script.js' ? [SCRIPT] : [html, css, js]), size, (written) => retiringLibrary(written, retiring)];
    for (const rule of rules) {
      // A rule that fails is a bug in the rule, and the write it follows has succeeded: say so in the log, not in the answer.
      try {
        found.push(...rule(file, paths, libraries));
      } catch (error) {
        console.error('findings rule failed', file.path, error);
      }
    }
  }
  found.sort(byPlace);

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
    (NOTES.has(finding.rule) ? findings.notes : findings.breaks).push(finding);
  }
  return findings;
}
