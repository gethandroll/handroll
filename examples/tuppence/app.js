// Tuppence: what you spend, in two taps, and what is left of the month.
import { handroll } from '/_handroll/client.js';
import black from './font.js';
import { drawPad, relook } from './pad.js';
import { drawChart, drawGlance, drawLeft, drawList, drawMonth, drawMore, forget, onGo, waiting } from './screens.js';
import * as state from './state.js';
import { $, button, fill, h, place } from './ui.js';
import { icon } from './icons.js';

const { S, store } = state;

const face = new FontFace('Tuppence', Uint8Array.from(atob(black), (c) => c.charCodeAt(0)), { weight: '900' });
face.load().then((f) => document.fonts.add(f), () => {});

const TABS = { add: ['pad', 'Add'], left: ['left', 'Left'], list: ['list', 'List'], chart: ['chart', 'Chart'], more: ['more', 'More'] };
const DRAW = { left: drawLeft, list: drawList, chart: drawChart, more: drawMore };
const wide = matchMedia('(min-width: 900px)');
let tab = 'add';
/** On a computer the pad stays beside the other screens. */
const shown = () => (wide.matches && tab === 'add' ? 'left' : tab);

function go(to) {
  tab = to;
  forget();
  relook();
  draw();
  scrollTo({ top: 0, behavior: 'instant' });
}
onGo(go);

function draw() {
  const now = shown();
  document.body.dataset.tab = now;
  for (const b of $('tabs').children) b.setAttribute('aria-current', b.dataset.tab === now ? 'page' : 'false');
  $('add').hidden = now !== 'add' && !wide.matches;
  $('view').hidden = now === 'add';
  // Until the entries are read there is nothing true to show: no zeros, and no rows that move once the rest comes in.
  const waits = !store.ready();
  $('wait').hidden = !waits;
  if (waits) fill($('wait'), waiting());
  for (const name of Object.keys(DRAW)) $(name).hidden = waits || name !== now;
  $('month').hidden = waits || now === 'more';
  drawGlance();
  drawPad();
  drawMonth();
  if (!waits) DRAW[now]?.();
  const unsent = Math.max(S.queued, store.unsent());
  $('sync').textContent = [!S.live && 'No signal', unsent > 0 && (!S.live || unsent > 3) && `${new Intl.NumberFormat().format(unsent)} unsent`].filter(Boolean).join(' · ');
  fill($('alerts'),
    S.signedOut && h('a', { href: '/install', class: 'notice', key: 'sign-in' }, 'Sign in again on this phone. What you entered is safe and will be sent.'),
    state.lost().map((l) => h('div', { class: 'notice' }, h('p', {}, state.wordsOf(l)), h('div', { class: 'does' }, state.canRetry(l) && button('Save again', () => state.retry(l.id), '', { key: `again${l.id}` }), button('Close', () => state.forgetLost(l.id), '', { key: `lost${l.id}` })))));
  place();
}
state.onDraw(draw);

for (const b of $('tabs').children) {
  const [picture, words] = TABS[b.dataset.tab];
  b.append(icon(picture), h('span', {}, words));
  b.onclick = () => (b.dataset.tab === tab && tab !== 'add' && state.show(null), go(b.dataset.tab));
}
$('before').onclick = () => (forget(), state.show(state.step(-1)));
$('after').onclick = () => (forget(), state.show(state.step(1)));
wide.addEventListener('change', draw);

handroll.on('change', () => store.load());
handroll.on('auth-required', () => ((S.signedOut = true), draw()));
handroll.on('write-failed', (error) => store.refused(error));
handroll.on('queue', ({ count }) => {
  S.queued = count;
  if (!count) store.emptied();
  state.redraw();
});
addEventListener('online', () => ((S.live = true), store.load()));
addEventListener('offline', () => ((S.live = false), draw()));
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && (state.redraw(), store.drain()));
// At midnight today becomes yesterday, and what was to come may have come.
setInterval(() => document.visibilityState === 'visible' && state.isNewDay() && state.redraw(), 20_000);

state.redraw();
store.load();
handroll.queue.count().then((n) => ((S.queued = n), state.redraw()));
