// The form for an expense or a payment: amount first, with keys of its own that are there at once, and sensible answers to all
// the rest. What is typed is kept in a draft (draft.js) at every key, so nothing is lost before it is saved.
import { figures } from './figures.js';
import { currencies, decimalsOf, money, moneyParts, plainAmount } from './money.js';
import { blank, compile, draftOf } from './draft.js';
import { settle, twinOf } from './rules.js';
import { button, h, icon } from './page.js';
import { HOW, capital, dayWords, listed, momentWords, titleOf } from './words.js';

const HOWS = [
  ['equal', 'Equally'],
  ['exact', 'Amounts'],
  ['shares', 'Shares'],
  ['percent', '%', 'By percent'],
  ['adjust', '+ −', 'Equally, with more or less for some'],
];
const USUAL = ['Groceries', 'Dinner', 'Drinks', 'Taxi', 'Tickets', 'Rent', 'Coffee'];

let open = null; // the part of the form that is unfolded: 'paid', 'split' or 'more'
let shown = ''; // the form it is unfolded in
let tried = false; // Save was tapped, so what is missing is said
let pad = true; // the keys are on screen

/** The names this tab used last, each once, then the usual ones. */
function names(sheet) {
  const used = sheet.entries.filter((e) => e.record.kind === 'expense' && e.record.data.what && e.record.data.amount > 0).map((e) => e.record.data.what.trim());
  const seen = new Set();
  return [...used, ...USUAL].filter((name) => name.length <= 24 && !seen.has(name.toLowerCase()) && seen.add(name.toLowerCase())).slice(0, 10);
}

/** The rate last used for a currency in this tab. */
function lastRate(sheet, currency) {
  const entry = sheet.entries.find((e) => e.record.data.currency === currency && e.record.data.rate?.in === sheet.currency && !e.problem);
  if (!entry) return null;
  const draft = draftOf(entry.record, '.');
  return draft.rate.by === 'all' || draft.rate.by === 'kept' ? null : { ...draft.rate, from: entry.record.data.date };
}

export function formView(app, route) {
  const [id, from, to, sum] = route.ids;
  const editing = route.name === 'edit' ? app.store.get(id) : null;
  const sheet = app.sheet(editing ? editing.data.tab : id);
  if (!sheet || (route.name === 'edit' && !editing)) return missing(app, route);
  const kind = editing?.kind ?? (route.name === 'pay' ? 'payment' : 'expense');
  const { separator } = app;
  const home = sheet.currency;
  const key = `tab.draft.${app.drafts()}.${route.path}`;
  const kept = app.storage.get(key);
  if (shown !== route.path) {
    shown = route.path;
    open = null;
    tried = false;
    pad = true;
  }
  const fresh = () => {
    if (editing) return draftOf(editing, separator);
    if (kind === 'expense') return blank(kind, id, home);
    const [first] = settle(sheet.balance).filter((p) => p.from === sheet.me || p.to === sheet.me);
    return blank(kind, id, home, from ? { from, to, amount: plainAmount(Number(sum), home, separator) } : { from: first?.from ?? sheet.me, to: first?.to ?? null });
  };
  const draft = kept ?? (unsaved.path === route.path ? unsaved.draft : fresh());
  // The same draft again after a redraw, though nothing is typed in it yet: the entry's id is made once.
  unsaved = { path: route.path, draft };

  // Everyone in the tab, those who moved out last.
  const away = new Set(sheet.people.filter((p) => p.data.moved_out).map((p) => p.id));
  const people = [...sheet.people].sort((a, b) => away.has(a.id) - away.has(b.id));
  const ids = people.map((p) => p.id);
  const near = [...new Set([home, ...sheet.entries.map((e) => e.record.data.currency)])].filter((code) => /^[A-Z]{3}$/.test(code ?? ''));
  const ctx = { home, ids, away, me: sheet.me, get today() { return app.today(); }, separator, near };
  const you = (person) => capital(sheet.name(person));
  const named = (person) => [you(person), away.has(person) && h('small', {}, 'moved out')];
  let state = compile(draft, ctx);

  const keep = () => {
    app.storage.set(key, draft);
    live();
  };
  /** Changes the draft in a way that changes the form too. */
  const set = (change) => {
    Object.assign(draft, change);
    app.storage.set(key, draft);
    app.redraw();
  };
  const unfold = (part) => {
    input.blur(); // a phone where a tap on a button leaves the field its focus would bring the keys back
    open = open === part ? null : part;
    pad = open === null;
    app.redraw();
  };

  // ---- the parts that follow every key ----
  const following = [];
  /** An element whose content is worked out again at every change. */
  const follow = (el, fill) => {
    const run = () => el.replaceChildren(...[fill(el)].flat(2).filter((c) => c !== null && c !== undefined && c !== false && c !== ''));
    following.push(run);
    run();
    return el;
  };
  const live = () => {
    state = compile(draft, ctx);
    for (const run of following) run();
  };
  /** What is wrong with a field, once Save was tapped or at once when there is something to choose. */
  const trouble = (field, always) =>
    follow(h('p', { class: 'trouble', id: `trouble-${field}` }), (el) => {
      const error = state.errors[field];
      const say = error?.text && (tried || error.choices || (always && draft.amount));
      el.hidden = !say;
      if (!say) return [];
      const where = error.person ? `${you(error.person)}: ` : '';
      return [
        where + error.text,
        (error.choices ?? []).map(([label, value]) =>
          button(label, () => {
            if (field === 'amount' && typeof value === 'object') Object.assign(draft, value, value.currency && into(value.currency));
            else if (field === 'amount') draft.amount = value;
            else if (field === 'rate') draft.rate.text = value;
            else if (field === 'payers') draft.payers[error.person] = value;
            else draft.n[draft.how][error.person] = value;
            set({});
          }),
        ),
      ];
    });

  // ---- the amount ----
  const input = h('input', {
    key: 'amount',
    class: 'typed',
    'data-first': true,
    inputmode: 'none',
    autocomplete: 'off',
    maxlength: 24,
    value: draft.amount,
    'aria-label': 'Amount',
    'aria-describedby': 'trouble-amount',
    oninput: () => {
      draft.amount = input.value;
      keep();
    },
    onfocus: () => {
      if (pad && !open) return;
      pad = true;
      open = null;
      app.redraw();
    },
    onkeydown: (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        what?.focus();
      }
    },
  });
  const press = (sign) => {
    let text = draft.amount;
    const decimals = decimalsOf(draft.currency);
    if (sign === 'erase') text = text.slice(0, -1);
    else if (sign === separator) text = /[.,]/.test(text) || !decimals ? text : `${text || '0'}${separator}`;
    else if ((text.split(/[.,]/)[1]?.length ?? 0) < decimals || !/[.,]/.test(text)) text = text === '0' ? sign : text + sign;
    if (text.replace(/\D/g, '').length > 13) return;
    draft.amount = input.value = text;
    keep();
  };
  const display = follow(h('span', { class: 'show', 'aria-hidden': 'true' }), (el) => {
    const plain = /^(\d*)([.,]\d*)?$/.exec(draft.amount);
    // Something else than keys make, typed or pasted: it is shown as it is.
    el.parentElement?.classList.toggle('odd', !plain);
    el.classList.toggle('empty', !draft.amount);
    if (!plain) return [];
    const { before, after } = moneyParts(0, draft.currency);
    const whole = new Intl.NumberFormat(undefined, { numberingSystem: 'latn' }).format(BigInt(plain[1] || 0));
    return [figures({ sign: draft.refund ? '−' : '', before, whole, part: plain[2] ?? '', after }, draft.currency), h('i', { class: 'caret' })];
  });
  const codes = currencies();
  /** The draft in another currency, at the rate used last. */
  const into = (next) => ({ currency: next, rate: (next !== home && lastRate(sheet, next)) || { by: 'one', text: '' } });
  const option = (code) => h('option', { value: code }, `${code} · ${codes.find(([c]) => c === code)?.[1] ?? code}`);
  const currency = h('label', { class: 'currency' }, h('span', { 'aria-hidden': 'true' }, draft.currency), icon('down'), h(
    'select',
    {
      key: 'currency',
      'aria-label': 'Currency',
      onchange: (e) => set(into(e.target.value)),
    },
    h('optgroup', { label: 'In this tab' }, near.map(option)),
    h('optgroup', { label: 'All' }, codes.filter(([code]) => !near.includes(code)).map(([code]) => option(code))),
  ));
  currency.querySelector('select').value = draft.currency;

  const other = draft.currency;
  const rate =
    other !== home &&
    h(
      'div',
      { class: 'rate' },
      h(
        'div',
        { class: 'ways', role: 'group', 'aria-label': `How you know what it is in ${home}` },
        [
          ['one', `1 ${other}`],
          ['home', `1 ${home}`],
          ['all', `Total in ${home}`],
        ].map(([by, label]) => button(label, () => set({ rate: { by, text: '' } }), { key: `rate-${by}`, 'aria-pressed': String(draft.rate.by === by) })),
      ),
      draft.rate.by === 'kept'
        ? h('p', {}, `${draft.rate.kept.of} ${other} = ${draft.rate.kept.is} ${home}`)
        : h(
            'label',
            { class: 'equals' },
            { one: `1 ${other} =`, home: `1 ${home} =`, all: 'It came to' }[draft.rate.by],
            h('input', {
              key: 'rate',
              class: 'small',
              inputmode: 'decimal',
              autocomplete: 'off',
              maxlength: 20,
              value: draft.rate.text,
              'aria-label': { one: `One ${other} in ${home}`, home: `One ${home} in ${other}`, all: `The whole in ${home}` }[draft.rate.by],
              'aria-describedby': 'trouble-rate',
              onfocus: hidePad,
              oninput: (e) => {
                draft.rate = { by: draft.rate.by, text: e.target.value };
                keep();
              },
            }),
            { one: home, home: other, all: home }[draft.rate.by],
          ),
      follow(h('p', { class: 'comes' }), () => {
        return [state.worth ? `= ${money(state.worth, home)}` : '', draft.rate.from ? ` at the rate of ${dayWords(draft.rate.from, app.today())}` : ''];
      }),
      trouble('rate'),
    );
  function hidePad() {
    if (!pad) return;
    pad = false;
    form.dataset.pad = 'off';
    form.querySelector('.keys').textContent = 'Show the keys';
  }

  // ---- what it was ----
  const what =
    kind === 'expense' &&
    h('input', {
      key: 'what',
      class: 'what',
      maxlength: 120,
      autocomplete: 'off',
      enterkeyhint: 'done',
      placeholder: 'What was it?',
      'aria-label': 'What was it?',
      value: draft.what,
      onfocus: hidePad,
      oninput: (e) => {
        draft.what = e.target.value;
        keep();
      },
      onkeydown: (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        e.target.blur();
      },
    });
  const chips =
    what &&
    !editing &&
    h(
      'div',
      { class: 'chips', 'data-scroll': 'chips', role: 'group', 'aria-label': 'Names used before' },
      names(sheet).map((name) =>
        button(
          name,
          () => {
            draft.what = what.value = name;
            for (const chip of chips.children) chip.setAttribute('aria-pressed', String(chip.textContent === name));
            keep();
          },
          { key: `chip-${name}`, 'aria-pressed': String(draft.what === name) },
        ),
      ),
    );

  // ---- who paid, and for whom ----
  const field = (texts, person, attributes) =>
    h('input', {
      class: 'small',
      autocomplete: 'off',
      maxlength: 20,
      inputmode: 'decimal',
      value: texts[person] ?? '',
      placeholder: '0',
      oninput: (e) => {
        texts[person] = e.target.value;
        keep();
      },
      ...attributes,
    });
  /** What is still to give out, as big as it matters. */
  const left = (what, done) =>
    follow(h('p', { class: 'left', role: 'status' }), (el) => {
      const [n, percent] = what();
      el.classList.toggle('right', n === 0);
      if (!state.amount && !percent) return 'Enter the amount first.';
      if (n === 0) return done;
      if (percent) return n > 0 ? `${n / 100}% left to give out` : `${-n / 100}% too much`;
      return n > 0 ? `${money(n, other)} left to give out` : `${money(-n, other)} too much`;
    });

  /** What one of several paid. The part nobody typed is what the others leave, and is typed over as any other. */
  const paidField = (person) => {
    const el = field(draft.payers, person, {
      key: `paid-${person}`,
      value: state.payers[person] ?? '',
      'aria-label': `${got ? 'Got back by' : 'Paid by'} ${sheet.name(person)}`,
      oninput: () => {
        draft.payers[person] = el.value;
        if (draft.follows === person) draft.follows = null;
        keep();
      },
    });
    following.push(() => draft.follows === person && (el.value = state.payers[person]));
    return el;
  };

  const row = (part, label, value, extra) =>
    h('div', { class: `line${open === part ? ' open' : ''}` }, button([h('span', { class: 'label' }, label), h('span', { class: 'value' }, value), extra, icon('down')], () => unfold(part), { key: part, class: 'fold', 'aria-expanded': String(open === part) }));

  const payer = draft.payer ?? sheet.me;
  const got = draft.refund; // the same form for money that came back, with who got it in place of who paid
  const paid = h(
    'div',
    { class: 'group' },
    row('paid', got ? 'Got back by' : 'Paid by', draft.payers ? follow(h('span'), () => listed(ids.filter((p) => (state.payers[p] ?? '').trim()).map(you)) || 'more than one') : ids.includes(payer) ? you(payer) : 'Choose'),
    open === 'paid' && [
      h('div', { class: 'people', role: 'group', 'aria-label': got ? 'Who got it' : 'Who paid' },
        people.map((p) =>
          draft.payers
            ? h('label', { class: 'person' }, h('span', { class: 'name' }, named(p.id)), paidField(p.id))
            : button([h('span', { class: 'name' }, named(p.id)), p.id === payer && icon('check')], () => ((open = null), (pad = true), set({ payer: p.id })), { key: `payer-${p.id}`, class: 'person', 'aria-pressed': String(p.id === payer) }),
        ),
      ),
      draft.payers
        ? [left(() => [state.unpaid ?? 0], 'That is all of it.'), button(got ? 'One person got it all' : 'One person paid it all', () => set({ payers: null, follows: null }), { class: 'plain' })]
        : button(got ? 'More than one got it' : 'More than one paid', () => set({ payers: {}, follows: ids.includes(payer) ? payer : null }), { key: 'many', class: 'plain' }),
    ],
    trouble('payers'),
  );

  const included = (person) => (draft.in ? !!draft.in[person] : !away.has(person));
  const choose = (person, on) => set({ in: Object.fromEntries(ids.filter((p) => (p === person ? on : included(p))).map((p) => [p, true])) });
  const part = (person) => follow(h('span', { class: 'part' }), () => (state.owed?.has(person) ? money(Math.abs(state.owed.get(person)), home) : ''));
  const each = () => {
    if (!state.owed?.size) return '';
    const parts = [...state.owed.values()].map(Math.abs);
    const [low, high] = [Math.min(...parts), Math.max(...parts)];
    if (parts.length === 1) return money(high, home);
    return draft.how !== 'equal' ? '' : low === high ? `${money(low, home)} each` : `${money(low, home)} or ${money(high, home)} each`;
  };
  const controls = {
    equal: () => null,
    exact: (p) => field(draft.n.exact, p.id, { key: `n-${p.id}`, 'aria-label': `The part of ${sheet.name(p.id)}` }),
    percent: (p) => [field(draft.n.percent, p.id, { key: `n-${p.id}`, class: 'small short', 'aria-label': `Percent for ${sheet.name(p.id)}` }), h('span', { class: 'unit' }, '%')],
    adjust: (p) => field(draft.n.adjust, p.id, { key: `n-${p.id}`, inputmode: 'text', placeholder: '+0', disabled: !included(p.id), 'aria-label': `More or less for ${sheet.name(p.id)}` }),
    shares: (p) => {
      const n = Number(draft.n.shares[p.id] ?? (included(p.id) ? 1 : 0)) || 0;
      const step = (by) => () => set({ n: { ...draft.n, shares: { ...draft.n.shares, [p.id]: String(Math.max(0, n + by)) } } });
      return [
        button('−', step(-1), { key: `less-${p.id}`, class: 'step', 'aria-label': `One share less for ${sheet.name(p.id)}`, disabled: n === 0 }),
        field(draft.n.shares, p.id, { key: `n-${p.id}`, class: 'small short', inputmode: 'numeric', value: draft.n.shares[p.id] ?? String(n), 'aria-label': `Shares of ${sheet.name(p.id)}` }),
        button('+', step(1), { key: `plus-${p.id}`, class: 'step', 'aria-label': `One share more for ${sheet.name(p.id)}` }),
      ];
    },
  };
  const few = ids.some((p) => included(p) === away.has(p)) && (draft.how === 'equal' || draft.how === 'adjust');
  const split =
    kind === 'expense' &&
    h(
      'div',
      { class: 'group' },
      row('split', 'Split', [HOW[draft.how], few && ` among ${ids.filter(included).length} of ${ids.length}`], follow(h('span', { class: 'each' }), each)),
      open === 'split' && [
        h('div', { class: 'ways', role: 'group', 'aria-label': 'How to split it' }, HOWS.map(([how, label, name]) => button(label, () => set({ how }), { key: `how-${how}`, 'aria-label': name, 'aria-pressed': String(draft.how === how) }))),
        h('p', { class: 'hint' }, { equal: 'Tap a name to leave them out.', exact: `What each one owes, in ${other}.`, shares: 'Two shares pay twice as much as one.', percent: 'Together 100%.', adjust: `What someone owes on top, in ${other}: 5 for the one who had wine, −5 for the one who had none. The rest is split equally.` }[draft.how]),
        h(
          'div',
          { class: 'people' },
          people.map((p) =>
            draft.how === 'equal' || draft.how === 'adjust'
              ? h('div', { class: 'person' }, h('label', { class: 'name' }, h('input', { type: 'checkbox', key: `in-${p.id}`, checked: included(p.id), onchange: (e) => choose(p.id, e.target.checked) }), h('span', {}, named(p.id)), draft.how === 'adjust' && part(p.id)), draft.how === 'equal' && part(p.id), controls[draft.how](p))
              : h('div', { class: 'person' }, h('span', { class: 'name' }, named(p.id), (draft.how !== 'exact' || other !== home) && part(p.id)), controls[draft.how](p)),
          ),
        ),
        draft.how === 'exact' && left(() => [state.left ?? 0], 'All of it is given out.'),
        draft.how === 'percent' && left(() => [state.left ?? 0, true], 'All of it is given out.'),
      ],
      trouble('split'),
    );
  /** Left over, said beside the folded line too, or Save would refuse without a reason in sight. */
  const short = (field) =>
    follow(h('p', { class: 'trouble' }), (el) => {
      const n = state.errors[field]?.left;
      el.hidden = !n || !tried || open === { payers: 'paid', split: 'split' }[field];
      if (el.hidden) return [];
      const size = draft.how === 'percent' && field === 'split' ? `${Math.abs(n) / 100}%` : money(Math.abs(n), other);
      return field === 'split' ? `${size} ${n > 0 ? 'is not given to anyone yet' : 'too much is given out'}.` : got ? `${size} ${n > 0 ? 'has gone to nobody yet' : 'more is given out than came back'}.` : `${size} ${n > 0 ? 'is not paid by anyone yet' : 'more is paid than it was'}.`;
    });

  // ---- a payment's two people ----
  const pick = (field, label) =>
    h('label', { class: 'whom' }, h('span', { class: 'label' }, label), h('select', { key: field, 'aria-label': label, onchange: (e) => set({ [field]: e.target.value || null }) }, h('option', { value: '' }, 'Choose'), people.map((p) => h('option', { value: p.id, selected: draft[field] === p.id }, you(p.id)))));
  const whom = kind === 'payment' && h('div', { class: 'whoms' }, pick('from', 'Paid by'), pick('to', 'To'), trouble('who'));

  // ---- the rest ----
  const more = h(
    'div',
    { class: 'group' },
    row('more', 'When', dayWords(draft.date ?? app.today(), app.today()), h('span', { class: 'each' }, [draft.refund && 'Money back', draft.note.trim() && 'Note'].filter(Boolean).join(', ') || (kind === 'expense' ? 'Note, money back' : 'Note'))),
    open === 'more' && [
      h('label', { class: 'field' }, 'Date', h('input', { type: 'date', key: 'date', value: draft.date ?? app.today(), max: '9999-12-31', onchange: (e) => set({ date: e.target.value && e.target.value !== app.today() ? e.target.value : null }) })),
      h('label', { class: 'field' }, 'Note', h('textarea', { key: 'note', rows: 2, maxlength: 1000, value: draft.note, oninput: (e) => ((draft.note = e.target.value), keep()) })),
      kind === 'expense' &&
        h('label', { class: 'check' }, h('input', { type: 'checkbox', key: 'refund', checked: draft.refund, onchange: (e) => set({ refund: e.target.checked }) }), h('span', {}, 'Money came back', h('small', {}, 'A refund or a deposit: say who got it, and everyone’s part goes down.'))),
    ],
    trouble('date'),
  );

  // ---- what is worth knowing before it is saved ----
  const twin = follow(h('p', { class: 'same', role: 'status' }), (el) => {
    const data = state.data ?? (state.amount && { ...draft, amount: state.amount, date: draft.date ?? app.today(), payers: [{ person: payer }] });
    const same = data && !editing && twinOf({ kind, id: draft.id, data, by: app.store.who === 'owner' ? undefined : app.store.who }, sheet.entries);
    el.hidden = !same;
    if (!same) return [];
    const who = capital(app.writer(same, sheet));
    return [
      kind === 'payment' ? `${who} already wrote down this payment, ${momentWords(same.created)}. ` : `${who} already added ${titleOf(same)}, ${money(same.data.amount, same.data.currency)}, ${dayWords(same.data.date, app.today()).toLowerCase()}. The same one? `,
      h('a', { href: `#/entry/${same.id}` }, 'Look'),
    ];
  });
  const over =
    kind === 'payment' &&
    follow(h('p', { class: 'hint' }), () => {
      if (!state.home || !ids.includes(draft.from) || !ids.includes(draft.to) || editing) return [];
      const after = sheet.balance.get(draft.from) + state.home;
      const them = sheet.name(draft.from);
      const [get, owe] = them === 'you' ? ['get back', 'owe'] : ['gets back', 'owes'];
      return after > 0 ? `After this ${them} ${get} ${money(after, home)}.` : after < 0 ? `After this ${them} still ${owe} ${money(-after, home)}.` : `After this ${them} ${them === 'you' ? 'are' : 'is'} settled up.`;
    });
  const since = editing && editing.data.log?.at(-1)?.id !== draft.before.log?.at(-1)?.id && h('p', { class: 'same' }, `${capital(app.account(editing.updated_by, sheet))} changed this since you began. What you do not touch here stays as they made it.`);

  // ---- saving ----
  let done = false; // a second tap finds it saved
  const save = () => {
    if (done) return;
    state = compile(draft, ctx);
    if (!state.data) {
      tried = true;
      const [field] = Object.keys(state.errors);
      const fold = { payers: 'paid', split: 'split', date: 'more' }[field];
      if (fold) {
        open = fold;
        pad = false;
      } else if (field === 'amount') {
        open = null;
        pad = true;
      }
      app.redraw();
      document.querySelector(`[data-key="${{ amount: 'amount', rate: 'rate', who: draft.from ? 'to' : 'from' }[field] ?? fold}"]`)?.focus();
      return;
    }
    done = true;
    const op = editing ? app.store.edit(editing, state.data, draft.before) : app.store.create(kind, state.data, draft.id, { mine: kind === 'expense' && !draft.payers && !draft.payer });
    app.storage.drop(key);
    unsaved = {};
    app.leave(editing ? `entry/${editing.id}` : `${from ? 'settle' : 'tab'}/${sheet.tab.id}`, true);
    if (!op) return;
    if (editing) return void app.report(op, 'Changed.');
    const said = money(state.data.amount, state.data.currency);
    app.toast(
      kind === 'payment' ? `${capital(sheet.name(draft.from))} paid ${sheet.name(draft.to)} ${said}.` : `${titleOf({ kind, data: state.data })}, ${said}, added to ${sheet.tab.data.name}.`,
      () => app.store.undo(op),
    );
  };
  const tabs = app.tabs().filter((t) => !t.data.removed && (!t.data.archived || t.id === id));
  const title =
    route.name === 'add' && tabs.length > 1
      ? h('label', { class: 'into' }, h('h1', { tabindex: -1 }, sheet.tab.data.name), icon('down'), h('select', {
          key: 'into',
          'aria-label': 'Which tab',
          onchange: (e) => {
            // The amount and the name go along; who paid and the split name people of the other tab.
            const next = app.sheet(e.target.value);
            app.storage.drop(key);
            app.storage.set(`tab.draft.${app.drafts()}.add/${next.tab.id}`, blank(kind, next.tab.id, draft.currency === home ? next.currency : draft.currency, { amount: draft.amount, what: draft.what, date: draft.date, note: draft.note, refund: draft.refund }));
            app.go(`add/${next.tab.id}`, true);
          },
        }, tabs.map((t) => h('option', { value: t.id, selected: t.id === id }, t.data.name))))
      : h('h1', { tabindex: -1 }, editing ? 'Change it' : kind === 'payment' ? 'Record a payment' : sheet.tab.data.name);

  const clear = button('Clear', () => (app.storage.drop(key), (unsaved = {}), (open = null), (tried = false), (pad = true), app.redraw()), { class: 'text' });
  following.push(() => (clear.hidden = !draft.amount && !draft.what));
  const form = h(
    'form',
    { class: 'entry', novalidate: true, autocomplete: 'off', 'data-pad': pad ? 'on' : 'off', onsubmit: (e) => (e.preventDefault(), save()) },
    h(
      'div',
      { class: 'pink' },
      h('header', { class: 'bar' }, h('a', { href: `#/${route.parent}`, 'data-up': true, class: 'square', 'aria-label': 'Close' }, icon('close')), title,
        !editing && clear),
      h('div', { class: 'typing' }, currency, h('div', { class: 'sum' }, display, input)),
      trouble('amount'),
      rate,
    ),
    h(
      'div',
      { class: 'fields' },
      since,
      whom,
      what,
      chips,
      kind === 'expense' && [paid, short('payers'), split, short('split')],
      more,
      over,
      twin,
    ),
    h(
      'div',
      { class: 'foot' },
      // Where the keys would leave no room for the rest, they fold away.
      button(pad ? 'Hide the keys' : 'Show the keys', () => (pad ? (input.blur(), (pad = false), app.redraw()) : input.focus()), { key: 'keys', class: 'keys' }),
      h('div', { class: 'pad', role: 'group', 'aria-label': 'Keys' },
        ['1', '2', '3', '4', '5', '6', '7', '8', '9', separator, '0', 'erase'].map((sign) =>
          h('button', { type: 'button', tabindex: -1, onpointerdown: (e) => e.preventDefault(), onclick: () => press(sign), disabled: sign === separator && !decimalsOf(other), 'aria-label': { erase: 'Erase', [separator]: 'Point' }[sign] ?? sign }, sign === 'erase' ? icon('erase') : figures({ whole: sign })),
        ),
      ),
      h('button', { type: 'submit', class: 'go' }, follow(h('span'), () => (editing ? 'Save changes' : kind === 'payment' ? (state.amount ? `Record ${money(state.amount, other)} paid` : 'Record payment') : 'Add expense'))),
    ),
  );
  live(); // now that every part is in its place
  return form;
}
let unsaved = {};

export const missing = (app, route) => [
  h('header', { class: 'pink bar' }, h('a', { href: `#/${route.parent ?? ''}`, 'data-up': true, class: 'square', 'aria-label': 'Go back' }, icon('back')), h('h1', { tabindex: -1 }, app.store.status().asked ? 'Not here' : 'Opening')),
  app.store.status().asked && h('p', { class: 'nothing' }, 'This is not on this phone. It may have been deleted, or the link is wrong.'),
].filter(Boolean);
