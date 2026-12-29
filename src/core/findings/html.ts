import { html as htmlSpec, parse, type DefaultTreeAdapterMap } from 'parse5';
import { LIMITS, type Finding, type WrittenFile } from '../../contract';
import { styles } from './css';
import { missing, notServed, otherHost, outsidePicture, resolve, type Found, type Libraries, type Rule } from './index';
import { refusedLoad, refusedMedia, script } from './js';

type Node = DefaultTreeAdapterMap['node'];
type Element = DefaultTreeAdapterMap['element'];

/**
 * The event names a browser gives a handler attribute: the HTML standard's global and window event handlers, and the
 * pointer, touch, animation and transition events browsers add to them. An attribute that merely starts with `on`
 * (`one`, `only`) is not a handler.
 */
const EVENT_NAMES = new Set(
  (
    'abort auxclick beforeinput beforematch beforetoggle blur cancel canplay canplaythrough change click close contextlost ' +
    'contextmenu contextrestored copy cuechange cut dblclick drag dragend dragenter dragleave dragover dragstart drop ' +
    'durationchange emptied ended error focus focusin focusout formdata input invalid keydown keypress keyup load loadeddata ' +
    'loadedmetadata loadstart mousedown mouseenter mouseleave mousemove mouseout mouseover mouseup paste pause play playing ' +
    'progress ratechange reset resize scroll scrollend securitypolicyviolation seeked seeking select selectstart slotchange ' +
    'stalled submit suspend timeupdate toggle volumechange waiting wheel afterprint beforeprint beforeunload hashchange ' +
    'languagechange message messageerror offline online pagehide pagereveal pageshow pageswap popstate rejectionhandled ' +
    'storage unhandledrejection unload gotpointercapture lostpointercapture pointercancel pointerdown pointerenter ' +
    'pointerleave pointermove pointerout pointerover pointerrawupdate pointerup touchcancel touchend touchmove touchstart ' +
    'animationcancel animationend animationiteration animationstart transitioncancel transitionend transitionrun ' +
    'transitionstart fullscreenchange fullscreenerror'
  ).split(' '),
);
export const isEventHandler = (name: string) => name.startsWith('on') && EVENT_NAMES.has(name.slice(2));

/** What a `<link>` loads that the page needs: only these two `rel`s are checked, never `icon`, `manifest` or `preconnect`. */
const LOADING_RELS = ['stylesheet', 'modulepreload'];

/**
 * What the import maps of an app's pages map each name or address to, with the page that says so: an address in a map is
 * relative to its page. A script does not know which page loads it, so a name may have several. `complete` is false when
 * a page was not read, and its map may send any import anywhere.
 */
export interface ImportNames {
  targets: ReadonlyMap<string, readonly { ref: string; page: string }[]>;
  complete: boolean;
}

/** A specifier as an import map matches it: a path or an address as the whole address it is from the file `from`, a name as it is. */
export function specifierFrom(ref: string, from: string): string {
  if (!/^(?:\.{0,2}\/|[a-z][a-z0-9+.-]*:)/i.test(ref)) return ref;
  try {
    return new URL(ref, `https://app.invalid/${from}`).href;
  } catch {
    return ref;
  }
}

/** The names the import maps of these files give. A map's scopes count as the map itself does, which can only miss a finding. */
export function importNames(files: WrittenFile[]): ImportNames {
  const names = new Map<string, { ref: string; page: string }[]>();
  let complete = true;
  for (const { path, text, size } of files) {
    if (!PAGE.test(path)) continue;
    if (text === undefined || size > LIMITS.findings_file_bytes) {
      complete = false;
      continue;
    }
    if (!/importmap/i.test(text)) continue;
    for (const el of nodesOf(parse(text))) {
      if (!('tagName' in el) || el.tagName !== 'script' || kindOf(el) !== 'importmap') continue;
      let map;
      try {
        map = JSON.parse(textOf(el)?.value ?? '') as { imports?: object; scopes?: object } | null;
      } catch {
        continue; // The page's own rules report it.
      }
      for (const imports of [map?.imports, ...Object.values(map?.scopes ?? {})])
        for (const [name, ref] of Object.entries(imports ?? {})) {
          if (typeof ref !== 'string') continue;
          const key = specifierFrom(name, path);
          const targets = names.get(key) ?? [];
          targets.push({ ref, page: path });
          names.set(key, targets);
        }
    }
  }
  return { targets: names, complete };
}

const PAGE = /\.html$/i;
const WRITES_SCRIPT = /document\s*\.\s*write|createElement\(\s*["'`]script/i;
const JAVASCRIPT = /^(?:text|application)\/(?:x-)?(?:java|ecma)script$/;

/** What a browser takes a `<script>` for: null for a type it does not run, whose text is the page's own data. */
function kindOf(el: Element): 'module' | 'script' | 'importmap' | null {
  const type =
    el.attrs
      .find((a) => a.name === 'type')
      ?.value.trim()
      .toLowerCase() ?? '';
  if (type === 'module' || type === 'importmap') return type;
  return type === '' || JAVASCRIPT.test(type) ? 'script' : null;
}

/** The text written inside a script or a style. */
function textOf(el: Element) {
  const node = el.childNodes[0];
  return node && 'value' in node ? node : undefined;
}

/** The addresses of a `srcset`, as a browser parts them: a comma ends one only at its end or after its size. */
function candidates(srcset: string): string[] {
  const found: string[] = [];
  const address = /[\s,]*(\S+)/y;
  const size = /[^,]*/y;
  for (let m = address.exec(srcset); m; m = address.exec(srcset)) {
    const whole = !m[1]!.endsWith(',');
    found.push(whole ? m[1]! : m[1]!.slice(0, -1));
    if (!whole) continue;
    size.lastIndex = address.lastIndex;
    size.exec(srcset);
    address.lastIndex = size.lastIndex;
  }
  return found;
}

/** Every node of a page in its order, a template's content aside. An explicit stack: a page may nest deeper than the call stack allows. */
function* nodesOf(root: Node): Generator<Node> {
  const stack = [root];
  while (stack.length > 0) {
    const node = stack.pop()!;
    yield node;
    if ('childNodes' in node) for (let i = node.childNodes.length - 1; i >= 0; i--) stack.push(node.childNodes[i]!);
  }
}

/** Rules for a page: its syntax, what it loads, and the scripts and styles written in it. */
export const html: Rule = (file, paths, libraries, names) => {
  if (file.text === undefined || !PAGE.test(file.path)) return [];
  const text = file.text;
  const found: Found[] = [];
  const add = (line: number, rule: string, message: string, note?: true) => found.push({ file: file.path, line, rule, message, note });

  let unclosedComment = false;
  const document = parse(text, {
    sourceCodeLocationInfo: true,
    onParseError: (error) => {
      if (error.code === 'eof-in-comment') unclosedComment = true;
    },
  });

  // A page that can write a script may do so for one that did not load, as with a copy of its own beside a CDN's.
  let writes = false;
  for (const node of nodesOf(document)) if ('tagName' in node && node.tagName === 'script') writes ||= WRITES_SCRIPT.test(textOf(node)?.value ?? '');

  let lastComment: Node | undefined;
  for (const node of nodesOf(document)) {
    if (node.nodeName === '#comment') {
      const end = node.sourceCodeLocation?.endOffset ?? 0;
      if (end >= text.length && (!lastComment || (lastComment.sourceCodeLocation?.startOffset ?? 0) < (node.sourceCodeLocation?.startOffset ?? 0))) {
        lastComment = node;
      }
    }
    if ('tagName' in node) {
      element(node, add, file.path, paths, libraries, writes);
      found.push(...written(node, file.path, paths, libraries, names));
    }
  }

  // One with no element in it hides nothing; of one with some, only the author knows whether they were meant to show.
  if (unclosedComment && lastComment && 'data' in lastComment && /<[a-z]/i.test(lastComment.data)) {
    add(
      lastComment.sourceCodeLocation?.startLine ?? 1,
      'html-syntax',
      'This comment is never closed with `-->`, so it hides the rest of the page. Add `-->` where the comment ends.',
      true,
    );
  }
  return found;
};

/** The findings of a script or a style written in the page. The host lets both run. One with no end tag has swallowed markup, which is told already. */
function written(el: Element, page: string, paths: ReadonlySet<string>, libraries: Libraries, names?: ImportNames): Finding[] {
  const { tagName: tag, sourceCodeLocation: where } = el;
  const node = textOf(el);
  if ((tag !== 'script' && tag !== 'style') || el.namespaceURI !== htmlSpec.NS.HTML || !where?.endTag || !node) return [];
  const attr = (name: string) => el.attrs.find((a) => a.name === name)?.value;
  const line = node.sourceCodeLocation?.startLine ?? where.startLine;
  if (tag === 'style') return /^(?:text\/css)?$/i.test(attr('type') ?? '') ? styles(node.value, page, line, paths, libraries) : [];
  const kind = kindOf(el);
  if (kind === null || attr('src') !== undefined || attr('nomodule') !== undefined) return [];
  if (kind !== 'importmap') return script({ text: node.value, path: page, line, page, kinds: [kind] }, paths, libraries, names);
  try {
    JSON.parse(node.value);
    return [];
  } catch {
    return [{ file: page, line, rule: 'html-syntax', message: 'This import map is not valid JSON, so the page maps no names. Check its quotes and commas.' }];
  }
}

function element(
  el: Element,
  add: (line: number, rule: string, message: string, note?: true) => void,
  from: string,
  paths: ReadonlySet<string>,
  libraries: Libraries,
  writes: boolean,
) {
  const tag = el.tagName;
  const where = el.sourceCodeLocation;
  const line = where?.startLine ?? 1;

  // An HTML script or style that never got its end tag was closed by the end of the file and takes everything after it.
  // In foreign content (inline SVG, MathML) a self-closing element is complete.
  // A style with no markup in it took nothing, and works.
  if ((tag === 'script' || (tag === 'style' && /<[a-z]/i.test(textOf(el)?.value ?? ''))) && el.namespaceURI === htmlSpec.NS.HTML && where && !where.endTag) {
    add(line, 'html-syntax', `This <${tag}> is never closed with </${tag}>, so it swallows the rest of the page. Add </${tag}> where it ends.`);
  }

  for (const { name, value } of el.attrs) {
    if (value.trim() === '') continue; // an empty handler or style is refused as well, and nothing is lost
    const attrLine = where?.attrs?.[name]?.startLine ?? line;
    if (isEventHandler(name)) {
      add(
        attrLine,
        'inline-handler',
        `The page's policy refuses the \`${name}\` attribute, so it never runs. Remove it and attach the handler in a script file: \`element.addEventListener('${name.slice(2)}', …)\`.`,
      );
    } else if (name === 'style') {
      add(
        attrLine,
        'inline-style',
        "The page's policy refuses a `style` attribute, so it has no effect. Move the rules to a stylesheet or a <style> element and use a class.",
      );
    }
  }

  const attr = (name: string) => el.attrs.find((a) => a.name === name)?.value;
  const code = /^\s*javascript:(.*)/is.exec((tag === 'a' || tag === 'area' ? attr('href') : undefined) ?? '')?.[1]?.trim();
  if (code && !/^(?:void\b[^;]*;?|;|\/\/.*)$/i.test(code))
    add(
      where?.attrs?.href?.startLine ?? line,
      'inline-handler',
      "The page's policy refuses a `javascript:` address, so a press on this link runs nothing. Use a <button> and `addEventListener`.",
      true,
    );

  // A <picture> takes the first source it can show, and the <img> in it stands for the rest: each is told on its own line.
  if (tag === 'img' || tag === 'source') {
    for (const name of tag === 'img' ? ['src', 'srcset'] : ['srcset']) {
      const refs = name === 'src' ? [attr(name) ?? ''] : candidates(attr(name) ?? '');
      const outside = refs.map(outsidePicture).find((message) => message !== null);
      if (outside) {
        add(where?.attrs?.[name]?.startLine ?? line, 'outside-picture', outside);
        break;
      }
    }
    return;
  }

  if (tag === 'iframe' || tag === 'object' || tag === 'embed') {
    const name = tag === 'object' ? 'data' : 'src';
    const framed = attr(name)?.trim();
    if (framed && attr('srcdoc') === undefined && !/^about:/i.test(framed))
      add(
        where?.attrs?.[name]?.startLine ?? line,
        'refused-load',
        `The page's policy refuses this <${tag}>, so it stays blank: a page frames no address. Show a picture or an SVG with <img>, a PDF with the pdfjs library, and any other file by fetching it.`,
      );
    return;
  }

  let ref: string | undefined;
  let what = 'script';
  // A browser that knows modules loads no `nomodule` script, and none loads a script of a type it does not run.
  if (tag === 'script') ref = kindOf(el) === null || attr('nomodule') !== undefined ? undefined : attr('src');
  else if (tag === 'link') {
    const rels = (attr('rel') ?? '').toLowerCase().split(/\s+/);
    if (LOADING_RELS.some((rel) => rels.includes(rel))) ref = attr('href');
    what = rels.includes('stylesheet') ? 'stylesheet' : 'module preload';
  }
  // Not sure to be missed: a preload only fetches early what an import loads, and that import is told of on its own; an
  // alternate stylesheet waits to be chosen; and a page goes on without an `async` script, or with one it writes.
  const spare =
    what === 'module preload' ||
    (tag === 'link' && /\balternate\b/i.test(attr('rel') ?? '')) ||
    (tag === 'script' && (writes || (attr('async') !== undefined && kindOf(el) === 'script')));
  const note = spare || undefined;
  // A sound or a video names its file itself or in the `<source>`s in it, of which a browser takes the first it can load.
  if (tag === 'audio' || tag === 'video') {
    const sources = attr('src') === undefined ? el.childNodes.filter((n): n is Element => 'tagName' in n && n.tagName === 'source') : [el];
    const refs = sources.map((s) => s.attrs.find((a) => a.name === 'src')?.value ?? '');
    if (refs.length > 0 && refs.every(refusedMedia))
      add(sources[0]!.sourceCodeLocation?.attrs?.src?.startLine ?? line, 'refused-load', refusedLoad(`this <${tag}>`));
    return;
  }
  if (ref !== undefined && /^\s*data:/i.test(ref)) {
    add(
      where?.attrs?.[tag === 'script' ? 'src' : 'href']?.startLine ?? line,
      'data-url',
      `The page's policy refuses a ${what} from a \`data:\` URL, so this never loads. Save it as a file of the app and load that by its path.`,
      note,
    );
    return;
  }
  if (ref === undefined) return;
  const attrName = tag === 'script' ? 'src' : 'href';
  const refLine = where?.attrs?.[attrName]?.startLine ?? line;

  const target = ref.trim();
  if (otherHost(target)) {
    add(
      refLine,
      'other-host',
      `The page's policy refuses ${what}s from another host, so \`${target}\` never loads. Save the file in the app and load it from its own path.`,
      note,
    );
    return;
  }
  const path = resolve(target, from);
  if (path === null) return;
  const why = missing(path, paths, libraries);
  const language = tag === 'script' ? notServed(path) : null;
  if (why !== null) add(refLine, 'missing-path', `\`${target}\` loads nothing. ${why}`, note);
  else if (language !== null) add(refLine, 'ts-not-served', language, note);
}
