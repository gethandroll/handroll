import { html as htmlSpec, parse, type DefaultTreeAdapterMap } from 'parse5';
import type { Finding } from '../../contract';
import { held, resolve, type Rule } from './index';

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

const ABSOLUTE = /^(https?:)?\/\//i;

/**
 * Whether a reference is on a host other than the app's. An app host's name is `<slug>--<user>.<domain>` and a page does
 * not know its own domain, so a name with `--` in its first label is taken to be the app's own, and let pass. The script
 * rule decides the same way; the two must agree.
 */
function otherHost(ref: string): boolean {
  if (!ABSOLUTE.test(ref)) return false;
  try {
    return !new URL(ref.startsWith('//') ? `https:${ref}` : ref).hostname.split('.')[0]!.includes('--');
  } catch {
    return false;
  }
}

/** What a `<link>` loads that the page needs: only these two `rel`s are checked, never `icon`, `manifest` or `preconnect`. */
const LOADING_RELS = ['stylesheet', 'modulepreload'];

/** Rules for a page: its syntax, and what it loads. */
export const html: Rule = (file, paths) => {
  if (file.text === undefined || !/\.html$/i.test(file.path)) return [];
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

  // An explicit stack: a page may nest deeper than the call stack allows.
  const stack: Node[] = [document];
  let lastComment: Node | undefined;
  while (stack.length > 0) {
    const node = stack.pop()!;
    if (node.nodeName === '#comment') {
      const end = node.sourceCodeLocation?.endOffset ?? 0;
      if (end >= text.length && (!lastComment || (lastComment.sourceCodeLocation?.startOffset ?? 0) < (node.sourceCodeLocation?.startOffset ?? 0))) {
        lastComment = node;
      }
    }
    if ('tagName' in node) element(node, add, file.path, paths);
    if ('childNodes' in node) for (let i = node.childNodes.length - 1; i >= 0; i--) stack.push(node.childNodes[i]!);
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

function element(el: Element, add: (line: number, rule: string, message: string) => void, from: string, paths: ReadonlySet<string>) {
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
  if (path !== null && !held(path, paths)) {
    add(refLine, 'missing-path', `\`${target}\` loads \`${path}\`, which the app does not have. Write that file, or fix the path.`);
  }
}
