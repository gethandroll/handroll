// Handroll's tab at the right edge of a page, and the panel it pulls out: one piece, so the panel follows the tab in from
// the edge and goes back with it. Review mode shows its report sheet in it, and the page around a demo says there what the
// visitor is looking at. This file is how it stands and moves; what is in the panel, and when it opens, is the caller's.
//
// It lives in a shadow root, styled by a constructed style sheet, since the page's policy refuses inline styles.

const NAME = 'Handroll'; // written on the tab where the window has room for it, and the start of the button's name
const GAP = 8; // from the top and the foot of what is seen
const JOIN = 14; // how far under the panel's top the tab is, clear of its round corner
// How far above the window's foot the tab rests: a short card has room under it there, and an app's own bar or round
// button at the foot stays clear.
const REST = 214;
const MS = 240;
// Handroll's mark on its vermilion: the tab is Handroll's, not a control of the app's own.
const MARK =
  '<svg viewBox="16 10 32 44" width="19" height="26" aria-hidden="true"><path fill="#1d1b19" d="M16 47 26 32.6 16 54ZM36.3 34 41 24 38 34ZM38 34 48 34 38 39Z"/><path fill="#f2ede1" d="M16 10 26 10 26 32.6 16 47ZM16 54 27 54 41 24 30 24ZM41 24 48 34 38 34ZM38 39 48 34 48 54 38 54Z"/></svg>';

// On a phone an app reaches the window's edge, so there the red itself is all a finger can hit, and the middle of a
// narrow control beside it stays free. Elsewhere ten clear pixels are added.
const CSS = `
:host{all:initial!important;display:block!important;position:fixed!important;inset:0!important;z-index:1!important;width:auto!important;height:auto!important;margin:0!important;padding:0!important;border:0!important;background:none!important;overflow:visible!important;pointer-events:none!important;-webkit-text-size-adjust:100%!important;
--bg:#fff;--ink:#1d1d1f;--muted:#55555a;--line:#c7c7cc;--soft:#f2f2f4;--focus:#0a64d6;color-scheme:light dark!important;font:16px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif!important;color:var(--ink)!important}
@media (prefers-color-scheme:dark){:host{--bg:#1c1c1e;--ink:#f5f5f7;--muted:#aeaeb2;--line:#48484a;--soft:#2c2c2e;--focus:#6cb2ff}}
*{box-sizing:border-box}
[hidden]{display:none!important}
.scrim,.panel{pointer-events:auto}
.scrim{position:fixed;inset:0;background:rgb(0 0 0/.45)}
.pull{position:fixed;right:0;display:flex;align-items:flex-start;filter:drop-shadow(0 1px 5px rgb(0 0 0/.4))}
.tab{all:unset;pointer-events:auto;flex:none;box-sizing:border-box;position:relative;z-index:1;width:44px;height:52px;padding-left:10px;cursor:pointer;touch-action:none;-webkit-tap-highlight-color:transparent}
.tab span{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:9px;width:34px;height:100%;border-radius:12px 0 0 12px;background:#c23a2b;box-shadow:0 0 0 1px #f2ede1,0 0 0 2px #1d1b19}
.tab b{display:none;writing-mode:vertical-rl;transform:rotate(180deg);color:#f2ede1;font-size:15px;line-height:1;letter-spacing:.02em}
@media (min-width:900px) and (min-height:500px){.tab{height:134px}.tab b{display:block}}
@media (max-width:599px){.tab{width:34px;padding-left:0}}
.tab:focus-visible{outline:none}.tab:focus-visible span{outline:3px solid var(--focus);outline-offset:2px}
.pulled .tab span{clip-path:inset(-8px 0 -8px -8px)}
.panel{flex:none;display:flex;flex-direction:column;overflow:auto;overscroll-behavior:contain;padding-right:env(safe-area-inset-right);background:var(--bg);border-left:4px solid #c23a2b;border-radius:14px 0 0 14px;box-shadow:0 0 0 1px #f2ede1,0 0 0 2px #1d1b19}
.panel.bar{overflow:hidden;border-left:1px solid #f2ede1;border-radius:0;background:#c23a2b}
.panel.bar>*{flex:1;min-height:0;padding:0 18px;border:0;border-radius:0;background:none;color:#f2ede1;white-space:nowrap}
.panel.bar>:hover{background:#a93024}.panel.bar>:focus-visible{outline-color:#f2ede1;outline-offset:-6px}
.panel:focus{outline:none}
h2{margin:0 0 14px;font-size:20px;line-height:1.25;font-weight:700}
p{margin:0}
.note{color:var(--muted);font-size:14px}
.row{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.panel button,.button{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 18px;border:1px solid var(--line);border-radius:22px;background:var(--bg);color:inherit;font:inherit;font-weight:600;text-decoration:none;cursor:pointer}
.panel button:disabled{opacity:.6;cursor:default}
:focus-visible{outline:3px solid var(--focus);outline-offset:2px}
`;

/** An element with these properties (`on…` ones are listeners) and children. */
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el) el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...kids.flat().filter((k) => k !== null && k !== false));
  return el;
}

/** `css` as a style sheet the page's policy lets in. */
export function styles(css) {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  return sheet;
}

const between = (low, n, high) => Math.max(low, Math.min(n, high));

/**
 * Puts the tab in `root`, a shadow root whose host is the caller's. `name` is what the tab is for, `place` the storage
 * key of where the person dragged it, and `onpull` is called when they tap it while the panel is in.
 *
 * `show(content, options)` brings the panel out with these nodes in it, or moves one that is out to their size:
 * - `label`: the panel's name. `width`: its width in px where the window has room for it, else what its content takes.
 * - `bar`: the content is one button, which fills a panel exactly as high as the tab.
 * - `modal`: the page behind is covered, and the keyboard stays in the panel.
 * - `focus`: the element the keyboard goes to, `true` for the panel itself. Without it the focus stays where it was, for a
 *   panel nobody asked for.
 * - `onclose`: called once it is on its way back.
 *
 * `close()` sends it back. `keep`, set to a function, may refuse that. `fit()` is for a caller whose content changed size
 * in place. `.scroll` and `.foot` in a panel are the part that scrolls and the part that stays in view under it.
 */
export function pullTab({ root, name, place, onpull }) {
  const tab = h('button', { className: 'tab', type: 'button', 'aria-label': `${NAME}: ${name}`, 'aria-expanded': 'false' }, h('span'));
  tab.firstChild.innerHTML = MARK;
  tab.firstChild.append(h('b', null, NAME));
  const panel = h('div', { className: 'panel', role: 'dialog', tabIndex: -1, hidden: true, onkeydown: trap });
  const scrim = h('div', { className: 'scrim', hidden: true });
  const pull = h('div', { className: 'pull' }, tab, panel);
  root.adoptedStyleSheets = [styles(CSS), ...root.adoptedStyleSheets];
  root.append(scrim, pull);
  const gone = new AbortController();
  const { signal } = gone;

  let y = null; // the tab's top, where the person left it
  try {
    const stored = Number(localStorage.getItem(place) ?? NaN);
    if (Number.isFinite(stored)) y = stored;
  } catch {}
  let now = null; // what is out: the options `show` was called with
  let moving = []; // the animations under way

  /** The part of the page that is seen: a phone's keyboard covers the page and does not make it smaller. */
  function seen() {
    const all = root.host.getBoundingClientRect();
    const { offsetTop, height, scale } = visualViewport;
    // Zoomed in, the person chooses what is seen, and the panel keeps to the page.
    return scale > 1.01 ? [0, all.height] : [Math.max(0, offsetTop - all.top), height];
  }

  /** Where the tab stands while the panel is in, wholly in the window. */
  const rest = () => between(GAP + JOIN, y ?? innerHeight - REST, innerHeight - tab.offsetHeight - GAP);

  /**
   * Stands the tab, and the panel that hangs from it when it is out, wholly in what is seen. A panel too tall for the
   * room under the tab goes up as far as it needs, and the tab with it. A panel's foot stays in view, unless it would
   * take half of what is left: then the whole panel scrolls, so that what is being written is seen.
   *
   * With less room, as when the keyboard comes, a text box that has the focus and was in view stays in view. One the
   * person scrolled away from stays away. Only the panel is scrolled: zoomed in, the person moves about the page.
   */
  function fit() {
    const words = now && root.activeElement?.closest('.scroll textarea');
    const scroller = () => (panel.classList.contains('whole') ? panel : words.closest('.scroll'));
    const before = words && scroller().getBoundingClientRect();
    const box = words?.getBoundingClientRect();
    stand();
    if (!words || box.bottom <= before.top || box.top >= before.bottom) return;
    const after = scroller().getBoundingClientRect();
    if (after.height >= before.height) return;
    const { top, bottom } = words.getBoundingClientRect();
    const by = bottom > after.bottom ? Math.min(bottom - after.bottom, top - after.top) : Math.min(0, top - after.top);
    scroller().scrollTop += Math.ceil(by);
  }

  function stand() {
    const at = (top, join) => {
      pull.style.top = `${Math.round(top)}px`;
      tab.style.marginTop = `${join}px`;
    };
    if (!now) return at(rest(), 0);
    const [start, room] = seen();
    const most = room - 2 * GAP;
    const low = start + room - GAP;
    const join = now.bar ? 0 : JOIN;
    panel.style.width = now.width ? `${now.width}px` : 'max-content';
    panel.style.maxWidth = `${innerWidth - 34}px`;
    panel.style.height = now.bar ? `${tab.offsetHeight}px` : '';
    panel.style.maxHeight = `${most}px`;
    panel.classList.toggle('bar', !!now.bar);
    panel.classList.toggle('short', room < 420);
    panel.classList.toggle('whole', (panel.querySelector('.foot')?.offsetHeight ?? 0) > room / 2);
    at(Math.max(start + GAP, Math.min(rest() - join, low - panel.offsetHeight)), join);
  }

  /** Runs these movements together, in place of any under way, and `done` after them. A person who asked for less motion sees none. */
  function move(all, done) {
    for (const a of moving) a.cancel();
    moving = [];
    if (matchMedia('(prefers-reduced-motion:reduce)').matches) return done?.();
    moving = all.map(([el, frames]) => el.animate(frames, { duration: MS, easing: 'cubic-bezier(.2,.7,.2,1)' }));
    const mine = moving;
    void Promise.all(mine.map((a) => a.finished)).then(
      () => mine === moving && done?.(),
      () => {}, // another took its place
    );
  }

  const measure = () => ({ top: pull.style.top, tab: tab.style.marginTop, width: panel.offsetWidth, height: panel.offsetHeight });

  function show(content, options) {
    const before = now && measure();
    now = options;
    panel.replaceChildren(...content);
    panel.hidden = panel.inert = false;
    panel.scrollTop = 0;
    panel.setAttribute('aria-label', options.label);
    if (options.modal) panel.setAttribute('aria-modal', 'true');
    else panel.removeAttribute('aria-modal');
    scrim.hidden = !options.modal;
    tab.setAttribute('aria-expanded', 'true');
    pull.classList.add('pulled');
    fit();
    const after = measure();
    const px = (m) => ({ width: `${m.width}px`, height: `${m.height}px`, overflow: 'hidden' });
    move(
      before
        ? [
            [pull, [{ top: before.top }, { top: after.top }]],
            [tab, [{ marginTop: before.tab }, { marginTop: after.tab }]],
            [panel, [px(before), px(after)]],
          ]
        : [
            [pull, [{ transform: `translate(${after.width}px, ${rest() - parseFloat(after.top) - parseFloat(after.tab)}px)` }, { transform: 'none' }]],
            [scrim, [{ opacity: 0 }, { opacity: 1 }]],
          ],
    );
    const to = options.focus === true ? panel : options.focus;
    to?.focus({ preventScroll: true });
  }

  function close() {
    if (!now || self.keep?.()) return;
    const { onclose, modal } = now;
    const back = modal || panel.contains(root.activeElement);
    now = null;
    tab.setAttribute('aria-expanded', 'false');
    panel.inert = true;
    if (back) tab.focus({ preventScroll: true });
    move(
      [
        [
          pull,
          [
            { transform: 'none' },
            { transform: `translate(${panel.offsetWidth}px, ${rest() - parseFloat(pull.style.top) - parseFloat(tab.style.marginTop)}px)` },
          ],
        ],
        [scrim, [{ opacity: 1 }, { opacity: 0 }]],
      ],
      () => {
        panel.hidden = scrim.hidden = true;
        panel.replaceChildren();
        pull.classList.remove('pulled');
        fit();
      },
    );
    onclose?.();
  }

  /** Escape closes the panel, and in a modal one the focus goes round. */
  function trap(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      return close();
    }
    if (e.key !== 'Tab' || !now?.modal) return;
    const all = [...panel.querySelectorAll('button,a[href],textarea')].filter((el) => !el.disabled && el.getClientRects().length);
    // Only the two ends are turned round: a long list scrolls, so it takes the focus too, and the browser goes on from it.
    const [end, start] = e.shiftKey ? [all[0], all.at(-1)] : [all.at(-1), all[0]];
    const past = e.shiftKey ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING;
    const on = root.activeElement;
    if (on && on !== end && !(end.compareDocumentPosition(on) & past)) return;
    e.preventDefault();
    start.focus();
  }

  // Dragged up or down, the tab stays where it was left; tapped, it opens the panel, or closes it.
  let drag = null;
  let dragged = false;
  tab.addEventListener('pointerdown', (e) => {
    drag = { from: e.clientY, top: parseFloat(pull.style.top), moved: false };
    dragged = false;
    tab.setPointerCapture(e.pointerId);
  });
  tab.addEventListener('pointermove', (e) => {
    if (!drag || now) return;
    const dy = e.clientY - drag.from;
    if (Math.abs(dy) > 6) drag.moved = true;
    if (!drag.moved) return;
    y = between(GAP, drag.top + dy, innerHeight - tab.offsetHeight - GAP);
    fit();
  });
  const end = () => {
    if (drag?.moved) {
      dragged = true;
      try {
        localStorage.setItem(place, String(Math.round(y)));
      } catch {}
    }
    drag = null;
  };
  tab.addEventListener('pointerup', end);
  tab.addEventListener('pointercancel', end);
  tab.addEventListener('click', () => {
    if (dragged) dragged = false;
    else if (now) close();
    else onpull();
  });
  tab.addEventListener('keydown', (e) => e.key === 'Escape' && close());

  // What is in it may grow: a picture that has loaded, a text box pulled taller.
  const grown = new ResizeObserver(fit);
  grown.observe(panel);
  addEventListener('resize', fit, { signal });
  for (const type of ['resize', 'scroll']) visualViewport.addEventListener(type, fit, { signal });
  fit();

  const self = {
    keep: null,
    show,
    close,
    fit,
    /** Takes focus to the tab. */
    focus: () => tab.focus({ preventScroll: true }),
    /** Stops listening to the window: for a caller that takes its host away. */
    remove: () => (gone.abort(), grown.disconnect()),
    get open() {
      return now !== null;
    },
  };
  return self;
}
