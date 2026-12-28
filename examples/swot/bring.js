// Bringing in a deck somebody has already: a file from Anki, or lines of questions and answers. It is read on the device
// and looked at first; then its pictures and sounds are sent, and its cards, up to a hundred in a record.
import { UnreadableFile, readAnki } from './anki.js';
import { upload } from './edit.js';
import { LOOSE, packed } from './model.js';
import { dayFrom } from './schedule.js';
import { cardsFromLines, filesIn, plain, sameness } from './text.js';
import { button, cardsOf, count, h, say, toast, wrong } from './ui.js';

/** Handroll takes 120 changes a minute; the rest are for what else the person does meanwhile. */
const A_MINUTE = 100;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const sent = [];
/** Waits until another change fits in the minute. */
async function room(slow) {
  for (;;) {
    while (sent[0] < Date.now() - 60_000) sent.shift();
    if (sent.length < A_MINUTE) return sent.push(Date.now());
    slow();
    await wait(1000);
  }
}
/** Sends one change, waiting out a minute that others filled. */
async function patiently(work, slow) {
  for (let tries = 0; ; tries++) {
    await room(slow);
    try {
      return await work();
    } catch (error) {
      if (error.status !== 429 || tries > 3) throw error;
      slow();
      await wait(20_000);
    }
  }
}

/** What a file holds, whichever kind it is. */
async function readFile(file, progress) {
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  if (head[0] === 0x50 && head[1] === 0x4b) return readAnki(file, { progress });
  const text = await file.text();
  if (text.includes('\u0000') || file.size > 20_000_000) throw new UnreadableFile(`Swot cannot read “${file.name}”. ${/\.(apkg|colpkg)$/i.test(file.name) ? 'It is damaged, or did not download whole: export it again. ' : ''}Swot reads .apkg and .colpkg files from Anki, and text or CSV files with a question and an answer on each line.`);
  const { cards, left } = cardsFromLines(text);
  if (!cards.length) throw new UnreadableFile('There are no cards in this file. Each line needs a question, then a tab or a comma, then its answer.');
  const deck = file.name.replace(/\.\w+$/, '') || 'Brought in';
  return {
    cards: cards.map((c) => ({ key: `line:${crypto.randomUUID()}`, deck, front: c.front.slice(0, 20_000), back: c.back.slice(0, 20_000) })),
    decks: [deck],
    dated: 0,
    due: 0,
    pictures: 0,
    sounds: 0,
    left: { drawn: 0, blank: left },
  };
}

let work = null; // the file being looked at or brought in: it goes on when the person looks at another screen

export function bring(app) {
  const { model, store } = app;
  const draw = () => app.at() === 'bring' && app.render();
  const step = (next) => {
    work = next;
    draw();
  };

  async function choose(file) {
    if (!file) return;
    step({ is: 'reading', read: 0 });
    try {
      const found = await readFile(file, async (read) => {
        if (work) work.read = read;
        draw();
        await wait(0);
      });
      // A deck the person deleted is not one they have: its cards may come in again.
      const gone = new Set(model.gone.map((d) => d.id));
      const here = new Set(store.list('pack').flatMap((r) => r.data.cards.filter((c) => !gone.has(c.deck ?? r.data.deck)).map((c) => c.key)));
      const said = new Set(model.cards.map((c) => `${model.deckOf.get(c.deck).name}\n${c.same}`));
      const fresh = found.cards.filter((c) => !here.has(c.key) && !said.has(`${c.deck}\n${sameness(c.front)}\n${sameness(c.back)}`));
      step({ is: 'look', file, found, fresh, dates: true });
    } catch (error) {
      if (!(error instanceof UnreadableFile)) console.warn(error);
      step({ is: 'failed', why: error instanceof UnreadableFile ? error.message : 'This file could not be read. It may not have downloaded whole.' });
    }
  }

  async function go() {
    const { found, fresh, dates, file } = work;
    const job = { is: 'bringing', done: 0, all: fresh.length, stop: false, slow: false };
    step(job);
    const made = [];
    let missing = 0;
    const slow = () => {
      job.slow = true;
      draw();
    };
    try {
      const decks = new Map(model.decks.filter((d) => d.id !== LOOSE).map((d) => [d.name, d.id]));
      const cards = fresh.map((c) => (dates ? c : { ...c, start: undefined, state: undefined }));
      for (const pack of packed(cards)) {
        if (job.stop) break;
        if (!decks.has(pack.deck)) {
          const { id } = await patiently(() => store.create('deck', { name: pack.deck.slice(0, 80), ink: store.list('deck').length % 6 }), slow);
          decks.set(pack.deck, id);
          made.push(id);
        }
        const ids = new Map();
        for (const name of pack.files) {
          if (job.stop) break;
          const [use] = pack.cards.flatMap((c) => filesIn(c.front, c.back)).filter((f) => f.id === name);
          try {
            const blob = await found.media(name);
            if (blob) ids.set(name, await patiently(() => upload(blob, 'pack'), slow));
            else missing++;
          } catch (error) {
            if (!error.status || error.status === 422 || error.status === 413) missing++; // one picture that cannot be read is no reason to stop
            else throw error;
          }
          job.slow = false;
          job.file = use.kind;
          draw();
        }
        if (job.stop) break;
        // A mark whose file could not be sent goes; a side left empty by that says so.
        const side = (text) => {
          const out = filesIn(text).reduce((t, f) => t.replace(f.mark, () => (ids.has(f.id) ? `[${f.kind}:${ids.get(f.id)}]` : '')), text).trim();
          return out || '(a picture or sound that was not in the file)';
        };
        const data = {
          source: file.name.slice(0, 200),
          deck: decks.get(pack.deck),
          cards: pack.cards.map(({ key, front, back, start, paused }) => ({ key, front: side(front).slice(0, 20_000), back: side(back).slice(0, 20_000), ...(start && { start }), ...(paused && dates && { state: 'paused' }) })),
          files: [...ids.values()],
        };
        const { id } = await patiently(() => store.create('pack', data), slow);
        made.push(id);
        job.done += pack.cards.length;
        job.slow = false;
        draw();
      }
      step({ is: 'done', done: job.done, all: job.all, stopped: job.stop, missing, made });
    } catch (error) {
      console.warn(error);
      step({ is: 'done', done: job.done, all: job.all, why: wrong(error), missing, made });
    }
  }

  async function takeOut(made) {
    step(null);
    try {
      for (const id of made.toReversed()) if (store.get(id)) await patiently(() => store.remove(id), () => {});
      toast('Taken out again.');
    } catch (error) {
      toast(wrong(error));
    }
  }

  const input = h('input', { type: 'file', hidden: true, onchange: (e) => choose(e.target.files[0]) });
  const chooser = (label, attributes) => [input, button(label, () => input.click(), attributes)];

  if (!work || work.is === 'failed')
    return {
      title: 'Bring in a deck',
      body: [
        work && h('p', { class: 'strip ink', role: 'alert' }, work.why),
        h('p', {}, 'You see what is in a file before anything is saved.'),
        h('div', { class: 'slab violet' }, h('b', {}, 'From Anki'), h('span', {}, 'In Anki, open the deck’s menu, choose Export, and keep “scheduling” on to bring your dates along. Swot reads the .apkg file, with its pictures and sounds.')),
        h('div', { class: 'slab plain' }, h('b', {}, 'From anywhere else'), h('span', {}, 'A text or CSV file with a question and an answer on each line, as Quizlet and spreadsheets export.')),
      ],
      bar: chooser(work ? 'Choose another file' : 'Choose a file', { class: 'go' }),
    };

  if (work.is === 'reading') return { title: 'Bring in a deck', body: [h('p', { role: 'status' }, work.read ? `Reading… ${cardsOf(work.read)} so far.` : 'Reading the file…')] };

  if (work.is === 'look') {
    const { found, fresh, dates } = work;
    const had = found.cards.length - fresh.length;
    const with_ = [found.pictures && count(found.pictures, 'picture', 'pictures'), found.sounds && count(found.sounds, 'sound', 'sounds')].filter(Boolean).join(' and ');
    const today = app.today();
    const dated = fresh.filter((c) => c.start).length;
    const due = fresh.filter((c) => c.start && dayFrom(c.start.due) <= today).length;
    const shown = [0, 0.4, 0.8].map((at) => fresh[Math.floor(at * fresh.length)]).filter((c, i, list) => c && list.indexOf(c) === i);
    const files = (text) => {
      const kinds = filesIn(text).map((f) => (f.kind === 'picture' ? '[picture]' : '[sound]'));
      return [plain(text), ...kinds].filter(Boolean).join(' ');
    };
    return {
      title: fresh.length ? `${cardsOf(fresh.length)} to bring in` : 'You have all of these',
      body: [
        h(
          'ul',
          { class: 'look' },
          h('li', {}, found.decks.length === 1 ? `One deck: ${found.decks[0]}` : `${say(found.decks.length)} decks: ${found.decks.slice(0, 4).join(', ')}${found.decks.length > 4 ? ' and more' : ''}`),
          with_ && h('li', {}, `With ${with_}`),
          had > 0 && h('li', {}, `${cardsOf(had)} you have already ${had === 1 ? 'is' : 'are'} left as ${had === 1 ? 'it is' : 'they are'}`),
          found.left.drawn > 0 && h('li', {}, `Not brought in: ${cardsOf(found.left.drawn)} that hide parts of a picture`),
          found.left.blank > 0 && h('li', {}, `Not brought in: ${cardsOf(found.left.blank)} with an empty side`),
        ),
        dated > 0 &&
          h(
            'label',
            { class: 'strip plain check' },
            h('input', { type: 'checkbox', checked: dates, onchange: (e) => (work.dates = e.target.checked) }),
            h('span', {}, `Keep the dates of ${cardsOf(dated)}. ${due ? `${say(due)} ${due === 1 ? 'is' : 'are'} due by today.` : ''}`),
          ),
        shown.length > 0 && h('h3', {}, 'Some of them'),
        h('ul', { class: 'cards' }, shown.map((c) => h('li', {}, h('div', { class: 'slab pink', dir: 'auto' }, h('strong', {}, files(c.front).slice(0, 200)), h('span', {}, files(c.back).slice(0, 200)))))),
      ],
      bar: fresh.length ? [button('Not now', () => step(null)), button(`Bring in ${say(fresh.length)}`, go, { class: 'go' })] : button('Choose another file', () => step(null), { class: 'go' }),
    };
  }

  if (work.is === 'bringing') {
    const job = work;
    const bar = h('i');
    bar.style.transform = `scaleX(${job.done / job.all})`;
    return {
      title: 'Bringing them in',
      body: [
        h('div', { class: 'track meter' }, bar),
        h('p', { role: 'status' }, `${say(job.done)} of ${cardsOf(job.all)}.`),
        h('p', {}, job.slow ? 'Handroll takes so many changes a minute, so this waits a little and goes on by itself.' : 'Keep Swot open until it is done. You can study meanwhile.'),
      ],
      bar: button(job.stop ? 'Stopping…' : 'Stop here', () => ((job.stop = true), draw()), { disabled: job.stop }),
    };
  }

  const { done, all, why, missing, made, stopped } = work;
  return {
    title: done === all ? `${cardsOf(done)} are in` : `${say(done)} of ${cardsOf(all)} are in`,
    body: [
      why && h('p', { class: 'strip ink', role: 'alert' }, why),
      (stopped || why) && h('p', {}, 'Choose the same file again to bring in the rest. What is here already is left as it is.'),
      missing > 0 && h('p', {}, `${count(missing, 'picture or sound', 'pictures and sounds')} could not be brought in.`),
      made.length > 0 && button('Take them out again', () => takeOut(made)),
    ],
    bar: button('See your decks', () => ((work = null), app.go('')), { class: 'go' }),
  };
}
