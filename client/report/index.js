// What an app in Review mode shows its owner to send a report: Handroll's tab at the edge of the page, and the sheet it
// pulls out. client.js imports it, only in Review mode. The tab is tab.js, and the picture of the screen picture.js.
//
// It lives in one element on <html>, in a closed shadow root, so the app's styles and scripts cannot reach in, styled by
// a constructed style sheet, since the page's policy refuses inline styles. The element is a popover, so it is drawn in
// the browser's top layer, over anything of the app's whatever its z-index, and it is raised again when the app puts a
// dialog, a popover or full screen there after it. While a modal dialog, the guide's `ui-dialog` or full screen is up, the
// rest of the page takes no tap or closes it, so the element is moved into the newest of them. client.js leaves out of its steps whatever is done inside it.
import { picture } from './picture.js';
import { h, pullTab, styles } from './tab.js';

const PLACE = 'handroll-report-tab'; // where the owner dragged the tab: its top, in px
// What takes every tap while it is open: a modal dialog, and a dialog made of a popover, as ui-dialog's is.
const MODAL = 'dialog:modal,[role=dialog]:popover-open,[role=alertdialog]:popover-open';
const TITLE = 'Leave feedback for your agent'; // the tab's name, and the sheet's
const CSS = `
:host(:not(:popover-open)){display:none!important}
.scroll{flex:0 1 auto;min-height:0;overflow:auto;overscroll-behavior:contain;padding:20px 16px 12px}
.whole .scroll{flex:none}
.foot{flex:none;padding:10px 16px calc(12px + env(safe-area-inset-bottom));border-top:1px solid var(--line)}
h3{margin:0;font-size:15px;font-weight:700}
label{display:block;margin-bottom:6px;font-weight:600}
textarea{display:block;width:100%;min-height:92px;resize:vertical;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:inherit;font:inherit}
.short textarea{min-height:0;height:66px}
section{margin-top:16px;padding-top:12px;border-top:1px solid var(--line)}
.head{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:44px}
.out .body{display:none}.left{display:none;color:var(--muted);font-size:14px}.out .left{display:block}
img{display:block;max-width:100%;max-height:180px;margin:4px 0 6px;border:1px solid var(--line);border-radius:8px}
ol,ul{margin:4px 0 0;padding-left:22px;max-height:168px;overflow:auto;font-size:15px}
.status{margin-top:8px;font-weight:600}.status:empty{display:none}
.panel .head button{padding:0 14px;font-size:14px;background:var(--soft);border-color:transparent}
.panel .main{background:var(--ink);color:var(--bg);border-color:var(--ink)}
.panel .plain{display:block;margin-top:16px;padding:0;border:0;background:none;color:var(--muted);font-weight:400;font-size:14px;text-decoration:underline;text-align:left}
`;

let recorder = null;
let on = false; // Review mode is on: the tab stays
let host = null;
let root = null;
let tab = null;
let watching = null;
let taking = false;
let open = null; // the sheet's parts while it is open

const appName = () => document.title.replace(/\s+/g, ' ').trim().slice(0, 60) || 'this app';

/**
 * Shows the tab. Called with a `recorder`, what client.js kept: `steps()` and `errors()`, each a list as ReportEvidence in
 * src/contract.ts gives it, `version`, the app's version this page was served from, `hide()`, which stops it until
 * the page is loaded again, and `off()`, once the server has turned Review mode off.
 */
export function start(r) {
  recorder = r;
  on = true;
  if (host || !HTMLElement.prototype.showPopover) return; // a browser from before 2024 shows no tab
  host = document.createElement('handroll-report');
  host.popover = 'manual';
  root = host.attachShadow({ mode: 'closed' });
  root.adoptedStyleSheets = [styles(CSS)];
  document.documentElement.append(host);
  host.showPopover(); // the tab is measured as it is made
  tab = pullTab({ root, name: TITLE, place: PLACE, onpull: show });
  tab.keep = () => open?.sending; // it cannot be taken back, so the sheet stays to say how it went

  // The app's own key and pointer listeners do not hear what is done here: typing in the sheet does not play its game.
  for (const type of [
    'keydown',
    'keyup',
    'keypress',
    'input',
    'pointerdown',
    'pointerup',
    'pointermove',
    'mousedown',
    'mouseup',
    'click',
    'touchstart',
    'touchend',
  ])
    host.addEventListener(type, (e) => e.stopPropagation());
  watching = new AbortController();
  const signal = watching.signal;
  // A popover or dialog the app shows later goes over this one in the top layer.
  let modals = []; // the open ones, the newest last
  const raise = (e) => {
    if (e?.target === host) return;
    const full = document.fullscreenElement;
    // A canvas or a video draws nothing put in it and leaves nothing else to tap: the tab waits until it is done.
    const alone = full?.matches('canvas,video,img,iframe');
    const now = [full, ...document.querySelectorAll(MODAL)].filter((n) => n && n !== document.documentElement);
    // Several opened at once are in the order their events come.
    if (e?.newState === 'open') modals = modals.filter((n) => n !== e.target);
    modals = [...modals.filter((n) => now.includes(n)), ...now.filter((n) => !modals.includes(n))];
    const home = (!alone && modals.at(-1)) || document.documentElement;
    if (host.parentNode === home && e?.newState === 'closed') return;
    if (host.parentNode !== home) home.append(host);
    else host.hidePopover();
    if (alone) return;
    host.showPopover();
    open?.focus?.();
    // An app may drop its dialog from the page without closing it, or draw what is in it again.
    gone.disconnect();
    if (home !== document.documentElement) gone.observe(document, { subtree: true, childList: true });
  };
  // Put back once a frame at most, so that an app that takes out what it does not know cannot hang the page.
  const gone = new MutationObserver(() => host.isConnected || requestAnimationFrame(() => host && !host.isConnected && raise()));
  addEventListener('toggle', raise, { capture: true, signal });
  document.addEventListener('fullscreenchange', raise, { signal });
  const dialogs = new MutationObserver(() => raise());
  dialogs.observe(document.documentElement, { subtree: true, attributeFilter: ['open'] });
  signal.addEventListener('abort', () => (dialogs.disconnect(), gone.disconnect(), tab.remove()));
  raise();
}

/** Takes the tab away. A sheet that is open stays until it is closed, so words being written are not lost. */
export function stop() {
  on = false;
  if (!open) remove();
}

function remove() {
  watching?.abort();
  host?.remove();
  host = root = tab = null;
}

const stepWords = (s) =>
  s.did === 'tap'
    ? s.name
      ? `Tapped ${s.name}`
      : s.at
        ? 'Tapped the screen'
        : 'Tapped a key or a private part'
    : s.did === 'type'
      ? s.name
        ? `Typed in ${s.name}`
        : 'Typed'
      : s.did === 'drag'
        ? 'Dragged'
        : `Pressed ${s.key.startsWith('Arrow') ? `the ${s.key.slice(5).toLowerCase()} arrow` : s.key}`;

/** The picture first, then the sheet, with every part fixed as it is now. */
async function show() {
  if (open || taking) return;
  taking = true;
  const shot = await picture();
  taking = false;
  if (open || !host) return;
  const path = location.pathname.slice(0, 200);
  const o = {
    id: crypto.randomUUID(),
    name: appName(),
    evidence: {
      path: /^\/(?!\/)[^?#\\\s]*$/.test(path) && !path.includes('..') ? path : '/',
      version: recorder.version,
      screen: [innerWidth, innerHeight].map((n) => Math.max(1, Math.min(10_000, Math.round(n)))),
      steps: recorder.steps(),
      errors: recorder.errors(),
    },
    picture: shot,
    out: new Set(),
  };
  open = o;

  const words = h('textarea', { id: 'words', maxLength: 2000, rows: 3 });
  const status = h('p', { className: 'status', role: 'status' });
  const send = h('button', { className: 'main', type: 'button', onclick: () => post(o) }, 'Send');
  const cancel = h('button', { type: 'button', onclick: tab.close }, 'Cancel');
  const hide = h(
    'button',
    {
      className: 'plain',
      type: 'button',
      onclick: () => {
        tab.close();
        recorder.hide();
      },
    },
    `Hide the tab until ${o.name} is closed and started again`,
  );
  const off = h('button', { className: 'plain', type: 'button', onclick: () => turnOff(o) }, `Turn off Review mode for ${o.name}`);
  /** A part with its heading and, when it holds something, a Leave out that can be put back. */
  const part = (key, title, body, outable = true) => {
    const button = outable && h('button', { type: 'button' }, 'Leave out');
    const section = h(
      'section',
      { 'aria-label': title },
      h('div', { className: 'head' }, h('h3', null, title), button),
      h('div', { className: 'body' }, body),
      h('p', { className: 'left' }, 'Left out: it will not be sent.'),
    );
    if (button)
      button.onclick = () => {
        const out = !o.out.has(key);
        if (out) o.out.add(key);
        else o.out.delete(key);
        section.classList.toggle('out', out);
        button.textContent = out ? 'Put back' : 'Leave out';
      };
    return section;
  };
  const { path: page, steps, errors } = o.evidence;
  const sheet = [
    h(
      'div',
      { className: 'scroll' },
      h('h2', null, TITLE),
      h('label', { htmlFor: 'words' }, 'What is wrong, or what you would like changed'),
      words,
      shot
        ? part('picture', 'Picture of the screen', [
            h('img', { src: `data:image/jpeg;base64,${shot}`, alt: 'The screen as it was when you tapped the tab' }),
            h('p', { className: 'note' }, 'What fields hold is covered.'),
          ])
        : h('section', null, h('p', { className: 'note' }, 'No picture')),
      part(
        'steps',
        'What you just did',
        [
          steps.length
            ? h(
                'ol',
                null,
                steps.map((s) => h('li', null, stepWords(s))),
              )
            : h('p', { className: 'note' }, 'Nothing in the last minute.'),
          page !== '/' && h('p', { className: 'note' }, `On the page ${page}`),
          steps.length > 0 && h('p', { className: 'note' }, `Buttons are named as ${o.name} shows them.`),
        ],
        steps.length > 0 || page !== '/',
      ),
      errors.length > 0 &&
        part(
          'errors',
          'What went wrong',
          h(
            'ul',
            null,
            errors.map((e) => h('li', null, e.message)),
          ),
        ),
      hide,
      off,
    ),
    h(
      'div',
      { className: 'foot' },
      h(
        'p',
        { className: 'note' },
        'This goes to your Handroll account, where the agents you connected can read it. The picture and steps are deleted after 30 days.',
      ),
      status,
      h('div', { className: 'row' }, send, cancel),
    ),
  ];
  Object.assign(o, { words, status, send, off, held: [send, cancel, hide, off], focus: () => words.isConnected && words.focus() });
  out(sheet, words);
}

/** The sheet out of the tab, or the one that is out with these parts in it. */
const out = (parts, focus) => tab.show(parts, { label: TITLE, width: 420, modal: true, focus, onclose: closed });

/** Drops everything the sheet held, and takes the tab away if Review mode went off. */
function closed() {
  open = null;
  if (!on) remove();
}

/** While something is on its way the sheet can neither change nor close. */
function busy(o, now) {
  o.sending = now;
  for (const b of o.held) b.disabled = now;
  o.words.readOnly = now;
}

/** Keeps the words within reach where sending them again cannot work. */
function offerCopy(o) {
  if (o.copy) return;
  o.copy = copy('Copy my words', () => o.words.value);
  o.send.after(o.copy);
}

/** An app locked by its owner's plan is a 403 too, and signing in again would not open it. */
const signedOutOf = (res, code) => res?.status === 401 || (res?.status === 403 && code !== 'plan');

/** Review mode off for good, on every device: the tab goes once this sheet is closed. */
async function turnOff(o) {
  if (o.sending) return;
  busy(o, true);
  o.status.textContent = 'Turning off…';
  const online = navigator.onLine;
  let res = null;
  let code;
  try {
    if (online) res = await fetch('/api/review-mode', { method: 'DELETE', signal: AbortSignal.timeout(30_000) });
    if (res && !res.ok) code = (await res.json().catch(() => null))?.error?.code;
  } catch {
    // the answer was lost, or none came in time: it may be off
  }
  busy(o, false);
  if (res?.ok) recorder.off();
  if (open !== o) return;
  if (res?.ok) return turnedOff(o);
  const signedOut = signedOutOf(res, code);
  o.status.textContent = !online
    ? 'Review mode is still on, because there is no connection. Try again.'
    : signedOut
      ? `Review mode is still on: this device is signed out of ${o.name}. Copy your words, then open ${o.name} from Handroll.`
      : 'Review mode may still be on. Try again.';
  if (signedOut) offerCopy(o);
  tab.fit();
  o.off.focus();
}

function turnedOff(o) {
  const done = h(
    'p',
    { className: 'status', role: 'status', tabIndex: -1 },
    `Review mode is off for ${o.name}. To turn it on again, open ${o.name}’s page in Handroll.`,
  );
  o.focus = () => done.focus();
  out(
    [
      h(
        'div',
        { className: 'scroll' },
        h('h2', null, TITLE),
        done,
        h(
          'div',
          { className: 'row' },
          !!o.words.value.trim() && copy('Copy my words', () => o.words.value),
          h('button', { type: 'button', onclick: tab.close }, 'Close'),
        ),
      ),
    ],
    done,
  );
}

async function post(o) {
  if (o.sending) return;
  busy(o, true);
  o.status.textContent = 'Sending…';
  const kept = (key, value, none) => (o.out.has(key) ? none : value);
  const body = {
    id: o.id,
    text: o.words.value,
    evidence: {
      ...o.evidence,
      path: kept('steps', o.evidence.path, '/'),
      steps: kept('steps', o.evidence.steps, []),
      errors: kept('errors', o.evidence.errors, []),
    },
    picture: kept('picture', o.picture, null),
  };
  let res = null;
  let answer = null;
  try {
    res = await fetch('/api/reports', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    answer = await res.json().catch(() => null);
  } catch {
    // no network, or no answer in time: said below, and nothing is kept for later
  }
  busy(o, false);
  if (open !== o) return;
  if (res?.ok && answer) return saved(o, answer);
  const code = answer?.error?.code;
  const signedOut = signedOutOf(res, code);
  o.status.textContent =
    code === 'review_off'
      ? `Review mode was turned off for ${o.name}, so nothing was sent. Copy your words to keep them.`
      : code === 'rate_limited'
        ? `It was not sent: ${o.name} has taken as many reports as it can today. Try again tomorrow.`
        : signedOut
          ? `It was not sent: this device is signed out of ${o.name}. Copy your words, then open ${o.name} from Handroll.`
          : res
            ? 'It was not sent. Everything is still here: press Send to try again.'
            : 'It was not sent, because there is no connection. Everything is still here: press Send to try again.';
  if (code === 'review_off' || signedOut) offerCopy(o);
  tab.fit(); // the foot has grown
  o.send.focus(); // it was disabled while sending, which dropped the focus
}

function copy(label, text) {
  const button = h(
    'button',
    {
      type: 'button',
      onclick: () =>
        navigator.clipboard.writeText(text()).then(
          () => (button.textContent = 'Copied'),
          () => (button.textContent = 'Could not copy'),
        ),
    },
    label,
  );
  return button;
}

function saved(o, { prompt, agents }) {
  const done = h(
    'p',
    { className: 'status', role: 'status', tabIndex: -1 },
    agents.length ? 'Saved. Your agent can read it now.' : 'Saved in your Handroll account.',
  );
  const row = h(
    'div',
    { className: 'row' },
    agents.map((a) => h('a', { className: 'button main', href: a.url, target: '_blank', rel: 'noopener' }, `Ask ${a.name}`)),
    copy('Copy', () => prompt),
    h('button', { type: 'button', onclick: tab.close }, 'Close'),
  );
  const parts = [
    h(
      'div',
      { className: 'scroll' },
      h('h2', null, TITLE),
      done,
      h(
        'p',
        { className: 'note' },
        agents.length ? 'Ask an agent you connected to read it, or copy what to tell it.' : 'Copy what to tell your agent, so that it reads this.',
      ),
      row,
    ),
  ];
  o.focus = () => done.focus();
  out(parts, done);
}
