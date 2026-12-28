// Going through the cards: show the answer, say how it went, next. Two taps a card.
import { AGAIN, EASY, GOOD, HARD, NEW, next, pick, waits } from './schedule.js';
import { partsOf } from './text.js';
import { INKS } from './model.js';
import { $, button, cardsOf, dayWords, h, hush, icon, playFirst, say, sideOf, toast, weekday } from './ui.js';
import { sourceOf } from './edit.js';

const GRADES = [
  [AGAIN, 'Again', 'missed'],
  [HARD, 'Hard', ''],
  [GOOD, 'Good', 'good'],
  [EASY, 'Easy', ''],
];
/** A second tap this soon after the first is the same tap: it neither rates a card nor shows an answer. */
const SAME_TAP = 280;

/** Starts a round over a deck, or over all of them. `practise` repeats cards and writes nothing down. */
export function study(app, { deck = null, practise = false, eager = false, only = null }) {
  const { store, model } = app;
  let current = null;
  let shown = false;
  let tappedAt = 0;
  let given = []; // the grades of this round, for its last screen
  let left = 0;
  let over = false;
  const round = practise ? shuffle(only ? only.map((id) => model.byId.get(id)).filter(Boolean) : model.again(deck, app.today())) : null;
  const wrongs = new Set();
  const seen = new Set(); // the cards of this round
  const steps = []; // of practice, to go back

  function look() {
    if (practise) {
      left = round.length;
      return round[0] ?? null;
    }
    const now = model.plan({ at: app.now(), day: app.today(), all: app.allToday(), deck, quick: true, eager: eager ? deck : null });
    left = now.total;
    return pick(now, app.now(), given.length);
  }

  function turn() {
    current = look();
    shown = false;
    draw();
  }

  function show() {
    if (shown || !current || Date.now() - tappedAt < SAME_TAP) return;
    tappedAt = Date.now();
    shown = true;
    draw();
    const answer = $('view').querySelector('.answer');
    answer.scrollIntoView({ block: 'nearest' });
    playFirst(answer);
  }

  function rate(grade) {
    if (!shown || !current || Date.now() - tappedAt < SAME_TAP) return;
    tappedAt = Date.now();
    if (practise) {
      steps.push({ round: [...round], given: [...given], wrongs: new Set(wrongs) });
      const card = round.shift();
      seen.add(card.id);
      if (grade === AGAIN) {
        wrongs.add(card.id);
        round.splice(Math.min(round.length, 6), 0, card);
      } else given.push(grade);
      return turn();
    }
    const at = app.now();
    const day = app.today();
    store.answer(day, { card: current.id, n: current.card.count, grade, at });
    current.card = { ...next(current.card, grade, at, day), lastAt: at };
    given.push(grade);
    seen.add(current.id);
    if (grade === AGAIN) wrongs.add(current.id);
    turn();
  }

  function stepBack() {
    const before = steps.pop();
    if (!before) return;
    round.splice(0, round.length, ...before.round);
    given = before.given;
    wrongs.clear();
    for (const id of before.wrongs) wrongs.add(id);
    over = false;
    turn();
  }

  function takeBack() {
    if (practise) return stepBack();
    const answer = store.takeBack(app.today());
    if (!answer) return;
    given.pop();
    over = false;
    model.refresh();
    current = model.byId.get(answer.card) ?? null;
    shown = false;
    if (!current) return turn();
    look();
    draw();
    toast('Taken back. Answer it again.');
  }

  const close = () => (given.length || history.length < 2 ? app.go('') : history.back());

  function draw() {
    hush();
    if (!current) return finish();
    const { card } = current;
    const name = model.deckOf.get(current.deck)?.name ?? '';
    const state = practise ? 'Practice' : card.phase === NEW ? 'New' : card.misses >= 4 ? `Missed ${say(card.misses)} times` : '';
    const done = practise ? given.length : given.length;
    const track = h('i');
    track.style.transform = `scaleX(${done / Math.max(1, done + left)})`;
    const question = h('article', { class: `card question ${shown ? '' : 'alone'}`, tabindex: -1, 'aria-label': 'Question' }, h('header', { class: INKS[model.deckOf.get(current.deck)?.ink] }, h('span', {}, name), h('span', {}, state)), sideOf(current.front));
    const source = shown && sourceOf(app, current);
    const answer = shown && h('article', { class: 'card answer', tabindex: -1, 'aria-label': 'Answer' }, h('header', {}, h('span', {}, 'Answer')), sideOf(current.back), source);
    const times = shown && !practise && waits(card, app.now(), app.today());
    const grade = ([value, label, look], i) => button([label, times && h('small', { class: 'num' }, times[i])], () => rate(value), { class: look, 'data-grade': value });
    $('view').replaceChildren(
      h(
        'section',
        { class: 'study', 'aria-label': practise ? 'Practice' : 'Study' },
        h('div', { class: 'run' }, button(icon('close'), close, { class: 'bare', 'aria-label': 'Stop' }), h('div', { class: 'track' }, track), h('span', { class: 'left num', role: 'status' }, say(left), h('span', { class: 'hide' }, ' left'))),
        h('div', { class: 'pile', onclick: (e) => !e.target.closest('button') && show() }, question, answer),
        h(
          'div',
          { class: 'hand' },
          h(
            'div',
            { class: 'row' },
            button([icon('undo'), 'Undo'], takeBack, { class: 'bare', disabled: practise ? !steps.length : !store.canTakeBack(app.today()) }),
            practise && h('span', { class: 'small' }, 'No dates move.'),
            button([icon('pen'), 'Fix card'], () => app.edit(current.id), { class: 'bare' }),
          ),
          !shown && button('Show answer', show, { class: 'go show' }),
          shown && !practise && h('div', { class: 'grades', role: 'group', 'aria-label': 'How did it go?' }, GRADES.map(grade)),
          shown && practise && h('div', { class: 'grades two', role: 'group', 'aria-label': 'Did you know it?' }, button('Not yet', () => rate(AGAIN), { class: 'missed' }), button('Got it', () => rate(GOOD), { class: 'good' })),
        ),
      ),
    );
    // The words just turned up are read out, and the next key goes to them and not to the top of the page.
    if (!document.querySelector('dialog[open]')) (answer || question).focus({ preventScroll: true });
    if (!shown && partsOf(current.front).some((p) => p.sound)) playFirst(question);
  }

  function finish() {
    over = true;
    const day = app.today();
    const known = practise ? given.length - wrongs.size : given.filter((g) => g !== AGAIN).length;
    const now = model.plan({ at: app.now(), day, all: app.allToday() });
    const soon = model.coming(day, now);
    const first = soon.findIndex((n) => n > 0);
    const others = now.total;
    const repeat = (ids) => () => app.repeat(deck, ids);
    const lines = [];
    if (given.length) lines.push(practise ? `${cardsOf(given.length)} repeated, ${say(known)} known at once. Their dates are as they were.` : `${say(given.length)} ${given.length === 1 ? 'answer' : 'answers'}, ${say(known)} remembered.`);
    else lines.push(deck ? 'Nothing is due in this deck.' : 'Nothing is due now.');
    if (now.behind && !app.allToday()) lines.push(`${say(now.behind.waiting)} still wait from earlier days. ${now.behind.until === null ? '' : `At this pace they are cleared ${dayWords(now.behind.until, day)}.`}`);
    else if (first >= 0) lines.push(`Next: ${cardsOf(soon[first])} ${dayWords(day + 1 + first, day)}.`);
    $('view').replaceChildren(
      h(
        'section',
        { class: 'study' },
        h('div', { class: 'finish', tabindex: -1 }, h('h2', { class: 'count' }, given.length ? 'Done.' : 'All clear.'), lines.map((l) => h('p', {}, l)), week(soon, day)),
        h(
          'div',
          { class: 'hand' },
          h(
            'div',
            { class: 'row' },
            button([icon('undo'), 'Undo'], takeBack, { class: 'bare', disabled: practise ? !steps.length : !store.canTakeBack(day) }),
            wrongs.size > 0 && wrongs.size < seen.size && button(`${say(wrongs.size)} missed`, repeat([...wrongs])),
            seen.size > 0 && button('Practise again', repeat([...seen])),
          ),
          deck && others > 0 ? button(`Study ${say(others)} more`, () => app.go('study'), { class: 'go show' }) : button('Finish', () => app.go(''), { class: 'go show' }),
        ),
      ),
    );
    $('view').querySelector('.finish').focus({ preventScroll: true });
    if (given.length && !practise) app.sessionDone();
  }

  const keys = (e) => {
    if (document.querySelector('dialog[open]') || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    if (e.key === 'Escape') close();
    else if (e.key === 'z') takeBack();
    else if ((e.key === ' ' || e.key === 'Enter') && current && !(e.target.closest?.('button') && e.key === 'Enter')) {
      e.preventDefault();
      if (shown) rate(GOOD);
      else show();
    } else if (/^[1-4]$/.test(e.key) && shown) rate(practise ? (e.key === '1' ? AGAIN : GOOD) : Number(e.key));
  };
  document.addEventListener('keydown', keys);
  turn();
  return {
    /** Something changed underneath: the card asked now stays, unless it is gone or was answered on another device. */
    changed() {
      if (over) return practise ? null : (current = look()) && turn();
      const fresh = model.byId.get(current?.id);
      if (!fresh || fresh.state === 'paused') return practise && fresh ? null : (practise && round.shift(), turn());
      const answered = fresh.card.count !== current.card.count && !practise;
      const same = fresh.front === current.front && fresh.back === current.back;
      current = fresh;
      if (practise) round[0] = fresh;
      if (answered) return turn();
      look();
      if (!same) draw();
    },
    end() {
      hush();
      document.removeEventListener('keydown', keys);
    },
  };
}

/** The cards of the next seven days, a bar for each. */
export function week(counts, day) {
  const most = Math.max(...counts, 1);
  if (!counts.some(Boolean)) return null;
  const bars = counts.map((n, i) => {
    const bar = h('i');
    bar.style.height = `${(n / most) * 4.5}rem`;
    return h('li', {}, h('b', { class: 'num' }, n ? say(n) : ''), bar, h('span', {}, weekday(day + 1 + i)));
  });
  return h('div', {}, h('h2', { class: 'sub' }, 'The next seven days'), h('ol', { class: 'week' }, bars));
}

function shuffle(cards) {
  const list = [...cards];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}
