// The screens that show things: all tabs, one tab, its balances, its history, an entry, settling up. Each is worked out from the
// records whenever something changes. The form is in form.js.
import { lettering } from './figures.js';
import { currencies, currencyOf, money, plainAmount } from './money.js';
import { missing } from './form.js';
import { csv, fileName, summary } from './out.js';
import { effect, find, settle, twins } from './rules.js';
import { amount, button, copy, download, h, icon, share } from './page.js';
import { HOW, amountWords, capital, count, dayWords, historyOf, listed, momentWords, monthWords, problemWords, shortMonth, titleOf } from './words.js';

// ---- parts of a screen ----

/** The coloured head of a screen, with its torn edge. */
const head = ({ up, label = 'Go back', title, right, small, onto = '' }, ...children) =>
  h('div', { class: `pink torn${small ? ' small' : ''} ${onto && `onto-${onto}`}` }, h('header', { class: 'bar' }, up !== undefined ? h('a', { href: `#/${up}`, 'data-up': true, class: 'square', 'aria-label': label }, icon('back')) : null, title && h('h1', { tabindex: -1 }, title), right), children);
/** The two actions of a screen, under the thumb. */
const foot = (...actions) => h('div', { class: 'foot' }, actions);
const link = (path, label, attributes = {}) => h('a', { href: `#/${path}`, ...attributes }, label);

/** How a balance is said: its sign, its words and its colour always go together. `who` is 'you' or a name. */
function standing(n, who) {
  const you = who === 'you';
  if (n > 0) return { mood: 'back', words: you ? 'You get back' : 'gets back' };
  if (n < 0) return { mood: 'owe', words: you ? 'You owe' : 'owes' };
  return { mood: 'even', words: you ? 'You are settled up' : 'settled up' };
}
const big = (n, currency) => {
  const { mood, words } = standing(n, 'you');
  return h('div', { class: `big ${mood}` }, h('p', { class: 'stamp' }, lettering(n ? words : 'All square'), h('span', { class: 'hide' }, words)), amount(n, currency, { sign: true }));
};
const tag = (text) => h('span', { class: 'tag' }, text);
const state = (record) => (record.refused ? tag('Not saved') : record.unsent ? tag('Not sent yet') : null);

// ---- what a person should know, and answer ----

export function notice(app, note) {
  const { store } = app;
  const sheet = note.tab && app.sheet(note.tab);
  // Who somebody is in the tab is what an account's question is about, so it is asked with the account's own name.
  const who = store.who === note.by ? 'You, on another phone,' : capital(app.account(note.by, note.group === 'account' ? null : sheet));
  const name = note.name || (note.kind === 'payment' ? 'a payment' : 'an entry');
  const mine = note.mine ?? {};
  const theirs = note.theirs ?? {};
  let words;
  let keep = 'Leave it';
  let insist = 'Use mine';
  if (note.group === 'gone') [words, keep, insist] = [`${capital(name)} was deleted outside this app, so your change to it is not saved.`, 'Let it go', 'Enter it again'];
  else if (note.undo) [words, insist] = [`${who} changed ${name} since, so ${note.group === 'removed' ? 'it is still there' : 'that part was not undone'}.`, 'Undo it all the same'];
  else if (note.group === 'removed') [words, keep, insist] = mine.removed ? [`${who} changed ${name} while you deleted it, so it is still there.`, 'Keep it', 'Delete it'] : [`${who} deleted ${name} while you changed it.`, 'Leave it deleted', 'Put it back'];
  else if (note.group === 'account' && theirs.account) [words, keep, insist] = mine.account === store.who ? [`${who} said they are ${name} too, a moment before you. ${name} is ${who} now.`, 'Then I am another', `No, I am ${name}`] : [`${who} changed whose account ${name} is while you did. It is ${app.account(theirs.account, null)}’s now.`, 'Leave it', 'Change it to mine'];
  else if (note.group === 'money') {
    const [a, b] = [amountWords(mine), amountWords(theirs)];
    words = a === b ? `You and ${who === 'You, on another phone,' ? 'another phone of yours' : who} both changed who paid for ${name} or how it is split. What ${who === 'You, on another phone,' ? 'the other phone' : who} wrote stands.` : `${who} made ${name} ${b} while you made it ${a}. It is ${b} now.`;
    if (a !== b) [keep, insist] = [`Keep ${b}`, `Make it ${a}`];
  } else {
    const field = Object.keys(mine)[0];
    const show = (v) => (v === null || v === undefined ? 'nothing' : field === 'account' ? app.account(v === 'owner' ? undefined : v, sheet) : `“${v}”`);
    words = `${who} and you both changed ${{ what: 'the name', name: 'the name', date: 'the date', note: 'the note', account: 'the account', currency: 'the currency' }[field]} of ${name}. It says ${show(theirs[field])}; you wrote ${show(mine[field])}.`;
  }
  return h('div', { class: 'notice', role: 'group', 'data-about': note.record, 'aria-label': 'A change that met another' }, h('p', {}, words), h('div', { class: 'answers' }, button(keep, () => store.dismiss(note)), button(insist, () => store.insist(note), { class: 'strong' })));
}

/** The same thing entered by two people. */
function doubled(app, sheet, [later, first]) {
  const { store } = app;
  const who = (r) => app.writer(r, sheet);
  const own = (r) => app.account(r.created_by, sheet) === 'you';
  const said = `${amountWords(first.data)}${later.data.what || first.data.what ? `, ${[...new Set([titleOf(first), titleOf(later)])].join(' and ')}` : ''}`;
  const out = (record) => app.report(store.edit(record, { removed: true }), 'Deleted.');
  const mine = [later, first].find(own) ?? later;
  return h(
    'div',
    { class: 'notice', role: 'group', 'aria-label': 'Perhaps entered twice' },
    h('p', {}, first.kind === 'payment' ? `The payment of ${said} was written down twice, by ${who(first)} and by ${who(later)}. Is it one payment?` : `${said}: added by ${who(first)} and by ${who(later)}. Is it the same one?`),
    h('div', { class: 'answers' }, button('Both are right', () => store.edit(later, { not_same: [...(later.data.not_same ?? []), first.id] })), button(own(mine) ? 'Delete mine' : 'Delete one', () => out(mine), { class: 'strong' })),
  );
}

// ---- all tabs ----

const hushed = (app, tab) => `tab.hush.${app.store.who}.${tab.id}`;
/** The names one of which may be this person's, in a tab where they have not said so: until then there is no balance to tell. */
function unnamed(app, sheet) {
  const free = sheet.people.filter((p) => !p.data.account && !p.data.removed);
  return !sheet.me && free.length > 0 && !app.storage.get(hushed(app, sheet.tab)) ? free : null;
}
/** The head of all tabs when there is no sum to show. */
function headline(mine, unsaid) {
  const [words, read] = mine && !unsaid ? ['All square', 'All tabs: nobody owes you anything, and you owe nobody'] : unsaid ? ['Which one is you', 'All tabs. Which one is you?'] : ['Tab', 'All tabs'];
  return h('h1', { tabindex: -1, class: 'mark' }, lettering(words), h('span', { class: 'hide' }, read));
}

export function homeView(app) {
  const status = app.store.status();
  const all = app.tabs().filter((t) => !t.data.removed);
  const open = all.filter((t) => !t.data.archived).map((t) => app.sheet(t.id));
  const aside = all.length - open.length + app.tabs().filter((t) => t.data.removed).length;
  const notes = app.store.notes().filter((n) => !n.tab || !app.sheet(n.tab));
  const mine = open.filter((s) => s.me);
  const unsaid = open.filter((s) => unnamed(app, s));
  const sums = new Map();
  for (const s of mine) sums.set(s.currency, (sums.get(s.currency) ?? 0) + s.balance.get(s.me));
  const totals = [...sums].filter(([, n]) => n).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  const lost = strays(app);
  if (!status.known) {
    return [
      head({}, h('h1', { tabindex: -1, class: 'mark' }, lettering('Tab'), h('span', { class: 'hide' }, 'Tab'))),
      status.failure || status.out
        ? h('div', { class: 'nothing' }, h('p', {}, status.out ? 'This phone is signed out, and has nothing of yours to show yet.' : 'Your tabs could not be read. There may be no signal.'), !status.out && button('Try again', () => app.store.load(), { class: 'go' }))
        : h('p', { class: 'nothing' }, 'Opening your tabs'),
    ];
  }
  if (!all.length)
    return [
      head({}, h('h1', { tabindex: -1, class: 'mark' }, lettering('Tab'), h('span', { class: 'hide' }, 'Tab')), h('p', { class: 'lead' }, 'Who paid, who owes, and how to be square in few payments.')),
      notes.map((n) => notice(app, n)),
      h('div', { class: 'nothing', id: 'empty' }, h('h2', {}, 'No tabs yet'), h('p', {}, 'Open one for a trip, a flat or one evening. Then write down who paid for what.'), aside > 0 && link('kept', 'Look at what was put away')),
      foot(link('new', [icon('plus'), 'Open a tab'], { class: 'go' })),
    ];
  return [
    head(
      // The teeth of the torn edge are of the colour of what lies under them.
      { onto: open[0]?.me ? standing(open[0].balance.get(open[0].me), 'you').mood : 'even' },
      totals.length ? h('h1', { tabindex: -1, class: 'hide' }, 'All tabs') : headline(mine.length, unsaid.length),
      h('div', { class: `totals ${totals.length > 2 ? 'tight' : totals.length > 1 ? 'many' : ''}` }, totals.map(([currency, n]) => big(n, currency))),
      unsaid.length > 0 && h('p', { class: 'lead' }, mine.length ? `Not counting ${count(unsaid.length, 'tab')} where you have not said who you are.` : 'Open a tab and say which name is yours. Then your balance stands here.'),
    ),
    notes.map((n) => notice(app, n)),
    h(
      'ul',
      { class: 'bands' },
      open.map((s) => {
        const n = s.me ? s.balance.get(s.me) : 0;
        const { mood, words } = standing(n, 'you');
        const alone = app.store.notes().some((x) => x.tab === s.tab.id) || twins(s.entries).length || s.look.length;
        return h(
          'li',
          {},
          link(`tab/${s.tab.id}`, [h('span', { class: 'name' }, s.tab.data.name), h('span', { class: 'said' }, s.me ? (s.entries.length ? words : 'Nothing in it yet') : unnamed(app, s) ? 'Say who you are in it' : 'You are not in it', alone ? tag('Needs a look') : null, state(s.tab)), s.me && n !== 0 && amount(n, s.currency, { sign: true })], { class: `band ${s.me ? mood : 'even'}`, key: `tab-${s.tab.id}` }),
        );
      }),
    ),
    !open.length && h('div', { class: 'nothing' }, h('p', {}, 'Every tab is put away.')),
    h('p', { class: 'aside' }, aside > 0 && link('kept', `Put away: ${aside}`), lost.length > 0 && link('stray', `${count(lost.length, 'entry', 'entries')} without a tab`)),
    foot(link('new', 'Open a tab', { class: 'second' }), open.length > 0 && link(`add/${app.last()}`, [icon('plus'), 'Add expense'], { class: 'go' })),
  ];
}

const strays = (app) => app.store.records().filter((r) => r.kind !== 'tab' && !r.data.removed && app.store.get(r.data.tab)?.kind !== 'tab');
/** Entries that name a tab there is none of, as a record written by hand can. */
export function strayView(app) {
  const list = strays(app).filter((r) => r.kind !== 'person');
  return [
    head({ up: '', title: 'Without a tab', small: true }),
    h('p', { class: 'nothing' }, 'These name a tab that is not there, so they count nowhere. Whoever wrote them, your agent perhaps, can put that right. Or delete them.'),
    h('ul', { class: 'rows' }, list.map((r) => h('li', { class: 'plainrow' }, h('span', { class: 'name' }, `${titleOf(r)}, ${amountWords(r.data)}`), button('Delete', () => app.report(app.store.edit(r, { removed: true }), 'Deleted.'))))),
  ];
}

export function keptView(app) {
  const list = app.tabs().filter((t) => t.data.archived || t.data.removed);
  const back = (t) => app.report(app.store.edit(t, { archived: null, removed: null }), `${t.data.name} is back.`);
  return [
    head({ up: '', title: 'Put away', small: true }),
    list.length ? null : h('p', { class: 'nothing' }, 'Nothing is put away.'),
    h('ul', { class: 'rows' }, list.map((t) => h('li', { class: 'plainrow' }, link(`tab/${t.id}`, [h('span', { class: 'name' }, t.data.name), h('small', {}, t.data.removed ? 'Deleted' : 'Put away')], { key: `kept-${t.id}` }), button('Bring back', () => back(t))))),
  ];
}

/** Changes that Handroll would not take, each with its reason. */
export function unsentView(app) {
  const list = app.store.refused();
  return [
    head({ up: '', title: 'Not saved', small: true }),
    h('p', { class: 'nothing' }, list.length ? 'These are not saved. They are kept on this phone, and nobody else has them.' : 'Everything that was here is saved or let go.'),
    h('ul', { class: 'rows' }, list.map((op) => {
      const record = app.store.get(op.record);
      const data = record?.data ?? op.data ?? {};
      return h('li', { class: 'plainrow tall' }, h('p', {}, h('strong', {}, op.kind === 'tab' || op.kind === 'person' ? data.name : `${titleOf({ kind: op.kind, data })}, ${amountWords(data)}`), h('small', {}, op.refused)), h('div', { class: 'answers' }, button('Let it go', () => app.store.forget(op)), button('Try again', () => app.store.again(op), { class: 'strong' })));
    })),
  ];
}

// ---- one tab ----

const PARTS = [
  ['tab', 'Entries'],
  ['balances', 'Balances'],
  ['history', 'History'],
];
/** What every part of a tab begins with: how you stand in it, and with whom. */
function top(app, sheet, part) {
  const { tab, me, currency } = sheet;
  const payments = settle(sheet.balance);
  const mine = payments.filter((p) => p.from === me || p.to === me);
  const n = me ? sheet.balance.get(me) : 0;
  const free = unnamed(app, sheet);
  return [
    head(
      { up: '', label: 'All tabs', title: tab.data.name, right: link(`more/${tab.id}`, icon('more'), { class: 'square', 'aria-label': 'People, export and settings' }) },
      me && (sheet.entries.length ? big(n, currency) : h('p', { class: 'lead' }, `${count(sheet.people.length, 'person', 'people')} in it. Nothing is paid for yet.`)),
      !me && h('p', { class: 'lead' }, `${money(sheet.spent, currency)} spent.`),
      mine.length > 0 && h('p', { class: 'with' }, mine.map((p) => (p.to === me ? `${capital(sheet.name(p.from))} pays you ${money(p.amount, currency)}. ` : `You pay ${sheet.name(p.to)} ${money(p.amount, currency)}. `))),
    ),
    (tab.data.archived || tab.data.removed) && h('div', { class: 'notice' }, h('p', {}, tab.data.removed ? 'This tab is deleted.' : 'This tab is put away.'), h('div', { class: 'answers' }, button('Bring it back', () => app.store.edit(tab, { archived: null, removed: null }), { class: 'strong' }))),
    free &&
      h('div', { class: 'notice', role: 'group', 'aria-label': 'Who you are' }, h('h2', {}, 'Which one is you?'), h('div', { class: 'answers' }, free.map((p) => button(sheet.names.get(p.id), () => claim(app, sheet, p.id), { class: 'strong' })), button('None of them', () => (app.storage.set(hushed(app, tab), true), app.redraw())))),
    app.store.notes().filter((x) => x.tab === tab.id).map((x) => notice(app, x)),
    twins(sheet.entries).map((pair) => doubled(app, sheet, pair)),
    h('nav', { class: 'parts', 'aria-label': `Parts of ${tab.data.name}` }, PARTS.map(([name, label]) => link(`${name}/${tab.id}`, label, { 'data-instead': true, key: `part-${name}`, 'aria-current': part === name ? 'page' : null }))),
  ];
}
/** This account is that person from now on, and no other of the tab. */
function claim(app, sheet, id, account = app.store.who) {
  for (const p of sheet.people) if (p.data.account === account && p.id !== id) app.store.edit(p, { account: null });
  const person = sheet.people.find((p) => p.id === id);
  if (person) app.store.edit(person, { account });
}
const bottom = (sheet) =>
  foot(link(`settle/${sheet.tab.id}`, 'Settle up', { class: 'second' }), sheet.people.length ? link(`add/${sheet.tab.id}`, [icon('plus'), 'Add expense'], { class: 'go' }) : link(`more/${sheet.tab.id}`, 'Add people', { class: 'go' }));

/** What an entry's amount beside a person means, in two words. */
const meaning = ({ kind, data }, n, inIt, you) => {
  if (!n) return inIt ? 'even' : you ? 'not you' : '';
  if (kind === 'payment') return n > 0 ? (you ? 'you paid' : 'paid') : you ? 'you received' : 'received';
  if (n > 0 && data.amount < 0) return you ? 'you get' : 'gets';
  return n > 0 ? (you ? 'you lent' : 'lent') : you ? 'you owe' : 'owes';
};

let looking = ''; // what is searched for, in the tab it was typed in
let lookingIn = '';
const PAGE = 100; // rows drawn at first: a flat shared for years has thousands
let rows = PAGE;
const further = (app, all) => all > rows && button(`Show more: ${(all - rows).toLocaleString()} left`, () => ((rows += 5 * PAGE), app.redraw()), { class: 'further', key: 'further' });
/** One entry in a list: its day, what it was, who paid, and what it does to `person`. */
function row(app, sheet, entry, person = sheet.me) {
  const { record, problem, odd } = entry;
  const { kind, data } = record;
  const { currency, name } = sheet;
  const day = odd ? null : data.date;
  const n = person ? effect(entry, person) : 0;
  const payers = kind === 'payment' ? [] : (data.payers ?? []).map((p) => name(p.person));
  const foreign = data.currency !== currency && !problem ? ` (${money(entry.home, currency)})` : '';
  const line = kind === 'payment' ? `${capital(name(data.from))} paid ${name(data.to)} ${amountWords(data)}${foreign}` : data.amount < 0 ? `${capital(listed(payers) || 'nobody')} got back ${amountWords({ ...data, amount: -data.amount })}${data.currency !== currency && !problem ? ` (${money(-entry.home, currency)})` : ''}` : `${capital(listed(payers) || 'nobody')} paid ${amountWords(data)}${foreign}`;
  // A payment is money that changed hands: what was received reads as an amount, not as something lost.
  const paid = kind === 'payment';
  const { mood } = standing(paid ? 0 : n, name(person));
  return h(
    'li',
    {},
    link(
      `entry/${record.id}`,
      [
        h('span', { class: 'day' }, day ? [h('b', {}, String(Number(day.slice(8)))), h('small', {}, shortMonth(day))] : h('b', {}, '?')),
        h('span', { class: 'what' }, h('span', { class: 'name' }, titleOf(record)), h('small', {}, line), problem && tag('Not counted'), odd && tag('Needs a look'), state(record)),
        person && !problem && h('span', { class: `effect ${mood}` }, n !== 0 && amount(paid ? Math.abs(n) : n, currency, { sign: !paid }), h('small', {}, meaning(record, n, entry.paid.has(person) || entry.owed.has(person), name(person) === 'you'))),
      ],
      { class: `row ${kind}`, key: `entry-${record.id}-${person}` },
    ),
  );
}

export function tabView(app, route) {
  const sheet = app.sheet(route.ids[0]);
  if (!sheet) return missing(app, route);
  if (lookingIn !== sheet.tab.id) [looking, lookingIn, rows] = ['', sheet.tab.id, PAGE];
  const wordsOf = ({ record: { data, kind }, home }) =>
    [titleOf({ kind, data }), data.note, data.date, amountWords(data), plainAmount(Math.abs(data.amount) || 0, data.currency ?? 'GBP'), home && money(home, sheet.currency), ...[data.from, data.to, ...(data.payers ?? []), ...(data.split?.parts ?? [])].filter(Boolean).map((p) => sheet.name(p.person ?? p))].join(' ');
  const list = h('div', { class: 'list' });
  const fill = () => {
    const found = find(sheet.entries, looking, wordsOf);
    const out = [];
    let month;
    for (const entry of found.slice(0, rows)) {
      const title = monthWords(entry.record.data.date);
      if (title !== month) out.push(h('h2', { class: 'month' }, (month = title)), h('ul', { class: 'rows' }));
      out.at(-1).append(row(app, sheet, entry));
    }
    list.replaceChildren(...out, further(app, found.length) || '');
    if (!found.length && looking) list.append(h('div', { class: 'nothing' }, h('p', { role: 'status' }, `Nothing here has “${looking}” in it.`), button('Clear search', () => ((looking = ''), app.redraw()))));
  };
  fill();
  const empty = !sheet.entries.length;
  const wrong = sheet.look.filter((e) => e.problem).length;
  return [
    top(app, sheet, 'tab'),
    wrong > 0 && h('p', { class: 'warn' }, `${count(wrong, 'entry', 'entries')} ${wrong === 1 ? 'does' : 'do'} not add up and ${wrong === 1 ? 'is' : 'are'} not counted. Open ${wrong === 1 ? 'it' : 'them'} to see why.`),
    sheet.entries.length > 5 && h('label', { class: 'search' }, h('span', { class: 'hide' }, `Search ${sheet.tab.data.name} for a name, a person or an amount`), h('input', { type: 'search', key: 'search', placeholder: 'Search', enterkeyhint: 'search', autocomplete: 'off', value: looking, oninput: (e) => ((looking = e.target.value), fill()) })),
    empty ? h('div', { class: 'nothing' }, h('h2', {}, 'Nothing here yet'), h('p', {}, sheet.people.length > 1 ? 'Add the first thing somebody paid for.' : 'Add the others first, then what somebody paid for.'), sheet.people.length < 2 && link(`more/${sheet.tab.id}`, 'Add people')) : list,
    bottom(sheet),
  ];
}

export function balancesView(app, route) {
  const sheet = app.sheet(route.ids[0]);
  if (!sheet) return missing(app, route);
  const { balance, currency, people } = sheet;
  const most = Math.max(1, ...[...balance.values()].map(Math.abs));
  const order = [...people].sort((a, b) => (b.id === sheet.me) - (a.id === sheet.me) || balance.get(b.id) - balance.get(a.id));
  return [
    top(app, sheet, 'balances'),
    h('ul', { class: 'scales' }, order.map((p) => {
      const n = balance.get(p.id);
      const who = sheet.name(p.id);
      const { mood, words } = standing(n, who);
      const bar = h('span', { class: 'beam', 'aria-hidden': 'true' }, h('i', {}));
      bar.firstChild.style.width = `${(Math.abs(n) / most) * 50}%`;
      return h('li', {}, link(`who/${sheet.tab.id}/${p.id}`, [h('span', { class: 'name' }, capital(who), h('small', {}, who === 'you' ? words.replace(/^You /, '') : words, p.data.moved_out && ', moved out')), n !== 0 && amount(n, currency, { sign: true }), bar], { class: `scale ${mood}`, key: `scale-${p.id}` }));
    })),
    people.length > 0 && h('p', { class: 'aside' }, 'All of these add up to zero. Tap one to see what it is made of.'),
    bottom(sheet),
  ];
}

/** What one person's balance is made of. */
export function whoView(app, route) {
  const sheet = app.sheet(route.ids[0]);
  const id = route.ids[1];
  if (!sheet?.balance.has(id)) return missing(app, route);
  const { currency } = sheet;
  const who = sheet.name(id);
  const n = sheet.balance.get(id);
  const { mood, words } = standing(n, who);
  const counted = sheet.entries.filter((e) => !e.problem && (e.paid.has(id) || e.owed.has(id)));
  const sum = (kind, side) => counted.filter((e) => e.record.kind === kind).reduce((total, e) => total + (e[side].get(id) ?? 0), 0);
  const lines = [
    [`${capital(who)} paid`, sum('expense', 'paid')],
    [`${who === 'you' ? 'Your' : 'Their'} part of everything`, -sum('expense', 'owed')],
    ['Payments made', sum('payment', 'paid')],
    ['Payments received', -sum('payment', 'owed')],
  ].filter(([, x], i) => i < 2 || x);
  return [
    head({ up: `balances/${sheet.tab.id}`, title: capital(who) }, h('div', { class: `big ${mood}` }, h('p', { class: 'stamp' }, lettering(words), h('span', { class: 'hide' }, words)), amount(n, currency, { sign: true }))),
    h('table', { class: 'sums' }, h('tbody', {}, lines.map(([label, x]) => h('tr', {}, h('th', { scope: 'row' }, label), h('td', {}, money(x, currency, { sign: true })))), h('tr', { class: 'total' }, h('th', { scope: 'row' }, 'Together'), h('td', {}, money(n, currency, { sign: true }))))),
    h('h2', { class: 'month' }, count(counted.length, 'entry', 'entries')),
    h('ul', { class: 'rows' }, counted.slice(0, rows).map((e) => row(app, sheet, e, id))),
    further(app, counted.length),
  ];
}

export function historyView(app, route) {
  const sheet = app.sheet(route.ids[0]);
  if (!sheet) return missing(app, route);
  const records = app.store.records().filter((r) => r.id === sheet.tab.id || r.data.tab === sheet.tab.id);
  const list = historyOf(records, (id) => sheet.name(id), (id) => app.account(id, null));
  return [
    top(app, sheet, 'history'),
    h('ol', { class: 'past' }, list.slice(0, rows).map((e, i) => {
      const entry = e.record.kind === 'expense' || e.record.kind === 'payment';
      const words = [h('strong', {}, capital(app.author(e, sheet))), ` ${e.words}.`];
      return h('li', {}, h('p', {}, entry ? link(`entry/${e.record.id}`, words, { key: `past-${e.record.id}-${i}` }) : words), h('small', {}, e.until && 'by ', momentWords(e.at), e.record.unsent && ', not sent yet'));
    })),
    further(app, list.length),
    bottom(sheet),
  ];
}

// ---- one entry ----

export function entryView(app, route) {
  const record = app.store.get(route.ids[0]);
  const sheet = record && app.sheet(record.data.tab);
  if (!sheet || !['expense', 'payment'].includes(record.kind)) return missing(app, route);
  const { kind, data } = record;
  const { currency, name, names } = sheet;
  const entry = sheet.entries.find((e) => e.record.id === record.id);
  const today = app.today();
  const foreign = data.currency !== currency;
  const known = (id) => (names.has(id) ? capital(name(id)) : 'Somebody not in this tab');
  const line = (id, text) => h('li', {}, h('span', {}, known(id)), h('span', { class: 'n' }, text));
  const sign = data.amount < 0 ? -1 : 1;
  const parts = data.split?.parts ?? [];
  const how = (p) => (p.n === undefined ? '' : { shares: count(p.n, 'share'), percent: `${p.n / 100}%`, adjust: p.n ? money(p.n * sign, data.currency, { sign: true }) : '', exact: foreign || entry?.problem ? money(Math.abs(p.n), data.currency) : '' }[data.split.how]);
  const past = historyOf([record], (id) => sheet.name(id), (id) => app.account(id, null));
  const out = () => {
    const op = app.store.edit(record, { removed: true });
    app.leave(`tab/${sheet.tab.id}`, true);
    app.report(op, `${titleOf(record)}, ${amountWords(data)}, deleted.`);
  };
  return [
    h('div', { class: 'pink under' }, h('header', { class: 'bar' }, h('a', { href: `#/${route.parent}`, 'data-up': true, class: 'square', 'aria-label': 'Go back' }, icon('back')), h('span', { class: 'over' }, sheet.tab.data.name))),
    h('div', { class: 'desk' },
      app.store.notes().filter((n) => n.record === record.id).map((n) => notice(app, n)),
      h('article', { class: 'bill' },
        h('p', { class: 'date' }, dayWords(data.date, today)),
        h('h1', { tabindex: -1 }, titleOf(record)),
        Number.isSafeInteger(data.amount) && /^[A-Z]{3}$/.test(data.currency ?? '') ? amount(Math.abs(data.amount), data.currency) : h('p', { class: 'lead' }, amountWords(data)),
        foreign && entry && !entry.problem && h('p', { class: 'at' }, `${money(Math.abs(entry.home), currency)} in this tab, at ${data.rate.of} ${data.currency} = ${data.rate.is} ${currency}`),
        data.removed && h('p', { class: 'warn' }, 'Deleted. It counts for nobody.'),
        entry?.problem && h('p', { class: 'warn' }, problemWords(entry.problem, record, name), ' It is not counted until that is put right.'),
        entry?.odd && h('p', { class: 'warn' }, problemWords(entry.odd, record, name)),
        kind === 'payment'
          ? h('p', { class: 'lead' }, `${known(data.from)} paid ${names.has(data.to) ? name(data.to) : 'somebody not in this tab'}.`)
          : [
              h('h2', {}, data.amount < 0 ? 'Got back by' : 'Paid by'),
              h('ul', { class: 'lines' }, (data.payers ?? []).map((p) => line(p.person, p.amount === undefined ? amountWords({ ...data, amount: Math.abs(data.amount) }) : money(Math.abs(p.amount), data.currency)))),
              h('h2', {}, data.amount < 0 ? 'Shared out ' : 'Split ', HOW[data.split?.how] ?? ''),
              h('ul', { class: 'lines' }, parts.map((p) => line(p.person, [how(p) && h('small', {}, how(p)), entry && !entry.problem ? money(Math.abs(entry.owed.get(p.person)), currency) : '']))),
            ],
        data.note && h('p', { class: 'note' }, data.note),
        state(record),
        record.refused && h('p', { class: 'warn' }, `Not saved: ${record.refused} `, link('unsent', 'What to do')),
        h('ol', { class: 'past' }, past.map((e) => h('li', {}, h('p', {}, h('strong', {}, capital(app.author(e, sheet))), ` ${e.words}.`), h('small', {}, e.until && 'by ', momentWords(e.at))))),
      )),
    data.removed
      ? foot(button('Put it back', () => app.store.edit(record, { removed: null }), { class: 'go' }))
      : foot(button('Delete', out, { class: 'second' }), link(`edit/${record.id}`, 'Change', { class: 'go' })),
  ];
}

// ---- settling up ----

export function settleView(app, route) {
  const sheet = app.sheet(route.ids[0]);
  if (!sheet) return missing(app, route);
  const { currency, tab, me } = sheet;
  const payments = settle(sheet.balance).sort((a, b) => (b.from === me || b.to === me) - (a.from === me || a.to === me));
  const open = [...sheet.balance.values()].filter(Boolean).length;
  const missed = sheet.look.filter((e) => e.problem).length;
  const mood = (p) => (p.from === me ? 'owe' : p.to === me ? 'back' : 'even');
  return [
    head({ up: `tab/${tab.id}`, title: 'Settle up', onto: payments[0] && mood(payments[0]) }, h('p', { class: 'lead' }, payments.length ? `${capital(count(payments.length, 'payment'))} and everyone in ${tab.data.name} is square.${open <= 16 ? ' It cannot be done in fewer.' : ''}` : `Everyone in ${tab.data.name} is square.`)),
    h('ul', { class: 'debts' }, payments.map((p) =>
      h('li', { class: mood(p) },
        h('p', {}, h('strong', {}, capital(sheet.name(p.from))), p.from === me ? ' pay ' : ' pays ', h('strong', {}, sheet.name(p.to))),
        amount(p.amount, currency),
        link(`pay/${tab.id}/${p.from}/${p.to}/${p.amount}`, 'Mark paid', { class: 'mark-paid', key: `pay-${p.from}-${p.to}`, 'aria-label': `Mark paid: ${sheet.name(p.from)} to ${sheet.name(p.to)}, ${money(p.amount, currency)}` }))),
    ),
    missed > 0 && h('p', { class: 'warn' }, `${count(missed, 'entry', 'entries')} ${missed === 1 ? 'does' : 'do'} not add up and ${missed === 1 ? 'is' : 'are'} not in this.`),
    payments.length > 0 && h('p', { class: 'aside' }, 'Pay however you like: this app moves no money. It writes down that it was paid.'),
    foot(sheet.people.length > 1 ? link(`pay/${tab.id}`, 'Record another payment', { class: 'second' }) : null),
  ];
}

// ---- a new tab ----

/** Why a name cannot be used in a tab beside `others`, or null. */
function nameTrouble(name, others) {
  const clean = name.trim().toLowerCase();
  if (clean === 'you') return '“You” is what this app calls whoever is looking. Use a name.';
  return others.some((n) => n.trim().toLowerCase() === clean) ? `${name.trim()} is in this tab already. Use another name.` : null;
}

export function newView(app) {
  const key = `tab.draft.${app.drafts()}.new`;
  const mine = app.store.people.find((p) => (p.id ?? 'owner') === app.store.who)?.name ?? '';
  const last = app.tabs()[0];
  const draft = app.storage.get(key) ?? { id: crypto.randomUUID(), name: '', currency: last?.data.currency ?? currencyOf(navigator.language), me: capital(mine), people: [], typing: '' };
  const keep = () => app.storage.set(key, draft);
  const others = app.store.people.filter((p) => !p.left && (p.id ?? 'owner') !== app.store.who && !draft.people.some((d) => d.account === (p.id ?? 'owner')));
  const add = (name, account) => {
    const clean = name.trim();
    if (!clean) return;
    const wrong = nameTrouble(clean, [draft.me, ...draft.people.map((p) => p.name)]);
    if (wrong) return say(wrong);
    draft.people.push({ name: clean, account });
    draft.typing = '';
    keep();
    app.redraw();
    document.querySelector('[data-key="person"]')?.focus();
  };
  const trouble = h('p', { class: 'trouble', role: 'alert', hidden: true });
  const say = (text) => ((trouble.hidden = false), (trouble.textContent = text));
  let done = false;
  const save = () => {
    if (done) return;
    if (!draft.name.trim()) return say('Give the tab a name, such as the place or the flat.'), form.querySelector('[data-key="name"]').focus();
    if (!draft.me.trim()) return say('Write your own name.'), form.querySelector('[data-key="me"]').focus();
    const wrong = nameTrouble(draft.me, draft.people.map((p) => p.name));
    if (wrong) return say(wrong), form.querySelector('[data-key="me"]').focus();
    // A name typed and not yet added is one of them.
    if (draft.typing.trim()) {
      const before = draft.people.length;
      add(draft.typing);
      if (draft.people.length === before) return;
    }
    done = true;
    app.store.create('tab', { name: draft.name.trim(), currency: draft.currency }, draft.id);
    app.store.create('person', { tab: draft.id, name: draft.me.trim(), account: app.store.who });
    for (const { name, account } of draft.people) app.store.create('person', { tab: draft.id, name, account });
    app.storage.drop(key);
    app.go(`tab/${draft.id}`, true);
  };
  const names = currencies();
  const form = h(
    'form',
    { class: 'page', novalidate: true, autocomplete: 'off', onsubmit: (e) => (e.preventDefault(), save()) },
    h('label', { class: 'field' }, 'What is it for?', h('input', { key: 'name', 'data-first': true, maxlength: 80, placeholder: 'Lisbon', value: draft.name, oninput: (e) => ((draft.name = e.target.value), keep()) })),
    h('label', { class: 'field' }, 'Its currency', h('select', { key: 'currency', onchange: (e) => ((draft.currency = e.target.value), keep()) }, names.map(([code, name]) => h('option', { value: code, selected: code === draft.currency }, `${name} (${code})`))), h('small', {}, 'Balances are kept in this. Things paid in another currency can still go in.')),
    h('label', { class: 'field' }, 'Your name in it', h('input', { key: 'me', maxlength: 60, value: draft.me, oninput: (e) => ((draft.me = e.target.value), keep()) })),
    h('fieldset', {}, h('legend', {}, 'Who else?'),
      h('ul', { class: 'who' }, draft.people.map((p, i) => h('li', {}, h('span', { class: 'name' }, p.name), button(icon('close'), () => (draft.people.splice(i, 1), keep(), app.redraw()), { class: 'square', 'aria-label': `Leave out ${p.name}` })))),
      others.length > 0 && h('div', { class: 'chips wrap' }, others.map((p) => button(`+ ${capital(p.name)}`, () => add(capital(p.name), p.id ?? 'owner'), { key: `account-${p.id}` }))),
      h('div', { class: 'adding' }, h('input', { key: 'person', 'aria-label': 'A name', placeholder: 'A name', maxlength: 60, enterkeyhint: 'next', value: draft.typing, oninput: (e) => ((draft.typing = e.target.value), keep()), onkeydown: (e) => e.key === 'Enter' && (e.preventDefault(), add(draft.typing)) }), button('Add', () => add(draft.typing), { key: 'addperson' })),
      h('small', {}, 'They need no account. Someone who uses this app too says which name is theirs.')),
    trouble,
    h('div', { class: 'foot' }, h('button', { type: 'submit', class: 'go' }, 'Open the tab')),
  );
  return [head({ up: '', title: 'New tab', small: true }), form];
}

// ---- people, taking it out, settings ----

export function moreView(app, route) {
  const sheet = app.sheet(route.ids[0]);
  if (!sheet) return missing(app, route);
  const { store, toast } = app;
  const { tab, people, names, named, currency } = sheet;
  const undoable = (op, text) => op && (app.report(op, text), app.soon());
  const others = (p) => people.filter((x) => x.id !== p?.id).map((x) => x.data.name);
  const accounts = store.people.map((p) => [p.id ?? 'owner', `${p.name}${p.left ? ' (left)' : ''}`]);
  const draftKey = `tab.draft.${app.drafts()}.person.${tab.id}`;
  const add = () => {
    const field = document.querySelector('[data-key="person"]');
    const name = field.value.trim();
    if (!name) return;
    const wrong = nameTrouble(name, others());
    if (wrong) return toast(wrong);
    store.create('person', { tab: tab.id, name });
    app.storage.drop(draftKey);
    app.redraw();
    const next = document.querySelector('[data-key="person"]');
    next.value = '';
    next.focus();
  };
  const entries = (id) => sheet.entries.filter(({ record: { data } }) => [data.from, data.to, ...(data.payers ?? []), ...(data.split?.parts ?? [])].some((p) => p === id || p?.person === id)).length;
  const rename = (p, input) => {
    const name = input.value.trim();
    const wrong = name && nameTrouble(name, others(p));
    if (wrong) toast(wrong);
    if (wrong || !name) input.value = p.data.name;
    else undoable(store.edit(p, { name }), 'Name changed.');
  };
  const person = (p) => {
    const out = p.data.moved_out;
    const used = named.has(p.id);
    return h('li', { class: 'personcard' },
      h('label', { class: 'field' }, h('span', { class: 'hide' }, `Name of ${names.get(p.id)}`), h('input', { key: `name-${p.id}`, maxlength: 60, value: p.data.name, onchange: (e) => rename(p, e.target) })),
      h('label', { class: 'account' }, 'Whose account', h('select', { key: `account-${p.id}`, 'aria-label': `Whose account ${names.get(p.id)} is`, onchange: (e) => ((e.target.value ? claim(app, sheet, p.id, e.target.value) : store.edit(p, { account: null })), app.soon()) }, h('option', { value: '' }, 'Nobody’s'), accounts.map(([id, name]) => h('option', { value: id, selected: p.data.account === id }, id === store.who ? 'Yours' : name)), p.data.account && !accounts.some(([id]) => id === p.data.account) && h('option', { value: p.data.account, selected: true }, 'Someone who left'))),
      used && h('small', {}, `In ${count(entries(p.id), 'entry', 'entries')}`),
      h('div', { class: 'acts' },
        out && tag('Moved out'),
        used && button(out ? 'Bring back' : 'Has moved out', () => undoable(store.edit(p, { moved_out: out ? null : true }), out ? `${p.data.name} is back, and in new expenses.` : `${p.data.name} moved out, and is not in new expenses.`), { class: 'plain', key: `out-${p.id}`, 'aria-label': out ? `Bring back ${names.get(p.id)}` : `${names.get(p.id)} has moved out` }),
        !used && button('Remove', () => undoable(store.edit(p, { removed: true }), `${p.data.name} is no longer in this tab.`), { class: 'plain', 'aria-label': `Remove ${names.get(p.id)}` })),
      state(p),
    );
  };
  const text = summary(sheet, names);
  const live = sheet.entries.length;
  return [
    head({ up: `tab/${tab.id}`, title: tab.data.name, small: true }),
    h('form', { class: 'page', autocomplete: 'off', onsubmit: (e) => e.preventDefault() },
      h('h2', {}, 'People'),
      h('ul', { class: 'cards' }, people.map(person)),
      h('div', { class: 'adding' }, h('input', { key: 'person', 'aria-label': 'Add a person', placeholder: 'Add a name', maxlength: 60, enterkeyhint: 'done', value: app.storage.get(draftKey) ?? '', oninput: (e) => app.storage.set(draftKey, e.target.value), onkeydown: (e) => e.key === 'Enter' && (e.preventDefault(), add()) }), button('Add', add, { key: 'addperson' })),
      h('small', {}, 'Someone new is in what is added from now on. What is there already stays as it was split. Someone who moved out keeps their balance and can settle up, and is left out of new expenses.'),

      h('h2', {}, 'Export'),
      h('pre', { class: 'preview', tabindex: 0, 'aria-label': 'The summary' }, text),
      h('div', { class: 'answers' }, button('Send this', async () => { const said = await share(text, tab.data.name); if (said) toast(said); }, { class: 'strong' }), button('Copy', async () => toast(await copy(text)))),
      h('div', { class: 'answers' }, button('Save as a spreadsheet (CSV)', () => download(csv(sheet, names), fileName(tab, 'csv')))),
      h('small', {}, 'To bring entries in from somewhere else, give your agent the export and ask it to put it in this tab.'),

      h('h2', {}, 'This tab'),
      h('label', { class: 'field' }, 'Name', h('input', { key: 'tabname', maxlength: 80, value: tab.data.name, onchange: (e) => (e.target.value.trim() ? undoable(store.edit(tab, { name: e.target.value.trim() }), 'Name changed.') : (e.target.value = tab.data.name)) })),
      h('label', { class: 'field' }, 'Currency', h('select', { key: 'currency', disabled: live > 0, onchange: (e) => undoable(store.edit(tab, { currency: e.target.value }), 'Currency changed.') }, currencies().map(([code, name]) => h('option', { value: code, selected: code === currency }, `${name} (${code})`))), live > 0 && h('small', {}, `It has ${count(live, 'entry', 'entries')} counted in ${currency}, so this stays. An expense can be in any currency.`)),
      h('div', { class: 'answers' },
        button(tab.data.archived ? 'Bring this tab back' : 'Put this tab away', () => { undoable(store.edit(tab, { archived: tab.data.archived ? null : true }), tab.data.archived ? `${tab.data.name} is back.` : `${tab.data.name} is put away.`); if (!tab.data.archived) app.go(''); }),
        !tab.data.removed && button('Delete this tab', () => { undoable(store.edit(tab, { removed: true }), `${tab.data.name} is deleted for everyone.`); app.go(''); }, { class: 'danger' }),
      ),
      h('small', {}, 'Either way it can be brought back, from “Put away” under the list of tabs.'),
    ),
  ];
}
