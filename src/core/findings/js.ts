import { parse, type AnyNode, type Expression, type Program, type SpreadElement } from 'acorn';
import { full, fullAncestor } from 'acorn-walk';
import { API_PATHS, LIBRARY_PREFIX, type Finding } from '../../contract';
import { isEventHandler, specifierFrom, type ImportNames } from './html';
import { held, linesOf, missing, notServed, otherHost, resolve, type Found, type Libraries, type Rule } from './index';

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
 * are often feature tests and fallbacks that a page never reaches, so only its syntax, its static imports and its fetches
 * of a path under /api are sure: no library asks for one of those by its whole path, so it is the app calling a server.
 */
export const BUILT_LINE = 500;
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
 * The served library a bare specifier names (`three`), as the path to import it by: its newest version, which a new app
 * should start on. A file of three.js's addons (`three/addons/x.js`) is in a library of its own.
 */
function libraryPath(specifier: string, libraries: Libraries): string | null {
  const parts = specifier.split('/');
  const addon = /^three\/(addons|examples\/jsm)\//.test(specifier);
  const name = addon ? 'three-addons' : specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0]!;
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

const isApi = (path: string) => path === 'api' || path.startsWith('api/');
const API = new RegExp(`^api/(?:${API_PATHS.join('|').replaceAll(':id', '[^/]+')})$`);

/**
 * The path under /api that a reference from the root names, with no leading slash, or null. A slash at its end is kept: it
 * makes another path, which `resolve` takes for a folder and passes over.
 */
function apiPath(ref: string): string | null {
  if (!ref.startsWith('/') || ref.startsWith('//') || !URL.canParse(ref, 'https://app.invalid')) return null;
  const path = new URL(ref, 'https://app.invalid').pathname.slice(1);
  return isApi(path) ? path : null;
}

/** What is wrong with a fetch of a path under /api, which the app's host answers itself, or null when it serves it. */
const apiProblem = (ref: string, path: string): Problem =>
  API.test(path)
    ? null
    : {
        rule: 'missing-path',
        message: `Cannot fetch ${ref}: the app's host serves no /${path} and answers 404. An app has no server of its own: read and write its records with the data client (import { handroll } from '/_handroll/client.js').`,
      };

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
  const api = use === 'fetch' && !fromScript ? apiPath(ref) : null;
  if (api !== null) return apiProblem(ref, api);
  // A module specifier is resolved from the script; a fetch or worker URL from the page.
  const path = use === 'import' || fromScript ? resolve(ref, source.path) : fromPage(ref, source.page, paths);
  if (path === null) return null;
  const why = missing(path, paths, libraries);
  if (why === null) {
    const language = use === 'fetch' ? null : notServed(path);
    return language === null ? null : { rule: 'ts-not-served', message: language };
  }
  if (use === 'fetch') {
    if (isApi(path)) return apiProblem(ref, path);
    // The app host serves a page file at its name without the extension.
    if (!path.split('/').at(-1)!.includes('.') && held(`${path}.html`, paths, libraries)) return null;
  }
  // A script in a folder may be a worker, which loads from beside itself.
  if (use !== 'import' && source.page === null && held(resolve(ref, source.path) ?? '', paths, libraries)) return null;
  return { rule: 'missing-path', message: `Cannot ${use === 'worker' ? 'start a worker from' : use} ${ref}. ${why}` };
}

/** Elements of SVG. Text that holds them may be a picture's source, where a style attribute works, and not markup of the page. */
const DRAWN = /^(?:svg|g|defs|path|rect|circle|ellipse|line|polyline|polygon|text|tspan|use|image|stop|\w+Gradient)$/i;
/** Text that is a whole document or picture of its own: a page to save, an SVG to draw. */
const OWN_DOCUMENT = /<!doctype|<html\b|\sxmlns\s*=/i;
/** The ways a script has the browser parse markup into the page, by name. Without one, markup it holds may be for anything. */
const PARSES = /\b(?:innerHTML|outerHTML|insertAdjacentHTML|createContextualFragment)\b|\bdocument\s*\.\s*write(?:ln)?\b/;
const JQUERY = /(?:\$|\bjQuery)\s*\(/;
const JQUERY_PARSES = /\.\s*(?:html|append|prepend|before|after|replaceWith)\s*\(/;
/** What gives a script a document no policy covers, or writes one out: a style attribute set there may be kept. */
const APART = /\b(?:XMLSerializer|DOMParser|createHTMLDocument|createDocument)\b/;
/** A template, whose markup keeps its styles when it is cloned into the page and loses them when it is moved there. */
const TEMPLATE = /createElement\(\s*["'`]template["'`]/i;
/** What makes a file or a clipboard entry of its text, or a URL of it, which no policy of the page's reaches. */
const ELSEWHERE = new Set(['Blob', 'File', 'ClipboardItem', 'setData', 'writeText', 'encodeURIComponent', 'encodeURI', 'btoa']);
/** The properties that take markup as plain text. */
const PLAIN = new Set(['textContent', 'innerText', 'value', 'nodeValue', 'title']);

/** An attribute of written markup that the page's policy refuses: a `style`, or an event handler. */
interface Refused {
  at: number;
  handler: boolean;
}

/**
 * The tags that a string or a template writes with a `style` or a handler attribute, and a string that goes on with one, as
 * in `'<b class="' + c + '" style="…'`. The page's policy drops both, and no error stops the script.
 */
function refusedIn(node: AnyNode, source: string): Refused[] {
  if (node.type !== 'TemplateLiteral' && !(node.type === 'Literal' && typeof node.value === 'string')) return [];
  const spans = node.type === 'TemplateLiteral' ? node.quasis : [{ start: node.start + 1, end: node.end - 1 }];
  // An expression in a template counts as one letter, since it may hold a `>` of its own.
  const whole = spans.map((s) => source.slice(s.start, s.end)).join('x');
  if (!/style|\son/i.test(whole) || OWN_DOCUMENT.test(whole)) return [];
  const found: Refused[] = [];
  let [span, before] = [0, 0]; // the piece an offset is in, and where that piece begins in `whole`
  for (const { 0: tag, 1: name, index } of whole.matchAll(/^\\?["']?(?=\s)[^<>]*|<([a-z][\w-]*)[^<>]*/gi)) {
    const goesOn = name === undefined ? /^\\?["']?\s+(?:style|on[a-z]+)\s*=/i.exec(tag)?.[0] : undefined;
    if (name === undefined && goesOn === undefined) continue;
    const seen = { style: false, handler: false };
    for (const m of (goesOn ?? tag).matchAll(/\s(style|on[a-z]+)\s*=/gi)) {
      const handler = isEventHandler(m[1]!.toLowerCase());
      if (handler ? seen.handler : seen.style || m[1]!.toLowerCase() !== 'style' || (name !== undefined && DRAWN.test(name))) continue;
      seen[handler ? 'handler' : 'style'] = true;
      const offset = index + m.index;
      for (let next = before + spans[span]!.end - spans[span]!.start + 1; next <= offset; next = before + spans[span]!.end - spans[span]!.start + 1) {
        before = next;
        span++;
      }
      found.push({ at: spans[span]!.start + offset - before, handler });
    }
  }
  return found;
}

/** The name a call or a member goes by at its end: `setData` of `event.clipboardData.setData`. */
const lastName = (n: AnyNode): string | null =>
  n.type === 'Identifier' ? n.name : n.type === 'MemberExpression' && !n.computed && n.property.type === 'Identifier' ? n.property.name : null;

/** Whether what a node holds goes elsewhere than into the page as markup, or is set there by a library that makes it work. */
function goesElsewhere(n: AnyNode, urls: Set<AnyNode>): boolean {
  switch (n.type) {
    case 'TaggedTemplateExpression':
      return true;
    case 'NewExpression':
    case 'CallExpression':
      return ELSEWHERE.has(lastName(n.callee) ?? '');
    case 'AssignmentExpression':
      return n.left.type === 'MemberExpression' && PLAIN.has(lastName(n.left) ?? '');
    case 'BinaryExpression':
      if (n.operator !== '+' || !(urls.has(n.left) || /^data:/i.test(text(n.left as Arg) ?? ''))) return false;
      urls.add(n);
      return true;
    default:
      return false;
  }
}

/** The lines after the first of a finding that tells of several. */
const alsoOn = (more: number[]) =>
  more.length ? ` Also on line${more.length > 1 ? 's' : ''} ${more.slice(0, 12).join(', ')}${more.length > 12 ? ` and ${more.length - 12} more` : ''}.` : '';

/** One finding for all the places in a script that break the same rule, or none. */
function together(source: Source, offsets: number[], lineAt: (offset: number) => number, rule: string, message: (also: string) => string): Finding[] {
  const [line, ...more] = [...new Set(offsets.map((at) => source.line - 1 + lineAt(at)))].sort((a, b) => a - b);
  return line === undefined ? [] : [{ file: source.path, line, rule, message: message(alsoOn(more)) }];
}

/**
 * The notes on a script that parses markup with style or handler attributes into the page, or sets a style attribute
 * itself: one for each kind, with their lines. A note, since a string does not say where it goes. Markup of a tagged template is passed
 * over: a library such as htm or lit reads it and may set the style from script, which works; so is a style in a script
 * that parses into a `<template>`, and what becomes a file, a URL or plain text, there or by the name of the variable that holds it.
 */
function writtenMarkup(source: Source, ast: Program, lineAt: (offset: number) => number): Finding[] {
  const parses = PARSES.test(source.text) || (JQUERY.test(source.text) && JQUERY_PARSES.test(source.text));
  const template = TEMPLATE.test(source.text);
  const sets = !APART.test(source.text);
  if (!parses && !sets) return [];
  const styled: (Refused & { from: number; name?: string })[] = [];
  const attributes: Refused[] = [];
  const named: { from: number; name: string }[] = [];
  const away = new Set<string>();
  const urls = new Set<AnyNode>();
  try {
    // A node comes after all inside it, so what it holds is at the end of each list.
    full(ast, (node) => {
      const n = node as AnyNode;
      if (sets && n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && lastName(n.callee) === 'setAttribute')
        if (n.arguments[1] && !['', null].includes(n.arguments[1].type === 'Literal' ? (n.arguments[1].value as string | null) : 'set')) {
          const name = text(n.arguments[0])?.toLowerCase() ?? '';
          if (name === 'style' || isEventHandler(name)) attributes.push({ at: n.start, handler: name !== 'style' });
        }
      if (!parses) return;
      if (n.type === 'Identifier') named.push({ from: n.start, name: n.name });
      else if (goesElsewhere(n, urls)) {
        while (styled.length && styled.at(-1)!.from >= n.start) styled.pop();
        while (named.length && named.at(-1)!.from >= n.start) away.add(named.pop()!.name);
      } else {
        const name =
          n.type === 'VariableDeclarator'
            ? lastName(n.id)
            : n.type === 'AssignmentExpression'
              ? lastName(n.left)
              : n.type === 'FunctionDeclaration'
                ? n.id?.name
                : null;
        if (name) for (let i = styled.length - 1; i >= 0 && styled[i]!.from >= n.start && !styled[i]!.name; i--) styled[i]!.name = name;
        for (const refused of refusedIn(n, source.text)) styled.push({ ...refused, from: n.start });
      }
    });
  } catch (error) {
    if (error instanceof RangeError) return []; // nested deeper than the stack
    throw error;
  }
  const kept = [...attributes, ...styled.filter(({ name, handler }) => (handler || !template) && (!name || !away.has(name)))];
  const at = (handler: boolean) => kept.filter((k) => k.handler === handler).map((k) => k.at);
  return [
    ...together(
      source,
      at(false),
      lineAt,
      'written-style',
      (also) =>
        `The page's policy refuses a \`style\` attribute a script writes, in markup (as with innerHTML) or by setAttribute, so it has no effect.${also} Use a class, or set \`element.style.cssText\`. For a finished app with much such markup, the guide's section \`existing\` has a short script.`,
    ),
    ...together(
      source,
      at(true),
      lineAt,
      'written-handler',
      (also) =>
        `The page's policy refuses a handler attribute such as \`onclick\` a script writes, in markup or by setAttribute, so it never runs.${also} Remove it, and after adding the markup call \`addEventListener\`, on the element or once on what holds them all.`,
    ),
  ];
}

/**
 * What to say of a sound, a video, a font, a fetch or a worker whose address the page's policy refuses. A note: the page
 * starts all the same, and a script may give the element another address, or have an answer to the failure.
 */
export const refusedLoad = (what: string, also = '') =>
  `The page's policy refuses this address for ${what}, so it loads nothing: \`data:\` works for pictures only, and sounds, videos and fonts come only from the app's own files.${also} Save it as a file of the app and load that by its path, or check that the page does without it.`;

const DATA = /^\s*data:/i;
const DATA_FONT = /^\s*url\(\s*["']?data:/i;
/** A sound shorter than this, as text, holds nothing to hear: players take one to clear an element or to be let play. */
const SILENCE = 400;

/** Whether an address of a sound or a video is one the page's policy refuses. */
export const refusedMedia = (ref: string) => (DATA.test(ref) ? ref.trim().length > SILENCE : otherHost(ref.trim()));
/** Whether an address is a sound's or a video's by its own words. */
const IS_MEDIA = /^\s*data:(?:audio|video)\/|\.(?:mp3|ogg|oga|wav|m4a|aac|flac|opus|mp4|webm)(?:[?#]|\s*$)/i;

/** The note on a script that plays, fetches or starts what the policy refuses: an address written there, or held by a name given once. */
function refusedLoads(source: Source, ast: Program, lineAt: (offset: number) => number): Finding[] {
  if (!/data:|\/\//i.test(source.text)) return [];
  const held = new Map<string, { urls: string[]; within: boolean }>(); // a name's address, or those an object of nothing else holds
  const bound = new Map<string, number>(); // how often a name is given, or something in it
  const minded = new Set<string>(); // names whose failure to load the script listens for
  const found: { at: number; element?: string }[] = [];
  const bind = (name: string) => bound.set(name, (bound.get(name) ?? 0) + 1);
  /** Whether each address a node may name passes a test; false when none is known. */
  const each = (node: Arg | null | undefined, test: (url: string) => boolean): boolean => {
    const literal = text(node);
    if (literal !== null) return test(literal);
    const within = node?.type === 'MemberExpression';
    const name = within ? node.object : node;
    const given = name?.type === 'Identifier' && bound.get(name.name) === 1 ? held.get(name.name) : undefined;
    return given?.within === within && given.urls.every(test);
  };
  try {
    full(ast, (node, _state, type) => {
      const n = node as AnyNode;
      if (type === 'VariablePattern' && n.type === 'Identifier') bind(n.name);
      if (n.type === 'AssignmentExpression' && n.left.type === 'MemberExpression' && n.left.object.type === 'Identifier') {
        bind(n.left.object.name);
        if (lastName(n.left) === 'onerror') minded.add(n.left.object.name);
      }
      if (n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && n.callee.object.type === 'Identifier')
        if (lastName(n.callee) === 'addEventListener' && text(n.arguments[0]) === 'error') minded.add(n.callee.object.name);
      if (n.type !== 'VariableDeclarator' || n.id.type !== 'Identifier') return;
      const literal = text(n.init);
      if (literal !== null) held.set(n.id.name, { urls: [literal], within: false });
      if (n.init?.type !== 'ObjectExpression' || n.init.properties.length === 0) return;
      const values = n.init.properties.map((p) => (p.type === 'Property' ? text(p.value as Expression) : null));
      if (values.every((v) => v !== null)) held.set(n.id.name, { urls: values, within: true });
    });
    fullAncestor(ast, (node, _state, ancestors) => {
      const n = node as AnyNode;
      if (n.type === 'NewExpression') {
        const name = lastName(n.callee) ?? '';
        const [first, second] = n.arguments;
        const refused = isGlobalCall(n.callee, 'Audio')
          ? each(first, refusedMedia)
          : WORKERS.has(name)
            ? each(first, (url) => DATA.test(url))
            : name === 'FontFace' && each(second, (url) => DATA_FONT.test(url));
        if (refused) found.push({ at: n.start });
      } else if (n.type === 'CallExpression') {
        if (isGlobalCall(n.callee, 'fetch') && each(n.arguments[0], (url) => DATA.test(url)) && !guarded(ancestors as AnyNode[])) found.push({ at: n.start });
      } else if (n.type === 'AssignmentExpression' && n.left.type === 'MemberExpression' && lastName(n.left) === 'src') {
        if (each(n.right, (url) => IS_MEDIA.test(url) && refusedMedia(url)))
          found.push({ at: n.start, element: n.left.object.type === 'Identifier' ? n.left.object.name : undefined });
      }
    });
  } catch (error) {
    if (error instanceof RangeError) return [];
    throw error;
  }
  const at = found.filter(({ element }) => !element || !minded.has(element)).map((f) => f.at);
  return together(source, at, lineAt, 'refused-load', (also) => refusedLoad('what this script loads', also));
}

export const js: Rule = (file, paths, libraries, names) =>
  !SCRIPT.test(file.path) || file.text === undefined
    ? []
    : // A page may load a file either way, and a classic script runs sloppy-mode code (`with`, octal literals, `<!--` comments) that a module rejects.
      script({ text: file.text, path: file.path, line: 1, page: null, kinds: ['module', 'script'] }, paths, libraries, names);

/** The rules for one script. Its syntax error is the one of the first kind it may be. */
export function script(source: Source, paths: ReadonlySet<string>, libraries: Libraries, names?: ImportNames): Found[] {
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

/** What may keep the code in it from running, beside a function. */
const CONDITIONS = new Set([
  'IfStatement',
  'ConditionalExpression',
  'LogicalExpression',
  'SwitchStatement',
  'WhileStatement',
  'ForStatement',
  'ForInStatement',
  'ForOfStatement',
  'CatchClause',
  'ChainExpression',
  'AssignmentPattern',
  'PropertyDefinition',
]);

/**
 * Whether a failure here may never come, or have an answer: the code is under a condition, in a function, whose caller may
 * catch it, in a `try`, or in a chain with a `catch`. Only code sure to run as the script loads is sure to stop it.
 */
const mayCope = (ancestors: AnyNode[]) =>
  guarded(ancestors) ||
  ancestors.some((n) => /Function/.test(n.type) || CONDITIONS.has(n.type) || (n.type === 'MemberExpression' && ['catch', 'then'].includes(lastName(n) ?? '')));

/** Whether a value is text, or joined from some. */
const isText = (n: AnyNode | undefined) =>
  n?.type === 'TemplateLiteral' ||
  (n?.type === 'Literal' && typeof n.value === 'string') ||
  (n?.type === 'BinaryExpression' && n.operator === '+' && (text(n.left as Arg) !== null || text(n.right) !== null));

function scan(source: Source, paths: ReadonlySet<string>, libraries: Libraries, names: ImportNames | undefined, ast: Program): Found[] {
  const found: Found[] = [];
  const lineAt = linesOf(source.text);
  const add = (node: AnyNode, rule: string, message: string, note?: true) =>
    found.push({ file: source.path, line: source.line - 1 + lineAt(node.start), rule, message, note });
  // A failed fetch or worker throws nothing where it is called: its answer or its error event says so, which the app may heed.
  const addProblem = (node: AnyNode, ref: string | null, use: Use, fromScript = false, note: true | undefined = use === 'import' ? undefined : true) => {
    const wrong =
      ref === null ? null : use === 'import' ? importProblem(ref, source, paths, libraries, names) : problem(ref, use, fromScript, source, paths, libraries);
    if (wrong) add(node, wrong.rule, wrong.message, note);
  };

  // An import or an export from a file stands at the top of a module, never inside anything.
  for (const n of ast.body) {
    if ((n.type === 'ImportDeclaration' || n.type === 'ExportAllDeclaration' || n.type === 'ExportNamedDeclaration') && n.source) {
      addProblem(n, text(n.source), 'import');
    }
  }
  found.push(...writtenMarkup(source, ast, lineAt), ...refusedLoads(source, ast, lineAt));
  if (isBuilt(source.text)) {
    try {
      full(ast, (node) => {
        const n = node as AnyNode;
        if (n.type !== 'CallExpression' || n.callee.type !== 'Identifier' || n.callee.name !== 'fetch') return;
        const ref = text(n.arguments[0]);
        if (ref !== null && apiPath(ref) !== null) addProblem(n, ref, 'fetch');
      });
    } catch (error) {
      // Nested deeper than the stack: what its imports gave still holds.
      if (!(error instanceof RangeError)) throw error;
    }
    return found;
  }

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
    const note = () => mayCope(ancestors as AnyNode[]) || undefined;
    switch (n.type) {
      case 'ImportExpression':
        addProblem(n, text(n.source), 'import', false, note());
        break;
      case 'CallExpression':
        if (n.callee.type === 'Identifier' && n.callee.name === 'fetch') {
          const target = reference(n.arguments[0]);
          addProblem(n, target?.ref ?? null, 'fetch', target?.fromScript);
        }
        if ((isGlobalCall(n.callee, 'setTimeout') || isGlobalCall(n.callee, 'setInterval')) && isText(n.arguments[0]))
          add(
            n,
            'eval',
            "The page's policy refuses a timer whose code is text (script-src has no 'unsafe-eval'), so it never runs. Give it a function: setTimeout(() => go(), 500).",
            true,
          );
        if ((isGlobalCall(n.callee, 'eval') || isGlobalCall(n.callee, 'Function')) && !guarded(ancestors as AnyNode[])) {
          add(
            n,
            'eval',
            "The page's policy refuses eval and Function (script-src has no 'unsafe-eval'), so this call throws. Write the code out, or parse the data with JSON.parse; or put the call in a try block that has a fallback.",
            note(),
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
              note(),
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
