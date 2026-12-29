import { CssSyntaxError, parse, type AtRule, type Declaration } from 'postcss';
import { refusedLoad } from './js';
import { held, missing, otherHost, outsidePicture, resolve, type Found, type Libraries, type Rule } from './index';

// The app host serves a stylesheet under `style-src 'self'`, so an `@import` can only name a file of the app.
// Another `url()` is checked for a path the app does not hold, and, outside a font, for a site no picture loads from.

const IMPORT_TARGET = /^\s*(?:url\(\s*)?(?:"([^"]*)"|'([^']*)'|([^\s)"']+))/i;
const URL_CALL = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^\s)"']*))\s*\)/gi;

/**
 * Whether a block left open on `line` took in rules meant to stand after it. A browser closes what is open at the end of
 * the file, so a last block works as it is; a rule set no deeper than the open block is the sign of a brace forgotten.
 */
function tookRules(text: string, line: number): boolean {
  const [opener = '', ...after] = text.split('\n').slice(line - 1);
  const depth = (s: string) => s.length - s.trimStart().length;
  return !opener.trimStart().startsWith('@') && after.some((s) => s.includes('{') && depth(s) <= depth(opener));
}

const isFont = ({ parent }: Declaration) => parent?.type === 'atrule' && /^font-face$/i.test((parent as AtRule).name);

const newlines = (text: string) => text.split('\n').length - 1;

/** Rules for a stylesheet: its syntax, and what it loads. */
export const css: Rule = (file, paths, libraries) =>
  file.text === undefined || !file.path.toLowerCase().endsWith('.css') ? [] : styles(file.text, file.path, 1, paths, libraries);

/** The rules for the styles in `path`, a stylesheet or a page with a `<style>`, whose text begins on `line`. */
export function styles(text: string, path: string, line: number, paths: ReadonlySet<string>, libraries: Libraries): Found[] {
  const above = line - 1;
  let root;
  try {
    // `<!--` and `-->` are allowed between rules, and mean nothing there.
    root = parse(
      text.replace(/<!--|-->/g, (mark) => ' '.repeat(mark.length)),
      { from: path },
    );
  } catch (error) {
    if (!(error instanceof CssSyntaxError)) throw error;
    // A `}` too many takes no rule with it when only more of them follow.
    if (error.reason === 'Unexpected }') {
      const above = text.split('\n').slice(0, (error.line ?? 1) - 1);
      const at = above.reduce((n, l) => n + l.length + 1, (error.column ?? 1) - 1);
      if (/^[\s}]*$/.test(text.slice(at))) return styles(text.slice(0, at), path, line, paths, libraries);
    }
    if (error.reason === 'Unclosed block' && !tookRules(text, error.line ?? 1)) return [];
    return [
      {
        file: path,
        line: above + (error.line ?? 1),
        rule: 'css-syntax',
        message: `CSS syntax error: ${error.reason}. Fix this line; the browser drops the rules around it.`,
      },
    ];
  }

  const found: Found[] = [];
  // What an `@import` misses is a stylesheet; any other address may have a rule or a fallback that makes up for it.
  const loads = (ref: string, line: number, how: string, note?: true) => {
    if (ref.includes('\\')) return; // an escape of CSS, not read here
    const target = resolve(ref, path);
    const why = target === null ? null : missing(target, paths, libraries);
    if (why !== null) found.push({ file: path, line: above + line, rule: 'missing-path', message: `${how} loads nothing. ${why}`, note });
  };

  root.walkAtRules('import', (rule) => {
    const match = IMPORT_TARGET.exec(rule.params);
    const ref = match?.[1] ?? match?.[2] ?? match?.[3];
    if (ref === undefined) return;
    const line = rule.source?.start?.line ?? 1;
    if (otherHost(ref.trim())) {
      found.push({
        file: path,
        line: above + line,
        rule: 'other-host',
        message: `@import of ${ref} is refused: a stylesheet loads only from the app's own files. Copy that stylesheet into the app and import the copy.`,
      });
    } else loads(ref, line, `@import ${ref}`);
  });

  const spared = new Set<Declaration>(); // sources of a font that has another to take
  root.walkAtRules(/^font-face$/i, (rule) => {
    let src: Declaration | undefined; // a face goes by its last
    rule.walkDecls(/^src$/i, (decl) => {
      if (src) spared.add(src);
      src = decl;
    });
    if (!src) return;
    const refs = [...src.value.matchAll(URL_CALL)].map((m) => m[1] ?? m[2] ?? m[3] ?? '');
    const loadable = (ref: string) => {
      const target = resolve(ref, path);
      return target !== null && held(target, paths, libraries);
    };
    if (/local\(/i.test(src.value) || refs.some(loadable)) {
      spared.add(src);
      return;
    }
    if (refs.length && refs.every((ref) => /^\s*data:/i.test(ref) || otherHost(ref.trim())))
      found.push({ file: path, line: above + (src.source?.start?.line ?? 1), rule: 'refused-load', message: refusedLoad('this font') });
  });

  root.walkDecls((decl: Declaration) => {
    if (spared.has(decl)) return;
    const first = decl.source?.start?.line ?? 1;
    // A value can span lines: place each url() on its own line.
    const before = newlines(decl.prop + (decl.raws.between ?? ''));
    for (const m of decl.value.matchAll(URL_CALL)) {
      const ref = m[1] ?? m[2] ?? m[3] ?? '';
      const line = first + before + newlines(decl.value.slice(0, m.index));
      loads(ref, line, `url(${ref})`, true);
      const outside = isFont(decl) ? null : outsidePicture(ref);
      if (outside !== null) found.push({ file: path, line: above + line, rule: 'outside-picture', message: outside });
    }
  });

  return found;
}
