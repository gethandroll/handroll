import { handroll } from '/_handroll/client.js';
import { punched } from '/digits.js';
import { addDays, centsOf, clockIn, dateIn, dayNumber, declined, ended, fitted, forgotten, later, ledger, minuteOf, periodOf, resumed, stepped, sumOf, timeAt, typed, within } from '/rules.js';
import { $, DOT, all, button, count, done, fail, fill, h, openBox, toast } from '/page.js';
import { fileName, hm, invoiceLines, invoiceState, invoiceText, timesheetCsv, timesheetText, words } from '/share.js';
import { createStore, patched } from '/store.js';

// ---- the time now ----
// The phone's clock, put right by the server's when they differ by more than a slow answer explains. The last
// difference is kept, for a phone with a wrong clock and no connection.

const SKEW = 90_000;
const memory = (key, value) => {
  try {
    if (value === undefined) return JSON.parse(localStorage.getItem(key) ?? 'null');
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {}
  return null;
};
let skew = memory('clocked.skew') ?? 0;
let checked = false; // the difference was measured since the app was last shown
/** The last time stamped before the clock could be checked: `{id, skew}`. */
let unsure = memory('clocked.unsure');
let clockMoved = null; // the shift of such a time, once the clock proved to be another than thought
const now = () => Date.now() + skew;

/** Handroll's answer to who is asking, read to its end: a request whose body is left unread stays open. */
async function askServer() {
  const res = await fetch('/api/me', { cache: 'no-store' });
  await res.arrayBuffer();
  return res;
}
async function checkClock() {
  const before = Date.now();
  let served;
  try {
    served = Date.parse((await askServer()).headers.get('date'));
  } catch {}
  if (!Number.isFinite(served)) return;
  const after = Date.now();
  if (after - before > 10_000) return;
  const off = served + 500 - (before + after) / 2;
  const next = Math.abs(off) > SKEW ? Math.round(off) : 0;
  if (unsure && Math.abs(next - unsure.skew) > SKEW) clockMoved = unsure.id;
  unsure = null;
  memory('clocked.unsure', null);
  checked = true;
  if (next !== skew) {
    skew = next;
    memory('clocked.skew', skew);
  }
  render();
}
function stampedIn(id) {
  if (checked && navigator.onLine) return;
  unsure = { id, skew };
  memory('clocked.unsure', unsure);
}

// ---- the records ----

let failure = null; // why the last reading failed
let queued = 0; // changes in Handroll's own queue
let signedOut = false;
const lost = []; // changes that could not be saved, in words

/**
 * Saves a new record under the id it was given here. `records.create` picks an id of its own at each call, so a tap sent
 * twice, over a connection that stalled as the app was closed, would be saved twice. This is the same request with the id
 * kept, and as the key too, for which the server answers a second sending with what the first one made. Offline it waits in
 * Handroll's queue as any other write does.
 */
async function create(kind, id, data) {
  let res;
  try {
    res = await fetch('/api/records', { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': id }, body: JSON.stringify({ kind, data, id }) });
  } catch {
    throw Object.assign(new Error('There is no connection.'), { status: 0, code: 'offline' });
  }
  const answer = await res.json().catch(() => null);
  if (res.status === 202) return { record: { id, kind, data, version: 1, created: answer.at, updated: answer.at, deleted: null, pending: true }, queued: true };
  if (!res.ok) throw Object.assign(new Error(), { message: `HTTP ${res.status}` }, answer?.error, { status: res.status });
  return answer;
}

const store = createStore(handroll, {
  create,
  kinds: ['job', 'shift', 'setting', 'invoice'],
  changed: (error) => {
    failure = error ?? null;
    render();
  },
  trouble: (error, op) => {
    const what = op?.kind === 'shift' ? 'A change to a shift' : 'A change';
    lost.push(`${what} was not saved: ${error.message}`);
    render();
  },
  live: async () => {
    try {
      return (await askServer()).ok;
    } catch {
      return false;
    }
  },
  storage: (() => {
    try {
      return localStorage;
    } catch {
      return null;
    }
  })(),
  locks: navigator.locks,
  heard: (fn) => addEventListener('storage', (e) => fn(e.key)),
});

/** Where the person is, by the language of the phone: only for the first settings. */
const REGION = (() => {
  try {
    return new Intl.Locale(navigator.language).maximize().region;
  } catch {
    return 'US';
  }
})();
const CURRENCIES = {
  USD: 'US', GBP: 'GB', EUR: 'AT BE CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK', CAD: 'CA', AUD: 'AU', NZD: 'NZ', CHF: 'CH LI', SEK: 'SE', NOK: 'NO', DKK: 'DK',
  PLN: 'PL', CZK: 'CZ', HUF: 'HU', RON: 'RO', JPY: 'JP', INR: 'IN', BRL: 'BR', MXN: 'MX', ZAR: 'ZA', SGD: 'SG', PHP: 'PH', KRW: 'KR', TRY: 'TR', ILS: 'IL', AED: 'AE',
};
const SUNDAY = 'US CA MX BR JP KR IN IL ZA PH SG';
const DEFAULTS = {
  currency: Object.keys(CURRENCIES).find((c) => CURRENCIES[c].split(' ').includes(REGION)) ?? 'USD',
  week_start: SUNDAY.split(' ').includes(REGION) ? 0 : 1,
  period: '2weeks',
};

let settings;
let say;
let jobs;
let shifts;
let rows;

function read() {
  const kept = store.all('setting').sort((a, b) => b.updated - a.updated)[0];
  settings = { ...DEFAULTS, ...kept?.data, id: kept?.id };
  settings.period_start ??= periodOf('week', '2026-01-08', { weekStart: settings.week_start }).from;
  say = words(settings.currency);
  jobs = store
    .all('job')
    .map((r) => ({ ...r.data, id: r.id, created: r.created }))
    .sort((a, b) => a.created - b.created);
  shifts = store.all('shift').map((r) => ({ ...r.data, id: r.id }));
  rows = ledger(shifts, { weekStart: settings.week_start, now: now() });
}
const at = () => ({ start: settings.period_start, weekStart: settings.week_start });
const jobOf = (id) => jobs.find((j) => j.id === id);
const jobName = (id) => jobOf(id)?.name ?? 'Deleted job';
const inkOf = (id) => `ink${jobOf(id)?.ink ?? 0}`;
const running = () => rows.filter((row) => !row.shift.end).map((row) => row.shift);
const today = () => dateIn(timeAt(now()));

const saveSettings = (patch) => {
  if (settings.id) store.patch('setting', settings.id, patch);
  else {
    const { id, ...data } = settings;
    store.create('setting', { ...data, ...patch });
  }
  read();
};

/** Changes a shift and says so, with a way back. */
function change(shift, patch, text, unless) {
  const back = fields(shift, patch);
  store.patch('shift', shift.id, patch, unless);
  if (text) toast(text, () => store.patch('shift', shift.id, back));
}

// ---- in and out ----

let punchedAt = -Infinity;
/** One tap is one punch: the second of a double tap lands on the button that took the first one's place, and is left. */
const punch = (fn) => {
  if (performance.now() - punchedAt < 800) return;
  punchedAt = performance.now();
  fn();
};

const rowOf = (id) => rows.find((row) => row.shift.id === id);
/** That a shift has time another one has too, so that it is paid twice; '' when none does. */
const clashWords = ({ shared, clash }) => (shared ? `Shares ${hm(shared)} with ${jobName(clash.job)}, ${say.time(clash.start)}${clash.end ? ` to ${say.time(clash.end)}` : ''}: that time is counted twice.` : '');
const fields = (shift, patch) => Object.fromEntries(Object.keys(patch).map((key) => [key, shift[key] ?? null]));

function clockInto(jobId, time = timeAt(now())) {
  let id = jobId;
  if (!id) {
    // The first tap of all: a job to be named later, and the settings, so that every device counts the same weeks.
    if (!settings.id) saveSettings({});
    id = store.create('job', { name: 'Work', ink: 0 });
    read();
  }
  const was = running();
  const undo = [];
  for (const shift of was) {
    const patch = ended(shift, time, jobOf(shift.job));
    undo.push(() => store.patch('shift', shift.id, fields(shift, patch)));
    store.patch('shift', shift.id, patch, 'end');
  }
  const made = store.create('shift', { job: id, start: time, terms: jobOf(id)?.terms });
  stampedIn(made);
  read();
  toast(`Clocked in at ${say.time(time)}${was.length ? `, and out of ${jobName(was[0].job)}` : ''}. ${clashWords(rowOf(made))}`.trim(), () => {
    store.remove('shift', made);
    undo.forEach((fn) => fn());
  });
  buzz();
}

function clockOut(shift, time = timeAt(now())) {
  const early = minuteOf(time) < minuteOf(shift.start);
  const patch = ended(shift, time, jobOf(shift.job));
  change(shift, patch, null, 'end');
  stampedIn(shift.id);
  read();
  const done = rowOf(shift.id);
  const auto = patch.breaks?.find((b) => b.auto);
  toast(
    early
      ? `This phone's clock says ${say.time(time)}, before this shift began. Check its times.`
      : `Clocked out at ${say.time(time)}. ${hm(done.minutes)} worked${done.cents ? `, ${say.money(done.cents)}` : ''}${auto ? `, ${auto.minutes} min break taken off` : ''}. ${clashWords(done)}`.trim(),
    () => store.patch('shift', shift.id, fields(shift, patch)),
  );
  buzz();
  if (early) openShift(shift.id);
}

function startBreak(shift) {
  const paid = jobOf(shift.job)?.paid_breaks || null;
  change(shift, { break_from: timeAt(now()), break_paid: paid }, `Break started at ${say.time(timeAt(now()))}.`);
}
function endBreak(shift) {
  const minutes = minuteOf(timeAt(now())) - minuteOf(shift.break_from);
  change(shift, resumed(shift, timeAt(now())), minutes > 0 ? `Back at work after ${minutes} min.` : 'Back at work.');
}
const buzz = () => navigator.vibrate?.(30);

// ---- drawing ----

let tab = 'clock';
const wide = matchMedia('(min-width: 900px)');

// A finger on the screen keeps it as it is: a button drawn again between the press and the lift would miss the tap.
let pressed = 0; // the timer that ends a press whose lift never comes, as over a list the system draws
let late = false;
function lift() {
  clearTimeout(pressed);
  pressed = 0;
  if (late) setTimeout(render); // the click comes after the lift
}
addEventListener('pointerdown', () => (clearTimeout(pressed), (pressed = setTimeout(lift, 1000))), true);
for (const lifted of ['pointerup', 'pointercancel', 'change']) addEventListener(lifted, lift, true);

function render() {
  if (pressed) {
    late = true;
    return;
  }
  late = false;
  const focus = document.activeElement?.dataset?.key;
  read();
  const shown = wide.matches && tab === 'clock' ? 'sheet' : tab;
  $('clock').hidden = !wide.matches && tab !== 'clock';
  $('sheet').hidden = shown !== 'sheet';
  $('jobs').hidden = shown !== 'jobs';
  for (const el of all('[data-tab]')) {
    if (el.dataset.tab === shown) el.setAttribute('aria-current', 'page');
    else el.removeAttribute('aria-current');
  }
  drawNotices();
  drawClock();
  if (shown === 'sheet') drawSheet();
  if (shown === 'jobs') drawJobs();
  drawPicked(shown);
  const waits = queued + store.unsent();
  $('sync').textContent = waits && (!navigator.onLine || queued || signedOut) ? `${count(waits, 'change', 'changes')} not sent yet` : '';
  if (focus && document.activeElement === document.body) all('[data-key]').find((el) => el.dataset.key === focus)?.focus();
}

function notice(kind, text, ...controls) {
  return h('div', { class: `notice ${kind}` }, h('p', {}, text), controls.length > 0 && h('div', { class: 'chips' }, controls));
}
function drawNotices() {
  const list = [];
  if (signedOut) list.push(notice('', 'Sign in again to send your changes. They are safe on this device.', h('a', { href: '/install', class: 'button' }, 'Sign in')));
  if (failure && failure.status !== 401 && !store.ready())
    list.push(notice('bad', 'Your shifts could not be read. Check the connection.', button('Try again', store.load)));
  for (const text of lost) list.push(notice('bad', text, button('Close message', () => (lost.splice(lost.indexOf(text), 1), render()))));
  if (skew) list.push(notice('', `This device's clock is ${hm(Math.round(Math.abs(skew) / 6e4))} ${skew < 0 ? 'ahead' : 'behind'}. Clocked uses the right time.`));
  const moved = clockMoved && shifts.find((s) => s.id === clockMoved);
  if (moved)
    list.push(
      notice('bad', `This device's clock was changed. Check the shift of ${say.day(dateIn(moved.start))}, saved before the time could be checked.`,
        button('Check times', () => ((clockMoved = null), openShift(moved.id), render())),
        button('It is right', () => ((clockMoved = null), render()))),
    );
  $('notices').replaceChildren(...list);
}

const stampLine = (word, time, fallback) =>
  h('div', { class: 'stamp' }, h('span', { class: 'word' }, word), time ? h('b', {}, say.time(time)) : h('b', { class: 'blank' }, fallback), time && h('span', { class: 'date' }, say.day(dateIn(time))));

/** The punch card of one running shift, or of none. */
function card(shift) {
  if (!shift)
    return h('div', { class: 'card idle' }, h('div', { class: 'head' }, h('span', {}, say.dayLong(today()))), h('div', { class: 'clockface' }, punched(clockIn(timeAt(now()))), h('span', { class: 'hide' }, 'Not at work')), h('p', { class: 'line' }, 'Not at work'));
  const row = rows.find((r) => r.shift.id === shift.id);
  const pausing = shift.break_from;
  const old = forgotten(shift, shifts, now());
  const off = row.unpaid - (shift.break_paid ? 0 : row.pausing);
  return h(
    'div',
    { class: `card ${inkOf(shift.job)}${pausing ? ' pausing' : ''}` },
    h('div', { class: 'head' }, h('span', { class: 'job' }, jobName(shift.job)), button('Change', () => openShift(shift.id), { class: 'quiet', 'aria-label': 'Change this shift', key: `edit ${shift.id}` })),
    h('div', { class: 'clockface' }, punched(hm(row.minutes)), h('span', { class: 'hide' }, `${hm(row.minutes)} worked`)),
    h('div', { class: 'stamps' }, stampLine('IN', shift.start), pausing ? stampLine('BREAK', shift.break_from) : stampLine('OUT', null, '–:––')),
    h(
      'p',
      { class: 'line' },
      [
        pausing ? `On a break for ${hm(row.pausing)}` : old ? 'Still running' : 'Working',
        off > 0 && `${hm(off)} break taken off`,
        row.cents > 0 && !old && say.money(row.cents),
      ]
        .filter(Boolean)
        .join(DOT),
    ),
  );
}

function drawClock() {
  const on = running();
  const ready = store.ready();
  $('empty').hidden = !ready || shifts.length > 0;
  $('cards').replaceChildren(...(on.length ? on.map(card) : [card(null)]));
  const actions = [];
  for (const shift of on) {
    const old = forgotten(shift, shifts, now());
    const name = on.length > 1 ? ` of ${jobName(shift.job)}` : '';
    if (old)
      actions.push(
        h('div', { class: 'notice ask' },
          h('p', {}, h('b', {}, 'Still at work?'), ` You clocked in ${say.day(dateIn(shift.start))} at ${say.time(shift.start)}.`),
          h('div', { class: 'chips' },
            button(`I stopped at ${say.time(old.end)}${dateIn(old.end) === dateIn(shift.start) ? '' : ` on ${say.day(dateIn(old.end))}`}`, () => punch(() => clockOut(shift, old.end)), { class: 'primary', key: 'usual' }),
            button('Another time', () => askWhen(shift, old.end), { key: 'other' })),
          h('p', { class: 'muted hint' }, old.usual ? 'Your usual length for this job.' : 'Eight hours after you started.')),
      );
    actions.push(
      shift.break_from
        ? h('div', { class: 'pair main' }, button('End break', () => punch(() => endBreak(shift)), { class: 'primary big', key: 'break' }), button(`Clock out${name}`, () => punch(() => clockOut(shift)), { class: 'big', key: 'punch' }))
        : h('div', { class: 'pair main' }, button(`Clock out${name}`, () => punch(() => clockOut(shift)), { class: `${old ? '' : 'primary '}big`, key: 'punch' }), button('Start break', () => punch(() => startBreak(shift)), { class: 'big', key: 'break' })),
      button(`Stopped earlier${name}`, () => askWhen(shift), { class: 'link', key: 'earlier' }),
    );
  }
  const last = [...rows].reverse().find((row) => jobOf(row.shift.job) && !jobOf(row.shift.job).hidden)?.shift.job;
  const offered = jobs.filter((j) => !j.hidden && !on.some((s) => s.job === j.id)).sort((a, b) => (b.id === last) - (a.id === last));
  if (!on.length) {
    const first = offered.shift();
    const several = offered.length > 0;
    actions.push(
      button([h('span', {}, 'Clock in'), several && h('small', {}, first.name)], () => punch(() => clockInto(first?.id)), { class: 'primary big', disabled: !ready, key: 'punch' }),
      button('Started earlier', () => askWhen(null, null, first?.id), { class: 'link', disabled: !ready, key: 'earlier' }),
    );
  }
  if (offered.length)
    actions.push(
      h('div', { class: 'others' }, h('h2', {}, on.length ? 'Switch to' : 'Or clock in to'),
        ...offered.map((j) => button([h('i', { class: `dot ink${j.ink ?? 0}` }), h('span', {}, j.name)], () => punch(() => clockInto(j.id)), { 'aria-label': `${on.length ? 'Switch' : 'Clock in'} to ${j.name}`, key: `job ${j.id}` }))),
    );
  if (!ready && !failure) actions.push(h('p', { class: 'muted' }, 'Getting your shifts…'));
  $('actions').replaceChildren(...actions);
  $('sums').hidden = !shifts.length;
  const sums = [
    ['Today', { from: today(), to: today() }],
    ['This week', periodOf('week', today(), at())],
    ['This pay period', periodOf(settings.period, today(), at())],
  ];
  $('sums').replaceChildren(
    ...sums
      .filter(([,], i) => i < 2 || settings.period !== 'week')
      .map(([name, range]) => {
        const sum = sumOf(within(rows, range));
        return h('div', {}, h('dt', {}, name), h('dd', {}, h('b', {}, hm(sum.minutes)), sum.cents > 0 && h('span', {}, say.money(sum.cents))));
      }),
  );
  handroll.badge.set(on.length ? 1 : 0);
}

// ---- the timesheet ----

let mode = 'period';
let day = null; // a day of the period shown; null is today
let dates = null;
let only = '';
let find = '';
let picked = null; // the ids selected, while selecting

const kindOfRange = () => (mode === 'period' ? settings.period : mode);
const range = () => (mode === 'dates' && dates ? dates : periodOf(kindOfRange(), day ?? today(), at()));
const shownRows = () =>
  within(rows, range()).filter((row) => (!only || row.shift.job === only) && (!find || (row.shift.note ?? '').toLowerCase().includes(find.toLowerCase())));

/** Where a shift lies in its day, as a stroke on a strip of 24 hours. */
function strip(list) {
  const el = h('div', { class: 'strip', 'aria-hidden': 'true' });
  for (const { shift, raw } of list) {
    const from = (minuteOf(`${shift.start.slice(0, 16)}Z`) % 1440) / 14.4;
    const bit = h('i', { class: inkOf(shift.job) });
    bit.style.left = `${from}%`;
    bit.style.width = `${Math.max(1, Math.min(100 - from, raw / 14.4))}%`;
    el.append(bit);
  }
  return el;
}

function shiftRow(row) {
  const { shift } = row;
  const nights = shift.end ? dayNumber(dateIn(shift.end)) - dayNumber(dateIn(shift.start)) : 0;
  const rounded = shift.end && (row.from !== shift.start || row.to !== shift.end);
  const small = [
    row.unpaid > 0 && `${hm(row.unpaid)} break${shift.breaks?.some((b) => b.auto) ? ' taken off' : ''}`,
    row.paid > 0 && `${hm(row.paid)} paid break`,
    row.over > 0 && `${hm(row.over)} overtime`,
    row.extra > 0 && `${say.money(row.extra)} extra`,
    rounded && `counted ${say.time(row.from)} to ${say.time(row.to)}`,
  ].filter(Boolean);
  const times = shift.end ? `${say.time(shift.start)} – ${say.time(shift.end)}${nights ? ` +${count(nights, 'day', 'days')}` : ''}` : `${say.time(shift.start)} – now`;
  const inside = [
    picked && h('i', { class: 'tick', 'aria-hidden': 'true' }, '✓'),
    h('span', { class: 'what' },
      h('span', { class: 'times' }, times),
      h('span', { class: `name ${inkOf(shift.job)}` }, h('i', { class: `dot ${inkOf(shift.job)}` }), jobName(shift.job)),
      small.length > 0 && h('small', {}, small.join(DOT)),
      shift.note && h('small', { class: 'note' }, shift.note),
      row.shared > 0 && h('small', { class: 'warn' }, clashWords(row)),
      shift.end && row.minutes === 0 && h('small', { class: 'warn' }, 'Counts nothing: check the times')),
    h('span', { class: 'sum' }, h('b', {}, hm(row.minutes)), row.cents > 0 && h('span', {}, say.money(row.cents))),
  ];
  return picked
    ? h('button', { type: 'button', class: 'shift', 'aria-pressed': String(picked.has(shift.id)), key: shift.id, onclick: () => (picked.delete(shift.id) || picked.add(shift.id), render()) }, inside)
    : h('button', { type: 'button', class: 'shift', key: shift.id, onclick: () => openShift(shift.id) }, inside);
}

function drawSheet() {
  const list = shownRows();
  const { from, to } = range();
  const kind = kindOfRange();
  fill($('only'), [['', 'All jobs'], ...jobs.map((j) => [j.id, j.name])], only);
  $('mode').value = mode;
  $('range').textContent = say.range({ from, to });
  $('before').hidden = $('after').hidden = mode === 'dates';
  $('dates').hidden = mode !== 'dates';
  if (mode === 'dates' && document.activeElement?.type !== 'date') [$('from').value, $('to').value] = [from, to];
  const sum = sumOf(list);
  const live = list.some((row) => !row.shift.end);
  $('total').replaceChildren(
    h('div', {}, h('b', {}, hm(sum.minutes)), h('span', {}, 'worked')),
    ...(sum.cents > 0 ? [h('div', {}, h('b', {}, say.money(sum.cents)), h('span', {}, 'pay'))] : []),
    h('p', {}, [count(sum.count, 'shift', 'shifts'), sum.over > 0 && `${hm(sum.over)} overtime`, live && 'one still running'].filter(Boolean).join(DOT)),
  );
  const twice = list.filter((row) => row.shared).length;
  $('twice').hidden = !twice;
  $('twice').textContent = twice ? `${count(twice, 'shift shares its', 'shifts share their')} time with another, so some hours are counted twice. Look for the marked ones.` : '';
  $('share').disabled = !list.some((row) => row.shift.end);
  $('select').disabled = !list.length && !picked;
  $('select').textContent = picked ? 'Stop selecting' : 'Select';
  $('select').setAttribute('aria-pressed', String(Boolean(picked)));
  $('findBox').hidden = !find && !shifts.some((s) => s.note);

  const parts = [];
  let week = null;
  const days = new Map();
  for (const row of list) days.set(row.date, [...(days.get(row.date) ?? []), row]);
  const latest = [...days].reverse();
  for (const [date, its] of latest) {
    const w = periodOf('week', date, at());
    if (kind !== 'week' && w.from !== week) {
      week = w.from;
      const s = sumOf(list.filter((row) => row.date >= w.from && row.date <= w.to));
      const shown = { from: w.from < from ? from : w.from, to: w.to > to ? to : w.to };
      parts.push(h('h3', { class: 'week' }, h('span', {}, say.range(shown)), h('span', {}, `${hm(s.minutes)}${s.cents ? ` · ${say.money(s.cents)}` : ''}`)));
    }
    const s = sumOf(its);
    parts.push(
      h('section', { class: 'day', 'aria-label': say.dayLong(date) },
        h('header', {}, h('h4', {}, date === today() ? `Today, ${say.day(date)}` : say.day(date)), its.length > 1 && h('span', {}, `${hm(s.minutes)}${s.cents ? ` · ${say.money(s.cents)}` : ''}`)),
        strip(its),
        [...its].reverse().map(shiftRow)),
    );
  }
  if (!list.length)
    parts.push(
      !store.ready()
        ? h('p', { class: 'empty' }, failure ? 'Your shifts could not be read.' : 'Getting your shifts…')
        : find
          ? h('p', { class: 'empty' }, `No note here says “${find}”. `, button('Clear search', () => (($('find').value = find = ''), render())))
          : h('p', { class: 'empty' }, 'No shifts in these days.'),
    );
  $('days').replaceChildren(...parts);
  drawInvoices();
}

function drawPicked(shown) {
  $('picked').hidden = !picked || shown !== 'sheet';
  if (!picked) return;
  for (const id of picked) if (!shifts.some((s) => s.id === id)) picked.delete(id);
  const its = rows.filter((row) => picked.has(row.shift.id));
  const everyone = shownRows().map((row) => row.shift.id);
  $('picked').replaceChildren(
    h('p', {}, h('b', {}, `${its.length} selected`), its.length > 0 && ` ${hm(sumOf(its).minutes)}`),
    h('div', { class: 'chips' },
      button(its.length === everyone.length ? 'Select none' : 'Select all', () => ((picked = new Set(its.length === everyone.length ? [] : everyone)), render()), { key: 'everyone' }),
      h('label', { class: 'move' }, h('span', { class: 'hide' }, 'Move to job'),
        h('select', { disabled: !its.length, key: 'move', onchange: (e) => moveTo(its.map((r) => r.shift), e.target.value) }, h('option', { value: '' }, 'Move to job…'), ...jobs.map((j) => h('option', { value: j.id }, j.name)))),
      button('Delete', () => removeAll(its.map((r) => r.shift)), { disabled: !its.length, class: 'danger', key: 'delete' })),
  );
}
function moveTo(list, job) {
  if (!job) return;
  // The work was done for that job, so it is paid by that job's terms.
  const terms = jobOf(job).terms ?? null;
  // It takes off the breaks that job takes off, too.
  const patches = list.map((s) => ({ job, terms, ...(s.end && ended(s, s.end, jobOf(job), declined(s, jobOf(s.job)))) }));
  list.forEach((s, i) => store.patch('shift', s.id, patches[i]));
  picked = null;
  render();
  toast(`${count(list.length, 'shift', 'shifts')} moved to ${jobName(job)}, at its pay.`, () => list.forEach((s, i) => store.patch('shift', s.id, fields(s, patches[i]))));
}
function removeAll(list) {
  for (const s of list) store.remove('shift', s.id);
  picked = null;
  render();
  toast(`${count(list.length, 'shift', 'shifts')} deleted.`, () => list.forEach(({ id, ...data }) => store.create('shift', data)));
}

// ---- one shift ----

let open = null; // the shift in the box: `{id?, was, breaks, endMoved}`

function openShift(id, copy) {
  const was = shifts.find((s) => s.id === id);
  const form = $('shiftForm');
  const f = form.elements;
  form.reset();
  fail(form, '');
  const last = [...rows].reverse().find((r) => r.shift.end)?.shift;
  const job = was?.job ?? (only || (last?.job ?? jobs.find((j) => !j.hidden)?.id));
  // A new shift starts from the last one's times, on the day being looked at.
  const { from, to } = range();
  const date = today() >= from && today() <= to ? today() : to;
  const like = was ?? last;
  const span = like?.end ? minuteOf(like.end) - minuteOf(like.start) : 480;
  const start = was && !copy ? was.start : typed(copy ? addDays(dateIn(was.start), 1) : date, like ? clockIn(like.start) : '09:00');
  const end = was && !copy ? was.end : later(start, span);
  open = { id: copy ? undefined : was?.id, was: copy ? undefined : was, start, end, breaks: (was?.breaks ?? []).map((b) => ({ ...b })), rated: Boolean(was), terms: was?.terms, without: Boolean(was && declined(was, jobOf(was.job))) };
  $('shiftTitle').textContent = open.id ? 'Change shift' : copy ? 'Copy shift' : 'Add shift';
  fill(f.job, [...jobs.filter((j) => !j.hidden || j.id === job).map((j) => [j.id, j.name]), ...(jobs.length ? [] : [['', 'Work']])], job ?? '');
  open.job = f.job.value;
  setTimes(start, end);
  open.lastStart = dateIn(start);
  const terms = was?.terms ?? jobOf(f.job.value)?.terms;
  f.rate.value = terms?.rate ? say.typed(terms.rate) : '';
  f.extra.value = was?.extra && !copy ? say.typed(was.extra) : '';
  f.note.value = copy ? '' : (was?.note ?? '');
  $('copyShift').hidden = $('deleteShift').hidden = !open.id;
  // A finished shift is shown as it was saved, whatever its job takes off by now.
  if (open.was?.end) drawBreaks();
  else ownBreaks();
  openBox($('shiftBox'));
}

function setTimes(start, end) {
  const f = $('shiftForm').elements;
  [f.startDate.value, f.startTime.value] = [dateIn(start), clockIn(start)];
  [f.endDate.value, f.endTime.value] = end ? [dateIn(end), clockIn(end)] : ['', ''];
}

/** Puts in, takes out or keeps the break the job takes off by itself, as the times and the job in the box say. */
function ownBreaks() {
  const f = $('shiftForm').elements;
  if (f.startDate.value && f.startTime.value && f.endTime.value && open.breaks.every((b) => Number.isInteger(b.minutes))) {
    const start = typed(f.startDate.value, f.startTime.value, open.was?.start);
    const end = typed(f.endDate.value || f.startDate.value, f.endTime.value, open.was?.end, start);
    const breaks = open.breaks.filter((b) => !b.auto);
    const going = open.was?.break_from ? { break_from: open.was.break_from } : {};
    const auto = ended({ start, breaks, ...going }, end, jobOf(f.job.value), open.without).breaks?.find((b) => b.auto);
    open.breaks = auto ? [...breaks, auto] : breaks;
  } else open.breaks = open.breaks.filter((b) => !b.auto);
  drawBreaks();
}

function drawBreaks() {
  const paid = jobOf($('shiftForm').elements.job.value)?.paid_breaks;
  $('breaks').replaceChildren(
    ...open.breaks.map((b, i) =>
      h('div', { class: 'breakRow' },
        h('label', {}, h('span', { class: 'hide' }, `Break ${i + 1}, minutes`), h('input', { inputmode: 'numeric', value: String(b.minutes), oninput: (e) => ((b.minutes = /^\d{1,4}$/.test(e.target.value) ? Number(e.target.value) : NaN), (open.without ||= Boolean(b.auto)), delete b.auto, sumShift()) }), ' min'),
        h('span', { class: 'muted' }, b.at ? `from ${say.time(b.at)}` : b.auto ? 'taken off by itself' : ''),
        h('label', { class: 'check' }, (() => {
          const box = h('input', { type: 'checkbox', onchange: (e) => ((b.paid = e.target.checked), sumShift()) });
          box.checked = Boolean(b.paid);
          return box;
        })(), ' Paid'),
        button('✕', () => (($('shiftBox').typed = true), (open.without ||= Boolean(b.auto)), open.breaks.splice(i, 1), ownBreaks()), { 'aria-label': `Take out break ${i + 1}` })),
    ),
  );
  $('breakChips').replaceChildren(...[15, 30, 45, 60].map((n) => button(`+${n} min`, () => (($('shiftBox').typed = true), open.breaks.push({ minutes: n, ...(paid && { paid: true }) }), ownBreaks()))));
  sumShift();
}

/** The shift as the box says it, or `{error, field}`. */
function shiftTyped() {
  const f = $('shiftForm').elements;
  if (!f.startDate.value) return { error: 'Choose the day the shift started.', field: f.startDate };
  if (!f.startTime.value) return { error: 'Enter the time the shift started, like 9:00.', field: f.startTime };
  const start = typed(f.startDate.value, f.startTime.value, open.was?.start);
  const atWork = open.was && !open.was.end;
  if (!f.endTime.value && !(atWork && !f.endDate.value)) return { error: 'Enter the time the shift ended, like 17:00.', field: f.endTime };
  const end = f.endTime.value ? typed(f.endDate.value || f.startDate.value, f.endTime.value, open.was?.end, start) : null;
  if (end && minuteOf(end) < minuteOf(start)) return { error: 'The shift ends before it starts. Change the day or the time it ended.', field: f.endTime };
  if (!end && minuteOf(start) > now() / 6e4) return { error: 'This start is still to come. Choose an earlier time.', field: f.startTime };
  if (end && minuteOf(end) - minuteOf(start) > 7 * 1440) return { error: 'This shift is longer than a week. Check the day it ended.', field: f.endDate };
  if (open.breaks.some((b) => !Number.isInteger(b.minutes) || b.minutes > 2880)) return { error: 'Enter each break in whole minutes, like 30.', field: $('breaks').querySelector('input') };
  const going = open.was?.break_from ? { break_from: open.was.break_from, break_paid: open.was.break_paid } : {};
  const own = open.breaks.filter((b) => b.minutes > 0).map(({ paid, ...b }) => ({ ...b, ...(paid && { paid: true }) }));
  // An end given here is one like any other. The job's own break is in the box already, from ownBreaks.
  const cut = end ? ended({ start, breaks: own, ...going }, end, undefined, true) : { breaks: fitted(own, start) };
  const breaks = cut.breaks ?? [];
  const unpaid = breaks.reduce((n, b) => n + (b.paid ? 0 : b.minutes), 0);
  if (end && unpaid > minuteOf(end) - minuteOf(start)) return { error: 'The breaks are longer than the shift.', field: $('breaks').querySelector('input') ?? f.endTime };
  const rate = f.rate.value.trim() ? centsOf(f.rate.value, say.digits, say.point) : 0;
  if (rate === null) return { error: `Enter the pay per hour as a number, like ${say.typed(say.digits ? 1550 : 1500)}.`, field: f.rate };
  const extra = f.extra.value.trim() ? centsOf(f.extra.value, say.digits, say.point) : 0;
  if (extra === null) return { error: `Enter the extras as a number, like ${say.typed(say.digits ? 2000 : 500)}.`, field: f.extra };
  const same = f.job.value === open.was?.job || (open.rated && f.job.value === open.job);
  const terms = patched((same ? open.terms : jobOf(f.job.value)?.terms) ?? {}, { rate: rate || null });
  const shift = { job: f.job.value, start, end, breaks: breaks.length ? breaks : null, terms: Object.keys(terms).length ? terms : null, extra: extra || null, note: f.note.value.trim() || null };
  if (end && open.was?.break_from) Object.assign(shift, { break_from: null, break_paid: null });
  if (!end && open.was?.break_from && minuteOf(open.was.break_from) < minuteOf(start)) return { error: 'The break going on now began before this start.', field: f.startTime };
  return { shift, cut: breaks.reduce((n, b) => n + b.minutes, 0) < own.reduce((n, b) => n + b.minutes, 0) };
}

function sumShift() {
  const f = $('shiftForm').elements;
  const { shift, error, cut } = shiftTyped();
  const nights = f.startDate.value && f.endDate.value ? dayNumber(f.endDate.value) - dayNumber(f.startDate.value) : 0;
  $('endHint').textContent = nights === 1 ? `Ends the next day, ${say.weekday(f.endDate.value)}. The whole shift counts on the day it starts.` : open.was && !open.was.end && !f.endTime.value ? 'Still at work. Enter an end to clock out.' : '';
  if (error) return void ($('shiftSum').textContent = '');
  const made = { ...patched(shift, {}), id: open.id ?? 'new', ...(!shift.end && open.was?.break_from && { break_from: open.was.break_from, break_paid: open.was.break_paid }) };
  const row = ledger([...shifts.filter((s) => s.id !== open.id), made], { weekStart: settings.week_start, now: now() }).find((r) => r.shift === made);
  const passed = shift.end && row.raw - (dayNumber(dateIn(shift.end)) - dayNumber(dateIn(shift.start))) * 1440 - (toMinutes(shift.end) - toMinutes(shift.start));
  $('shiftSum').replaceChildren(
    h('b', {}, `${hm(row.minutes)} worked`),
    row.cents ? ` · ${say.money(row.cents)}` : '',
    row.over ? ` · ${hm(row.over)} overtime` : '',
    ...(passed ? [h('small', {}, `The clocks went ${passed > 0 ? 'back' : 'forward'} during this shift: ${hm(Math.abs(passed))} ${passed > 0 ? 'more' : 'less'} than the clock says.`)] : []),
    ...(cut ? [h('small', {}, 'Only the part of a break inside the shift is taken off.')] : []),
    ...(row.shared ? [h('small', { class: 'warn' }, clashWords(row))] : []),
  );
}
const toMinutes = (time) => Number(time.slice(11, 13)) * 60 + Number(time.slice(14, 16));

$('shiftForm').addEventListener('input', (e) => {
  const f = $('shiftForm').elements;
  if (e.target === f.job) {
    const terms = f.job.value === open.was?.job ? open.terms : jobOf(f.job.value)?.terms;
    f.rate.value = terms?.rate ? say.typed(terms.rate) : '';
  }
  // The end follows: moved to another day with the start, and to the next day when its time is before the start's.
  if (f.endTime.value && f.startDate.value && f.startTime.value) {
    if (e.target === f.startDate) {
      const nights = open.lastStart && f.endDate.value ? dayNumber(f.endDate.value) - dayNumber(open.lastStart) : 0;
      f.endDate.value = addDays(f.startDate.value, Math.max(0, nights));
    }
    if (e.target === f.endTime || e.target === f.startTime) {
      if (!f.endDate.value) f.endDate.value = f.startDate.value;
      const nights = dayNumber(f.endDate.value) - dayNumber(f.startDate.value);
      if (nights === 0 && f.endTime.value < f.startTime.value) f.endDate.value = addDays(f.startDate.value, 1);
      else if (nights === 1 && f.endTime.value > f.startTime.value) f.endDate.value = f.startDate.value;
    }
  }
  if (f.startDate.value) open.lastStart = f.startDate.value;
  if ([f.job, f.startDate, f.startTime, f.endDate, f.endTime].includes(e.target)) ownBreaks();
  else sumShift();
});
$('shiftForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const { shift, error, field } = shiftTyped();
  if (error) return fail($('shiftForm'), error, field);
  if (!shift.job) {
    if (!settings.id) saveSettings({});
    shift.job = store.create('job', { name: 'Work', ink: 0 });
  }
  if (open.id) {
    const was = shifts.find((s) => s.id === open.id) ?? open.was;
    // Only what was changed here is sent, so a change made meanwhile on another device stays.
    const patch = Object.fromEntries(Object.entries(shift).filter(([key, value]) => JSON.stringify(value ?? null) !== JSON.stringify(open.was[key] ?? null)));
    if (Object.keys(patch).length) change(was, patch, 'Shift saved.');
  } else {
    const made = store.create('shift', shift);
    toast('Shift added.', () => store.remove('shift', made));
    show(dateIn(shift.start));
  }
  done($('shiftBox'));
});
/** Brings a day into the timesheet, so that what was just added is seen. */
function show(date) {
  const { from, to } = range();
  if (date < from || date > to) {
    if (mode === 'dates') mode = 'period';
    day = date;
  }
  render();
}
$('deleteShift').onclick = () => {
  const was = shifts.find((s) => s.id === open.id);
  done($('shiftBox'));
  if (was) removeAll([was]);
};
$('copyShift').onclick = () => {
  const { id } = open;
  done($('shiftBox'));
  openShift(id, true);
};

// ---- another time than now ----

let when = null; // what the box asks for: `{shift, job}`

function askWhen(shift, suggested, job) {
  when = { shift, job };
  const f = $('whenForm').elements;
  fail($('whenForm'), '');
  $('whenTitle').textContent = shift ? 'When did you stop?' : 'When did you start?';
  $('whenForm').querySelector('.primary').textContent = shift ? 'Clock out then' : 'Clock in then';
  const time = timeAt(now());
  const agos = [5, 10, 15, 20, 30, 45, 60, 90].filter((n) => !shift || minuteOf(later(time, -n)) >= minuteOf(shift.start));
  $('agos').replaceChildren(...agos.map((n) => button([h('b', {}, `${n} min ago`), h('span', {}, say.time(later(time, -n)))], () => pickWhen(later(timeAt(now()), -n)))));
  const guess = suggested ?? time;
  [f.date.value, f.time.value] = [dateIn(guess), clockIn(guess)];
  warnWhen();
  openBox($('whenBox'));
}
/** Says beside the time chosen what it would count twice. */
function warnWhen() {
  const f = $('whenForm').elements;
  let row = {};
  if (f.date.value && f.time.value) {
    const time = typed(f.date.value, f.time.value, undefined, when.shift?.start);
    const made = when.shift ? { ...when.shift, ...ended(when.shift, time, jobOf(when.shift.job)) } : { id: 'new', job: when.job, start: time };
    row = ledger([...shifts.filter((s) => s.id !== made.id), patched(made, {})], { now: now() }).find((r) => r.shift.id === made.id) ?? {};
  }
  $('whenWarn').textContent = clashWords(row);
}
$('whenForm').addEventListener('input', warnWhen);
function pickWhen(time) {
  const { shift, job } = when;
  done($('whenBox'));
  punch(() => (shift ? clockOut(shift, time) : clockInto(job, time)));
}
$('whenForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const form = e.target;
  const f = form.elements;
  if (!f.date.value) return fail(form, 'Choose a day.', f.date);
  if (!f.time.value) return fail(form, 'Enter a time, like 9:00.', f.time);
  const time = typed(f.date.value, f.time.value, undefined, when.shift?.start);
  if (minuteOf(time) > now() / 6e4) return fail(form, 'That time is still to come. Choose an earlier one.', f.time);
  if (when.shift && minuteOf(time) < minuteOf(when.shift.start)) return fail(form, `You clocked in at ${say.time(when.shift.start)} on ${say.day(dateIn(when.shift.start))}. Choose a later time.`, f.time);
  pickWhen(time);
});

// ---- jobs ----

let job = null; // the job in the box

function termsInWords(j) {
  const t = j.terms ?? {};
  return [
    t.rate ? `${say.money(t.rate)} an hour` : 'No pay set',
    j.auto_break && `${j.auto_break} min break taken off`,
    j.paid_breaks && 'breaks are paid',
    (t.day_limit || t.week_limit) && `overtime after ${[t.day_limit && `${hm(t.day_limit)} a day`, t.week_limit && `${hm(t.week_limit)} a week`].filter(Boolean).join(' or ')}`,
    t.round && `rounded to ${t.step} min`,
  ].filter(Boolean).join(DOT);
}

function drawJobs() {
  const shown = jobs.filter((j) => !j.hidden);
  const hidden = jobs.filter((j) => j.hidden);
  const item = (j) =>
    h('button', { type: 'button', class: 'jobItem', key: `edit ${j.id}`, onclick: () => openJob(j.id) },
      h('i', { class: `dot ink${j.ink ?? 0}` }), h('span', { class: 'what' }, h('b', {}, j.name), h('small', {}, termsInWords(j))), h('span', { class: 'more', 'aria-hidden': 'true' }, '›'));
  $('jobList').replaceChildren(
    h('div', { class: 'block' }, h('h2', {}, 'Jobs'),
      ...(shown.length ? shown.map(item) : [h('p', { class: 'muted' }, 'No jobs yet. A job has a name and what an hour of it pays.')]),
      button('Add job', () => openJob(), { class: shown.length ? '' : 'primary', key: 'addJob', disabled: !store.ready() })),
    hidden.length ? h('details', { class: 'block' }, h('summary', {}, `Hidden jobs (${hidden.length})`), ...hidden.map(item)) : '',
  );
  const f = $('settings').elements;
  if (!$('settings').contains(document.activeElement)) {
    f.period.value = settings.period;
    f.period_start.value = settings.period_start;
    fill(f.week_start, [1, 0, 6, 2, 3, 4, 5].map((n) => [String(n), say.weekday(addDays('2026-01-04', n))]), String(settings.week_start));
    const names = new Intl.DisplayNames(undefined, { type: 'currency' });
    fill(f.currency, [...new Set([settings.currency, ...Object.keys(CURRENCIES)])].sort().map((c) => [c, `${c}, ${names.of(c)}`]), settings.currency);
  }
  $('startBox').hidden = ['week', 'halfmonth'].includes(settings.period);
  $('periodNow').textContent = `Now: ${say.range(periodOf(settings.period, today(), at()))}`;
}
$('settings').addEventListener('change', (e) => {
  const { name, value } = e.target;
  if (!value) return;
  saveSettings({ [name]: name === 'week_start' ? Number(value) : value });
  day = null;
});

const hoursOf = (text) => {
  const t = text.trim().replace(',', '.');
  if (!t) return null;
  const n = /^\d{1,3}:[0-5]\d$/.test(t) ? Number(t.split(':')[0]) * 60 + Number(t.split(':')[1]) : /^\d{1,3}(\.\d+)?$/.test(t) ? Math.round(Number(t) * 60) : NaN;
  return n;
};

function openJob(id) {
  job = jobs.find((j) => j.id === id) ?? null;
  const form = $('jobForm');
  const f = form.elements;
  form.reset();
  fail(form, '');
  const t = job?.terms ?? {};
  $('jobTitle').textContent = job ? 'Change job' : 'Add job';
  f.name.value = job?.name ?? '';
  f.rate.value = t.rate ? say.typed(t.rate) : '';
  f.auto_break.value = job?.auto_break ?? '';
  f.auto_after.value = job?.auto_after ? String(job.auto_after / 60) : '';
  f.paid_breaks.checked = Boolean(job?.paid_breaks);
  f.day_limit.value = t.day_limit ? String(t.day_limit / 60) : '';
  f.week_limit.value = t.week_limit ? String(t.week_limit / 60) : '';
  f.over.value = t.over ? String(t.over / 100) : '';
  f.round.value = t.round ?? '';
  f.step.value = String(t.step ?? 15);
  f.way.value = t.way ?? 'nearest';
  const [breaks, overtime, rounding] = all('details', form);
  breaks.open = Boolean(job?.auto_break || job?.paid_breaks);
  overtime.open = Boolean(t.day_limit || t.week_limit);
  rounding.open = Boolean(t.round);
  const free = [0, 1, 2, 3, 4, 5].find((n) => !jobs.some((j) => (j.ink ?? 0) === n)) ?? 0;
  $('inks').replaceChildren(
    ...['Purple', 'Red', 'Green', 'Blue', 'Brown', 'Grey'].map((name, n) => {
      const radio = h('input', { type: 'radio', name: 'ink', value: String(n) });
      radio.checked = n === (job ? (job.ink ?? 0) : free);
      return h('label', { class: `ink${n}` }, radio, h('span', { class: 'hide' }, name), h('i', { class: 'dot' }));
    }),
  );
  $('hideJob').hidden = !job;
  $('hideJob').textContent = job?.hidden ? 'Show job again' : 'Hide job';
  drawAlso();
  openBox($('jobBox'));
}
const inPeriod = () => (job ? within(rows, periodOf(settings.period, today(), at())).filter((r) => r.shift.job === job.id).map((r) => r.shift) : []);
function jobTyped() {
  const f = $('jobForm').elements;
  const wrong = (error, field) => ({ error, field });
  if (!f.name.value.trim()) return wrong('Give the job a name, like Harbour Café.', f.name);
  const rate = f.rate.value.trim() ? centsOf(f.rate.value, say.digits, say.point) : 0;
  if (rate === null) return wrong(`Enter the pay per hour as a number, like ${say.typed(say.digits ? 1550 : 1500)}.`, f.rate);
  const auto = f.auto_break.value.trim();
  if (auto && !(/^\d+$/.test(auto) && Number(auto) >= 1 && Number(auto) <= 480)) return wrong('Enter the break in whole minutes, like 30.', f.auto_break);
  const [after, dayLimit, weekLimit] = [f.auto_after, f.day_limit, f.week_limit].map((el) => hoursOf(el.value));
  if (Number.isNaN(after) || after > 1440) return wrong('Enter hours, like 6 or 5.5.', f.auto_after);
  if (Number.isNaN(dayLimit) || dayLimit > 1440) return wrong('Enter hours of a day, like 8 or 7.5.', f.day_limit);
  if (Number.isNaN(weekLimit) || weekLimit > 10080) return wrong('Enter hours of a week, like 40.', f.week_limit);
  const times = f.over.value.trim().replace(',', '.');
  if (times && !(/^\d{1,2}(\.\d{1,2})?$/.test(times) && Number(times) >= 1 && Number(times) <= 10)) return wrong('Enter how many times the rate overtime pays, like 1.5.', f.over);
  const limits = dayLimit || weekLimit;
  const terms = {
    ...(rate && { rate }),
    ...(dayLimit && { day_limit: dayLimit }),
    ...(weekLimit && { week_limit: weekLimit }),
    ...(limits && { over: Math.round(Number(times || 1.5) * 100) }),
    ...(f.round.value && { round: f.round.value, step: Number(f.step.value), way: f.way.value }),
  };
  return {
    data: {
      name: f.name.value.trim(),
      ink: Number(f.ink.value),
      terms: Object.keys(terms).length ? terms : null,
      auto_break: auto ? Number(auto) : null,
      auto_after: auto && after ? after : null,
      paid_breaks: f.paid_breaks.checked || null,
    },
  };
}
const sorted = (o) => JSON.stringify(Object.entries(o ?? {}).sort());
/** A new way of paying is for shifts from now on; the ones of this pay period take it too only when asked. */
function drawAlso() {
  const n = inPeriod().length;
  const { data } = jobTyped();
  const differs = data && sorted(data.terms) !== sorted(job?.terms);
  $('alsoBox').hidden = !n || !differs;
  $('alsoBox').querySelector('span').textContent = `Also pay ${n === 1 ? 'the 1 shift' : `the ${n} shifts`} of this pay period this way`;
}
$('jobForm').addEventListener('input', drawAlso);
$('jobForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const { data, error, field } = jobTyped();
  if (error) return fail(e.target, error, field);
  const also = !$('alsoBox').hidden && e.target.elements.also.checked ? inPeriod() : [];
  if (!settings.id) saveSettings({});
  if (job) {
    const was = job;
    const back = Object.fromEntries(Object.keys(data).map((key) => [key, was[key] ?? null]));
    store.patch('job', was.id, data);
    // A shift running now takes the job's pay when it had none, as after the first tap of all.
    const now = running().filter((s) => s.job === was.id && !s.terms && !also.some((a) => a.id === s.id));
    for (const s of [...also, ...now]) store.patch('shift', s.id, { terms: data.terms });
    toast('Job saved.', () => {
      store.patch('job', was.id, back);
      for (const s of [...also, ...now]) store.patch('shift', s.id, { terms: s.terms ?? null });
    });
  } else {
    const made = store.create('job', data);
    toast('Job added.', () => store.remove('job', made));
  }
  done($('jobBox'));
});
$('hideJob').onclick = () => {
  const { id, hidden, name } = job;
  store.patch('job', id, { hidden: hidden ? null : true });
  toast(hidden ? `${name} is shown again.` : `${name} is hidden. Its shifts stay.`, () => store.patch('job', id, { hidden: hidden ? true : null }));
  done($('jobBox'));
};

// ---- sharing ----

const canSend = (file) => {
  try {
    return Boolean(navigator.canShare?.({ files: [file] }));
  } catch {
    return false;
  }
};
const about = () => ({ range: range(), jobName, say, currency: settings.currency, pay: $('withPay').checked });
const csvFile = () => new File([timesheetCsv(shownRows(), about())], `${fileName('hours', only ? jobName(only) : '', range().from, 'to', range().to)}.csv`, { type: 'text/csv' });

function drawShare() {
  $('shareTwice').hidden = !shownRows().some((row) => row.shared);
  $('preview').textContent = timesheetText(shownRows(), about());
  $('sendFile').hidden = !canSend(csvFile());
}
$('share').onclick = () => {
  $('shareBox').querySelector('.error').textContent = '';
  drawShare();
  openBox($('shareBox'));
};
$('withPay').onchange = drawShare;
async function copy(text, box) {
  try {
    await navigator.clipboard.writeText(text);
    done(box);
    toast('Copied. Paste it into a message.');
  } catch {
    box.querySelector('.error').textContent = 'This browser did not allow copying. Hold the text to select it instead.';
  }
}
$('copyText').onclick = () => copy(timesheetText(shownRows(), about()), $('shareBox'));
$('sendFile').onclick = async () => {
  try {
    await navigator.share({ files: [csvFile()] });
  } catch (error) {
    if (error.name !== 'AbortError') $('shareBox').querySelector('.error').textContent = 'The file could not be sent from here. Save it instead.';
  }
};
$('saveFile').onclick = () => {
  const file = csvFile();
  const url = URL.createObjectURL(file);
  const link = h('a', { href: url, download: file.name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  done($('shareBox'));
  toast(`${file.name} is saved with your downloads.`);
};

/** Prints a page of its own, not the app. Its title is the name a saved PDF gets. */
function print(title, ...parts) {
  $('paper').replaceChildren(...parts);
  $('paper').hidden = false;
  const was = document.title;
  document.title = title;
  addEventListener('afterprint', () => ((document.title = was), ($('paper').hidden = true)), { once: true });
  window.print();
}
$('printSheet').onclick = () => {
  const list = shownRows().filter((r) => r.shift.end);
  const pay = $('withPay').checked;
  const sum = sumOf(list);
  done($('shareBox'));
  const line = (tag, cells) => h('tr', {}, cells.filter((c) => c !== null).map((c) => h(tag, {}, c)));
  print(
    fileName('hours', range().from, 'to', range().to),
    h('h1', {}, 'Timesheet'),
    h('p', {}, say.range(range())),
    h('table', {},
      h('thead', {}, line('th', ['Day', 'Job', 'Start', 'End', 'Break', 'Worked', pay ? 'Pay' : null])),
      h('tbody', {}, list.map((r) => line('td', [say.day(r.date), [jobName(r.shift.job), r.shift.note && h('small', {}, r.shift.note)].filter(Boolean).reduce((el, c) => (el.append(c), el), h('span')), say.time(r.shift.start), `${say.time(r.shift.end)}${dateIn(r.shift.end) === r.date ? '' : `, ${say.day(dateIn(r.shift.end))}`}`, r.unpaid ? hm(r.unpaid) : '', `${hm(r.minutes)}${r.over ? ` (${hm(r.over)} overtime)` : ''}`, pay ? say.money(r.cents) : null]))),
      h('tfoot', {}, line('td', ['Total', '', '', '', hm(sum.unpaid), hm(sum.minutes), pay ? say.money(sum.cents) : null]))),
  );
};

// ---- invoice drafts: made here from the shifts shown, or written by the owner's agent ----

let invoice = null;
const drafts = () => store.all('invoice').sort((a, b) => b.created - a.created);
const stateWords = { same: 'Agrees with your shifts.', changed: 'Your shifts of these days say something else now. Draft it again, or check it.', sum: 'Its lines do not add up to its total.' };

function drawInvoices() {
  const list = drafts();
  $('invoices').replaceChildren(
    ...(list.length
      ? [h('div', { class: 'block' }, h('h2', {}, 'Invoice drafts'),
          ...list.map((r) => {
            const state = invoiceState(r.data, rows);
            return h('button', { type: 'button', class: 'jobItem', key: `invoice ${r.id}`, onclick: () => openInvoice(r.id) },
              h('span', { class: 'what' }, h('b', {}, r.data.client?.split('\n')[0] || r.data.number || 'Invoice'), h('small', {}, say.range(r.data)), state !== 'same' && h('small', { class: 'warn' }, stateWords[state])),
              h('span', { class: 'sum' }, h('b', {}, say.money(r.data.total))));
          }))]
      : []),
  );
}
$('makeInvoice').onclick = () => {
  const list = shownRows();
  const lines = invoiceLines(list, { jobName, say });
  if (find) return void ($('shareBox').querySelector('.error').textContent = 'Clear the search first: an invoice is for whole days.');
  if (!lines.some((line) => line.cents)) return void ($('shareBox').querySelector('.error').textContent = 'These shifts have no pay yet. Give the job its pay per hour first.');
  const last = drafts()[0]?.data;
  const id = store.create('invoice', { ...range(), ...(only && { job: only }), lines, total: lines.reduce((n, l) => n + l.cents, 0), ...(last?.sender && { sender: last.sender }), ...(only && last?.job === only && last.client && { client: last.client }) });
  done($('shareBox'));
  openInvoice(id);
};
function openInvoice(id) {
  const record = store.get('invoice', id);
  if (!record) return;
  invoice = { id: record.id, ...record.data };
  const f = $('invoiceForm').elements;
  fail($('invoiceForm'), '');
  for (const name of ['number', 'sender', 'client', 'note']) f[name].value = invoice[name] ?? '';
  const state = invoiceState(invoice, rows);
  $('invoiceState').className = `state ${state}`;
  $('invoiceState').textContent = `${say.range(invoice)}. ${stateWords[state]}`;
  $('invoiceLines').replaceChildren(
    ...[...invoice.lines, { text: 'Total', cents: invoice.total }].map((l) => h('li', {}, h('span', { class: 'text' }, l.text), h('span', {}, l.minutes ? `${hm(l.minutes)}\u00a0h` : ''), h('b', {}, say.money(l.cents)))),
  );
  openBox($('invoiceBox'));
}
/** Saves what was typed on the draft and gives the draft as it is now. */
function saveInvoice() {
  const f = $('invoiceForm').elements;
  const patch = Object.fromEntries(['number', 'sender', 'client', 'note'].map((name) => [name, f[name].value.trim() || null]).filter(([name, v]) => v !== (invoice[name] ?? null)));
  if (Object.keys(patch).length) store.patch('invoice', invoice.id, patch);
  return patched(invoice, patch);
}
$('invoiceForm').addEventListener('submit', (e) => {
  e.preventDefault();
  saveInvoice();
  done($('invoiceBox'));
  toast('Draft saved.');
});
$('copyInvoice').onclick = () => copy(invoiceText(saveInvoice(), say), $('invoiceBox'));
$('printInvoice').onclick = () => {
  const it = saveInvoice();
  done($('invoiceBox'));
  print(
    fileName('invoice', it.number ?? it.from),
    h('h1', {}, `Invoice ${it.number ?? ''}`),
    h('div', { class: 'who' }, h('p', {}, it.sender ?? ''), h('p', {}, it.client ?? '')),
    h('p', {}, `Work done ${say.range(it)}`),
    h('table', {},
      h('thead', {}, h('tr', {}, h('th', {}, 'Work'), h('th', {}, 'Hours'), h('th', {}, 'Amount'))),
      h('tbody', {}, it.lines.map((l) => h('tr', {}, h('td', {}, l.text), h('td', {}, l.minutes ? hm(l.minutes) : ''), h('td', {}, say.money(l.cents))))),
      h('tfoot', {}, h('tr', {}, h('td', {}, 'Total'), h('td', {}), h('td', {}, say.money(it.total))))),
    h('p', { class: 'after' }, it.note ?? ''),
  );
};
$('deleteInvoice').onclick = () => {
  const { id, ...data } = invoice;
  store.remove('invoice', id);
  done($('invoiceBox'));
  toast('Draft deleted.', () => store.create('invoice', data));
};

// ---- everything else that is pressed ----

for (const el of all('[data-tab]')) el.onclick = () => ((tab = el.dataset.tab), (picked = null), render(), scrollTo(0, 0));
$('before').onclick = () => ((day = stepped(kindOfRange(), range(), -1, at()).from), render());
$('after').onclick = () => ((day = stepped(kindOfRange(), range(), 1, at()).from), render());
$('mode').onchange = (e) => {
  if (e.target.value === 'dates') dates = range();
  mode = e.target.value;
  render();
};
for (const id of ['from', 'to'])
  $(id).onchange = () => {
    const [from, to] = [$('from').value, $('to').value];
    if (from && to) dates = from <= to ? { from, to } : id === 'from' ? { from, to: from } : { from: to, to };
    render();
    if (dates) [$('from').value, $('to').value] = [dates.from, dates.to];
  };
$('only').onchange = (e) => ((only = e.target.value), render());
$('find').oninput = (e) => ((find = e.target.value.trim()), render());
$('add').onclick = () => openShift();
$('select').onclick = () => ((picked = picked ? null : new Set()), render());
wide.addEventListener('change', render);

// ---- what Handroll and the browser say ----

handroll.on('change', () => store.load());
handroll.on('auth-required', () => ((signedOut = true), render()));
handroll.on('write-failed', (error) => store.refused(error));
handroll.on('queue', ({ count: n }) => {
  queued = n;
  if (!n) store.emptied();
  render();
});
addEventListener('online', () => (checkClock(), store.drain()));
addEventListener('offline', () => ((checked = false), render()));
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return void (checked = false);
  render();
  checkClock();
  store.drain();
});
// The screen shows whole minutes, so it is drawn again as each one begins.
(function tick() {
  setTimeout(() => (document.visibilityState === 'visible' && render(), tick()), 60_050 - (now() % 60_000));
})();

render();
store.load();
checkClock();
handroll.queue.count().then((n) => ((queued = n), render()));
