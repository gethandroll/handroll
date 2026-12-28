// A file from another app or a bank, looked at before it is brought in; the files that were; and everything taken out.
import { guess, lots, marksOf, matchRows, nameOf, payeeOf, readFile, readRows, toCsv } from './files.js';
import { icon } from './icons.js';
import { money } from './money.js';
import * as R from './rules.js';
import * as state from './state.js';
import { $, ask, button, choice, field, fill, h, hand, select, sheet, toast } from './ui.js';

const { S, say, store } = state;
const COLUMN = [['date', 'Day'], ['amount', 'Amount'], ['out', 'Money out'], ['in', 'Money in'], ['type', 'Income or expense'], ['note', 'Note'], ['category', 'Category'], ['sub', 'Subcategory'], ['account', 'Account'], ['to', 'To account'], ['currency', 'Currency'], ['state', 'Status']];

/** Waits until every entry is read, and says so in `line` meanwhile. False when the sheet was closed before. */
async function allRead(line) {
  while (!store.loaded()) {
    line.textContent = S.failure ? 'Your entries could not be read. It is tried again when there is a connection.' : 'Getting your entries first…';
    await new Promise((done) => setTimeout(done, 150));
    if (!line.isConnected) return false;
  }
  await new Promise((done) => state.settled(done));
  return true;
}

export function bringIn() {
  sheet('Bring in a file', (body, close) => {
    const input = h('input', { type: 'file', accept: '.csv,.tsv,.txt,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', id: 'file' });
    const error = h('p', { class: 'error', role: 'alert' });
    input.onchange = async () => {
      const [file] = input.files;
      if (!file) return;
      error.textContent = '';
      try {
        const table = await readFile(file);
        if (table.length < 1) throw new Error('This file has no rows.');
        // Held against entries that are not read yet, all of it would look new.
        if (!(await allRead(error))) return;
        error.textContent = '';
        if (guess(table).head === table.length - 1) throw new Error('This file has heads and no rows under them.');
        look(body, close, file.name, table);
      } catch (e) {
        error.textContent = e.message;
        input.value = '';
      }
    };
    body.append(
      h('p', {}, 'Choose a CSV or Excel file from the app you use now, or a statement from your bank. You see what it holds before anything is saved.'),
      field('File', input), error,
      h('p', { class: 'hint' }, 'It is read on this phone. If the file is an odd one, the assistant that added this app for you can read it.'),
    );
  });
}

/** What the file holds, and what would come of it. Nothing is saved until the last button. */
function look(body, close, name, table) {
  const how = guess(table, /^en-(US|PH)/i.test(navigator.language), state.currencyOf(state.defaultAccount()));
  const width = Math.max(...table.map((r) => r.length));
  const title = (i) => (how.head >= 0 && table[how.head][i]?.trim()) || `Column ${i + 1}`;
  let into = state.defaultAccount();
  const said = {}; // how amounts are written, where the person said it
  /** Looks again at how the amounts are written: another column, or an account in another currency, can be written another way. */
  const again = () => (Object.assign(how, marksOf(table, how, state.currencyOf(into)), said), drawColumns(), draw());
  const dayAsked = !how.sure;
  const wanted = new Set(); // the lines to bring in although they may be here already
  const filed = new Map(); // what the person filed rows without a category under, by their words
  let filing = false; // the list of payees is open
  let result = null;
  body.closest('dialog').querySelector('h2').textContent = 'Look before it comes in';
  const out = h('div');
  const columns = h('details', {}, h('summary', {}, 'What each column is'));
  const drawColumns = () => fill(columns, h('summary', {}, 'What each column is'), h('div', { class: 'columns' }, COLUMN.map(([key, label]) =>
    field(label, select([['', 'none'], ...Array.from({ length: width }, (_, i) => [String(i), title(i)])], how.columns[key] === undefined ? '' : String(how.columns[key]), (e) => {
      if (e.target.value === '') delete how.columns[key];
      else how.columns[key] = +e.target.value;
      delete said.minusIsSpent;
      again();
    })))),
    field('Decimals are after', select([['.', 'a point: 12.50'], [',', 'a comma: 12,50']], how.decimal, (e) => ((said.decimal = e.target.value), again()))));
  body.replaceChildren(h('p', { class: 'line' }, h('b', { class: 'cut' }, name), h('span', {}, say.count(table.length - how.head - 1, 'row', 'rows'))), out, columns);
  drawColumns();

  /** What would come of the file, held against what is here. */
  function match() {
    const known = (name) => (name ? [...S.accounts.values()].find((a) => a.name.trim().toLowerCase() === name.trim().toLowerCase() || a.key === name)?.key : into);
    const read = readRows(table, how, { currencyOf: (name) => known(name) && state.currencyOf(known(name)), home: S.home });
    return matchRows(read, { ...S, into, filed });
  }

  function draw() {
    if (how.columns.date === undefined || !['amount', 'out', 'in'].some((k) => how.columns[k] !== undefined)) {
      result = null;
      columns.open = true;
      return fill(out, h('p', { class: 'error' }, 'It is not clear which column holds the day and which the amount. Say so below.'));
    }
    result = match();
    const { rows, bad, fresh, currencyOf } = result;
    const same = rows.filter((r) => r.same);
    const near = rows.filter((r) => r.near);
    const come = rows.filter((r) => !r.same && (wanted.has(r.line) || !r.near));
    result.come = come;
    const open = [...new Map(come.filter((r) => r.open).map((r) => [payeeOf(r), r]))];
    const sums = new Map();
    for (const r of come) {
      const code = currencyOf(r.account);
      const key = `${r.type} ${code}`;
      const its = sums.get(key) ?? { type: r.type, code, n: 0, cents: 0 };
      its.n++;
      its.cents += r.cents;
      sums.set(key, its);
    }
    const nameIt = (key) => fresh.categories.get(key)?.name ?? state.nameOf(key);
    const acc = (key) => fresh.accounts.get(key)?.name ?? state.accountName(key);
    const line = (r) => {
      const code = currencyOf(r.account);
      return h('li', {}, h('div', {}, h('span', { class: 'what' }, h('b', {}, r.note || (r.type === 'transfer' ? 'Moved' : nameIt(r.category))), h('small', {}, [say.date(r.date), r.type === 'transfer' ? `${acc(r.account)} to ${acc(r.to)}` : (r.parts ?? [r]).map((p) => nameIt(p.category)).join(', ')].join(' · '))), h('span', { class: `sum ${r.type}` }, h('b', {}, money(r.type === 'income' ? r.cents : -r.cents, code, { plus: true })))));
    };
    const some = (list, n = 6) => [h('ul', { class: 'rows' }, list.slice(0, n).map(line)), list.length > n && h('p', { class: 'hint' }, `and ${say.count(list.length - n, 'more', 'more')}`)];
    const dates = come.map((r) => r.date).sort();
    const foreign = come.filter((r) => r.type !== 'transfer' && currencyOf(r.account) !== S.home && !r.worth).length;
    fill(out,
      dayAsked && h('div', { class: 'field' }, h('span', { class: 'label' }, `Which is it: ${table[how.head + 1]?.[how.columns.date] ?? ''}`), choice('Order of the day', [[false, 'Day first'], [true, 'Month first']], how.monthFirst, (v) => ((how.monthFirst = v), draw()))),
      how.columns.account === undefined && field('Which account is it from?', select(state.offered(S.accounts).map((a) => [a.key, a.name]), into, (e) => ((into = e.target.value), again()))),
      how.columns.amount !== undefined && how.columns.type === undefined && h('div', { class: 'field' }, h('span', { class: 'label' }, how.signed ? 'An amount with a minus was' : 'The amounts were'), choice('Which way the money went', [[true, 'Spent'], [false, 'Came in']], how.minusIsSpent, (v) => ((said.minusIsSpent = v), again()))),
      come.length ? [
        h('ul', { class: 'tally' }, [...sums.values()].map((t) => h('li', {}, h('b', {}, money(t.cents, t.code)), ` ${t.type === 'spent' ? 'spent' : t.type === 'income' ? 'came in' : 'moved'}, ${say.count(t.n, 'row', 'rows')}`))),
        h('p', { class: 'hint' }, `From ${say.date(dates[0])} to ${say.date(dates.at(-1))}. Compare these sums with the app or bank it came from.`),
        some(come),
        open.length > 0 && h('details', { open: filing, ontoggle: (e) => (filing = e.target.open) }, h('summary', {}, `Sort ${say.count(open.length, 'payee', 'payees')} into categories`), h('ul', { class: 'rows sort' }, open.map(([key, r]) => {
          const pick = select((r.type === 'income' ? state.incomes() : state.spending()).flatMap((c) => [[c.key, c.name], ...state.subsOf(c.key).map((sub) => [sub.key, `– ${sub.name}`])]), r.category, (e) => (filed.set(key, e.target.value), draw()));
          pick.setAttribute('aria-label', `Category of ${r.note ?? 'rows with no note'}`);
          return h('li', {}, h('div', {}, h('span', { class: 'what' }, h('b', {}, r.note ?? 'No note')), pick));
        }))),
      ] : h('p', { class: 'none' }, same.length ? 'Everything in this file is here already.' : 'No row of this file can be read as it stands.'),
      near.length > 0 && h('section', { class: 'card' }, h('h3', {}, `${say.count(near.length, 'row looks', 'rows look')} like one you have`), h('p', { class: 'hint' }, 'The same amount in or out of the same account, on the day or within three, under another name. Tick the ones to bring in too.'), h('ul', { class: 'rows' }, near.map((r) => {
        const box = h('input', { type: 'checkbox', onchange: (e) => (e.target.checked ? wanted.add(r.line) : wanted.delete(r.line), draw()) });
        box.checked = wanted.has(r.line);
        return h('li', {}, h('label', { class: 'tick' }, box, h('span', { class: 'what' }, h('b', {}, `${r.note || nameIt(r.category)}, ${money(r.cents, currencyOf(r.account))}`), h('small', {}, `${say.date(r.date)}. You have ${r.near.data.note || (r.near.data.type === 'transfer' ? `moved from ${state.accountName(r.near.data.account)} to ${state.accountName(r.near.data.to)}` : state.nameOf(r.near.data.category))}, ${say.date(r.near.data.date)}`))));
      }))),
      same.length > 0 && h('details', {}, h('summary', {}, `${say.count(same.length, 'row is', 'rows are')} here already and will be left out`), some(same, 50)),
      bad.length > 0 && h('details', {}, h('summary', {}, `${say.count(bad.length, 'row', 'rows')} cannot be read and will be left out`), h('ul', { class: 'bad' }, bad.slice(0, 50).map((b) => h('li', {}, h('b', {}, `Line ${b.line}: ${b.why}. `), b.text)))),
      fresh.categories.size + fresh.accounts.size > 0 && h('p', { class: 'line' }, `New here: ${[...fresh.categories.values(), ...fresh.accounts.values()].map((c) => c.name).join(', ')}.`),
      foreign > 0 && h('p', { class: 'hint' }, `${say.count(foreign, 'row is', 'rows are')} in another currency and will not be in the totals until you give a rate.`),
      h('div', { class: 'acts' }, come.length > 0 && button(`Bring in ${say.count(come.length, 'entry', 'entries')}`, save, 'primary'), button('Cancel', close)));
  }

  function save() {
    // Another phone, or the rest of a slow reading, may have brought some of them meanwhile.
    const shown = JSON.stringify(result.come.map((r) => r.line));
    draw();
    if (JSON.stringify(result?.come.map((r) => r.line)) !== shown) return toast('Your entries changed meanwhile. Look at the file again.');
    const { come, fresh } = result;
    const keys = new Map();
    const made = [];
    let order = Math.max(0, ...[...S.categories.values(), ...S.accounts.values()].map((c) => c.order ?? 0));
    const make = (kind, data) => {
      const key = crypto.randomUUID();
      keys.set(data.key, key);
      made.push([kind, store.create(kind, { ...data, key, order: (order += 10) })]);
    };
    let ink = 0;
    const used = new Set(come.flatMap((r) => [r.category, r.account, r.to, ...(r.parts ?? []).map((p) => p.category)]));
    for (const a of fresh.accounts.values()) if (used.has(a.key)) make('account', { key: a.key, name: a.name, picture: 'bank', ...(a.currency && a.currency !== S.home && { currency: a.currency }) });
    for (const c of fresh.categories.values()) {
      if (!used.has(c.key) && ![...fresh.categories.values()].some((s) => s.parent === c.key && used.has(s.key))) continue;
      make('category', { key: c.key, name: c.name, picture: 'tag', ...(c.parent ? { parent: keys.get(c.parent) ?? c.parent } : { ink: ink++ % 10 }), ...(c.income && { income: true }) });
    }
    const own = (key) => keys.get(key) ?? key;
    const rows = come.map(({ same: _same, near: _near, open: _open, line: _line, ...r }) => ({ ...r, account: own(r.account), ...(r.to && { to: own(r.to) }), ...(r.category && { category: own(r.category) }), ...(r.parts && { parts: r.parts.map((p) => ({ ...p, category: own(p.category) })) }) }));
    // The name is made of the rows as the file gave them, and where they go, so the same file brought in on another phone
    // has the same name and counts once. A name that was used here already, by rows since deleted, is not used again.
    const base = nameOf(come.map((r) => [r.date, r.type, r.cents, r.note, r.account, r.to]));
    const taken = [...S.files.map((f) => f.data.key), ...store.all('entry').map((e) => e.data.of)].filter(Boolean);
    let mark = base;
    for (let n = 2; taken.some((key) => key.startsWith(`${mark}-`)); n++) mark = `${base}.${n}`;
    lots(rows).forEach((lot, i) => made.push(['file', store.create('file', { key: `${mark}-${i}`, name: name.slice(0, 120), at: Date.now(), rows: lot })]));
    close();
    state.show(R.periodOf(rows.reduce((d, r) => (r.date > d && r.date <= S.today ? r.date : d), rows[0].date), S.start));
    $('tabs').querySelector('[data-tab=list]').click();
    toast(`${say.count(rows.length, 'entry', 'entries')} brought in.`, ['Undo', () => (made.forEach(([kind, id]) => store.remove(kind, id)), toast('Taken out again.'))]);
  }
  draw();
}

/** The files brought in, each of which can go again whole. */
export function filesSheet() {
  sheet('Files brought in', (body, close) => {
    body.append(h('ul', { class: 'rows' }, [...S.files].sort((a, b) => (b.data.at ?? b.created) - (a.data.at ?? a.created)).map((f) =>
      h('li', {}, h('button', { type: 'button', onclick: () => ask(`Take out ${f.data.name}?`, `${say.count(f.data.rows.length, 'entry', 'entries')} that came in with it will go, with what you changed on them.`, [['Take it out', () => {
        const own = store.all('entry').filter((e) => e.data.of?.startsWith(`${f.data.key}:`));
        for (const e of own) store.remove('entry', e.id);
        store.remove('file', f.id);
        close();
        toast('Taken out.', ['Undo', () => (store.create('file', f.data), own.forEach((e) => store.create('entry', e.data)))]);
      }, 'danger']]) }, h('span', { class: 'mark ink9' }, icon('in')), h('span', { class: 'what' }, h('b', {}, f.data.name), h('small', {}, `${say.count(f.data.rows.length, 'entry', 'entries')}${f.data.at ? `, brought in ${say.date(R.dayOf(f.data.at))}` : ''}`)))))));
  });
}

export function takeOut() {
  sheet('Take everything out', async (body, close) => {
    const line = h('p', { role: 'status' });
    body.append(line);
    // A file made before everything is read would lack the rest, and nothing in it would say so.
    if (!(await allRead(line))) return;
    const past = S.all.filter((e) => e.data.date <= S.today || e.record || !e.repeat);
    const file = (words, ending, type) => new File([words], `tuppence-${S.today}.${ending}`, { type });
    line.textContent = `${say.count(past.length, 'entry', 'entries')}, from every month and account.`;
    body.append(
      h('div', { class: 'stack' },
        button('Spreadsheet (CSV)', () => (close(), hand(file(toCsv(past, S), 'csv', 'text/csv'))), 'primary'),
        h('p', { class: 'hint' }, 'One row for each entry, for Excel, Numbers, Google Sheets or another app. Tuppence reads it back too.'),
        button('Full copy (JSON)', () => (close(), hand(file(JSON.stringify(Object.fromEntries(['setting', 'account', 'category', 'repeat', 'file', 'entry'].map((kind) => [kind, store.all(kind).map((r) => r.data)])), null, 2), 'json', 'application/json')))),
        h('p', { class: 'hint' }, 'Also your budgets, repeats and rates, as Tuppence keeps them.')),
    );
  });
}
