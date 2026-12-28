// The page for the grown-up: what to practise first, how the tables stand, what was practised when, and the settings. It
// says only what the answers show: a fact nobody asked is "not asked yet", and nothing is a percentage.
import { DAYS, GAPS, HIGHEST, LOWEST, MISSED, factId, inPlay, isRight, isSewn, pairOf, standing } from './facts.js';
import { asUrl, print } from './art.js';
import { el, many, times } from './cloth.js';

const HAND = 'tablecloth.left';
const WEAKEST = 8;
const DAYS_SHOWN = 10;
const PACES = [4, 6, 10, 20];
const number = new Intl.NumberFormat('en', { maximumFractionDigits: 1 });
const DAY = 864e5;

const dated = (day, today) => {
  const ago = today - day;
  if (ago <= 1 && ago >= 0) return ago ? 'yesterday' : 'today';
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', ...(Math.abs(ago) > 300 && { year: 'numeric' }) }).format(day * DAY);
};
const middle = (list) => [...list].sort((x, y) => x - y)[Math.floor(list.length / 2)];

/**
 * The facts to practise, weakest first: those not known the last time they were first asked on a day, then those that have
 * been missed lately. A fact with nothing against it is not among them.
 */
export function weakest(states, facts) {
  return facts
    .map((id) => ({ id, s: standing(states, id) }))
    .filter(({ s }) => s.asked && s.lately.includes(false))
    .map((one) => ({ ...one, known: one.s.lately.filter(Boolean).length / one.s.lately.length, now: one.s.step > 0 }))
    .sort((x, y) => x.now - y.now || x.known - y.known || x.s.right / x.s.asked - y.s.right / y.s.asked || (middle(y.s.times) ?? 99) - (middle(x.s.times) ?? 99));
}

/** Rounds by the day they were on, newest first. */
export function byDay(rounds) {
  const days = new Map();
  for (const { day, answers } of rounds) {
    const one = days.get(day) ?? { day, rounds: 0, answers: 0, right: 0 };
    one.rounds++;
    one.answers += answers.length;
    one.right += answers.filter(isRight).length;
    days.set(day, one);
  }
  return [...days.values()].sort((x, y) => y.day - x.day);
}

/** Whether the "done" key is on the left, on this phone. */
export function leftHanded() {
  try {
    return localStorage.getItem(HAND) === '1';
  } catch {
    return false;
  }
}

export function makeGrown(page, { store, states, today, sound, leave, hand }) {
  const section = (title, ...parts) => el('section', {}, el('h2', { textContent: title }), ...parts);
  const p = (text, className = '') => el('p', { textContent: text, className });

  const name = el('input', { id: 'set-name', maxLength: 30, autocomplete: 'off', enterKeyHint: 'done' });
  const note = el('textarea', { id: 'set-note', maxLength: 140, rows: 2, enterKeyHint: 'done' });
  const field = (label, input, help) => el('div', { className: 'field' }, el('label', { textContent: label, htmlFor: input.id }), input, p(help, 'help'));
  /** A choice of a few, as one row of buttons. */
  const choice = (title, options, pick) => {
    const id = `choice-${title.replace(/\W+/g, '-')}`;
    const row = el('div', { className: 'choice' });
    row.role = 'group';
    row.setAttribute('aria-labelledby', id);
    row.append(
      ...options.map(([value, text]) => {
        const button = el('button', { type: 'button', textContent: text, onclick: () => pick(value) });
        button.dataset.value = value;
        return button;
      }),
    );
    const show = (value) => {
      for (const button of row.children) button.ariaPressed = `${button.dataset.value === String(value)}`;
    };
    return { node: el('div', { className: 'field' }, el('h3', { id, textContent: title }), row), show };
  };

  const pace = choice('By heart means an answer within', PACES.map((s) => [s, `${s} seconds`]), (value) => store.set({ by_heart_seconds: value }));
  const far = choice('The cloth goes to', [[10, '10 × 10'], [12, '12 × 12']], (value) => store.set({ upto: value }));
  const side = choice('The “done” key is on the', [[1, 'Left'], [0, 'Right']], (value) => {
    try {
      localStorage.setItem(HAND, String(value));
    } catch {}
    hand(!!value);
    side.show(value);
  });
  const sounds = choice('Sounds', [[1, 'On'], [0, 'Off']], (value) => {
    sound.effectsOn = !!value;
    sounds.show(value);
    if (value) sound.play('yes');
  });

  // What is typed is kept at each pause and when the field is left. A field nobody has typed in since shows what is kept,
  // also with the cursor in it: a note an agent wrote meanwhile is seen, and leaving the field writes nothing over it.
  const typed = new Set();
  const fields = [[name, 'name'], [note, 'note']];
  const written = (input) => input.value.replace(/\s+/g, ' ').trim();
  for (const [input, key] of fields) {
    let timer = 0;
    const save = () => {
      clearTimeout(timer);
      if (typed.delete(input) && written(input) !== store.settings()[key]) store.set({ [key]: written(input) });
    };
    input.addEventListener('input', () => {
      typed.add(input);
      clearTimeout(timer);
      timer = setTimeout(save, 800);
    });
    input.addEventListener('change', save);
    input.addEventListener('blur', save);
    addEventListener('pagehide', save);
  }

  const sync = el('div', { id: 'sync' });
  const weak = el('div');
  const tables = el('div', { className: 'tables' });
  const past = el('div');
  const back = el('button', { type: 'button', id: 'grown-close', textContent: 'Back', ariaLabel: 'Back to the cloth', onclick: leave });
  page.append(
    el('header', {}, el('h1', { textContent: 'For grown-ups' }), back),
    sync,
    el(
      'div',
      { className: 'columns' },
      el('div', {}, section('To practise', weak), section('Practised', past)),
      el('div', {}, section('Tables', p('Tick the tables to practise.', 'help'), tables)),
      el(
        'div',
        {},
        section(
          'Settings',
          field('Child’s first name', name, 'Shown over the cloth.'),
          field('A note on the first screen', note, 'A few words, such as “Granny wants to hear your sevens”. It stays until you empty it.'),
          far.node,
          pace.node,
          el('p', { className: 'help', textContent: 'No clock is shown. A child who types slowly needs longer.' }),
          sounds.node,
          side.node,
          p('Sounds and the “done” key are for this phone only.', 'help'),
        ),
        section(
          'How it works',
          p(`A fact counts as known on a day when its first answer that day is right and quick. Known on ${DAYS} different days, it is sewn on.`),
          p(`A fact missed when it is first asked in a round comes back later in that round. The next day begins with the missed facts, those waiting longest first. A round starts with up to ${MISSED} of them. Any more follow when there is room, in that round or a later one.`),
          p(`A known fact comes back after ${GAPS.join(', ').replace(/, (\d+)$/, ' and then $1')} days, or later when others go first. New ones come when there is room.`),
          p('A square that is sewn on stays, also when the fact is missed later. You see it under “To practise”, and it is asked again.'),
          p('6 × 7 and 7 × 6 are one fact. It is asked both ways and fills both squares.'),
          p('Your agent can read every answer. Ask it what to practise, or have it choose tables or write the note.'),
        ),
      ),
    ),
  );

  function drawSync() {
    const { rounds, settings } = store.unsent();
    const { signedOut, refused, full, failed, read } = store.state;
    const parts = [];
    const waits = [rounds && many(rounds, 'round'), settings && 'a change to the settings'].filter(Boolean).join(' and ');
    if (signedOut) {
      parts.push(p('This phone is signed out of Handroll. Playing goes on, and what is new stays on this phone until you sign in.'));
      parts.push(el('p', {}, el('a', { href: '/install', textContent: 'Sign in again' })));
    }
    if (refused) parts.push(p(`Handroll did not take something: ${refused}`));
    if (waits) parts.push(p(`Only on this phone so far: ${waits}.${signedOut ? '' : full ? ` Sent when there is room. ${full}` : ' Sent as soon as Handroll can be reached.'}`));
    if (failed && !read) parts.push(p('What was practised before could not be read. This page shows only what this phone has.'));
    if (!store.keeps()) parts.push(p('This browser keeps nothing between visits. A round counts once it is finished and sent. Do not close the app in the middle of one.'));
    sync.replaceChildren(...parts);
    sync.hidden = !parts.length;
  }

  function drawWeak(now, settings) {
    const day = today();
    const facts = inPlay(settings.tables, settings.upto);
    const list = weakest(now, facts);
    if (!facts.some((id) => standing(now, id).asked))
      return weak.replaceChildren(p(store.state.read ? 'Nothing has been asked yet. After the first round, the facts to help with are here.' : 'What was practised is not here yet.'));
    if (!list.length) return weak.replaceChildren(p('Nothing is weak now: every fact asked was known the last times it came.'));
    const rows = list.slice(0, WEAKEST).map(({ id, s }) => {
      const [a, b] = pairOf(id);
      const right = `Right ${number.format(s.right)} of ${many(s.asked, 'time')}`;
      const last = `${s.times.length ? `About ${number.format(Math.ceil(middle(s.times) * 10) / 10)}\u00a0s, last` : 'Last'} asked ${dated(s.last, day)}`;
      return el(
        'li',
        {},
        el('b', { textContent: times(a, b) }),
        el('span', {}, el('span', { textContent: right }), el('em', { textContent: last }), ...(isSewn(s) && !s.step ? [el('em', { textContent: 'Sewn on, but missed lately' })] : [])),
      );
    });
    weak.replaceChildren(el('ol', { className: 'weak' }, ...rows), ...(list.length > WEAKEST ? [p(`And ${number.format(list.length - WEAKEST)} more.`, 'help')] : []));
  }

  // The rows stay the same elements: one drawn anew under a finger would lose the tap.
  const rows = Array.from({ length: HIGHEST - LOWEST + 1 }, (_, i) => {
    const t = i + LOWEST;
    const input = el('input', { type: 'checkbox', id: `table-${t}` });
    input.addEventListener('change', () => {
      // None is no choice: the last one stays.
      if (input.checked || store.settings().tables.length > 1) store.set({ [`table:${t}`]: input.checked });
      else input.checked = true;
    });
    const swatch = el('i');
    swatch.style.backgroundImage = `url("${asUrl(print(t, false))}")`;
    const says = el('span');
    const bar = el('span', { className: 'bar' });
    bar.ariaHidden = 'true';
    const row = el('label', { htmlFor: input.id }, input, swatch, el('span', { className: 'about' }, el('b', { textContent: `${t} times` }), says, bar));
    tables.append(row);
    return { t, row, input, says, bar };
  });

  function drawTables(now, settings) {
    for (const { t, row, input, says, bar } of rows) {
      row.hidden = t > settings.upto;
      input.checked = settings.tables.includes(t);
      const all = rows.filter((one) => one.t <= settings.upto).map((one) => standing(now, factId(t, one.t)));
      const sewn = all.filter(isSewn).length;
      const fresh = all.filter((s) => !s.asked).length;
      const rest = all.length - sewn - fresh;
      says.textContent =
        fresh === all.length ? 'not asked yet' : [`${sewn} of ${all.length} sewn on`, rest && `${rest} on the way`, fresh && `${fresh} not asked yet`].filter(Boolean).join(', ');
      bar.replaceChildren(...all.map((s) => el('i', { className: isSewn(s) ? 'sewn' : s.days ? 'part' : s.asked ? 'met' : '' })));
    }
  }

  function drawPast() {
    const day = today();
    const days = byDay(store.rounds());
    if (!days.length) return past.replaceChildren(p(store.state.read ? 'No round yet.' : 'What was practised is not here yet.'));
    const rows = days.slice(0, DAYS_SHOWN).map((one) => {
      const when = dated(one.day, day);
      return el('li', {}, el('b', { textContent: when[0].toUpperCase() + when.slice(1) }), el('span', { textContent: `${many(one.rounds, 'round')}: ${number.format(one.right)} of ${number.format(one.answers)} right` }));
    });
    past.replaceChildren(el('ul', { className: 'past' }, ...rows), ...(store.going?.answers.length && !store.going.over ? [p('A round is still going on. It is saved when it ends, or the next day.', 'help')] : []), ...(days.length > DAYS_SHOWN ? [p(`${many(days.length, 'day')} in all.`, 'help')] : []));
  }

  return {
    draw() {
      const settings = store.settings();
      const now = states();
      drawSync();
      drawWeak(now, settings);
      drawTables(now, settings);
      drawPast();
      // Left alone where it says the same, so that a space just typed stays.
      for (const [input, key] of fields) if (!typed.has(input) && written(input) !== settings[key]) input.value = settings[key];
      pace.show(settings.byHeart);
      far.show(settings.upto);
      side.show(leftHanded() ? 1 : 0);
      sounds.show(sound.effectsOn ? 1 : 0);
    },
  };
}
