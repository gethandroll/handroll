// The screen the app opens on: type an amount, tap what it was for, and it is saved. Everything else about it can be
// said before or after, or not at all.
import { amount, fieldsOf, turned } from './amounts.js';
import { digits, money, readMoney, sign } from './money.js';
import { gathered, periodOf, usual } from './rules.js';
import * as state from './state.js';
import { $, button, choice, field, fill, h, hush, mark, place, sheet } from './ui.js';
import { icon } from './icons.js';
import { go } from './screens.js';
import { openEntry, pickCurrency, rateSheet } from './forms.js';

const { S, local, say } = state;
let typed = '';
let way = 'spent';
let date = null; // null is today, whenever that is
let account = null; // null is the one used last
// Another currency, kept for the day: the next morning may be at home again.
let code = local.get('code', {}).day === S.today ? local.get('code', {}).code : null;
const keepCode = (c) => ((code = c === state.currencyOf(from()) ? null : c), local.set('code', { code, day: S.today }));
let note = '';
let done = null; // what was just saved: `{id, words, subs}`
let spentAt = -Infinity; // when it was: a second tap of a shaking thumb saves nothing more

const from = () => (account && S.accounts.has(account) ? account : state.defaultAccount());
const currency = () => code ?? state.currencyOf(from());
const point = new Intl.NumberFormat().formatToParts(1.1).find((p) => p.type === 'decimal').value;

function press(key) {
  done = null;
  spentAt = -Infinity; // who types anew means the next tap
  if (key === 'back') typed = typed.slice(0, -1);
  else if (key === '.') {
    if (!typed.includes('.') && digits(currency())) typed = `${typed || '0'}.`;
  } else {
    const [whole, part] = typed.split('.');
    if (part !== undefined ? part.length < digits(currency()) : whole.length < 9) typed = typed === '0' ? key : typed + key;
  }
  drawPad();
}

/** Says something in place of the last thing said. */
function tell(words) {
  hush();
  done = { words };
  drawPad();
}

function save(target) {
  if (performance.now() - spentAt < 600) return;
  const cents = readMoney(typed, currency(), '.');
  if (!cents) return tell(typed ? 'Type an amount above nothing.' : `Type the amount first, then tap ${way === 'transfer' ? state.accountName(target) : state.nameOf(target)}.`);
  const its = from();
  const amounts = state.amountsFor(amount(currency(), cents), its, { to: way === 'transfer' ? target : null });
  if (amounts.need) return rateSheet(amounts.need, () => save(target));
  const data = { type: way === 'back' ? 'spent' : way, date: date ?? S.today, account: its, note: note.trim(), ...fieldsOf(amounts), [way === 'transfer' ? 'to' : 'category']: target };
  hush();
  const { id, undo } = state.add(way === 'back' ? turned(data) : data);
  spentAt = performance.now();
  const shown = money(cents, currency());
  done = {
    id,
    undo,
    main: target,
    words: way === 'transfer' ? `${shown} moved, ${state.accountName(its)} to ${state.accountName(target)}.` : `${shown}${way === 'back' ? ' back' : ''}, ${state.nameOf(target)}${date && date !== S.today ? `, ${say.day(date)}` : ''}. Saved.`,
    subs: way === 'transfer' ? [] : state.subsOf(target),
  };
  typed = note = '';
  date = null;
  // The next is most likely a cost again: a refund left on would turn it round.
  way = 'spent';
  drawWays();
  drawPad();
  drop();
}

/** A coin falls on what is left. */
function drop() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const coin = h('i', { class: 'coin falling', 'aria-hidden': 'true' });
  $('glance').append(coin);
  coin.onanimationend = () => coin.remove();
}

function again(d) {
  if (performance.now() - spentAt < 600) return;
  hush();
  const { id, undo } = state.add({ type: 'spent', cents: d.cents, category: d.category, account: d.account, note: d.note, date: S.today });
  spentAt = performance.now();
  done = { id, undo, words: `${money(d.cents, state.currencyOf(d.account))}, ${d.note || state.nameOf(d.category)}. Saved.`, subs: [] };
  drawPad();
  drop();
}

function pickAccount() {
  sheet(way === 'income' || way === 'back' ? 'Into which account?' : 'From which account?', (body, close) => {
    const pick = (key) => {
      const was = code; // what the till asked for stays what it was, whatever pays for it
      account = key;
      if (was) keepCode(was);
      close();
      drawPad();
    };
    body.append(
      h('div', { class: 'picks' }, state.offered(S.accounts).map((a) =>
        h('button', { type: 'button', 'aria-pressed': String(a.key === from()), onclick: () => pick(a.key) }, mark(a), h('b', {}, a.name), a.currency && a.currency !== S.home && h('small', {}, a.currency)))),
    );
  });
}
function pickDate() {
  sheet('Which day?', (body, close) => {
    const pick = (d) => ((date = d === S.today ? null : d), close(), drawPad());
    const input = h('input', { type: 'date', value: date ?? S.today, required: true });
    body.append(
      h('div', { class: 'acts' }, button('Today', () => pick(S.today)), button('Yesterday', () => pick(state.yesterday()))),
      field('Another day', input),
      h('div', { class: 'acts' }, button('Use this day', () => input.value && pick(input.value), 'primary')),
    );
  });
}
function pickNote() {
  sheet('What was it?', (body, close) => {
    const input = h('input', { type: 'text', value: note, maxlength: 500, placeholder: 'e.g. Flat white', enterkeyhint: 'done', autocomplete: 'off' });
    const keep = () => ((note = input.value), close(), drawPad());
    body.append(h('form', { onsubmit: (e) => (e.preventDefault(), keep()) }, field('Note', input), h('div', { class: 'acts' }, h('button', { type: 'submit' }, 'Keep note'))));
    queueMicrotask(() => input.focus());
  });
}
$('code').onclick = () =>
  pickCurrency('Paid in which currency?', currency(), (c) => {
    keepCode(c);
    if (typed.includes('.')) typed = typed.slice(0, typed.indexOf('.') + 1 + digits(c)).replace(/\.$/, '');
    drawPad();
    const { need } = state.amountsFor(amount(c, 1), from());
    if (need) rateSheet(need, drawPad);
  });

// ---- drawing ----

const WAYS = [['spent', 'Spent'], ['back', 'Refund'], ['income', 'Came in'], ['transfer', 'Moved']];
let ways = null;
let looked = null; // the buttons as they were when the amount was begun: none comes or goes while it is typed
export const relook = () => (looked = null);
const drawWays = () => $('ways').replaceWith(Object.assign(choice('What it is', WAYS, way, (v) => ((way = v), (done = null), drawPad())), { id: 'ways' }));
export function drawPad() {
  const its = from();
  const cents = readMoney(typed, currency(), '.');
  if (done?.id && state.isLost(done.id)) done = null; // it was refused, and the notice has it now
  if (!ways) {
    ways = true;
    drawWays();
    fill($('keys'), ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'].map((k) =>
      h('button', { type: 'button', onclick: () => press(k), 'aria-label': k === 'back' ? 'Delete the last digit' : k === '.' ? 'Decimal point' : null, 'data-k': k }, k === 'back' ? icon('back') : k === '.' ? point : k)));
  }
  const mainSign = sign(currency());
  const shown = h('b', {}, h('span', { class: 'sign' }, mainSign), h('span', { class: typed ? '' : 'none' }, typed ? typed.replace('.', point) : '0'));
  shown.style.setProperty('--n', 0.1 + 0.38 * mainSign.length + 0.5 * (typed.length || 1));
  fill($('amount'), shown);
  $('amount').setAttribute('aria-label', cents ? money(cents, currency()) : 'No amount yet');
  fill($('code'), currency());
  $('code').setAttribute('aria-label', `Currency: ${currency()}. Change it`);
  const other = currency() !== state.currencyOf(its) && cents ? state.amountsFor(amount(currency(), cents), its).left : null;
  fill($('about'),
    h('button', { type: 'button', key: 'date', onclick: pickDate, class: date ? 'set' : '' }, icon('calendar'), h('span', { class: 'cut' }, date ? say.day(date) : 'Today')),
    h('button', { type: 'button', key: 'account', onclick: pickAccount, 'aria-label': `${way === 'income' || way === 'back' ? 'Into' : 'From'} ${state.accountName(its)}. Change the account` }, icon(S.accounts.get(its)?.picture ?? 'card'), h('span', { class: 'cut' }, state.accountName(its))),
    way !== 'transfer' && h('button', { type: 'button', key: 'note', onclick: pickNote, class: note ? 'set' : '' }, icon('tag'), h('span', { class: 'cut' }, note || 'Note')),
    other && h('small', { class: 'cut' }, `is ${money(other.cents, other.currency)}`));

  if (!typed || looked?.way !== way || (way === 'transfer' && looked.its !== its)) looked = { way, its, targets: way === 'transfer' ? state.offered(S.accounts, (a) => a.key !== its) : way === 'income' ? state.incomes() : state.spending() };
  const { targets } = looked;
  $('tiles').setAttribute('aria-label', way === 'transfer' ? 'Where it went' : way === 'income' ? 'Where it came from' : 'What it was for');
  $('tiles').className = targets.length <= 4 ? 'few' : targets.length > 8 ? 'many' : '';
  fill($('tiles'), targets.map((t) => h('button', { type: 'button', class: `ink${t.ink ?? 9}`, key: t.key, onclick: () => save(t.key) }, icon(t.picture), h('span', {}, way === 'transfer' ? `To ${t.name}` : t.name))));

  const saved = done?.id && S.all.find((e) => e.id === done.id);
  // What waits to be seen to is told in the pad's own line, which keeps its height; the notice itself is on the other screens.
  const flags = $('view').hidden ? [S.signedOut && h('a', { href: '/install', class: 'flag', key: 'sign-in' }, 'Sign in again'), state.lost().length > 0 && button(`${state.lost().length} not saved`, () => go('left'), 'flag', { key: 'lost' })].filter(Boolean) : [];
  $('empty').hidden = !!done || S.all.length > 0 || !ready() || flags.length > 0;
  if (saved) done.over ??= overBudget(saved.data); // as it was then: what comes from another phone adds no line
  $('said-text').textContent = [done?.words, done?.over].filter(Boolean).join(' ');
  $('said').classList.toggle('has', !!done);
  const often = !done && !typed && way === 'spent' ? usual(S.all, S.today) : [];
  fill($('said-do'),
    !done && flags,
    done?.id && [
      button('Undo', () => (done.undo(), tell('Taken back.')), '', { key: 'undo' }),
      saved && button('Change', () => ((done = null), openEntry(saved), drawPad()), '', { key: 'change' }),
      saved && done.subs.map((c) => button(c.name, () => (state.edit(saved, { ...saved.data, category: saved.data.category === c.key ? done.main : c.key }), drawPad()), 'sub', { key: c.key, 'aria-pressed': String(saved.data.category === c.key) })),
    ],
    often.map((d) => h('button', { type: 'button', class: 'again', onclick: () => again(d), 'aria-label': `Add again: ${d.note || state.nameOf(d.category)}, ${money(d.cents, state.currencyOf(d.account))}` }, icon(S.categories.get(d.category)?.picture), h('span', { class: 'cut' }, d.note || state.nameOf(d.category)), h('b', {}, money(d.cents, state.currencyOf(d.account))))),
    done && flags);
  place();
}
/** Says at once when what was just spent went past its budget. */
function overBudget(d) {
  if (d.type !== 'spent' || d.cents < 0) return '';
  const key = S.categories.get(d.category)?.parent || d.category;
  const budget = S.categories.get(key)?.budget;
  const m = state.month(periodOf(S.today, S.start));
  const spent = gathered(m.byCategory, S.categories).find((g) => g.key === key)?.cents ?? 0;
  return budget && spent > budget ? `${state.nameOf(key)} is ${money(spent - budget, S.home)} over.` : '';
}
const ready = () => state.store.ready();

// A computer's own keys type into the pad, when they are not wanted elsewhere.
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || !$('add').offsetParent || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
  const key = e.key === 'Backspace' ? 'back' : e.key === ',' ? '.' : e.key;
  if (!/^(\d|\.|back)$/.test(key)) return;
  e.preventDefault();
  press(key);
});
