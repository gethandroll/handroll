import { CssSyntaxError, parse, type Declaration } from 'postcss';
import type { Finding } from '../../contract';
import { held, resolve, type Rule } from './index';

// The app host serves a stylesheet under `style-src 'self'`, so an `@import` can only name a file of the app.
// Other loads (`url()` for an image or a font) are checked only for a path the app does not hold.

const IMPORT_TARGET = /^\s*(?:url\(\s*)?(?:"([^"]*)"|'([^']*)'|([^\s)"']+))/i;
const URL_CALL = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^\s)"']*))\s*\)/gi;
const OTHER_HOST = /^(?:https?:)?\/\//i;

const newlines = (text: string) => text.split('\n').length - 1;

/** Rules for a stylesheet: its syntax, and what it loads. */
export const css: Rule = (file, paths) => {
  if (file.text === undefined || !file.path.toLowerCase().endsWith('.css')) return [];
  let root;
  try {
    root = parse(file.text, { from: file.path });
  } catch (error) {
    if (!(error instanceof CssSyntaxError)) throw error;
    return [
      {
        file: file.path,
        line: error.line ?? 1,
        rule: 'css-syntax',
        message: `CSS syntax error: ${error.reason}. Fix this line; the browser drops the rules around it.`,
      },
    ];
  }

  const found: Finding[] = [];
  const missing = (ref: string, line: number, how: string) => {
    const path = resolve(ref, file.path);
    if (path === null || held(path, paths)) return;
    found.push({
      file: file.path,
      line,
      rule: 'missing-path',
      message: `${how} loads ${path}, which the app does not hold. Add that file or correct the path.`,
    });
  };

  root.walkAtRules('import', (rule) => {
    const match = IMPORT_TARGET.exec(rule.params);
    const ref = match?.[1] ?? match?.[2] ?? match?.[3];
    if (ref === undefined) return;
    const line = rule.source?.start?.line ?? 1;
    if (OTHER_HOST.test(ref.trim())) {
      found.push({
        file: file.path,
        line,
        rule: 'other-host',
        message: `@import of ${ref} is refused: a stylesheet loads only from the app's own files. Copy that stylesheet into the app and import the copy.`,
      });
    } else missing(ref, line, `@import ${ref}`);
  });

  root.walkDecls((decl: Declaration) => {
    const first = decl.source?.start?.line ?? 1;
    // A value can span lines: place each url() on its own line.
    const before = newlines(decl.prop + (decl.raws.between ?? ''));
    for (const m of decl.value.matchAll(URL_CALL)) {
      const ref = m[1] ?? m[2] ?? m[3] ?? '';
      missing(ref, first + before + newlines(decl.value.slice(0, m.index)), `url(${ref})`);
    }
  });

  return found;
};
