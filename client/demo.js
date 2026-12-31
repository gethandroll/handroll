// The page around a demo (src/hosting/public.ts): what Handroll's tab says there, and when it comes out by itself. The app
// runs in a frame of another origin and tells this page two things, that it was tapped and that something in it was
// changed, never what. Everything said here is this page's, so the app can neither read nor change it.
import { PICKS } from '../src/agents.ts';
import { h, pullTab, styles } from './report/tab.js';

const { app, name, home, frame: FRAME, ref, invite } = document.body.dataset;
const frame = document.querySelector('iframe');
const root = document.querySelector('handroll-tab').attachShadow({ mode: 'open' });
root.adoptedStyleSheets = [
  styles(`
.in{padding:18px 18px 20px}
h2{margin-bottom:6px;font-size:18px}
.stack{display:grid;margin-top:16px}
.invite{margin-top:10px}.invite a{color:inherit}
.picks{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:16px 0 0;padding:0;list-style:none}
.pick{width:100%;min-height:76px;flex-direction:column;gap:6px;padding:8px 2px;border-radius:12px;background:#fff;color:#1d1b19;font-size:15px}.pick img{width:28px;height:28px;border-radius:6px}.pick [src$='chatgpt.svg']{width:52px;height:52px;margin:-12px}
.panel .go{background:#c23a2b;border-color:#c23a2b;color:#f2ede1}
.link{display:inline-flex;align-items:center;min-height:44px;margin:8px 0 -12px;color:var(--muted);font-size:14px}
`),
];

const tab = pullTab({ root, name: `about this demo of ${app}`, place: 'handroll-demo-tab', onpull: () => out('menu') });

// What a button here leads to is the super host's: it remembers which app was asked for, and sends the person on (src/super/demo.ts).
const to = (how) => `${home}/demo/${name}/${how}${ref ? `?ref=${ref}` : ''}`;
const go = (words = 'Make it yours') => h('button', { type: 'button', className: 'go', onclick: () => out('menu') }, words);
const PANELS = {
  first: () => ({
    label: `Try ${app}`,
    width: 300,
    parts: [
      h('h2', null, `Try ${app}`),
      h('p', null, 'A real app, made with Handroll. Tap around and add things. They stay in this browser, where they can disappear.'),
      h('div', { className: 'stack' }, go()),
    ],
  }),
  nudge: () => ({ label: `Like ${app}?`, bar: true, parts: [go('Like it? Make it yours')] }),
  menu: () => ({
    label: 'Ask your agent to make it yours',
    width: 340,
    focus: true,
    parts: [
      h('h2', null, 'Ask your agent to make it yours'),
      h('p', null, `Your agent is the AI you already use. Connect it to Handroll, and it can change ${app} for you.`),
      // Said before an agent is picked: until sign-up opens, someone with no account gets no further than the waitlist.
      invite !== undefined &&
        h('p', { className: 'invite' }, 'Handroll is invite-only for now. ', h('a', { href: `${home}/#waitlist` }, 'Join the waitlist'), '.'),
      h(
        'ul',
        { className: 'picks' },
        PICKS.map(({ id, name, logo }) =>
          h(
            'li',
            null,
            h(
              'a',
              { className: 'button pick', href: to(id) },
              !!logo && h('img', { src: `${home}/agents/${logo}`, alt: '', onerror: (e) => e.target.remove() }),
              name,
            ),
          ),
        ),
      ),
      h('a', { className: 'link', href: to('account') }, 'Make an account without one'),
    ],
  }),
};

let shown = null; // which panel is out, and since when
let since = 0;
function out(which) {
  const { parts, ...options } = PANELS[which]();
  shown = which;
  since = performance.now();
  tab.show(options.bar ? parts : [h('div', { className: 'in' }, parts)], { ...options, onclose: () => (shown = null) });
}

// By itself the tab comes out twice at most in one browser: on the first visit, and after the first thing changed.
const said = new Set(); // for a browser that keeps nothing: then once each while the page is open
function once(which) {
  const key = `handroll-demo-${which}`;
  if (shown || said.has(which)) return;
  try {
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, '1');
  } catch {}
  said.add(which);
  out(which);
}

// Safari on an iPhone passes touches on to a frame only if the page around it listens for them too.
frame.addEventListener('touchstart', () => {}, { passive: true });
addEventListener('message', (e) => {
  if (e.source !== frame.contentWindow || e.origin !== FRAME) return;
  if (e.data?.handroll === 'changed') once('nudge');
  // The tap that saved the first thing is often followed at once by another: the nudge stays long enough to be read.
  if (e.data?.handroll === 'tap' && (shown !== 'nudge' || performance.now() - since > 3000)) tab.close();
});
// The page has loaded once the app in its frame has, so the card does not slide over an empty page.
addEventListener('load', () => once('first'));
