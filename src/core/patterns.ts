// A kind's `pattern` and `patternProperties` run on every record write, against text of up to 256 kB that phones, agents
// and share sheets supply. JavaScript's own engine backtracks: `^(a|a)+$` takes seconds on 30 characters, and while it
// runs, every other request in the same isolate waits. So they run on RE2JS, whose time grows with the text's length
// times the pattern's size and no faster. It has no lookaround and no backreferences.
import { format } from '@cfworker/json-schema';
import { RE2JS } from 're2js';

/** The longest pattern a kind may carry: building a longer one could itself be slow. Real field rules are far shorter. */
export const MAX_PATTERN = 256;
/** The largest program a pattern may become, in instructions. A counted repeat is written out: `^.{1,200}$` is about 400. */
const MAX_PROGRAM = 1000;

const HELP =
  "Write it without lookahead, lookbehind, backreferences or [:classes:]. Name letters \\p{L}, not \\p{Letter}, and a script \\p{Script=Latin}, not \\p{Script=Latn}. Limit a text's length with minLength and maxLength, not a large {n,m}. Leave a rule that needs more to the app's page";

/**
 * `pattern` as JSON Schema means it, a JavaScript regular expression with the `u` flag, ready to run in linear time.
 * Throws an `Error` that says why it cannot be, and what to write instead.
 */
export function compilePattern(pattern: string): RE2JS {
  // First: only to read a pattern of 200 kB takes JavaScript seconds.
  if (pattern.length > MAX_PATTERN) throw new Error(`it is longer than ${MAX_PATTERN} characters`);
  let js: RegExp;
  try {
    js = new RegExp(pattern, 'u');
  } catch {
    throw new Error('it is not a valid regular expression');
  }
  // RE2 reads [:alpha:] inside a class as "any letter", and JavaScript as six characters.
  if (/\[:\^?\w+:\]/.test(pattern)) throw new Error(`it has a [:class:]. ${HELP}`);
  let program: RE2JS;
  try {
    // RE2 names a script alone: \p{Greek}. The first alternative steps over an escaped backslash.
    program = RE2JS.compile(RE2JS.translateRegExp(js).replace(/(\\\\)|(\\p\{)(?:Script|sc)=/gi, '$1$2'));
  } catch (error) {
    throw new Error(`it cannot be run in linear time (${error instanceof Error ? error.message : error}). ${HELP}`);
  }
  if (program.programSize() > MAX_PROGRAM) throw new Error(`it is too large to run on every write. ${HELP}`);
  return program;
}

/**
 * The work of running `program` on one character, at most. One that never has two ways to go on takes a step; any other,
 * however small, can take a step for each of its instructions.
 */
export const workPerCharacter = (program: RE2JS) => (program.re2().onepass ? 1 : program.programSize());

/**
 * The validator's own rule for `"format": "url"`, whose nested repeats took exponential time, written to run on RE2JS: it
 * accepts the same texts. An http, https or ftp address of a public IPv4 host or of a name with a top-level domain.
 */
const URL_FORMAT = (() => {
  const x = '[a-z0-9\\u00a1-\\uffff]';
  const label = `${x}+(?:-${x}+)*`;
  const octet = '(?:1?\\d{1,2}|2[0-4]\\d|25[0-5])';
  // Not 10, 127, 169.254, 172.16 to 172.31 or 192.168.
  const network = [
    `(?:[1-9]|1[1-9]|[2-9]\\d|1[013-58]\\d|12[0-689]|16[0-8]|17[013-9]|19[013-9]|2[01]\\d|22[0-3])\\.${octet}`,
    '169\\.(?:1?\\d{1,2}|2[0-4]\\d|25[0-35])',
    '172\\.(?:\\d|0\\d|1[0-5]|3[2-9]|[4-9]\\d|1\\d\\d|2[0-4]\\d|25[0-5])',
    '192\\.(?:\\d{1,2}|1[0-57-9]\\d|16[0-79]|2[0-4]\\d|25[0-5])',
  ].join('|');
  const ip = `(?:${network})\\.${octet}\\.(?:[1-9]\\d?|1\\d\\d|2[0-4]\\d|25[0-4])`;
  const name = `${label}(?:\\.${label})*\\.[a-z\\u00a1-\\uffff]{2,}`;
  return new RegExp(`^(?:https?|ftp)://(?:\\S+@)?(?:${ip}|${name})(?::\\d{2,5})?(?:/\\S*)?$`, 'iu');
})();
let url: RE2JS | undefined;
format.url = (text) => (url ??= RE2JS.compile(RE2JS.translateRegExp(URL_FORMAT))).test(text);

// `"format": "regex"` accepts any text, as a format the validator does not know does: to read a text as a regular expression
// takes JavaScript up to milliseconds each, and a record can hold thousands.
delete format.regex;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Every pattern in a schema, with the path of the keyword that holds it. */
export function patternsIn(node: unknown, path: string): { path: string; pattern: string }[] {
  if (Array.isArray(node)) return node.flatMap((n, i) => patternsIn(n, `${path}[${i}]`));
  if (!isObject(node)) return [];
  return [
    ...(typeof node.pattern === 'string' ? [{ path: `${path}.pattern`, pattern: node.pattern }] : []),
    ...(isObject(node.patternProperties) ? Object.keys(node.patternProperties).map((pattern) => ({ path: `${path}.patternProperties`, pattern })) : []),
    ...Object.entries(node).flatMap(([key, value]) => patternsIn(value, `${path}.${key}`)),
  ];
}

const runs = (pattern: string) => {
  try {
    return !!compilePattern(pattern);
  } catch {
    return false;
  }
};

const REF = /^\$\w*[rR]ef$/;
/** Every reference in a schema. */
const refsIn = (node: unknown): string[] =>
  typeof node !== 'object' || node === null
    ? []
    : Object.entries(node).flatMap(([key, value]) => (REF.test(key) && typeof value === 'string' ? [value] : refsIn(value)));

/** What a local JSON pointer like "#/$defs/x" leads to inside `root`, or undefined. Anchors and remote documents are not supported. */
export function pointed(root: unknown, ref: string): unknown {
  if (ref === '#') return root;
  if (!ref.startsWith('#/')) return undefined;
  let node = root;
  for (const raw of ref.slice(2).split('/')) {
    let seg: string;
    try {
      seg = decodeURIComponent(raw).replace(/~1/g, '/').replace(/~0/g, '~');
    } catch {
      return undefined;
    }
    if (typeof node !== 'object' || node === null || !Object.hasOwn(node, seg)) return undefined;
    node = (node as Record<string, unknown>)[seg];
  }
  return node;
}

/** An `$id` below the root gives the references beside it another root, so where they lead is not known here. */
const hasOwnRoot = (node: unknown): boolean =>
  typeof node === 'object' && node !== null && Object.values(node).some((v) => (isObject(v) && typeof (v.$id ?? v.id) === 'string') || hasOwnRoot(v));

/** Keywords that map names to schemas. */
const MAPS = ['properties', '$defs', 'definitions'];

/**
 * A stored kind's schema without the rules that cannot run, and the path of each. A kind made before patterns ran on
 * RE2JS may hold one it refuses, and a write to that app must not start to fail: the pattern is dropped, and the rest of
 * the schema still holds. Only ever accepts more than `schema` did, so a rule that could turn stricter without the
 * pattern, such as a `not` around it, is dropped whole, and so is a reference to anything that lost a rule.
 */
export function runnableSchema(schema: Record<string, unknown>): { schema: Record<string, unknown>; dropped: string[] } {
  const refused = new Set(patternsIn(schema, '').flatMap(({ pattern }) => (runs(pattern) ? [] : [pattern])));
  if (!refused.size) return { schema, dropped: [] };
  const refs = [...new Set(refsIn(schema))];
  const gone = new Set(hasOwnRoot(schema) ? refs : []);
  let dropped: string[] = [];
  const unfit = (key: string, value: unknown): boolean =>
    // What counts as unevaluated depends on the rules dropped.
    key.startsWith('unevaluated') ||
    (REF.test(key) && typeof value === 'string' && gone.has(value)) ||
    patternsIn({ [key]: value }, '').some(({ pattern }) => refused.has(pattern)) ||
    (typeof value === 'object' && value !== null && Object.entries(value).some(([k, v]) => unfit(k, v)));
  const loosen = (node: unknown, path: string): unknown => {
    if (!isObject(node)) return node;
    return Object.fromEntries(
      Object.entries(node).flatMap(([key, value]): [string, unknown][] => {
        const at = `${path}${key}`;
        if (MAPS.includes(key) && isObject(value))
          return [[key, Object.fromEntries(Object.entries(value).map(([name, v]) => [name, loosen(v, `${at}.${name}.`)]))]];
        // Without prefixItems, items would hold for the first items too.
        const shifted = key === 'items' && unfit('', node.prefixItems);
        if (!shifted && !unfit(key, value)) return [[key, value]];
        if (!shifted && key === 'items' && isObject(value)) return [[key, loosen(value, `${at}.`)]];
        dropped.push(at);
        // A name such a pattern let through is not turned into an unknown field.
        return key === 'patternProperties' ? [[key, { '': true }]] : [];
      }),
    );
  };
  // Dropping a reference changes the schema it was in, which other references may lead to. A chain longer than any that
  // people write loses all its references, so that a long one is not followed a link at a time.
  for (let round = 0; ; round++) {
    dropped = [];
    const loosened = loosen(schema, '') as Record<string, unknown>;
    const lost = refs.filter((ref) => !gone.has(ref) && (round === 10 || JSON.stringify(pointed(loosened, ref)) !== JSON.stringify(pointed(schema, ref))));
    if (!lost.length) return { schema: loosened, dropped };
    lost.forEach((ref) => gone.add(ref));
  }
}
