import { parse, type AnyNode, type Expression, type Program, type SpreadElement } from 'acorn';
import { full, fullAncestor } from 'acorn-walk';
import { LIBRARY_PREFIX, LIMITS, type Finding, type WrittenFile } from '../../contract';
import { held, resolve, type Libraries, type Rule } from './index';

// Rules for a script: its syntax, and what it imports and loads. Only a literal is checked; a template with
// expressions, a variable or a call is passed over, because what it names is not known before the script runs.
// The policy that refuses what these rules report is the app host's `script-src`, `connect-src` and `worker-src`.

type Arg = Expression | SpreadElement;

const SCRIPT = /\.m?js$/;
const TYPESCRIPT = /\.(?:m?ts|tsx)$/;
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;
const WORKERS = new Set(['Worker', 'SharedWorker']);
const GLOBALS = new Set(['window', 'globalThis', 'self']);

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
 * The path a fetch or worker URL names from a page. The script does not know which page loads it, so a relative URL is
 * checked only when every page is at the root, and the root is then the folder it resolves from.
 */
function fromPage(ref: string, paths: ReadonlySet<string>): string | null {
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

/**
 * Whether a reference is on a host other than the app's. An app host's name is `<slug>--<user>.<domain>`, and a page does
 * not know its own domain, so a name with `--` in its first label is taken to be the app's own, and let pass.
 */
function otherHost(ref: string): boolean {
  if (!/^(?:https?:)?\/\//i.test(ref)) return false;
  try {
    return !new URL(ref.startsWith('//') ? `https:${ref}` : ref).hostname.split('.')[0]!.includes('--');
  } catch {
    return false;
  }
}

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
  const id = newestId(name, libraries);
  return id && `${LIBRARY_PREFIX}${id}/index.js`;
}

type Use = 'import' | 'fetch' | 'worker';

/** What is wrong with one literal reference, or null. */
function problem(
  ref: string,
  use: Use,
  fromScript: boolean,
  file: WrittenFile,
  paths: ReadonlySet<string>,
  libraries: Libraries,
): { rule: string; message: string } | null {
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
    const library = libraryPath(ref, libraries);
    if (library) {
      return {
        rule: 'bare-import',
        message: `Cannot import '${ref}': a browser needs a path, not a package name. Import '${library}' instead, unless an import map in the page maps '${ref}'.`,
      };
    }
    const last = ref.split('/').at(-1)!;
    if (last.includes('.'))
      return {
        rule: 'bare-import',
        message: `Cannot import '${ref}': a browser needs a path, not a name. Write './${ref}' for a file of this app, unless an import map in the page maps '${ref}'.`,
      };
    return {
      rule: 'bare-import',
      message: `Cannot import '${ref}': a browser needs a path, not a package name, and no served library has that name. Upload the code as a file and import it by path, or pick a library from /_handroll/libraries.json. If an import map in the page maps the name, this is not a break.`,
    };
  }
  // A module specifier is resolved from the script; a fetch or worker URL from the page.
  const path = use === 'import' || fromScript ? resolve(ref, file.path) : fromPage(ref, paths);
  if (path === null || held(path, paths)) return null;
  if (use === 'fetch') {
    // The app host serves its own /api, and a page file at its name without the extension.
    if (path === 'api' || path.startsWith('api/')) return null;
    if (ref.startsWith('/') && !path.split('/').at(-1)!.includes('.') && held(`${path}.html`, paths)) return null;
  }
  const verb = use === 'import' ? 'imports' : use === 'fetch' ? 'fetches' : 'starts a worker from';
  return { rule: 'missing-path', message: `${file.path} ${verb} ${ref}, but the app has no file ${path}. Upload ${path} or correct the path.` };
}

export const js: Rule = (file, paths, libraries) => {
  if (TYPESCRIPT.test(file.path)) {
    return [
      {
        file: file.path,
        line: 1,
        rule: 'ts-not-served',
        message: 'A browser does not run TypeScript, and the host does not compile it. Write this file as .js, or build it to .js before uploading.',
      },
    ];
  }
  // A file this large is noted as too big and not parsed, so a bundle costs nothing on each write.
  if (!SCRIPT.test(file.path) || file.text === undefined || file.size > LIMITS.file_note_bytes) return [];

  // A file is a break only when it fails as a module and as a classic script: a page may load it either way, and a
  // classic script runs sloppy-mode code (`with`, octal literals, `<!--` comments) that a module rejects.
  let ast: Program | null = null;
  let moduleError: unknown;
  try {
    ast = parse(file.text, { ecmaVersion: 'latest', sourceType: 'module', locations: true, allowHashBang: true });
  } catch (error) {
    moduleError = error;
    try {
      ast = parse(file.text, { ecmaVersion: 'latest', sourceType: 'script', locations: true, allowHashBang: true });
    } catch {
      // Both failed: the module's error is the one reported.
    }
  }
  if (!ast) {
    const { loc, message } = moduleError as SyntaxError & { loc?: { line: number } };
    return [
      {
        file: file.path,
        line: loc?.line ?? 1,
        rule: 'js-syntax',
        message: `Syntax error: ${message.replace(/\s*\(\d+:\d+\)$/, '')}. This file will not run until it is fixed.`,
      },
    ];
  }

  return scan(file, paths, libraries, ast);
};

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

function scan(file: WrittenFile, paths: ReadonlySet<string>, libraries: Libraries, ast: Program): Finding[] {
  const found: Finding[] = [];
  const add = (node: AnyNode, rule: string, message: string) => found.push({ file: file.path, line: node.loc?.start.line ?? 1, rule, message });
  const addProblem = (node: AnyNode, ref: string | null, use: Use, fromScript = false) => {
    const wrong = ref === null ? null : problem(ref, use, fromScript, file, paths, libraries);
    if (wrong) add(node, wrong.rule, wrong.message);
  };

  // Names that hold a blob: URL, so that `new Worker(url)` is seen after `const url = URL.createObjectURL(blob)`.
  const objectUrls = new Set<string>();
  full(ast, (node) => {
    const n = node as AnyNode;
    if (n.type === 'VariableDeclarator' && n.id.type === 'Identifier' && isObjectUrl(n.init)) objectUrls.add(n.id.name);
  });

  fullAncestor(ast, (node, _state, ancestors) => {
    const n = node as AnyNode;
    switch (n.type) {
      case 'ImportDeclaration':
      case 'ExportAllDeclaration':
      case 'ExportNamedDeclaration':
        if (n.source) addProblem(n, text(n.source), 'import');
        break;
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
          if (isObjectUrl(arg) || (arg?.type === 'Identifier' && objectUrls.has(arg.name))) {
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
