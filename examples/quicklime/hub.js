// The menu: the puzzles, the worlds and the book, and the cards that open over the game. Everything a record holds goes into the
// page as text, and a puzzle or a world that something else wrote is checked before it can be opened.
import { puzzleWrong, worldWrong, build } from './build.js';
import { read, unpack } from './cells.js';
import { HEIGHT, WIDTH, loadEngine } from './engine.js';
import { PATIENCE, createGame, ends, readLog, strokes } from './game.js';
import { CHAPTERS, PUZZLES } from './puzzles.js';
import { all, countFound, dropWorld, handroll, hasFound, isMine, keep, keepWorld, learn, leftWorld, leftWorlds, load, loadNamed, nameOf, readBook, solves, who, whoIsIt } from './store.js';
import { SOURCE } from './sim.wasm.js';
import { FINDS, NUMBER, SUBSTANCES, TRAY } from './substances.js';
import { STARTERS } from './worlds.js';

const $ = (id) => document.getElementById(id);
const number = new Intl.NumberFormat();

/** An element with properties and children. */
export function el(tag, props = {}, ...children) {
  const made = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (name.startsWith('on')) made.addEventListener(name.slice(2), value);
    else if (name in made && name !== 'list') made[name] = value;
    else made.setAttribute(name, value);
  }
  made.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
  return made;
}

/** A square of grains between two colours, as a picture's address. */
export function paper([a, b]) {
  const canvas = el('canvas', { width: 11, height: 11 });
  const ctx = canvas.getContext('2d');
  const [from, to] = [a, b].map((c) => [1, 3, 5].map((n) => parseInt(c.slice(n, n + 2), 16)));
  for (let i = 0; i < 121; i++) {
    let n = Math.imul(i + 1, 0x9e3779b1);
    n = Math.imul(n ^ (n >>> 15), 0x85ebca6b);
    const part = ((n ^ (n >>> 13)) & 255) / 255;
    ctx.fillStyle = `rgb(${from.map((f, c) => Math.round(f + (to[c] - f) * part)).join(' ')})`;
    ctx.fillRect(i % 11, (i / 11) | 0, 1, 1);
  }
  return canvas.toDataURL();
}

export function createHub(app) {
  const page = $('page');
  const card = $('card');
  let showing = '';
  /** What the records hold, read when the menu opens. Null until the first answer. */
  let worlds = null;
  let puzzles = null;
  let answers = [];
  let failed = false;

  // ---- small pictures ----
  // They are drawn by a simulation of their own, a few at a time, so that the menu opens at once and the game is untouched.
  let second;
  let third;
  const spare = async () => (second ??= await loadEngine());
  let queue = [];
  let drawing = false;
  function picture(canvas, world) {
    queue.push({ canvas, world });
    if (!drawing) void drawAll();
  }
  async function drawAll() {
    drawing = true;
    const engine = await spare();
    while (queue.length) {
      const { canvas, world } = queue.shift();
      try {
        if (world.cells) unpack(engine, await read(world.cells));
        else build(engine, world.build);
        engine.paint();
        const image = new ImageData(WIDTH, HEIGHT);
        image.data.set(engine.pixels);
        for (let i = 3; i < image.data.length; i += 4) image.data[i] = 255;
        canvas.getContext('2d').putImageData(image, 0, 0);
      } catch {
        // The tile stays dark; opening it says what is wrong.
      }
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    drawing = false;
  }

  // ---- the proof of an agent's puzzle ----
  /** What is known of each: { [id]: { version, wrong: string[], proved: boolean } }. */
  const checks = loadNamed('checks');
  /** A verdict holds for one version of the puzzle, and of the simulation that played it. */
  const mark = (record) => `${record.version} ${SOURCE}`;
  const checked = (record) => (checks[record.id]?.version === mark(record) ? checks[record.id] : null);
  let proving = false;

  /** Plays a puzzle's own answer, or two seconds of nothing, without holding the page up. */
  async function prove(record) {
    const puzzle = record.data;
    const wrong = puzzleWrong(puzzle);
    let proved = false;
    if (!wrong.length) {
      third ??= await loadEngine();
      const engine = third;
      const run = async (answer, until) => {
        const game = createGame(engine, puzzle);
        const pen = strokes(answer);
        while (!game.solved && game.ticks < until) {
          const from = performance.now();
          while (!game.solved && game.ticks < until && performance.now() - from < 8) game.tick(pen(game.ticks));
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
        return game;
      };
      if ((await run([], 120)).solved) wrong.push('It is solved before anything is poured. Make a goal that is not met at the start');
      else if (puzzle.answer?.length) {
        const game = await run(puzzle.answer, ends(puzzle.answer) + PATIENCE);
        proved = game.solved;
        if (!proved)
          wrong.push(
            `Its answer does not solve it. ${Math.round(PATIENCE / 60)} seconds after the last stroke: ${game
              .goals()
              .map((g, i) => `goals[${i}] has ${Math.round(g.now)}, and wants ${g.least !== undefined ? `at least ${g.least}` : g.most !== undefined ? `at most ${g.most}` : g.hotter !== undefined ? `${g.hotter} °C or hotter` : `${g.colder} °C or colder`}`)
              .join('; ')}`,
          );
      }
    }
    checks[record.id] = { version: mark(record), wrong, proved };
    keep('checks', checks);
  }
  async function proveAll() {
    // The menu reads the records again and again, and one round of proofs takes in what it has found.
    if (proving) return;
    proving = true;
    for (let record; (record = (puzzles ?? []).find((r) => !checked(r))); ) {
      await prove(record);
      late();
    }
    proving = false;
  }

  // ---- the pages ----

  // What is on the page may be under a thumb when the records arrive, or be aimed at. So as long as the menu is open a tile stays
  // the same element in the same place: what changes is written into it, what is new comes in below, and what is gone stays, dim.
  /** By what each stands for: the id of a puzzle or of a world. */
  const tiles = new Map();
  /** Brings the page that is showing up to date without moving any of it. Each page sets its own. */
  let renew = () => {};
  const late = () => !$('hub').hidden && renew();
  /** Writes into a part of a tile. On the page it keeps the height it has: a longer text would push down what is below. */
  function write(part, { textContent, label = '', className = '' }) {
    if (part.textContent !== textContent) {
      if (part.isConnected) part.style.height = `${part.offsetHeight}px`;
      part.textContent = textContent;
    }
    part.className = className;
    if (label) part.setAttribute('aria-label', label);
  }
  /** Fills a grid. An entry is `{ id, world, mark, name, small, act }`, and its picture is drawn again when `mark` is another. */
  function fill(grid, entries, gone = () => 'gone') {
    for (const { id, world, mark = '', name, small, act } of entries) {
      let tile = tiles.get(id);
      if (!tile) {
        tile = { canvas: el('canvas', { width: WIDTH, height: HEIGHT, 'aria-hidden': 'true' }), name: el('b'), small: el('small') };
        const { canvas, name: title, small: under } = tile;
        tile.button = el('button', { type: 'button', className: 'tile', onclick: () => tiles.get(id).act() }, canvas, title, under);
        tiles.set(id, tile);
      }
      write(tile.name, { textContent: name });
      write(tile.small, small);
      tile.act = act;
      tile.button.disabled = false;
      if (tile.mark !== mark) picture(tile.canvas, world);
      tile.mark = mark;
      if (!tile.button.parentNode) grid.append(tile.button);
    }
    const here = new Set(entries.map((e) => e.id));
    for (const [id, { button, small }] of tiles) {
      if (button.parentNode !== grid || here.has(id)) continue;
      button.disabled = true;
      write(small, { textContent: gone(id) });
    }
  }
  /** What stands last on a page, with nothing in it to press. It never gets shorter: a page scrolled to its end would slide. */
  function endWith(part, ...children) {
    if (part.isConnected) part.style.minHeight = `${part.offsetHeight}px`;
    part.replaceChildren(...children.filter(Boolean));
  }
  const wrongCard = (name, wrong, by) =>
    el('div', { className: 'wide wrong' }, el('div', {}, el('b', { textContent: `${name || 'Without a name'} cannot be opened` }), ...wrong.slice(0, 4).map((w) => el('p', { textContent: w })), el('p', { textContent: `Written by ${by}. Tell your agent, and it can put this right.` })));

  function dots(id, par) {
    const known = solves(id);
    const got = [!!known, !!known && !!par && known.least <= par, !!known && known.ways.length > 1];
    const words = ['solved', 'with little', 'in two ways'].filter((_, i) => got[i]);
    return { className: 'dots', label: words.length ? words.join(', ') : 'not solved yet', textContent: got.map((g) => (g ? '●' : '○')).join('') };
  }

  const start = (next) => {
    const go = () => {
      card.close();
      close();
      void app.play(next);
    };
    if (!app.unkept) return go();
    open2(
      el('h2', { textContent: 'It would be lost' }),
      el('p', { textContent: 'This device has no room to keep what you changed in the world you are in. Save it first, for everyone in this app.' }),
      stack(
        el('button', {
          type: 'button',
          className: 'main',
          textContent: 'Save it first',
          onclick() {
            close();
            void save();
          },
        }),
        el('button', { type: 'button', textContent: 'Lose it and go on', onclick: go }),
      ),
    );
  };

  const pages = {
    puzzles() {
      const solved = el('span');
      const chapters = CHAPTERS.map(() => el('div', { className: 'grid' }));
      const agents = el('div', { className: 'grid' });
      const end = el('div', { className: 'last' });
      renew = () => {
        solved.textContent = `${PUZZLES.filter((p) => solves(p.id)).length} of ${PUZZLES.length} solved.`;
        chapters.forEach((grid, n) => fill(grid, PUZZLES.filter((p) => p.chapter === n).map((p) => ({ id: p.id, world: p, name: p.name, small: dots(p.id, p.par), act: () => start({ puzzle: p }) }))));
        const known = (puzzles ?? []).filter(checked);
        const more = (puzzles ?? []).length - known.length;
        fill(
          agents,
          known.filter((r) => !checked(r).wrong.length).map((r) => ({ id: r.id, world: r.data, mark: r.version, name: r.data.name, small: { textContent: checked(r).proved ? 'Its answer works' : 'No answer given' }, act: () => start({ puzzle: { ...r.data, id: r.id } }) })),
          (id) => (puzzles?.some((r) => r.id === id && !checked(r)) ? 'checking' : 'gone'),
        );
        endWith(end, more && el('p', { className: 'wide', textContent: `Checking ${more}…` }), ...known.filter((r) => checked(r).wrong.length).map((r) => wrongCard(r.data.name, checked(r).wrong, nameOf(r))));
      };
      return [
        ...CHAPTERS.flatMap(({ name, about }, n) => [
          el('h2', { textContent: name }),
          n ? el('p', { textContent: about }) : el('p', {}, `${about}. Three marks each: solved, with little, and in two ways.`, el('br'), solved),
          chapters[n],
        ]),
        el('h2', { textContent: 'This device' }),
        el(
          'div',
          { className: 'switches' },
          toggle('Sound', app.sound.effectsOn, (on) => (app.sound.effectsOn = on)),
          ...('vibrate' in navigator ? [toggle('Buzz when a puzzle is solved', load('buzz', true), (on) => keep('buzz', on))] : []),
        ),
        el('h2', { textContent: 'From your agent' }),
        el('p', { textContent: 'Your agent can write a puzzle as a record. It is checked, and its answer played, before you see it here.' }),
        ask('Write me a puzzle for Quicklime about a flooded mine, with an answer that works.'),
        agents,
        end,
      ];
    },
    worlds() {
      const starters = el('div', { className: 'grid' });
      const made = el('div', { className: 'grid' });
      const end = el('div', { className: 'last' });
      renew = () => {
        fill(starters, STARTERS.map((w) => {
          const left = leftWorld(w.id);
          // The words under it have their room from the start: it may be kept a moment after the menu has opened.
          return { id: w.id, world: left ? { cells: left.cells } : w, mark: left?.stamp, name: w.name, small: { textContent: left ? 'changed' : '\u00a0' }, act: () => start({ world: w }) };
        }));
        const saved = (worlds ?? []).map((r) => ({ r, wrong: worldWrong(r.data) }));
        const known = new Set([...(worlds ?? []), ...STARTERS].map((w) => w.id));
        // Until the records are read, a world that is among them cannot be told from one that was deleted.
        const orphans = leftWorlds().filter((id) => !known.has(id) && (worlds || failed || id.includes('~'))).map((id) => {
          const { name, version, cells, stamp, before } = leftWorld(id);
          return { id, world: { cells }, mark: stamp, name, small: { textContent: `only here, ${before ? 'before you began again' : 'as you left it'}` }, act: () => orphanCard({ id, name, version, cells, gone: true }, stamp) };
        });
        fill(made, [...orphans, ...saved.filter((s) => !s.wrong.length).map(({ r }) => ({ id: r.id, world: r.data, mark: r.version, name: r.data.name, small: { textContent: `by ${nameOf(r)}` }, act: () => worldCard(r) }))]);
        const words = failed ? 'The saved worlds could not be read. Try again when you are online.' : !worlds ? 'Reading…' : worlds.length ? '' : 'Nothing saved yet. Play in a world, then tap Save above it.';
        endWith(end, words && el('p', { className: 'state', textContent: words }), ...saved.filter((s) => s.wrong.length).map(({ r, wrong }) => wrongCard(r.data.name, wrong, nameOf(r))));
      };
      return [
        el('h2', { textContent: 'To start from' }),
        el('p', { textContent: 'All 46 substances, and no goal. Each is kept as you leave it, and the round arrow brings it back as it was.' }),
        starters,
        ask('Make me a world for Quicklime: an ants’ nest under a frozen lake.'),
        el('h2', { textContent: 'Saved, or only here' }),
        el('p', { textContent: 'Everyone in this app sees the saved ones. Those only here stay on this device until you save them or throw them away.' }),
        made,
        end,
      ];
    },
    book() {
      const lines = SUBSTANCES.map((s) => ({ s, lines: FINDS.filter((f) => f.who.includes(s.id)) }));
      const order = ['quicklime', ...TRAY.filter((id) => id !== 'quicklime')];
      const count = countFound();
      renew = () => countFound() !== count && show('book', true);
      return [
        el('h2', { textContent: `${count} of ${FINDS.length} found` }),
        el('p', { textContent: 'A line is written when you see it happen.' }),
        ...order.flatMap((id) => {
          const { s, lines: mine } = lines[NUMBER[id]];
          return [kin(id), el('p', { textContent: s.about }), el('ul', { className: 'lines' }, ...mine.map((f) => line(f, id)))];
        }),
      ];
    },
  };
  const kin = (id, more = '') => el('div', { className: 'kin' }, Object.assign(el('i'), { style: `background-image: url(${app.grainOf(id)})` }), el('span', { textContent: SUBSTANCES[NUMBER[id]].name + more }));
  /** A find, or for one still to make, who it is with. */
  function line(f, id) {
    if (hasFound(f.key)) return el('li', { textContent: f.say });
    const other = f.who.find((w) => w !== id);
    return el('li', { className: 'not', textContent: other ? `with ${SUBSTANCES[NUMBER[other]].name.toLowerCase()}: ?` : 'by itself: ?' });
  }
  const toggle = (name, on, act) => el('label', {}, name, el('input', { type: 'checkbox', checked: on, onchange: (e) => act(e.target.checked) }));
  /** A sentence to give one's agent, with a button that copies it. */
  function ask(words) {
    const button = el('button', {
      type: 'button',
      className: 'ink',
      textContent: 'Copy',
      async onclick() {
        try {
          await navigator.clipboard.writeText(words);
          button.textContent = 'Copied';
        } catch {
          button.textContent = 'Select it';
        }
      },
    });
    return el('div', { className: 'wide' }, el('p', { textContent: `Ask your agent: “${words}”` }), button);
  }

  /** After the player's own act on a card: nothing is under a thumb while one is open, so what is gone leaves no gap. */
  const afterwards = () => (card.open && !$('hub').hidden ? show(showing, true) : late());
  /** Gives up a kept world, unless another window has gone on with it meanwhile. */
  function throwAway(id, stamp) {
    if (leftWorld(id)?.stamp === stamp) dropWorld(id);
    afterwards();
  }
  function orphanCard(world, stamp) {
    const drop = () => {
      throwAway(world.id, stamp);
      card.close();
    };
    open2(
      el('h2', { textContent: world.name }),
      el('p', { textContent: 'It is here as you left it. Open it and save it, and everyone in this app has it.' }),
      stack(
        el('button', { type: 'button', className: 'main', textContent: 'Open world', onclick: () => start({ world, yours: true }) }),
        el('button', { type: 'button', textContent: 'Throw it away', onclick: drop }),
        done(),
      ),
    );
  }
  async function restore(event, { id, version }) {
    try {
      await handroll.undo(event);
      await refresh();
      const back = worlds?.find((r) => r.id === id);
      if (back) await app.restored(back, version);
      late();
      card.close();
    } catch (error) {
      open2(el('h2', { textContent: 'Not brought back' }), el('p', { textContent: error.message }), stack(done()));
    }
  }
  function worldCard(record) {
    const left = leftWorld(record.id);
    const again = left && left.version !== record.version;
    const opens = (text, className, yours) =>
      el('button', {
        type: 'button',
        className,
        textContent: text,
        async onclick() {
          const cells = yours ? left.cells : record.data.cells;
          try {
            if (cells) await read(cells);
          } catch (error) {
            return open2(el('h2', { textContent: 'This world cannot be opened' }), el('p', { textContent: error.message }), stack(done()));
          }
          card.close();
          start({ world: { ...record.data, id: record.id, version: record.version, record: isMine(record) ? record.id : undefined }, yours });
        },
      });
    const remove = el('button', {
      type: 'button',
      textContent: 'Delete world',
      async onclick() {
        try {
          const { event_id: event } = await handroll.records.remove(record.id, record.version);
          app.deleted(record.id);
          noted++;
          worlds = worlds?.filter((r) => r.id !== record.id);
          afterwards();
          if (remove.isConnected && card.open) open2(el('h2', { textContent: 'Deleted' }), el('p', { textContent: `“${record.data.name}” is gone.${leftWorld(record.id) ? ' What you changed in it here stays under Worlds.' : ''}` }), stack(event && el('button', { type: 'button', textContent: 'Undo', onclick: () => void restore(event, record) }), done()));
        } catch (error) {
          if (remove.isConnected && card.open) open2(el('h2', { textContent: 'Not deleted' }), el('p', { textContent: error.message }), stack(done()));
        }
        void refresh();
      },
    });
    open2(
      el('h2', { textContent: record.data.name }),
      el('p', { textContent: `Saved by ${nameOf(record)}. ${record.data.say ?? ''}` }),
      left && el('p', { textContent: again ? 'You have changed it here, and it has been saved again since.' : 'You have changed it here since. The round arrow brings it back as it was saved.' }),
      stack(
        opens('Open world', 'main'),
        again && opens('Open it as you left it here', '', true),
        isMine(record) && remove,
        done(),
      ),
    );
  }

  /** A hint stays folded until it is asked for, so that opening the card gives nothing away. */
  const hint = (text) => {
    const button = el('button', { type: 'button', className: 'hint', textContent: 'Give me a hint', onclick: () => button.replaceWith(el('p', { className: 'hint', textContent: text })) });
    return button;
  };
  const stack = (...buttons) => el('div', { className: 'stack' }, ...buttons);
  const done = (text = 'Close') => el('button', { type: 'button', textContent: text, onclick: () => card.close() });
  /** What a card was opened from in the menu, or what took its place there: the keys go on from it when the card closes. */
  let from = null;
  function open2(title, ...parts) {
    title.id = 'card-title';
    if (!card.open) from = document.activeElement;
    card.replaceChildren(title, ...parts.filter(Boolean));
    if (!card.open) card.showModal();
    // The button that was pressed on the card before went with it.
    else if (!card.contains(document.activeElement)) {
      title.tabIndex = -1;
      title.focus();
    }
  }
  card.addEventListener('click', (e) => e.target === card && card.close());
  card.addEventListener('close', () => {
    const lost = () => !card.open && !$('hub').hidden && !$('hub').contains(document.activeElement);
    if (lost()) from?.focus();
    if (lost()) $('hub').querySelector('nav [aria-current]').focus();
  });
  // The loop stands still under a card, so that a puzzle does not go on unseen.
  card.addEventListener('close', () => $('hub').hidden && app.closed());

  function show(name, same = false) {
    const top = same ? page.scrollTop : 0;
    const buttons = () => [...page.querySelectorAll('button')];
    const at = buttons().indexOf(from);
    showing = name;
    queue = [];
    tiles.clear();
    const parts = pages[name]();
    renew();
    page.replaceChildren(...parts);
    page.scrollTop = top;
    if (at >= 0) from = buttons()[at] ?? buttons().at(-1);
    for (const button of $('hub').querySelectorAll('nav button')) button.toggleAttribute('aria-current', button.dataset.page === name);
  }
  for (const button of $('hub').querySelectorAll('nav button')) button.addEventListener('click', () => show(button.dataset.page));
  $('hub-close').addEventListener('click', () => close());
  document.addEventListener('keydown', (e) => e.key === 'Escape' && !card.open && !$('hub').hidden && close());

  /** Has the menu know of a save at once: what it reads now may have left before. */
  let noted = 0;
  function note(record) {
    noted++;
    if (!worlds) return;
    const old = worlds.find((r) => r.id === record.id);
    worlds = [{ ...old, ...(!old && { created_by: whoIsIt() }), ...record }, ...worlds.filter((r) => r !== old)];
    late();
  }
  /** The save over a world that this window sent and has no answer to, for a reload in the middle of it. */
  const SENT = 'quicklime.sent';
  let unsure = null;
  try {
    unsure = JSON.parse(sessionStorage.getItem(SENT));
  } catch {
    // Not allowed, and then a save that a reload cut off is taken for another device's: both are kept.
  }
  function sending(save) {
    try {
      sessionStorage.setItem(SENT, JSON.stringify(save));
    } catch {
      // As above.
    }
  }
  const printOf = (id, { name, cells }) => digest(JSON.stringify([id, name, cells]));
  /** Whether the record is what that save made of it: then this window goes on from there. */
  async function settle(record) {
    if (!unsure || record?.id !== unsure.id || record.version !== unsure.version + 1 || printOf(record.id, record.data) !== unsure.print) return false;
    const { version } = unsure;
    unsure = null;
    await app.arrived(record, version);
    return true;
  }
  async function refresh() {
    await who();
    const at = noted;
    try {
      const read = await Promise.all([all('world'), all('puzzle'), all('solve')]);
      if (at !== noted) return refresh();
      [worlds, puzzles, answers] = read;
      failed = false;
      learn(answers);
      await settle(worlds.find((r) => r.id === unsure?.id));
    } catch {
      failed = true;
    }
    late();
    void proveAll();
  }

  function open(name) {
    $('hub').hidden = false;
    $('play').inert = true;
    app.opened();
    show(name);
    void refresh();
  }
  function close() {
    $('hub').hidden = true;
    $('play').inert = false;
    queue = [];
    page.replaceChildren();
    app.closed();
  }

  handroll.on('change', () => !$('hub').hidden && refresh());
  // ---- what was saved offline and refused ----
  // A world saved over one that another device had saved again is still in the refusal. It is put among the worlds that are only
  // on this device, and told of: one at a time, and never over another card.
  const untold = [];
  /** A short name for a text. A refusal has none of its own, and it can be told more than once, and after a reload. */
  function digest(text) {
    let [a, b] = [0xdeadbeef, 0x41c6ce57];
    for (let i = 0; i < text.length; i++) {
      a = Math.imul(a ^ text.charCodeAt(i), 2654435761);
      b = Math.imul(b ^ text.charCodeAt(i), 1597334677);
    }
    return (a >>> 0).toString(36) + (b >>> 0).toString(36);
  }
  function refuse(error) {
    const { method, path, body } = error.request ?? {};
    const id = body?.id ?? decodeURIComponent((path ?? '').split('?')[0].split('/').pop());
    // Before asking whether it was told: another window may have told it, and this one still counts from the refused save.
    if (body?.data?.cells) app.refused({ id, version: body.version ?? 0, gone: method === 'POST' || error.status === 404 });
    const key = digest(JSON.stringify([method, path, body, error.message]));
    const heard = load('heard', []);
    if (heard.includes(key)) return;
    keep('heard', [...heard, key].slice(-200));
    const { data } = body ?? {};
    if (!data?.cells) untold.push({ message: error.message });
    else {
      const left = { name: data.name, version: 0, cells: data.cells, stamp: key };
      const slot = `${id}~${key}`;
      untold.push({ slot, left, kept: keepWorld(slot, left), message: error.message });
      late();
    }
    tellRefused();
  }
  function tellRefused() {
    if (card.open || !untold.length) return;
    const { slot, left, kept, message } = untold.shift();
    if ($('hub').hidden) app.opened();
    if (!left) return open2(el('h2', { textContent: 'Not saved' }), el('p', { textContent: `Handroll refused something saved earlier: ${message}` }), stack(done()));
    const error = el('p', { className: 'error', hidden: true, role: 'alert' });
    const again = el('button', {
      type: 'button',
      className: 'main',
      textContent: 'Save it as a new world',
      async onclick() {
        again.disabled = true;
        try {
          note((await handroll.records.create('world', { name: left.name, cells: left.cells })).record);
          throwAway(slot, left.stamp);
          if (again.isConnected) card.close();
        } catch (problem) {
          again.disabled = false;
          Object.assign(error, { hidden: false, textContent: problem.message });
        }
      },
    });
    open2(
      el('h2', { textContent: 'Not saved' }),
      el('p', { textContent: `“${left.name}” was saved offline, and could not be sent: ${message}` }),
      el('p', { textContent: kept ? 'It is under Worlds, only on this device.' : 'This device has no room to keep it. Save it now, or it is lost.' }),
      error,
      stack(again, done(kept ? 'Leave it there' : 'Lose it')),
    );
  }
  card.addEventListener('close', tellRefused);
  handroll.on('auth-required', () =>
    open2(el('h2', { textContent: 'Sign in again' }), el('p', { textContent: 'This device has been signed out. What you saved waits here and is sent afterwards.' }), stack(el('a', { href: '/install', textContent: 'Sign in' }), done('Later'))),
  );
  void who().then(readBook).catch(() => {});

  /** Asks for a name and saves the world as it is now. */
  async function save() {
    const then = app.moment();
    const { world } = then.now;
    app.opened();
    const cells = await app.cells();
    const name = el('input', { type: 'text', id: 'world-name', maxLength: 60, required: true, autocomplete: 'off', enterkeyhint: 'done', value: world.record ? world.name : '', placeholder: 'Volcano with bees' });
    const error = el('p', { className: 'error', hidden: true, role: 'alert' });
    let writing = false;
    const write = async (over) => {
      const text = name.value.trim();
      if (!text) {
        Object.assign(error, { hidden: false, textContent: 'Give it a name, like “Volcano with bees”.' });
        name.focus();
        return;
      }
      // A second tap while the first is on its way would save it twice.
      if (writing) return;
      writing = true;
      // It is on its way, and closing this does not call it back.
      cancel.textContent = 'Keep playing';
      try {
        const data = { name: text, cells };
        // From the version that was opened, so that what another device saved over it since is not replaced unseen.
        const from = then.now.world.version;
        if (over) sending({ id: over, version: from, print: printOf(over, data) });
        const { record, queued } = over ? await handroll.records.update(over, data, from) : await handroll.records.create('world', data);
        sending(null);
        note(record);
        await app.saved(record, then);
        if (here()) open2(el('h2', { textContent: 'Saved' }), el('p', { textContent: queued ? `“${text}” is kept here and is sent when you are online.` : `“${text}” is under Worlds, for everyone in this app.` }), stack(done('Keep playing')));
      } catch (problem) {
        // Without an answer, as when a reload cuts it off, it may have arrived all the same.
        if (problem.status) sending(null);
        if (over && (await settle(problem.current))) {
          writing = false;
          return write(over);
        }
        if (!here()) {
          if (!card.open) {
            app.opened();
            open2(el('h2', { textContent: 'Not saved' }), el('p', { textContent: `“${text}” could not be saved: ${problem.message}` }), stack(done()));
          }
          return;
        }
        const stale = problem.code === 'stale';
        Object.assign(error, { hidden: false, textContent: stale ? 'It has been saved on another device since you opened it here. Save yours as a new world, and both are kept.' : problem.message });
        if (stale) form.querySelector('[type=submit]').hidden = true;
      }
      writing = false;
      cancel.textContent = 'Cancel';
    };
    const cancel = done('Cancel');
    const here = () => form.isConnected && card.open;
    const form = el('form', { onsubmit: (e) => (e.preventDefault(), void write(world.record)) }, el('label', { htmlFor: 'world-name', textContent: 'Its name' }), name, error);
    form.append(stack(el('button', { type: 'submit', className: 'main', textContent: world.record ? 'Save over it' : 'Save world' }), world.record && el('button', { type: 'button', textContent: 'Save as a new world', onclick: () => write() }), cancel));
    open2(el('h2', { textContent: 'Save this world' }), el('p', { textContent: 'Everyone in this app can open it. It is saved as it is at this moment.' }), form);
  }

  return {
    open,
    /** Tells what was refused, once there is a game for the card to open over. */
    listen() {
      handroll.on('write-failed', refuse);
      tellRefused();
      if (unsure) void refresh();
    },

    /** What a puzzle is about: what there is to pour, the marks, and the answers there are to watch. */
    about(puzzle) {
      app.opened();
      const others = answers
        .filter((r) => r.data.puzzle === puzzle.id && r.data.log)
        .sort((a, b) => a.data.spent - b.data.spent)
        .map((r) => ({ r, log: readLog(r.data.log, puzzle) }))
        .filter(({ log }) => log)
        .slice(0, 5);
      const known = solves(puzzle.id);
      const see = (text, act) =>
        el('button', {
          type: 'button',
          textContent: text,
          onclick() {
            card.close();
            act();
          },
        });
      open2(
        el('h2', { textContent: puzzle.name }),
        el('p', { textContent: puzzle.say }),
        puzzle.hint ? hint(puzzle.hint) : null,
        el('p', { textContent: `${puzzle.par ? `Little is ${number.format(puzzle.par)} cells. ` : ''}${known ? `Your least is ${number.format(known.least)}, in ${known.ways.length === 1 ? 'one way' : `${known.ways.length} ways`}.` : 'You have not solved it yet.'}` }),
        stack(
          done('Back to the puzzle'),
          ...(puzzle.answers ?? (puzzle.answer ? [puzzle.answer] : [])).map((answer, i) => see(i ? 'Watch another way' : 'Watch one way', () => app.watch(puzzle, answer))),
          ...others.map(({ r, log }) => see(`Watch ${nameOf(r)}: ${number.format(r.data.spent)} cells`, () => app.watchLog(puzzle, log))),
        ),
        ...Object.keys(puzzle.give).flatMap((id) => [kin(id), el('p', { textContent: SUBSTANCES[NUMBER[id]].about })]),
      );
      if (!answers.length) void who().then(() => all('solve')).then((list) => (answers = list)).catch(() => {});
    },
    save,
  };
}
