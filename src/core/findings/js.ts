import { parse, type AnyNode, type Expression, type Program, type SpreadElement } from 'acorn';
import { full, fullAncestor } from 'acorn-walk';
import { LIBRARY_PREFIX, type Finding } from '../../contract';
import { specifierFrom, type ImportNames } from './html';
import { held, linesOf, missing, notServed, otherHost, resolve, type Libraries, type Rule } from './index';

// Rules for a script: its syntax, and what it imports and loads. Only a literal is checked; a template with
// expressions, a variable or a call is passed over, because what it names is not known before the script runs.
// The policy that refuses what these rules report is the app host's `script-src`, `connect-src` and `worker-src`.

type Arg = Expression | SpreadElement;

const SCRIPT = /\.m?js$/;
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;
const WORKERS = new Set(['Worker', 'SharedWorker']);
const GLOBALS = new Set(['window', 'globalThis', 'self']);

/**
 * A line this long was written by a tool. Such a file is a library or a bundle, whose `eval`, workers and dynamic loads
 * are often feature tests and fallbacks that a page never reaches, so only its syntax and its static imports are sure.
 */
const BUILT_LINE = 500;
function isBuilt(text: string) {
  for (let from = 0; from + BUILT_LINE <= text.length;) {
    const end = text.indexOf('\n', from);
    if ((end === -1 ? text.length : end) - from >= BUILT_LINE) return true;
    if (end === -1) return false;
    from = end + 1;
  }
  return false;
}

/** JavaScript to check: a script file, or a script written in a page. */
export interface Source {
  text: string;
  path: string; // the draft path of the file that holds it, which its imports are relative to
  line: number; // the line of that file its text begins on
  page: string | null; // the page that runs it, when that is known
  kinds: ('module' | 'script')[]; // what it may be run as: it is a break only when it is none of them
}

/** The string a node holds when it is a plain literal, or null. */
function text(node: Arg | null | undefined): string | null {
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node?.type === 'TemplateLiteral' && node.expressions.length === 0) return node.quasis[0]!.value.cooked ?? null;
  return null;
}

/**
 * The reference a node names, and what it is relative to. A literal is relative to the page that loads the script, as a
 * browser resolves a fetch or a worker URL. `new URL('<literal>', import.meta.url)`, which bundlers write for a file
 * beside the script, is relative to the script.
 */
function reference(node: Arg | null | undefined): { ref: string; fromScript: boolean } | null {
  const literal = text(node);
  if (literal !== null) return { ref: literal, fromScript: false };
  if (node?.type !== 'NewExpression' || node.callee.type !== 'Identifier' || node.callee.name !== 'URL') return null;
  const base = node.arguments[1];
  const isModuleUrl =
    base?.type === 'MemberExpression' && base.object.type === 'MetaProperty' && base.property.type === 'Identifier' && base.property.name === 'url';
  const ref = isModuleUrl ? text(node.arguments[0]) : null;
  return ref === null ? null : { ref, fromScript: true };
}

/**
 * The path a fetch or worker URL names from a page. A script file does not know which page loads it, so a relative URL is
 * checked only when every page is at the root, and the root is then the folder it resolves from.
 */
function fromPage(ref: string, page: string | null, paths: ReadonlySet<string>): string | null {
  if (page !== null) return resolve(ref, page);
  if (!ref.startsWith('/')) {
    for (const path of paths) if (path.endsWith('.html') && path.includes('/')) return null;
  }
  return resolve(ref, 'index.html');
}

/** A name a global is reached by: `eval`, or `window.eval`. */
function isGlobalCall(callee: AnyNode, name: string): boolean {
  if (callee.type === 'Identifier') return callee.name === name;
  return (
    callee.type === 'MemberExpression' &&
    !callee.computed &&
    callee.object.type === 'Identifier' &&
    GLOBALS.has(callee.object.name) &&
    callee.property.type === 'Identifier' &&
    callee.property.name === name
  );
}

const isObjectUrl = (node: Arg | null | undefined) =>
  node?.type === 'CallExpression' &&
  node.callee.type === 'MemberExpression' &&
  node.callee.object.type === 'Identifier' &&
  node.callee.object.name === 'URL' &&
  node.callee.property.type === 'Identifier' &&
  node.callee.property.name === 'createObjectURL';

/** A library id's version as numbers, `[major, minor, patch, build]`: an id with no `-<build>` is build 1. */
const versionOf = (id: string) => {
  const [, major, minor, patch, build = '1'] = /@(\d+)\.(\d+)\.(\d+)(?:-(\d+))?$/.exec(id) ?? [];
  return [major, minor, patch, build].map(Number);
};

/**
 * Below zero when the library id `a` is an older version than `b`, above when newer, zero when the same. Ids are
 * `<name>@<major>.<minor>.<patch>`, with `-<build>` for a rebuild of the same version, and are compared by number:
 * 4.10.0 is newer than 4.2.1, and 4.3.0-2 newer than 4.3.0. The libraries' build scripts parse ids by the same rule,
 * in scripts/, which the Worker may not import, since those files are not part of it.
 */
export function compareIds(a: string, b: string): number {
  const [x, y] = [versionOf(a), versionOf(b)];
  const differs = x.findIndex((part, i) => part !== y[i]);
  return differs < 0 ? 0 : x[differs]! - y[differs]!;
}

/** The newest served id of a library, by its name, or null when none is served. */
export function newestId(name: string, libraries: Libraries): string | null {
  const ids = Object.keys(libraries).filter((id) => id.startsWith(`${name}@`));
  return ids.length ? ids.reduce((newest, id) => (compareIds(id, newest) > 0 ? id : newest)) : null;
}

/**
 * The served library a bare specifier names (`three`, `three/addons/x.js`), as the path to import it by: its newest
 * version, which a new app should start on.
 */
function libraryPath(specifier: string, libraries: Libraries): string | null {
  const parts = specifier.split('/');
  const name = specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0]!;
  const id = newestId(name, libraries) ?? newestId(name.replace(/\.js$/, ''), libraries);
  return id && `${LIBRARY_PREFIX}${id}/index.js`;
}

type Use = 'import' | 'fetch' | 'worker';

/** The addresses the app's import maps give a specifier: by the whole of it, else by its longest prefix that ends in `/`. */
function mapped(specifier: string, { targets: names }: ImportNames): readonly { ref: string; page: string }[] {
  const whole = names.get(specifier);
  if (whole || !names.size) return whole ?? [];
  for (let end = specifier.lastIndexOf('/'); end > 0; end = specifier.lastIndexOf('/', end - 1)) {
    const targets = names.get(specifier.slice(0, end + 1));
    if (targets) return targets.map(({ ref, page }) => ({ ref: ref + specifier.slice(end + 1), page }));
  }
  return [];
}

type Problem = { rule: string; message: string } | null;

/**
 * What is wrong with an import, given the import maps, or null. Which page's map applies is not known, so it is a break
 * only when it is one under each map that names it. A name must be mapped; a path that loads as it is needs no map.
 */
function importProblem(ref: string, source: Source, paths: ReadonlySet<string>, libraries: Libraries, names?: ImportNames): Problem {
  const plain = problem(ref, 'import', false, source, paths, libraries);
  if (plain === null || !names) return plain;
  if (!names.complete) return null;
  const wrong = mapped(specifierFrom(ref, source.path), names).map((t) => problem(t.ref, 'import', false, { path: t.page, page: t.page }, paths, libraries));
  return wrong.length === 0 ? plain : wrong.includes(null) ? null : wrong[0]!;
}

/** What is wrong with one literal reference, or null. */
function problem(ref: string, use: Use, fromScript: boolean, source: Pick<Source, 'path' | 'page'>, paths: ReadonlySet<string>, libraries: Libraries): Problem {
  if (use === 'worker' && ref.startsWith('blob:')) {
    return {
      rule: 'blob-worker',
      message:
        "A worker may not start from a blob: URL (worker-src 'self'). Put the worker's code in its own .js file, upload it and start it with new Worker('./worker.js').",
    };
  }
  if (otherHost(ref)) {
    if (use === 'import') {
      return {
        rule: 'other-host',
        message: `Cannot import ${ref}: scripts run only from this app's own host (script-src 'self'). Upload the file and import it by path, or use a library under ${LIBRARY_PREFIX}.`,
      };
    }
    if (use === 'fetch') {
      return {
        rule: 'other-host',
        message: `Cannot fetch ${ref}: a page reaches only its own host (connect-src 'self'). Have an app script fetch it and read the record the script writes.`,
      };
    }
    return {
      rule: 'other-host',
      message: `Cannot start a worker from ${ref}: a worker runs only from this app's own host (worker-src 'self'). Upload the file and start it by path.`,
    };
  }
  if (use === 'import' && !/^(?:\/|\.\.?\/)/.test(ref) && !SCHEME.test(ref)) {
    // A package may be named like a file (`chart.js`).
    const library = paths.has(resolve(`./${ref}`, source.path) ?? '') ? null : libraryPath(ref, libraries);
    if (library) {
      return {
        rule: 'bare-import',
        message: `Cannot import '${ref}': a browser needs a path, not a package name. Import '${library}' instead.`,
      };
    }
    const last = ref.split('/').at(-1)!;
    if (last.includes('.'))
      return {
        rule: 'bare-import',
        message: `Cannot import '${ref}': a browser needs a path, not a name. Write './${ref}' for a file of this app.`,
      };
    return {
      rule: 'bare-import',
      message: `Cannot import '${ref}': a browser needs a path, not a package name, and no served library has that name. Upload the code as a file and import it by path, or pick a library from /_handroll/libraries.json.`,
    };
  }
  // A module specifier is resolved from the script; a fetch or worker URL from the page.
  const path = use === 'import' || fromScript ? resolve(ref, source.path) : fromPage(ref, source.page, paths);
  if (path === null) return null;
  const why = missing(path, paths, libraries);
  if (why === null) {
    const language = use === 'fetch' ? null : notServed(path);
    return language === null ? null : { rule: 'ts-not-served', message: language };
  }
  if (use === 'fetch') {
    // The app host serves its own /api, and a page file at its name without the extension.
    if (path === 'api' || path.startsWith('api/')) return null;
    if (!path.split('/').at(-1)!.includes('.') && held(`${path}.html`, paths, libraries)) return null;
  }
  // A script in a folder may be a worker, which loads from beside itself.
  if (use !== 'import' && source.page === null && held(resolve(ref, source.path) ?? '', paths, libraries)) return null;
  return { rule: 'missing-path', message: `Cannot ${use === 'worker' ? 'start a worker from' : use} ${ref}. ${why}` };
}

export const js: Rule = (file, paths, libraries, names) =>
  !SCRIPT.test(file.path) || file.text === undefined
    ? []
    : // A page may load a file either way, and a classic script runs sloppy-mode code (`with`, octal literals, `<!--` comments) that a module rejects.
      script({ text: file.text, path: file.path, line: 1, page: null, kinds: ['module', 'script'] }, paths, libraries, names);

/** The rules for one script. Its syntax error is the one of the first kind it may be. */
export function script(source: Source, paths: ReadonlySet<string>, libraries: Libraries, names?: ImportNames): Finding[] {
  let ast: Program | null = null;
  let failure: unknown;
  for (const sourceType of source.kinds) {
    try {
      ast = parse(source.text, { ecmaVersion: 'latest', sourceType, allowHashBang: true });
      break;
    } catch (error) {
      failure ??= error;
    }
  }
  if (!ast) {
    const { loc, message } = failure as SyntaxError & { loc?: { line: number } };
    return [
      {
        file: source.path,
        line: source.line - 1 + (loc?.line ?? 1),
        rule: 'js-syntax',
        message: `Syntax error: ${message.replace(/\s*\(\d+:\d+\)$/, '')}. This script will not run until it is fixed.`,
      },
    ];
  }

  return scan(source, paths, libraries, names, ast);
}

/**
 * Whether a call cannot stop the page: it sits in the block of a `try`, or it is a fallback, the right side of `||` or
 * `??` or the alternate of `?:`, as a library writes a feature test or `freeSelf || Function('return this')()`.
 * `ancestors` runs from the program down to the call itself.
 */
function guarded(ancestors: AnyNode[]): boolean {
  for (let i = ancestors.length - 2; i >= 0; i--) {
    const parent = ancestors[i]!;
    const child = ancestors[i + 1]!;
    if (parent.type === 'TryStatement' && parent.block === child) return true;
    if (parent.type === 'LogicalExpression' && parent.operator !== '&&' && parent.right === child) return true;
    if (parent.type === 'ConditionalExpression' && parent.alternate === child) return true;
  }
  return false;
}

function scan(source: Source, paths: ReadonlySet<string>, libraries: Libraries, names: ImportNames | undefined, ast: Program): Finding[] {
  const found: Finding[] = [];
  const lineAt = linesOf(source.text);
  const add = (node: AnyNode, rule: string, message: string) => found.push({ file: source.path, line: source.line - 1 + lineAt(node.start), rule, message });
  const addProblem = (node: AnyNode, ref: string | null, use: Use, fromScript = false) => {
    const wrong =
      ref === null ? null : use === 'import' ? importProblem(ref, source, paths, libraries, names) : problem(ref, use, fromScript, source, paths, libraries);
    if (wrong) add(node, wrong.rule, wrong.message);
  };

  // An import or an export from a file stands at the top of a module, never inside anything.
  for (const n of ast.body) {
    if ((n.type === 'ImportDeclaration' || n.type === 'ExportAllDeclaration' || n.type === 'ExportNamedDeclaration') && n.source) {
      addProblem(n, text(n.source), 'import');
    }
  }
  if (isBuilt(source.text)) return found;

  // Names that hold a blob: URL, so that `new Worker(url)` is seen after `const url = URL.createObjectURL(blob)`.
  // One name may be bound twice, in two functions, and then what it holds at the worker is not known.
  const objectUrls = new Set<string>();
  const bound = new Map<string, number>();
  full(ast, (node, _state, type) => {
    const n = node as AnyNode;
    if (type === 'VariablePattern' && n.type === 'Identifier') bound.set(n.name, (bound.get(n.name) ?? 0) + 1);
    if (n.type === 'VariableDeclarator' && n.id.type === 'Identifier' && isObjectUrl(n.init)) objectUrls.add(n.id.name);
  });

  fullAncestor(ast, (node, _state, ancestors) => {
    const n = node as AnyNode;
    switch (n.type) {
      case 'ImportExpression':
        addProblem(n, text(n.source), 'import');
        break;
      case 'CallExpression':
        if (n.callee.type === 'Identifier' && n.callee.name === 'fetch') {
          const target = reference(n.arguments[0]);
          addProblem(n, target?.ref ?? null, 'fetch', target?.fromScript);
        }
        if ((isGlobalCall(n.callee, 'eval') || isGlobalCall(n.callee, 'Function')) && !guarded(ancestors as AnyNode[])) {
          add(
            n,
            'eval',
            "The page's policy refuses eval and Function (script-src has no 'unsafe-eval'), so this call throws. Write the code out, or parse the data with JSON.parse; or put the call in a try block that has a fallback.",
          );
        }
        break;
      case 'NewExpression': {
        if (isGlobalCall(n.callee, 'Function')) {
          if (!guarded(ancestors as AnyNode[])) {
            add(
              n,
              'eval',
              "The page's policy refuses new Function (script-src has no 'unsafe-eval'), so this call throws. Write the code out, or parse the data with JSON.parse; or put the call in a try block that has a fallback.",
            );
          }
        } else if (n.callee.type === 'Identifier' && WORKERS.has(n.callee.name)) {
          const arg = n.arguments[0];
          if (isObjectUrl(arg) || (arg?.type === 'Identifier' && objectUrls.has(arg.name) && bound.get(arg.name) === 1)) {
            addProblem(n, 'blob:', 'worker');
          } else {
            const target = reference(arg);
            addProblem(n, target?.ref ?? null, 'worker', target?.fromScript);
          }
        }
        break;
      }
    }
  });
  return found;
}
