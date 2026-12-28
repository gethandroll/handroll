// The sheets: an entry, a cost that repeats, categories, accounts, budgets, currencies.
import { amount, amountsOf, fieldsOf, leftParts, paidParts, turned } from './amounts.js';
import { icon, PICTURES } from './icons.js';
import { CURRENCIES, digits, money, plain, readMoney as readAny, readRate, sameFigure } from './money.js';
import * as R from './rules.js';
import * as state from './state.js';
import { ask, button, choice, complain, field, fill, h, iconButton, mark, select, sheet, toast } from './ui.js';

const { S, say, store } = state;
const point = new Intl.NumberFormat().formatToParts(1.1).find((p) => p.type === 'decimal').value;
/** An amount as typed here: this phone's own decimal mark, where it comes last, stands before the decimals. */
const readMoney = (text, currency) => readAny(text, currency, text.lastIndexOf(point) > text.lastIndexOf(point === '.' ? ',' : '.') ? point : undefined);
const moneyField = (cents, currency, more = {}) => h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', value: cents === undefined || cents === null ? '' : plain(cents, currency).replace('.', point), placeholder: `e.g. ${digits(currency) ? `12${point}${'50'.padEnd(digits(currency), '0')}` : '1250'}`, ...more });
const wrong = (currency) => `Enter an amount, like ${digits(currency) ? `12${point}${'50'.padEnd(digits(currency), '0')}` : '1250'}.`;

/** Categories to choose from, each with its own under it. */
const categoryOptions = (type, keep) => {
  const tops = type === 'income' ? state.incomes() : state.spending();
  const all = tops.flatMap((c) => [[c.key, c.name], ...state.subsOf(c.key).map((s) => [s.key, `– ${s.name}`])]);
  if (keep && !all.some(([key]) => key === keep)) all.push([keep, state.nameOf(keep)]);
  return all;
};
const accountOptions = (keep) => {
  const all = state.offered(S.accounts).map((a) => [a.key, a.name]);
  if (keep && !all.some(([key]) => key === keep)) all.push([keep, state.accountName(keep)]);
  return all;
};

// ---- rates and currencies ----

/** A list of currencies to choose from, those in use first. */
export function pickCurrency(title, now, onpick) {
  sheet(title, (body, close) => {
    const used = [...new Set([S.home, now, ...[...S.accounts.values()].map((a) => a.currency).filter(Boolean), ...Object.keys(S.settings.rates ?? {})])];
    const names = new Intl.DisplayNames(undefined, { type: 'currency' });
    const one = (c) => h('button', { type: 'button', 'aria-pressed': String(c === now), onclick: () => (close(), onpick(c)) }, h('b', {}, c), h('small', {}, names.of(c)));
    body.append(h('div', { class: 'picks' }, used.map(one)), h('details', {}, h('summary', {}, 'Another currency'), h('div', { class: 'picks' }, ['EUR', 'USD', 'GBP', ...CURRENCIES.filter((c) => !['EUR', 'USD', 'GBP'].includes(c)).sort()].filter((c) => !used.includes(c)).map(one))));
  });
}

/** Asks what one unit of a currency is worth, and counts what was waiting for it. */
export function rateSheet(code, then) {
  sheet(`What is 1 ${code} worth?`, (body, close) => {
    const input = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', value: String(S.settings.rates?.[code] ?? '').replace('.', point), placeholder: `e.g. 0${point}86` });
    const waiting = S.all.filter((e) => e.data.type !== 'transfer' && state.currencyOf(e.data.account) === code && R.homeOf(e.data, S.accounts, S.home) === null);
    const single = waiting.filter((e) => !e.repeat || e.record);
    const reads = h('p', { class: 'line', role: 'status' });
    input.oninput = () => {
      const rate = readRate(input.value, point);
      reads.textContent = rate ? `1 ${code} is ${new Intl.NumberFormat(undefined, { maximumSignificantDigits: 12 }).format(rate)} ${S.home}` : '';
    };
    body.append(
      h('form', { onsubmit: (e) => {
        e.preventDefault();
        const rate = readRate(input.value, point);
        if (!rate) return complain(input, `Enter how much ${S.home} one ${code} is, like 0${point}86.`);
        state.setting({ rates: { ...S.settings.rates, [code]: rate } });
        for (const entry of single) state.edit(entry, { ...entry.data, ...worthOf(entry.data, rate, code) });
        for (const r of S.repeats) if (r.data.terms.some((t) => t.type !== 'transfer' && state.currencyOf(t.account) === code && t.worth?.currency !== S.home)) store.patch('repeat', r.id, { terms: r.data.terms.map((t) => (state.currencyOf(t.account) === code && t.type !== 'transfer' && t.worth?.currency !== S.home ? { ...t, ...worthOf(t, rate, code) } : t)) });
        close();
        if (then) state.settled(then); // the rate is known once it is written down
      } },
      field(`In ${S.home}`, input, `Rates are not looked up for you. Give the one your bank or the exchange used. Entries keep the rate they were saved with.${waiting.length ? ` It also counts ${say.count(waiting.length, 'entry', 'entries')} that had none.` : ''}`),
      reads,
      h('div', { class: 'acts' }, h('button', { type: 'submit' }, 'Use this rate'))),
    );
    queueMicrotask(() => input.focus());
  });
}
const worthOf = (d, rate, code) => ({ worth: { currency: S.home, cents: state.worthAt(d.cents, rate, code) } });

// ---- an entry ----

const RHYTHMS = [['', 'Never'], ['week', 'Every week'], ['2week', 'Every two weeks'], ['month', 'Every month'], ['last', 'Every month, on the last day'], ['3month', 'Every three months'], ['year', 'Every year']];
const rhythmOf = (t) => (t.unit === 'month' && t.day === 31 && !(t.every > 1) ? 'last' : `${t.every > 1 ? t.every : ''}${t.unit}`);
/** The terms a choice of rhythm stands for, from a first day. */
const termsOf = (rhythm, date) => {
  const [, every, unit] = /^(\d*)(\w+)$/.exec(rhythm === 'last' ? 'month' : rhythm);
  return { from: date, unit, ...(every && { every: +every }), ...((unit === 'month' || unit === 'year') && { day: rhythm === 'last' ? 31 : +date.slice(8) }) };
};
export function ruleWords(t) {
  const known = RHYTHMS.find(([v]) => v === rhythmOf(t));
  if (rhythmOf(t) === 'last') return 'last day of each month';
  if (t.unit === 'month' && !(t.every > 1)) return `monthly on day ${t.day ?? +t.from.slice(8)}`;
  return (known?.[1] ?? `Every ${t.every} ${t.unit}s`).toLowerCase();
}

/** A field for an amount, with the currency the amount is in. `typed` says that the person wrote it, not the app. */
function amountField(currency, more) {
  const el = moneyField(undefined, currency, more);
  const box = {
    el,
    currency,
    typed: false,
    show(a) {
      if (a) box.currency = a.currency;
      el.value = a ? plain(a.cents, a.currency).replace('.', point) : '';
      box.typed = false;
    },
    /** The amount, or null when there is none to read. */
    read() {
      const cents = readMoney(el.value, box.currency);
      return cents === null ? null : amount(box.currency, cents);
    },
  };
  return box;
}

/**
 * The fields of an entry, in `body`. `read()` gives its data, or null after saying what is wrong. A repeat has the same
 * fields, so it uses them too. What was paid is typed; what left the account, arrived in the other or is worth at home is
 * worked out and shown beside it, and can be typed over.
 */
function entryFields(body, d, { dateLabel = 'Day', dateHint, onchange = () => {} }) {
  const old = d.cents === undefined ? null : d.cents < 0 ? turned(d) : d; // as it is typed, without the minus of a refund
  const was = old && amountsOf(old, state.currencyOf);
  let type = d.type ?? 'spent';
  const paid = amountField(state.currencyOf(d.account), { enterkeyhint: 'done' });
  paid.show(was?.paid);
  const code = button(paid.currency, () => pickCurrency('Which currency?', paid.currency, (c) => ((paid.currency = c), draw())), 'code');
  const rest = { left: amountField(paid.currency), arrived: amountField(paid.currency), worth: amountField(S.home) };
  const back = h('input', { type: 'checkbox' });
  back.checked = d.cents < 0; // whatever its type: an entry keeps its sign until the person changes it
  const category = h('select');
  const account = select(accountOptions(d.account), d.account);
  const to = h('select');
  const date = h('input', { type: 'date', value: d.date, required: true, onchange });
  const note = h('input', { type: 'text', value: d.note ?? '', maxlength: 500, autocomplete: 'off', placeholder: 'e.g. Flat white' });
  const part = (category_, a) => {
    const input = amountField(paid.currency);
    input.show(a);
    input.el.addEventListener('input', () => drawRest());
    return { category: category_, input };
  };
  let parts = old?.parts ? paidParts(old).map((p) => part(p.category, amount(paid.currency, p.cents))) : null;
  let chosen = d.parts ? d.parts[0].category : d.category;
  const slots = {};
  const holder = (name) => (slots[name] = h('div'));
  body.append(
    choice('What it is', [['spent', 'Spent'], ['income', 'Came in'], ['transfer', 'Moved']], type, (v) => ((type = v), (parts = null), draw())),
    h('div', { class: 'field' }, h('label', { for: 'entry-amount' }, 'Amount'), h('div', { class: 'with' }, Object.assign(paid.el, { id: 'entry-amount' }), code)),
    holder('left'), holder('worth'), holder('category'), field('Account', account), holder('to'), holder('arrived'), field(dateLabel, date, dateHint), field('Note', note), holder('back'),
  );
  let held = state.currencyOf(d.account);
  account.onchange = () => {
    // The amount follows the account's currency, unless it was in another one: that is what was paid.
    if (paid.currency === held) paid.currency = state.currencyOf(account.value);
    held = state.currencyOf(account.value);
    draw();
  };
  paid.el.addEventListener('input', () => (work(), drawRest()));
  for (const box of Object.values(rest)) box.el.addEventListener('input', () => ((box.typed = !!box.el.value.trim()), work()));
  category.onchange = () => (chosen = category.value);
  to.onchange = () => draw();

  /** Which amounts there are beside the one paid, each with its two currencies: a figure is for those two alone. */
  let pairs = {};
  function wanted() {
    const its = state.currencyOf(account.value);
    const there = type === 'transfer' && to.value ? state.currencyOf(to.value) : its;
    return {
      ...(paid.currency !== its && { left: [paid.currency, its] }),
      ...(there !== its && { arrived: [its, there] }),
      ...(type !== 'transfer' && its !== S.home && paid.currency !== S.home && { worth: [`${paid.currency} ${its}`, S.home] }),
    };
  }
  const given = () => Object.fromEntries(Object.entries(rest).filter(([name, box]) => name in pairs && box.typed).map(([name, box]) => [name, box.read()]).filter(([, a]) => a?.cents > 0));
  const amounts = () => state.amountsFor(paid.read(), account.value, { to: type === 'transfer' ? to.value : null, given: given(), was });
  /** Works out again whatever the person has not typed. */
  function work() {
    const all = paid.read()?.cents > 0 ? amounts() : {};
    for (const [name, box] of Object.entries(rest)) if (!box.typed && name in pairs) box.show(all[name] ?? null);
  }
  let restLine = null;
  function drawRest() {
    if (!parts || !restLine) return;
    const n = (paid.read()?.cents ?? 0) - parts.slice(1).reduce((sum, p) => sum + (p.input.read()?.cents ?? 0), 0);
    restLine.textContent = n < 0 ? `${money(-n, paid.currency)} too much` : money(n, paid.currency);
    restLine.className = n < 0 ? 'over' : '';
  }
  function draw() {
    code.textContent = paid.currency;
    code.setAttribute('aria-label', `Currency: ${paid.currency}. Change it`);
    for (const p of parts ?? []) p.input.currency = paid.currency;
    if (type === 'transfer') {
      const options = accountOptions(d.to).filter(([key]) => key !== account.value);
      const now = to.value || d.to;
      to.replaceChildren(...options.map(([v, t]) => h('option', { value: v }, t)));
      to.value = now;
      if (to.selectedIndex < 0) to.selectedIndex = 0;
      fill(slots.to, options.length ? field('To', to) : h('p', { class: 'hint' }, 'There is no other account to move money to. Add one under More.'));
    } else fill(slots.to);
    const next = wanted();
    for (const [name, box] of Object.entries(rest)) {
      // Another currency on either side: the figure there was for the old one, whoever wrote it.
      if (String(next[name]) !== String(pairs[name])) {
        box.show(null);
        box.currency = next[name]?.[1] ?? box.currency;
      }
      const label = { left: `Left ${state.accountName(account.value)}, in ${box.currency}`, arrived: `Arrived, in ${box.currency}`, worth: `Worth, in ${box.currency}` }[name];
      box.el.placeholder = 'worked out from your rate';
      fill(slots[name], next[name] && field(label, box.el));
    }
    pairs = next;
    work();
    drawCategory();
  }
  function drawCategory() {
    fill(slots.back, (type === 'spent' || d.cents < 0) && h('label', { class: 'tick' }, back, type === 'spent' ? 'Money back: a refund or a return' : 'The other way round: with a minus'));
    if (type === 'transfer') return fill(slots.category);
    if (!parts) {
      category.replaceChildren(...categoryOptions(type, chosen).map(([v, t]) => h('option', { value: v }, t)));
      category.value = chosen ?? '';
      if (category.selectedIndex < 0) category.selectedIndex = 0;
      chosen = category.value;
      fill(slots.category, field('Category', category), type === 'spent' && button('Split over categories', () => {
        parts = [part(chosen), part('other')];
        draw();
      }, 'quiet'));
      return;
    }
    restLine = h('b', {}, '');
    fill(slots.category, h('fieldset', { class: 'split' }, h('legend', {}, 'Split over categories'), parts.map((p, i) => {
      const pick = select(categoryOptions(type, p.category), p.category, (e) => (p.category = e.target.value));
      p.category = pick.value;
      pick.setAttribute('aria-label', `Category of part ${i + 1}`);
      p.input.el.setAttribute('aria-label', `Amount of part ${i + 1}`);
      return h('div', { class: 'part' }, pick, i ? p.input.el : h('span', { class: 'rest' }, restLine), i ? iconButton('close', `Take out part ${i + 1}`, () => (parts.splice(i, 1), parts.length < 2 && ((chosen = parts[0].category), (parts = null)), draw())) : h('small', {}, 'the rest'));
    }), button('Add a part', () => (parts.push(part('other')), draw()), 'quiet')));
    drawRest();
  }
  draw();
  return {
    read() {
      for (const el of [paid.el, date, ...Object.values(rest).map((box) => box.el)]) complain(el);
      const n = paid.read()?.cents;
      if (!n || n < 0) return complain(paid.el, n ? 'Leave out the minus. For a refund, tick Money back.' : wrong(paid.currency)), null;
      for (const [name, box] of Object.entries(rest)) if (name in pairs && box.typed && !(box.read()?.cents > 0)) return complain(box.el, wrong(box.currency)), null;
      if (!R.isDate(date.value)) return complain(date, 'Choose a day.'), null;
      if (type === 'transfer' && (!to.value || to.value === account.value)) return toast('Choose another account to move it to.'), null;
      const all = amounts();
      if (all.need) return rateSheet(all.need, work), null;
      const out = { type, date: date.value, account: account.value, note: note.value.trim(), ...fieldsOf(all) };
      const minus = back.checked && back.isConnected;
      if (type === 'transfer') return minus ? turned({ ...out, to: to.value }) : { ...out, to: to.value };
      out.category = chosen;
      if (parts) {
        const cents = parts.map((p, i) => (i ? p.input.read()?.cents : 0));
        const bad = parts.findIndex((p, i) => i && !(cents[i] > 0));
        if (bad > 0) return complain(parts[bad].input.el, wrong(paid.currency)), null;
        cents[0] = n - cents.reduce((a, b) => a + b, 0);
        if (cents[0] < 0) return complain(parts.at(-1).input.el, `The parts come to ${money(-cents[0], paid.currency)} more than the ${money(n, paid.currency)} paid.`), null;
        const its = leftParts(parts.map((p, i) => ({ category: p.category, cents: cents[i] })).filter((p) => p.cents), all, old);
        out.category = its[0].category;
        if (its.length > 1) out.parts = its;
      }
      return minus ? turned(out) : out;
    },
  };
}

/** Opens an entry to change, or with no entry a new one; `repeat` starts it as one that comes back every month. */
export function openEntry(entry, { repeat = false } = {}) {
  const d = entry?.data ?? { type: 'spent', account: state.defaultAccount(), date: S.today, category: repeat ? 'bills' : 'groceries' };
  const source = entry?.repeat && S.repeats.find((r) => r.data.key === entry.repeat);
  sheet(entry ? 'Change an entry' : repeat ? 'Add a repeat' : 'Add an entry', (body, close) => {
    const form = h('form', { class: 'entry', novalidate: true, 'data-private': true });
    let rhythm = null;
    const fields = entryFields(form, d, { dateLabel: repeat ? 'First on' : 'Day', onchange: () => {} });
    const ends = h('input', { type: 'date' });
    if (source) form.append(h('p', { class: 'hint' }, `It comes back: ${ruleWords(source.data.terms.at(-1))}.`));
    else {
      rhythm = select(repeat ? RHYTHMS.slice(1) : RHYTHMS, repeat ? 'month' : '', () => (endBox.hidden = !rhythm.value));
      const endBox = h('div', { hidden: !repeat }, field('Last day (leave empty for no end)', ends));
      form.append(field('Repeat', rhythm), endBox);
    }
    const said = (words, undo) => (close(), toast(words, undo && ['Undo', () => (undo(), toast('Put back.'))]));
    const save = () => {
      const data = fields.read();
      if (!data) return;
      if (rhythm?.value) {
        if (ends.value && ends.value < data.date) return complain(ends, 'The last day is before the first.');
        const { date, ...what } = data;
        const id = store.create('repeat', { key: crypto.randomUUID(), ...(ends.value && { until: ends.value }), terms: [tidy({ ...termsOf(rhythm.value, date), ...what })] });
        const back = entry && state.remove(entry);
        return said(`${data.note || (data.type === 'transfer' ? 'Moved' : state.nameOf(data.category))} now counts itself: ${ruleWords(termsOf(rhythm.value, date))}.`, () => (store.remove('repeat', id), back?.()));
      }
      const undo = entry ? state.edit(entry, data) : state.add(data).undo;
      said(entry ? 'Changed.' : 'Saved.', undo);
    };
    form.onsubmit = (e) => (e.preventDefault(), save());
    form.append(h('div', { class: 'acts' }, h('button', { type: 'submit' }, source ? 'Change only this one' : 'Save'), source && button('This and later ones', () => {
      const data = fields.read();
      if (!data) return;
      const old = source.data;
      const { date, ...what } = data;
      const rule = R.dues(old, entry.due).at(-1)?.terms ?? old.terms.at(-1);
      const { unit, every } = rule;
      const day = rule.day ?? +rule.from.slice(8);
      // With its day changed too, the later ones fall on the new day, and this is the first of them.
      const moves = date !== d.date;
      const from = moves ? date : entry.due;
      const before = R.dues(old, R.addDays(entry.due, -1)).at(-1)?.due;
      if (moves && before && date <= before) return complain(form.querySelector('input[type=date]'), `Choose a day after ${say.date(before)}, when it came before this.`);
      const monthly = unit === 'month' || unit === 'year';
      const kept = R.addDays(from < entry.due ? from : entry.due, -1);
      store.patch('repeat', source.id, { terms: R.changedFrom(old.terms, kept, tidy({ from, unit, every, day: monthly ? (moves ? +date.slice(8) : day) : undefined, ...what })) });
      // What was changed by hand for this one or a later one gives way to the new terms. One dropped stays dropped.
      const own = store.all('entry').filter(({ data: e }) => e.of?.startsWith(`${old.key}:`) && e.of.slice(old.key.length + 1) >= entry.due && !e.skip);
      for (const e of own) store.remove('entry', e.id);
      const moved = !moves && date !== entry.due && store.create('entry', { ...data, of: entry.id, at: Date.now() });
      said('Changed from this one on. What was paid before stays.', () => {
        store.patch('repeat', source.id, { terms: old.terms });
        if (moved) store.remove('entry', moved);
        for (const e of own) store.create('entry', e.data);
      });
    }), entry && button('Delete', () => {
      const undo = state.remove(entry);
      said(source ? `This one is dropped. The others stay.` : 'Deleted.', undo);
    }, 'danger')));
    body.append(form);
  });
}
const tidy = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ''));

/** A cost that repeats: what it is from its next day on, when it ends, and whether it is to go. */
export function openRepeat(record) {
  const { data } = record;
  const mine = store.all('entry').filter((e) => e.data.of?.startsWith(`${data.key}:`));
  // One paid early or dropped has been seen to: the next is the one after it.
  const seen = new Set(mine.filter((e) => e.data.skip || e.data.date <= S.today).map((e) => e.data.of));
  const next = R.nextDue(data, S.today, (due) => !seen.has(`${data.key}:${due}`));
  const past = R.dues(data, S.today);
  const now = next?.terms ?? data.terms.at(-1);
  sheet('Change a repeat', (body, close) => {
    const form = h('form', { class: 'entry', novalidate: true, 'data-private': true });
    const first = next?.due ?? R.addDays(S.today, 1);
    const fields = entryFields(form, { ...R.entryFields(now), date: first }, { dateLabel: 'Next on', dateHint: past.length ? `It has counted ${say.count(past.length, 'time', 'times')}. What was counted stays as it was.` : null });
    const rule = rhythmOf(now);
    const rhythm = select([...RHYTHMS.slice(1), ...(RHYTHMS.some(([v]) => v === rule) ? [] : [[rule, ruleWords(now)]])], rule);
    const ends = h('input', { type: 'date', value: data.until ?? '' });
    const times = data.until && next ? R.dues(data, data.until).length : 0;
    form.append(field('Repeat', rhythm), field('Last day (leave empty for no end)', ends, times > 0 && `${say.count(times, 'payment', 'payments')} in all, ${times - past.length} still to come.`));
    const said = (words, undo) => (close(), toast(words, undo && ['Undo', () => (undo(), toast('Put back.'))]));
    const put = (patch, words, more) => {
      const back = Object.fromEntries(Object.keys(patch).map((k) => [k, data[k] ?? null]));
      store.patch('repeat', record.id, patch);
      said(words, () => (store.patch('repeat', record.id, back), more?.()));
    };
    form.onsubmit = (e) => {
      e.preventDefault();
      const read = fields.read();
      if (!read) return;
      const { date, ...what } = read;
      if (past.length && date <= S.today) return complain(form.querySelector('input[type=date]'), 'Choose a day after today: what is past stays as it was.');
      if (ends.value && ends.value < date) return complain(ends, 'The last day is before the next one. To end it now, tap Stop it.');
      const kept = rhythm.value === rule && date === first;
      const time = kept ? { from: first, unit: now.unit, every: now.every, day: now.day } : termsOf(rhythm.value, date);
      const terms = R.changedFrom(data.terms, S.today, tidy({ ...time, ...what }));
      const after = { terms, until: ends.value || null };
      // One changed by hand for a day it no longer falls on would count beside the new one.
      const gone = mine.filter((e) => !e.data.skip && e.data.date > S.today && !R.dues(after, e.data.of.slice(data.key.length + 1)).some((x) => `${data.key}:${x.due}` === e.data.of));
      for (const e of gone) store.remove('entry', e.id);
      put(after, `Changed, from ${say.date(date)} on.`, () => gone.forEach((e) => store.create('entry', e.data)));
    };
    form.append(h('div', { class: 'acts' }, h('button', { type: 'submit' }, 'Save'), next && button('Stop it', () => put({ until: S.today }, 'It stops here. What was counted stays.')), button('Delete it all', () => ask('Delete this repeat?', past.length ? `The ${say.count(past.length, 'entry', 'entries')} it has counted will go too. To keep them, choose Stop it.` : 'It has counted nothing yet.', [['Delete repeat', () => {
      for (const e of mine) store.remove('entry', e.id);
      store.remove('repeat', record.id);
      said('Deleted, with all it counted.', () => (store.create('repeat', data), mine.forEach((e) => store.create('entry', e.data))));
    }, 'danger']]), 'danger')));
    body.append(form);
  });
}

// ---- categories ----

export function categoriesSheet() {
  sheet('Categories', (body) => {
    let income = false;
    const list = h('div');
    const draw = () => {
      const tops = income ? state.incomes() : state.spending();
      const swap = (its, i, j) => {
        if (!its[j]) return;
        // Neighbours can share a place after two phones moved them: then the whole row is numbered again.
        const order = its.map((c) => c.key);
        [order[i], order[j]] = [order[j], order[i]];
        order.forEach((key, n) => S.categories.get(key).order !== n * 10 && state.setCategory(key, { order: n * 10 }));
        state.settled(draw);
      };
      const line = (c, i, its) => h('li', { class: c.parent ? 'sub' : '' }, h('button', { type: 'button', key: c.key, onclick: () => categorySheet(c, { ondone: draw }) }, mark(c), h('span', { class: 'what' }, h('b', {}, c.name), h('small', {}, c.budget ? `${money(c.budget, S.home, { short: true })} a month` : ''))),
        iconButton('up', `Move ${c.name} up`, () => swap(its, i, i - 1), { disabled: i === 0, key: `${c.key}-up` }), iconButton('down', `Move ${c.name} down`, () => swap(its, i, i + 1), { disabled: i === its.length - 1, key: `${c.key}-down` }));
      const away = [...S.categories.values()].filter((c) => c.hidden && !!c.income === income);
      fill(list,
        h('ul', { class: 'rows order' }, tops.map((c, i) => [line(c, i, tops), state.subsOf(c.key).map(line)])),
        h('div', { class: 'acts' }, button('Add a category', () => categorySheet(null, { income, ondone: draw }), 'primary')),
        away.length > 0 && [h('h3', {}, 'Hidden'), h('ul', { class: 'rows' }, away.map((c) => h('li', {}, h('button', { type: 'button', onclick: () => (state.setCategory(c.key, { hidden: false }), state.settled(draw)) }, mark(c), h('span', { class: 'what' }, h('b', {}, c.name), h('small', {}, 'tap to show it again'))))))]);
    };
    body.append(choice('Which categories', [[false, 'Spending'], [true, 'Coming in']], income, (v) => ((income = v), draw())), list);
    draw();
  });
}

const picker = (label, options, value, draw, onpick) => {
  const box = h('div', { class: 'swatches', role: 'group', 'aria-label': label });
  const show = (now) => fill(box, options.map((o) => h('button', { type: 'button', key: String(o), 'aria-label': `${label} ${o}`, 'aria-pressed': String(o === now), ...draw(o), onclick: () => (show(o), onpick(o)) }, draw(o).child)));
  show(value);
  return h('div', { class: 'field' }, h('span', { class: 'label' }, label), box);
};
const INKS = Array.from({ length: 10 }, (_, i) => i);

function categorySheet(c, { income = false, ondone }) {
  let { picture = 'tag', ink = 7 } = c ?? {};
  income = c ? !!c.income : income;
  sheet(c ? 'Change a category' : 'Add a category', (body, close) => {
    const name = h('input', { type: 'text', value: c?.name ?? '', maxlength: 60, autocomplete: 'off', placeholder: 'e.g. Pets' });
    const hasOwn = c && [...S.categories.values()].some((s) => s.parent === c.key);
    const parent = select([['', 'Nothing: it stands by itself'], ...(income ? state.incomes() : state.spending()).filter((p) => p.key !== c?.key).map((p) => [p.key, p.name])], c?.parent ?? '', () => (budgetBox.hidden = income || !!parent.value));
    const budget = moneyField(c?.budget || undefined, S.home);
    const budgetBox = h('div', { hidden: income || !!c?.parent }, field(`Budget for a month, in ${S.home} (leave empty for none)`, budget));
    const save = (e) => {
      e.preventDefault();
      if (!name.value.trim()) return complain(name, 'Give it a name, like Pets.');
      const cents = budget.value.trim() ? readMoney(budget.value, S.home) : 0;
      if (cents === null || cents < 0) return complain(budget, wrong(S.home));
      const next = { name: name.value.trim(), picture, ink, parent: parent.value, ...(!income && { budget: parent.value ? 0 : cents }) };
      if (c) {
        const patch = Object.fromEntries(Object.entries(next).filter(([k, v]) => v !== (c[k] ?? (k === 'budget' ? 0 : ''))));
        if (Object.keys(patch).length) state.setCategory(c.key, patch);
      } else store.create('category', tidy({ key: crypto.randomUUID(), ...next, order: Math.max(0, ...[...S.categories.values()].map((x) => x.order ?? 0)) + 10, ...(income && { income }) }));
      close();
      if (ondone) state.settled(ondone);
    };
    body.append(h('form', { onsubmit: save, novalidate: true }, field('Name', name), !hasOwn && field('Under', parent), budgetBox,
      picker('Colour', INKS, ink, (o) => ({ class: `ink${o}` }), (o) => (ink = o)),
      picker('Picture', PICTURES, picture, (o) => ({ child: icon(o) }), (o) => (picture = o)),
      h('div', { class: 'acts' }, h('button', { type: 'submit' }, 'Save category'), c && button('Hide', () => {
        state.setCategory(c.key, { hidden: true });
        close();
        if (ondone) state.settled(ondone);
        toast(`${c.name} is hidden. Its old entries keep it.`, ['Undo', () => state.setCategory(c.key, { hidden: false })]);
      }))));
  });
}

// ---- accounts ----

export function accountSheet(a) {
  let picture = a?.picture ?? 'bank';
  let currency = a ? state.currencyOf(a.key) : S.home;
  const held = a ? (R.balances(S.all, S.accounts, S.today).get(a.key) ?? 0) : 0;
  const used = a && S.all.some((e) => e.data.account === a.key || e.data.to === a.key);
  sheet(a ? 'Change an account' : 'Add an account', (body, close) => {
    const name = h('input', { type: 'text', value: a?.name ?? '', maxlength: 60, autocomplete: 'off', placeholder: 'e.g. Savings' });
    const now = moneyField(a && (a.opening !== undefined || used) ? held : undefined, currency);
    const was = now.value;
    const code = button(currency, () => pickCurrency('Which currency is it in?', currency, (c) => ((currency = c), (code.textContent = c))), 'code', { disabled: used, 'aria-label': `Currency: ${currency}` });
    body.append(h('form', { novalidate: true, 'data-private': true, onsubmit: (e) => {
      e.preventDefault();
      if (!name.value.trim()) return complain(name, 'Give it a name, like Savings.');
      const cents = now.value.trim() ? readMoney(now.value, currency) : 0;
      if (cents === null) return complain(now, wrong(currency));
      const patch = { name: name.value.trim(), picture, ...(currency !== S.home || a?.currency ? { currency } : {}) };
      // What is in it now, less all that went in and out, is what it began with.
      if (now.value !== was || !a || currency !== state.currencyOf(a.key)) patch.opening = cents - (held - (a?.opening || 0));
      if (a) state.setAccount(a.key, patch);
      else store.create('account', tidy({ key: crypto.randomUUID(), ...patch, order: Math.max(0, ...[...S.accounts.values()].map((x) => x.order ?? 0)) + 10 }));
      close();
    } }, field('Name', name),
    h('div', { class: 'field' }, h('label', { for: 'held' }, 'Balance now'), h('div', { class: 'with' }, Object.assign(now, { id: 'held' }), code), h('p', { class: 'hint' }, used ? 'This corrects the starting balance. It counts as neither spending nor income.' : 'With a minus for a debt, like a credit card’s.')),
    picker('Picture', PICTURES, picture, (o) => ({ child: icon(o) }), (o) => (picture = o)),
    h('div', { class: 'acts' }, h('button', { type: 'submit' }, 'Save account'), a && (a.hidden ? button('Show again', () => (state.setAccount(a.key, { hidden: false }), close())) : state.offered(S.accounts).length > 1 && button('Hide', () => {
      state.setAccount(a.key, { hidden: true });
      close();
      toast(`${a.name} is hidden. ${held ? 'What is in it still counts.' : 'Its entries stay.'}`, ['Undo', () => state.setAccount(a.key, { hidden: false })]);
    })))));
  });
}

// ---- budgets ----

export function budgetSheet() {
  sheet('Budgets for a month', (body, close) => {
    const all = moneyField(S.settings.budget || undefined, S.home, { placeholder: 'the categories together' });
    const list = state.spending().map((c) => ({ c, input: moneyField(c.budget || undefined, S.home, { placeholder: 'none' }) }));
    const sum = h('b');
    const add = () => (sum.textContent = money(list.reduce((n, { input }) => n + Math.max(0, readMoney(input.value, S.home) ?? 0), 0), S.home));
    for (const { input } of list) input.oninput = add;
    add();
    body.append(h('form', { novalidate: true, 'data-private': true, onsubmit: (e) => {
      e.preventDefault();
      const read = (input) => (input.value.trim() ? readMoney(input.value, S.home) : 0);
      for (const input of [all, ...list.map((l) => l.input)]) if (read(input) === null || read(input) < 0) return complain(input, wrong(S.home));
      if (read(all) !== (S.settings.budget || 0)) state.setting({ budget: read(all) });
      for (const { c, input } of list) if (read(input) !== (c.budget || 0)) state.setCategory(c.key, { budget: read(input) });
      close();
      toast('Budgets saved.');
    } },
    h('p', { class: 'hint' }, 'Fill in what you like: one figure for everything, one for each category, or both.'),
    field('For everything', all),
    h('ul', { class: 'rows budgets' }, list.map(({ c, input }) => {
      input.id = `budget-${c.key}`;
      return h('li', { class: 'field' }, mark(c), h('label', { for: input.id }, c.name), input);
    })),
    h('p', { class: 'line' }, 'The categories together ', sum),
    h('div', { class: 'acts' }, h('button', { type: 'submit' }, 'Save budgets'))));
  });
}

// ---- settings ----

export function currencySheet() {
  sheet('Currency', (body, close) => {
    const rates = Object.entries(S.settings.rates ?? {}).filter(([c]) => c !== S.home);
    body.append(
      h('p', {}, 'Totals are in ', h('b', {}, `${S.home}.`), ' Money in another currency counts in them only at a rate you give.'),
      h('div', { class: 'acts' }, button('Change the home currency', () => pickCurrency('Your home currency', S.home, (c) => {
        close();
        if (c !== S.home) moveHome(c);
      }))),
      h('h3', {}, 'Your rates'),
      h('ul', { class: 'rows' }, rates.map(([c, r]) => h('li', {}, h('button', { type: 'button', onclick: () => (close(), rateSheet(c)) }, h('span', { class: 'what' }, h('b', {}, `1 ${c}`)), h('span', { class: 'sum' }, h('b', {}, `${new Intl.NumberFormat(undefined, { maximumSignificantDigits: 8 }).format(r)} ${S.home}`)))))),
      h('div', { class: 'acts' }, button('Add a rate', () => pickCurrency('A rate for which currency?', S.home, (c) => c !== S.home && (close(), rateSheet(c))))),
    );
  });
}
function moveHome(next) {
  const was = S.home;
  if (!S.all.length && !S.repeats.length) {
    // The first guess was wrong. What was typed so far stays the figure it was.
    const same = (cents) => sameFigure(cents, was, next);
    for (const c of S.categories.values()) if (c.budget) state.setCategory(c.key, { budget: same(c.budget) });
    for (const a of S.accounts.values()) if (a.opening && !a.currency) state.setAccount(a.key, { opening: same(a.opening) });
    return state.setting({ currency: next, rates: {}, ...(S.settings.budget && { budget: same(S.settings.budget) }) });
  }
  const relabel = () => {
    for (const a of S.accounts.values()) if (a.currency === next) state.setAccount(a.key, { currency: next });
    state.setting({ currency: next, rates: {} });
  };
  const keep = () => {
    const used = new Set(S.all.flatMap((e) => [e.data.account, e.data.to]).filter(Boolean));
    for (const a of S.accounts.values()) if (!a.currency && (used.has(a.key) || a.record)) state.setAccount(a.key, { currency: was });
    for (const c of S.categories.values()) if (c.budget) state.setCategory(c.key, { budget: 0 });
    state.setting({ currency: next, rates: {}, budget: 0 });
  };
  ask(`From ${was} to ${next}`, `Were your entries so far really ${next}, or were they ${was}?${R.budgetOf(S.settings, S.categories) ? ` If they stay ${was}, set your budgets again in ${next}.` : ''}`, [
    ...(digits(was) === digits(next) ? [[`They were ${next} all along`, relabel, 'primary']] : []),
    [`They were ${was}: keep them so`, keep],
  ]);
}

export function startSheet() {
  sheet('Months start on', (body, close) => {
    const pick = select(Array.from({ length: 31 }, (_, i) => [String(i + 1), i ? `Day ${i + 1}` : 'The 1st']), String(S.start));
    body.append(h('form', { onsubmit: (e) => (e.preventDefault(), state.setting({ month_start: +pick.value }), close()) }, field('Day of the month', pick, 'The day your pay comes, for example. A shorter month starts on its last day.'), h('div', { class: 'acts' }, h('button', { type: 'submit' }, 'Save day'))));
  });
}
