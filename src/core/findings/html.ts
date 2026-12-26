import { html as htmlSpec, parse, type DefaultTreeAdapterMap } from 'parse5';
import { LIMITS, type Finding, type WrittenFile } from '../../contract';
import { styles } from './css';
import { missing, notServed, otherHost, resolve, type Libraries, type Rule } from './index';
import { script } from './js';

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
const isEventHandler = (name: string) => name.startsWith('on') && EVENT_NAMES.has(name.slice(2));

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
  const found: Finding[] = [];
  const add = (line: number, rule: string, message: string) => found.push({ file: file.path, line, rule, message });

  let unclosedComment = false;
  const document = parse(text, {
    sourceCodeLocationInfo: true,
    onParseError: (error) => {
      if (error.code === 'eof-in-comment') unclosedComment = true;
    },
  });

  let lastComment: Node | undefined;
  for (const node of nodesOf(document)) {
    if (node.nodeName === '#comment') {
      const end = node.sourceCodeLocation?.endOffset ?? 0;
      if (end >= text.length && (!lastComment || (lastComment.sourceCodeLocation?.startOffset ?? 0) < (node.sourceCodeLocation?.startOffset ?? 0))) {
        lastComment = node;
      }
    }
    if ('tagName' in node) {
      element(node, add, file.path, paths, libraries);
      found.push(...written(node, file.path, paths, libraries, names));
    }
  }

  if (unclosedComment && lastComment) {
    add(
      lastComment.sourceCodeLocation?.startLine ?? 1,
      'html-syntax',
      'This comment is never closed with `-->`, so it hides the rest of the page. Add `-->` where the comment ends.',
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

function element(el: Element, add: (line: number, rule: string, message: string) => void, from: string, paths: ReadonlySet<string>, libraries: Libraries) {
  const tag = el.tagName;
  const where = el.sourceCodeLocation;
  const line = where?.startLine ?? 1;

  // An HTML script or style that never got its end tag was closed by the end of the file and takes everything after it.
  // In foreign content (inline SVG, MathML) a self-closing element is complete.
  if ((tag === 'script' || tag === 'style') && el.namespaceURI === htmlSpec.NS.HTML && where && !where.endTag) {
    add(line, 'html-syntax', `This <${tag}> is never closed with </${tag}>, so it swallows the rest of the page. Add </${tag}> where it ends.`);
  }

  for (const { name } of el.attrs) {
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
  let ref: string | undefined;
  if (tag === 'script') ref = attr('src');
  else if (tag === 'link') {
    const rels = (attr('rel') ?? '').toLowerCase().split(/\s+/);
    if (LOADING_RELS.some((rel) => rels.includes(rel))) ref = attr('href');
  }
  if (ref === undefined) return;
  const attrName = tag === 'script' ? 'src' : 'href';
  const refLine = where?.attrs?.[attrName]?.startLine ?? line;

  const target = ref.trim();
  if (otherHost(target)) {
    add(
      refLine,
      'other-host',
      `The page's policy refuses ${tag === 'script' ? 'scripts' : 'stylesheets'} from another host, so \`${target}\` never loads. Save the file in the app and load it from its own path.`,
    );
    return;
  }
  const path = resolve(target, from);
  if (path === null) return;
  const why = missing(path, paths, libraries);
  const language = tag === 'script' && kindOf(el) !== null ? notServed(path) : null;
  if (why !== null) add(refLine, 'missing-path', `\`${target}\` loads nothing. ${why}`);
  else if (language !== null) add(refLine, 'ts-not-served', language);
}
