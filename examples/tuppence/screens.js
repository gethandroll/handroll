// What is left, the list, the calendar, the chart, and the rest. All of them show `month()`, so one month has one total.
import { icon } from './icons.js';
import { money, plain, sign } from './money.js';
import * as R from './rules.js';
import * as state from './state.js';
import { $, button, choice, fill, h, mark, select } from './ui.js';
import { accountSheet, budgetSheet, categoriesSheet, currencySheet, openEntry, openRepeat, rateSheet, ruleWords, startSheet } from './forms.js';
import { bringIn, filesSheet, takeOut } from './filesheet.js';

const { S, say } = state;
const home = (cents, how) => money(cents, S.home, how);
export let go = () => {};
export const onGo = (fn) => (go = fn);

/** A purse of coins: whole ones are what is left, rings what is gone, dashed ones what is spoken for. */
function purse(total, spent, coming, n) {
  const el = h('span', { class: 'purse', 'aria-hidden': 'true' });
  const gone = Math.min(n, Math.max(0, Math.round((spent / total) * n)));
  const due = Math.min(n - gone, Math.max(0, Math.round((coming / total) * n)));
  for (let i = 0; i < n; i++) el.append(h('i', { class: `coin ${i < n - gone - due ? '' : i < n - gone ? 'due' : 'gone'}` }));
  return el;
}

/** A sum in large figures, with its word after it: smaller when it is long, so that it never breaks. */
function large(tag, cls, sum, word, over) {
  const el = h(tag, { class: cls }, h('b', { class: over ? 'over' : '' }, sum), word && ` ${word}`);
  el.style.setProperty('--n', sum.length + (word ? word.length + 1 : 0));
  return el;
}

/** The month in a line: `{words, big, small, over}`. */
function standing(m) {
  const budget = R.budgetOf(S.settings, S.categories);
  if (!budget) return { budget, big: home(m.spent), word: 'spent' };
  const left = budget - m.spent - m.coming;
  return { budget, left, over: left < 0, big: home(Math.abs(left)), word: left < 0 ? 'over' : 'left' };
}

export function drawGlance() {
  const m = state.month(R.periodOf(S.today, S.start));
  const now = state.store.ready() ? standing(m) : { big: '…', word: '' };
  const days = R.daysBetween(S.today, R.periodOf(S.today, S.start).to) + 1;
  fill($('glance'),
    large('span', 'big', now.big, now.word, now.over),
    // What is not there has its place kept: it may come from another phone while someone types on the keys below.
    h('span', { class: 'aside' }, h('span', {}, say.count(days, 'day to go', 'days to go')), m.coming > 0 ? h('span', {}, `${home(m.coming, { short: true })} to come`) : h('span', { class: 'kept' }, '\u00a0')),
    now.budget > 0 ? purse(now.budget, m.spent, m.coming, 20) : Object.assign(purse(1, 0, 0, 20), { style: 'visibility: hidden' }),
    h('span', { class: 'vh' }, 'Show each category'));
  $('glance').onclick = () => (state.show(null), go('left'));
}

/** What is not in the totals because no rate was given for it. */
function apart(m) {
  if (!m.missing) return null;
  const sums = [...m.uncounted].flatMap(([code, u]) => [u.spent && `${money(u.spent, code)} spent`, u.income && `${money(u.income, code)} in`]).filter(Boolean);
  const [code] = m.uncounted.keys();
  return h('div', { class: 'apart' }, h('p', {}, h('b', {}, 'Not in these totals: '), `${sums.join(', ') || say.count(m.missing, 'entry', 'entries')}. No rate to ${S.home} was given.`), button('Give a rate', () => rateSheet(code)));
}
export const waiting = () => h('div', { class: 'none' }, h('p', {}, S.failure ? 'Your entries could not be read.' : 'Getting your entries…'), S.failure && button('Try again', () => state.store.load(), 'primary'));
const nothingYet = () => h('div', { class: 'none' }, h('p', {}, h('b', {}, S.all.length ? `Nothing in ${say.month(state.period())}.` : 'Nothing here yet.'), S.all.length ? ' What you add with a day in it shows here.' : ' Add what you spend, or bring in a file from the app or bank you use now.'), h('div', { class: 'acts' }, button('Add an entry', () => go('add'), 'primary'), !S.all.length && button('Bring in a file', bringIn)));

export function drawMonth() {
  const p = state.period();
  $('month-name').textContent = say.month(p);
  $('month-range').textContent = say.range(p);
}

// ---- what is left ----

function bar(budget, spent, coming) {
  const part = (n) => `${Math.max(0, Math.min(100, (n / budget) * 100))}%`;
  const el = h('span', { class: `bar ${spent + coming > budget ? 'over' : ''}`, 'aria-hidden': 'true' }, h('i', {}), h('i', { class: 'due' }));
  el.children[0].style.width = part(spent);
  el.children[1].style.width = part(Math.min(coming, budget - Math.min(budget, spent)));
  return el;
}

export function drawLeft() {
  const p = state.period();
  const m = state.month(p);
  const now = standing(m);
  const days = p.from > S.today ? R.daysBetween(p.from, p.to) + 1 : R.daysBetween(S.today, p.to) + 1;
  const rows = state.spending().map((c) => ({ c, budget: c.budget || 0, spent: 0, coming: 0 }));
  const at = (key) => {
    let row = rows.find((r) => r.c.key === key);
    if (!row) rows.push((row = { c: S.categories.get(key), budget: 0, spent: 0, coming: 0 }));
    return row;
  };
  for (const g of R.gathered(m.byCategory, S.categories)) at(g.key).spent = g.cents;
  for (const g of R.gathered(m.comingBy, S.categories)) at(g.key).coming = g.cents;
  const loose = rows.reduce((n, r) => n + (r.budget ? 0 : r.spent + r.coming), 0);
  const shares = rows.reduce((n, r) => n + r.budget, 0);
  const line = (r) => {
    const left = r.budget - r.spent - r.coming;
    const small = [r.budget ? `${home(r.spent)} of ${home(r.budget, { short: true })}` : '', r.coming > 0 && `${home(r.coming)} to come`].filter(Boolean).join(' · ');
    return h('li', {}, h('button', { type: 'button', key: r.c.key, onclick: () => (narrow({ category: r.c.key }), go('list')) },
      mark(r.c),
      h('span', { class: 'what' }, h('b', {}, r.c.name), h('small', {}, small || (r.spent ? 'no budget' : 'nothing yet'))),
      h('span', { class: `sum ${r.budget && left < 0 ? 'over' : ''}` }, h('b', {}, r.budget ? home(Math.abs(left)) : home(r.spent)), h('small', {}, r.budget ? (left < 0 ? 'over' : 'left') : 'spent')),
      r.budget > 0 && bar(r.budget, r.spent, r.coming)));
  };
  const shown = rows.filter((r) => r.budget || r.spent || r.coming || now.budget);
  fill($('left'),
    h('section', { class: 'hero' },
      large('p', 'big', now.big, now.word, now.over),
      now.budget > 0 && purse(now.budget, m.spent, m.coming, 40),
      now.budget > 0 && h('p', { class: 'key' }, h('i', { class: 'coin' }), 'left', h('i', { class: 'coin due' }), 'to come', h('i', { class: 'coin gone' }), 'spent'),
      now.budget > 0
        ? h('dl', {}, h('div', {}, h('dt', {}, 'Budget'), large('dd', '', home(now.budget))), h('div', {}, h('dt', {}, 'Spent'), large('dd', '', home(m.spent))), h('div', {}, h('dt', {}, 'To come'), large('dd', '', home(m.coming))))
        : m.coming > 0 && h('p', {}, `${home(m.coming)} more to come.`),
      now.left > 0 && p.to >= S.today && h('p', { class: 'pace' }, `${home(Math.floor(now.left / days))} a day for ${p.from > S.today ? 'its' : 'the'} ${say.count(days, 'day', 'days')}${p.from > S.today ? '' : ' to go'}.`),
      m.income > 0 && h('p', { class: 'pace' }, `${home(m.income)} came in, ${home(Math.abs(m.income - m.spent))} ${m.income >= m.spent ? 'more' : 'less'} than was spent.`)),
    apart(m),
    !now.budget && h('section', { class: 'card nudge' }, h('h3', {}, 'What may a month cost?'), h('p', {}, 'Say it for everything or for each category, and this page shows what is left.'), button('Set a budget', budgetSheet, 'primary')),
    shown.length > 0 && h('ul', { class: 'rows bars' }, shown.map(line)),
    now.budget > 0 && h('div', { class: 'acts' }, button('Change budgets', budgetSheet)),
    !S.settings.budget && now.budget > 0 && loose !== 0 && h('p', { class: 'hint' }, `What is left also counts ${home(loose)} in categories with no budget.`),
    S.settings.budget > 0 && shares > S.settings.budget && h('p', { class: 'hint' }, `Your categories add up to ${home(shares)}, which is more than the ${home(S.settings.budget)} for everything.`));
}

// ---- the list and the calendar ----

const only = { category: '', account: '' };
let how = 'days';
let picked = null; // a day of the calendar
let many = 150;
/** Shows the entries of one category or account. */
export const narrow = (to) => (Object.assign(only, { category: '', account: '' }, to), ($('find').value = ''), (how = 'days'), (many = 150));

/** What an entry is called and what it came to. */
export function row(e, note = 'to come') {
  const d = e.data;
  const its = state.currencyOf(d.account);
  const parts = d.type === 'transfer' ? [] : R.partsOf(d);
  const c = S.categories.get(parts[0]?.category) ?? { picture: 'moved', ink: 9 };
  const names = d.type === 'transfer' ? `${state.accountName(d.account)} to ${state.accountName(d.to)}` : parts.map((p) => state.nameOf(p.category)).join(', ');
  const later = d.date > S.today;
  const small = [later && note, d.type === 'spent' && d.cents < 0 && 'refund', d.note && names, d.type !== 'transfer' && state.accountName(d.account), d.foreign && money(d.foreign.cents, d.foreign.currency), its !== S.home && d.type !== 'transfer' && (R.homeOf(d, S.accounts, S.home) === null ? 'no rate' : home(d.worth.cents)), e.repeat && 'repeats', state.authorOf(e) && `by ${state.authorOf(e)}`, e.waiting && !S.live && 'not sent yet'].filter(Boolean);
  const cents = d.type === 'income' ? d.cents : -d.cents;
  return h('li', {}, h('button', { type: 'button', key: e.id, class: later ? 'later' : '', onclick: () => openEntry(e) },
    parts.length > 1 ? h('span', { class: 'mark ink9' }, icon('split')) : mark(c),
    h('span', { class: 'what' }, h('b', {}, d.note || (d.type === 'transfer' ? 'Moved' : names)), h('small', {}, (d.type === 'transfer' && !d.note ? [names, ...small.filter((s) => s !== names)] : small).join(' · '))),
    h('span', { class: `sum ${d.type}` }, h('b', {}, d.type === 'transfer' ? money(d.cents, its) : money(cents, its, { plus: true })))));
}
/** What a list of entries comes to: with a category chosen, only its part of a receipt that was split. */
const total = (list) => R.monthOf(list, { from: '0000-00-00', to: '9999-99-99' }, { ...S, only: only.category && ((key) => key === only.category || S.categories.get(key)?.parent === only.category) });

function drawCalendar(m, p) {
  const first = (R.weekday(p.from) - weekStart() + 7) % 7;
  const cells = Array.from({ length: first }, () => h('span', { class: 'blank' }));
  const most = Math.max(1, ...m.byDay.values());
  for (let d = p.from; d <= p.to; d = R.addDays(d, 1)) {
    const day = d;
    const spent = m.byDay.get(d);
    const due = m.comingDay.get(d);
    const words = [say.date(d), spent !== undefined && `${home(spent)} spent`, due !== undefined && `${home(due)} to come`, m.incomeDay.get(d) && `${home(m.incomeDay.get(d))} came in`].filter(Boolean).join(', ');
    const cell = h('button', { type: 'button', key: d, class: `${d === S.today ? 'today' : ''} ${due !== undefined ? 'later' : ''}`, 'aria-pressed': String(picked === d), onclick: () => ((picked = picked === day ? null : day), drawList()) },
      h('span', { class: 'vh' }, words), h('span', { 'aria-hidden': 'true' }, String(+d.slice(8))), h('b', { 'aria-hidden': 'true' }, spent !== undefined || due !== undefined ? tight((spent ?? 0) + (due ?? 0)) : ''), m.incomeDay.get(d) && h('i', { class: 'in' }));
    if (spent > 0) cell.style.setProperty('--heat', (0.25 + 0.75 * Math.sqrt(spent / most)).toFixed(2));
    cells.push(cell);
  }
  const sunday = '2023-01-01';
  return [
    h('div', { class: 'calendar' }, Array.from({ length: 7 }, (_, i) => h('span', { class: 'dow', 'aria-hidden': 'true' }, say.letter(R.addDays(sunday, (weekStart() + i) % 7)))), cells),
    h('p', { class: 'hint' }, 'Tap a day to see what it holds.'),
  ];
}
/** An amount for a small box: no sign, and no pence once it is long. The list below has it in full. */
const tight = (cents) => {
  const text = plain(cents, S.home).replace(/\.0+$/, '');
  if (text.length <= 5) return text.replace('-', '−');
  return new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: Math.abs(+text) < 1000 ? 0 : 1 }).format(+text);
};
const weekStart = () => {
  try {
    const l = new Intl.Locale(navigator.language);
    return (l.getWeekInfo?.() ?? l.weekInfo).firstDay % 7;
  } catch {
    return 1;
  }
};

export function drawList() {
  const text = $('find').value.trim();
  const p = state.period();
  const m = state.month(p);
  const filtered = text || only.category || only.account;
  $('month').classList.toggle('faint', !!text);
  const base = text ? S.all.filter((e) => e.data.date <= S.today || e.data.date <= p.to || e.record || !e.repeat) : m.entries;
  const list = filtered ? R.found(base, text, { ...S, ...only }) : base;
  const sums = filtered ? total(list) : m;
  fill($('sums'),
    large('p', 'big', home(sums.spent), 'spent'),
    (sums.income > 0 || sums.coming > 0 || filtered) && h('p', {}, [filtered && say.count(list.length, 'entry', 'entries'), text && 'in every month', sums.income > 0 && `${home(sums.income)} came in`, sums.coming > 0 && `${home(sums.coming)} to come`].filter(Boolean).join(' · ')),
    apart(sums));
  fill($('how'), choice('Show as', [['days', 'Days'], ['calendar', 'Calendar']], how, (v) => ((how = v), (picked = null), drawList())));
  const named = (list_) => list_.map((c) => [c.key, c.name]);
  const cats = [...S.categories.values()].filter((c) => !c.hidden || c.key === only.category);
  const pick = (label, options, key) => {
    const el = select(options, only[key], (e) => ((only[key] = e.target.value), (many = 150), drawList()));
    el.setAttribute('aria-label', label);
    el.dataset.key = key;
    el.className = only[key] ? 'on' : '';
    return el;
  };
  fill($('filters'),
    pick('Category', [['', 'Category'], ...cats.filter((c) => !c.parent || !S.categories.has(c.parent)).flatMap((c) => [[c.key, c.name], ...cats.filter((s) => s.parent === c.key).map((s) => [s.key, `– ${s.name}`])])], 'category'),
    pick('Account', [['', 'Account'], ...named([...S.accounts.values()])], 'account'),
    filtered && button('Clear', () => (narrow({}), drawList()), '', { key: 'clear' }));

  const parts = [];
  const calendar = how === 'calendar' && !text;
  if (calendar) parts.push(drawCalendar(sums, p));
  const shown = calendar ? (picked ? list.filter((e) => e.data.date === picked) : []) : list.slice(0, many);
  const later = calendar || text ? [] : shown.filter((e) => e.data.date > S.today).reverse();
  const group = (title, its, cls = '') => {
    const s = total(its);
    const n = cls ? s.coming : s.spent + s.coming;
    parts.push(h('section', { class: `day ${cls}` }, h('header', {}, h('h3', {}, title), n !== 0 && h('span', {}, home(n))), h('ul', { class: 'rows' }, its.map((e) => row(e, cls ? say.date(e.data.date) : 'to come')))));
  };
  if (later.length) group('Still to come', later, 'due');
  const days = new Map();
  for (const e of shown) if (!later.includes(e)) days.set(e.data.date, [...(days.get(e.data.date) ?? []), e]);
  for (const [date, its] of days) group(say.day(date), its);
  if (list.length > shown.length && !calendar) parts.push(h('div', { class: 'acts' }, button(`Show ${say.count(Math.min(150, list.length - many), 'more', 'more')}`, () => ((many += 150), drawList()), '', { key: 'more' })));
  if (calendar && picked && !shown.length) parts.push(h('div', { class: 'none' }, h('p', {}, `Nothing on ${say.date(picked)}.`)));
  if (!list.length && !calendar) parts.push(filtered && S.all.length ? h('div', { class: 'none' }, h('p', {}, text ? `Nothing matches “${text}”.` : `None of these in ${say.month(p)}.`), button('Clear', () => (narrow({}), drawList()))) : nothingYet());
  fill($('days'), parts);
}

// ---- the chart ----

const NS = 'http://www.w3.org/2000/svg';
const shape = (tag, at, ...children) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(at)) el.setAttribute(k, v);
  el.append(...children);
  return el;
};
/** A coin cut up: each slice is a category's part of what was spent. */
function donut(groups, all, words) {
  const svg = shape('svg', { viewBox: '-110 -110 220 220', class: 'donut', role: 'img', 'aria-label': words });
  const plus = groups.filter((g) => g.cents > 0);
  const whole = plus.reduce((n, g) => n + g.cents, 0);
  let at = 0;
  for (const g of plus) {
    const from = at;
    at += g.cents / whole;
    const p = (r, t) => `${(r * Math.sin(2 * Math.PI * t)).toFixed(2)} ${(-r * Math.cos(2 * Math.PI * t)).toFixed(2)}`;
    const big = at - from > 0.5 ? 1 : 0;
    const cls = `ink${S.categories.get(g.key)?.ink ?? 9}`;
    const slice = plus.length === 1 ? shape('circle', { r: 81, class: `whole ${cls}` }) : shape('path', { class: cls, d: `M${p(104, from)}A104 104 0 ${big} 1 ${p(104, at)}L${p(58, at)}A58 58 0 ${big} 0 ${p(58, from)}Z` });
    slice.onclick = () => (narrow({ category: g.key }), go('list'));
    svg.append(slice);
  }
  if (!plus.length) svg.append(shape('circle', { r: 81, class: 'hollow' }));
  return h('div', { class: 'ring' }, svg, large('p', '', home(all, { short: Math.abs(all) >= 1e6 }), way === 'spent' ? 'spent' : 'came in'));
}

let way = 'spent';
let versus = ''; // the category measured against the months before
export function drawChart() {
  const p = state.period();
  const m = state.month(p);
  const [by, all] = way === 'spent' ? [m.byCategory, m.spent] : [m.incomeBy, m.income];
  const groups = R.gathered(by, S.categories).filter((g) => g.cents);
  const whole = groups.filter((g) => g.cents > 0).reduce((n, g) => n + g.cents, 0);
  const percent = (n) => (n / whole < 0.01 ? '<' : '') + new Intl.NumberFormat(undefined, { style: 'percent' }).format(Math.max(0.01, n / whole));
  const line = (key, cents, sub) => h('li', { class: sub ? 'sub' : '' }, h('button', { type: 'button', key: `${sub ? 's' : ''}${key}`, onclick: () => (narrow({ category: key }), go('list')) }, mark(S.categories.get(key) ?? {}), h('span', { class: 'what' }, h('b', {}, sub && !S.categories.get(key)?.parent ? 'No subcategory' : state.nameOf(key))), h('span', { class: 'sum' }, h('b', {}, home(cents)), h('small', {}, cents > 0 ? percent(cents) : 'money back'))));

  // This month beside the six before it, for everything or one category.
  const months = Array.from({ length: 7 }, (_, i) => R.stepPeriod(p, i - 6, S.start));
  const sumIn = (q) => {
    const its = state.month(q);
    if (!versus) return way === 'spent' ? its.spent : its.income;
    return R.gathered(way === 'spent' ? its.byCategory : its.incomeBy, S.categories).find((g) => g.key === versus)?.cents ?? 0;
  };
  const sums = months.map(sumIn);
  const top = Math.max(1, ...sums);
  const first = S.all.reduce((d, e) => (e.data.date < d ? e.data.date : d), '9999');
  const before = sums.slice(0, 6).filter((_, i) => months[i].to >= first);
  const mean = before.length ? Math.round(before.reduce((a, b) => a + b, 0) / before.length) : null;
  const versusOptions = [['', 'Everything'], ...[...S.categories.values()].filter((c) => !c.parent && !!c.income === (way === 'income') && (!c.hidden || c.key === versus)).map((c) => [c.key, c.name])];
  const pickVersus = select(versusOptions, versus, (e) => ((versus = e.target.value), drawChart()));
  pickVersus.setAttribute('aria-label', 'Compare');
  pickVersus.dataset.key = 'versus';
  const off = mean === null ? null : sums[6] - mean;

  fill($('chart'),
    choice('Chart of', [['spent', 'Spent'], ['income', 'Came in']], way, (v) => ((way = v), (versus = ''), drawChart())),
    apart(m),
    groups.length
      ? [donut(groups, all, `${home(all)} ${way === 'spent' ? 'spent' : 'came in'}: ${groups.map((g) => `${state.nameOf(g.key)} ${home(g.cents)}`).join(', ')}`), h('ul', { class: 'rows legend' }, groups.map((g) => [line(g.key, g.cents), (g.subs.length > 1 || g.subs[0].key !== g.key) && g.subs.map((s) => line(s.key, s.cents, true))]))]
      : nothingYet(),
    S.all.length > 0 && h('section', { class: 'card versus' },
      h('header', {}, h('h3', {}, 'Against the months before'), pickVersus),
      h('div', { class: 'cols' }, months.map((q, i) => {
        const col = h('button', { type: 'button', key: q.key, class: i === 6 ? 'now' : '', onclick: () => state.show(q) }, h('small', { 'aria-hidden': 'true' }, sums[i] ? tight(sums[i]) : ''), h('i', {}), h('span', { 'aria-hidden': 'true' }, say.month(q, 'short')), h('span', { class: 'vh' }, `${say.month(q)}: ${home(sums[i])}`));
        col.children[1].style.height = `${Math.max(0, (sums[i] / top) * 100)}%`;
        return col;
      })),
      h('p', {}, off === null ? 'There is no month before this one to measure it against yet.' : `${home(sums[6])}${state.isNow() ? ' so far' : ''}, ${off === 0 ? 'the same as' : `${home(Math.abs(off))} ${off > 0 ? 'more' : 'less'} than`} ${before.length === 1 ? 'the month before' : `the average of the ${before.length} months before`}.`)));
}

// ---- the rest ----

export function drawMore() {
  const held = R.balances(S.all, S.accounts, S.today);
  const byCode = new Map();
  for (const [key, cents] of held) {
    const code = state.currencyOf(key);
    byCode.set(code, (byCode.get(code) ?? 0) + cents);
  }
  const accounts = [...S.accounts.values()].filter((a) => !a.hidden || held.get(a.key));
  const codes = [...byCode].sort(([a], [b]) => (a === S.home ? -1 : b === S.home ? 1 : a < b ? -1 : 1)).filter(([code, n]) => n || code === S.home);
  const link = (title, small, name, fn) => h('li', {}, h('button', { type: 'button', key: title, onclick: fn }, h('span', { class: 'mark ink9' }, icon(name)), h('span', { class: 'what' }, h('b', {}, title), small && h('small', {}, small)), icon('next')));
  const repeats = S.repeats.map((r) => ({ r, next: R.nextDue(r.data, S.today) })).sort((a, b) => ((a.next?.due ?? '9') < (b.next?.due ?? '9') ? -1 : 1));
  const rates = Object.keys(S.settings.rates ?? {}).length;
  fill($('more'),
    h('section', {}, h('header', {}, h('h2', {}, 'Accounts'), h('span', { class: 'total' }, codes.map(([code, n]) => money(n, code)).join(' · '))),
      h('ul', { class: 'rows' }, accounts.map((a) => h('li', {}, h('button', { type: 'button', key: a.key, onclick: () => accountSheet(a) }, mark(a), h('span', { class: 'what' }, h('b', {}, a.name), h('small', {}, a.opening === undefined ? 'started at zero: tap to enter your balance' : a.hidden ? 'hidden' : 'in it today')), h('span', { class: `sum ${held.get(a.key) < 0 ? 'minus' : ''}` }, h('b', {}, money(held.get(a.key) ?? 0, state.currencyOf(a.key)))))))),
      h('div', { class: 'acts' }, button('Add an account', () => accountSheet()))),
    h('section', {}, h('header', {}, h('h2', {}, 'Repeats')),
      repeats.length ? h('ul', { class: 'rows' }, repeats.map(({ r, next }) => {
        const t = next?.terms ?? r.data.terms.at(-1);
        return h('li', {}, h('button', { type: 'button', key: r.id, onclick: () => openRepeat(r) }, mark(t.type === 'transfer' ? { picture: 'moved', ink: 9 } : (S.categories.get(t.category) ?? {})), h('span', { class: 'what' }, h('b', {}, t.note || (t.type === 'transfer' ? 'Moved' : state.nameOf(t.category))), h('small', {}, next ? `${ruleWords(t)}, next ${say.date(next.due)}${r.data.until ? `, until ${say.date(r.data.until)}` : ''}` : 'ended')), h('span', { class: `sum ${t.type}` }, h('b', {}, money(t.cents, state.currencyOf(t.account))))));
      })) : h('p', { class: 'none' }, 'Rent, a phone contract, your pay: enter it once and it counts itself on its day.'),
      h('div', { class: 'acts' }, button('Add a repeat', () => openEntry(null, { repeat: true })))),
    h('section', {}, h('header', {}, h('h2', {}, 'Your book')),
      h('ul', { class: 'rows' },
        link('Budgets', R.budgetOf(S.settings, S.categories) ? `${home(R.budgetOf(S.settings, S.categories))} a month` : 'none yet', 'left', budgetSheet),
        link('Categories', 'names, colours, order', 'tag', categoriesSheet),
        link('Currency', `${S.home} (${sign(S.home)})${rates ? `, ${say.count(rates, 'rate', 'rates')}` : ''}`, 'coins', currencySheet),
        link('Months start on', S.start === 1 ? 'the 1st' : `day ${S.start}`, 'calendar', startSheet),
        link('Bring in a file', 'from another app or your bank', 'in', bringIn),
        S.files.length > 0 && link('Files brought in', say.count(S.files.length, 'file', 'files'), 'list', filesSheet),
        link('Take everything out', 'as a spreadsheet or a full copy', 'out', takeOut))),
    S.bad > 0 && h('p', { class: 'hint' }, `${say.count(S.bad, 'entry has', 'entries have')} no real day or amount and cannot be counted. Ask your agent to look at them.`));
}

$('find').oninput = () => ((many = 150), drawList());
export const forget = () => ((picked = null), (many = 150));
fill($('before'), icon('prev'));
fill($('after'), icon('next'));
