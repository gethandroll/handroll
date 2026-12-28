import { handroll } from '/_handroll/client.js';
import { createMixes, nameOf, read } from './mixes.js';
import { createPlayer, cutShort } from './player.js';
import { SOUNDS } from './sounds.js';
import { sticker } from './stickers.js';

const $ = (id) => document.getElementById(id);
const IDS = Object.keys(SOUNDS);
const TIMES = [null, 15, 30, 45, 60, 90, 120, 180, 240];
const LOUD = 60; // of a sound just turned on

const storage = (() => {
  try {
    return localStorage;
  } catch {
    return null; // refused: the app works, and forgets
  }
})();
const kept = (key) => {
  try {
    return JSON.parse(storage.getItem(key));
  } catch {
    return null;
  }
};
const keep = (key, value) => {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {}
};

/** An element, with its properties, then what is in it. */
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(props))
    if (name.includes('-') || name === 'for') el.setAttribute(name, value);
    else el[name] = value;
  el.append(...children.filter((c) => c !== null));
  return el;
}
const button = (label, onclick, props) => h('button', { type: 'button', onclick, ...props }, label);

const clock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const unit = (n, name) => new Intl.NumberFormat('en', { style: 'unit', unit: name, unitDisplay: 'long', maximumFractionDigits: 1 }).format(n);
const lasting = (minutes) => (minutes >= 60 ? unit(minutes / 60, 'hour') : unit(Math.max(1, Math.round(minutes)), 'minute'));
const short = (minutes) => lasting(minutes).replace('minutes', 'min');

// ---- what is on ----

const last = kept('hush.now');
// Read as a record is: what a device keeps can be as odd.
let on = read({ data: { sounds: Object.entries(last?.on ?? {}).map(([sound, loud]) => ({ sound, loud })) } }).sounds;
let minutes = TIMES.includes(last?.minutes) ? last.minutes : null;
let chosen = typeof last?.chosen === 'string' ? last.chosen : null; // the mix it came from
let awake = last?.awake === true; // the screen is kept on while it plays
let hand = null; // the sound whose loudness is at the thumb

const player = createPlayer({ changed: () => draw(), storage });
const mixes = createMixes({ handroll, storage, changed: () => drawMixes(), tell: (text) => say(text) });
const playing = () => player.state.phase !== 'stopped';
const title = () => mixes.all().find((m) => m.id === chosen)?.name ?? nameOf(on);

const remember = () => keep('hush.now', { on, minutes, chosen, awake });
function changedMix() {
  remember();
  player.set({ ...on }, title());
  draw();
}
function turn(id) {
  if (on[id]) {
    delete on[id];
    if (hand === id) hand = Object.keys(on).at(-1) ?? null;
    changedMix();
  } else {
    on[id] = LOUD;
    hand = id;
    changedMix();
    player.play();
  }
}
function louder(id, loud) {
  on[id] = Math.min(100, Math.max(1, Math.round(loud)));
  hand = id;
  changedMix();
}
function take(mix, start) {
  on = { ...mix.sounds };
  chosen = mix.id;
  hand = Object.keys(on)[0] ?? null;
  changedMix();
  if (start) player.play();
}

// ---- the stickers ----

const stickers = Object.fromEntries(
  IDS.map((id) => {
    const label = h('span', {}, SOUNDS[id].name);
    const el = h('button', { type: 'button', className: 'sticker' }, sticker(id), label);
    // A tap turns it on and off. A finger drawn across it sets how loud it is.
    let from = null;
    let drawn = false;
    el.addEventListener('pointerdown', (e) => {
      from = { x: e.clientX, loud: on[id] ?? 0 };
      drawn = false;
    });
    el.addEventListener('pointermove', (e) => {
      if (!from || (!drawn && Math.abs(e.clientX - from.x) < 12)) return;
      if (!drawn) {
        el.setPointerCapture(e.pointerId);
        from.x = e.clientX;
        drawn = true;
      }
      louder(id, from.loud + (e.clientX - from.x) / 1.8);
    });
    const lift = () => {
      from = null;
      draw();
      if (drawn) player.play();
    };
    el.addEventListener('pointerup', lift);
    el.addEventListener('pointercancel', lift);
    el.addEventListener('click', () => {
      if (!drawn) turn(id);
      drawn = false;
    });
    el.addEventListener('keydown', (e) => {
      const by = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5 }[e.key];
      if (!by || !on[id]) return;
      e.preventDefault();
      louder(id, on[id] + by);
    });
    return [id, { el, label, held: () => from && drawn }];
  }),
);
$('sky').append(...IDS.map((id) => stickers[id].el));

// ---- drawing ----

const fill = (range, loud) => {
  if (Number(range.value) !== loud) range.value = loud;
  range.style.setProperty('--at', `${loud}%`);
  range.setAttribute('aria-valuetext', `${loud}%`);
};
const put = (el, text) => el.textContent !== text && (el.textContent = text);

function draw() {
  const { phase, note } = player.state;
  const names = Object.keys(on);
  document.body.classList.toggle('sounding', playing());
  document.body.style.setProperty('--fade', player.level().toFixed(2));
  for (const id of IDS) {
    const { el, label, held } = stickers[id];
    el.setAttribute('aria-pressed', on[id] > 0);
    el.style.setProperty('--l', (on[id] ?? 0) / 100);
    put(label, held() ? `${on[id]}%` : SOUNDS[id].name);
  }
  hand ??= names[0] ?? null;
  $('level').classList.toggle('none', !hand);
  if (hand) {
    put($('level').firstElementChild, SOUNDS[hand].name);
    fill($('loud'), on[hand]);
  }
  $('openLevels').hidden = names.length < 2;
  $('play').disabled = !names.length;
  $('play').setAttribute('aria-label', playing() ? 'Stop' : 'Play');
  const left = playing() ? player.left() : null;
  const end = left === null ? null : clock.format(Date.now() + left * 1000);
  put($('until'), end ? `to ${end}` : minutes ? short(minutes) : 'Off');
  put($('says'), phase === 'starting' ? 'Making the sound…' : phase === 'playing' ? (end ? `Silent at ${end}` : 'Playing') : names.length ? 'Stopped' : '');
  put($('empty'), phase === 'stopped' && !names.length ? 'Tap a sticker' : '');
  put(
    $('timerSays'),
    !minutes
      ? 'With no timer it plays until you stop it, if your phone lets it.'
      : `It gets quieter for the last ${lasting(Math.min(5, minutes / 2))} and stops ${end ? `at ${end}` : `${lasting(minutes)} after you tap Play`}. If your phone stops it sooner, Hush tells you when you open it.`,
  );
  for (const el of $('times').children) el.setAttribute('aria-pressed', el.value === String(minutes));
  drawNote(note);
  $('awake').setAttribute('aria-pressed', awake);
  put($('awake').lastElementChild, awake ? 'On' : 'Off');
  keepAwake(awake && playing());
  // Stopped by hand: the test is over.
  if (test && !test.said && test.begun && player.over()) endTest();
  else if (test && !test.said && !test.begun && !player.over()) test.begun = true;
  if ($('test').open) drawTest();
}

function drawLevels() {
  const box = $('faders');
  const names = Object.keys(on);
  if (box.dataset.names !== names.join()) {
    box.dataset.names = names.join();
    box.replaceChildren(
      ...names.map((id) => {
        const range = h('input', { type: 'range', id: `fader-${id}`, min: 1, max: 100, oninput: () => louder(id, Number(range.value)) });
        return h('div', {}, h('label', { for: range.id }, SOUNDS[id].name, h('span')), range);
      }),
    );
  }
  for (const id of names) {
    const range = $(`fader-${id}`);
    fill(range, on[id]);
    put(range.previousElementSibling.lastChild, `${on[id]}%`);
  }
}

// ---- what to say ----

const notices = new Map(); // by what they are about: { text, action }
function drawNotices() {
  const shown = [...notices].map(([key, { text, action }]) => `${key}${text}${action?.label}`).join();
  if ($('notes').dataset.shown === shown) return;
  $('notes').dataset.shown = shown;
  $('notes').replaceChildren(...[...notices].map(([key, { text, action }]) => h('div', {}, h('p', {}, text), action ?? null, button('✕', () => notice(key), { 'aria-label': 'Close message' }))));
}
function notice(key, text, action) {
  if (text) notices.set(key, { text, action });
  else notices.delete(key);
  drawNotices();
}
let fading;
function say(text, action) {
  clearTimeout(fading);
  notice('said', text, action);
  fading = setTimeout(notice, 9000, 'said');
}

let noted = null;
function drawNote(note) {
  if (note === noted) return;
  noted = note;
  if (!note) return notice('sound');
  const at = note.at && clock.format(note.at);
  if (note.kind === 'stopped') notice('sound', `The sound stopped at ${at}. Something else on your phone stopped it, such as a call, another app or headphones pulled out.`, button('Go on', () => player.play()));
  if (note.kind === 'closed') notice('sound', `The sound was last on at ${at}. Then Hush was closed.`, button('Play', () => player.play()));
  if (note.kind === 'gap') notice('sound', `There was no sound for about ${lasting(note.minutes)}. Your phone held it back.`);
  if (note.kind === 'done') notice('sound', `The timer ended at ${at}.`);
  if (note.kind === 'tap') notice('sound', 'Your phone wants a tap before it plays a sound.', button('Play', () => player.play()));
  if (note.kind === 'broken') notice('sound', 'The sound could not be made. Closing other apps can help.', button('Try again', () => player.play()));
}

// ---- the mixes ----

let editing = null;
function drawMixes() {
  const all = mixes.all();
  const unsent = mixes.unsent();
  const only = mixes.only();
  put(
    $('mixesState'),
    unsent
      ? `${unsent === 1 ? 'One change is' : `${unsent} changes are`} kept on this phone, not sent yet. That happens by itself once Handroll can be reached.`
      : only
        ? `Handroll did not take ${only === 1 ? 'one change' : `${only} changes`}: only this phone has ${only === 1 ? 'it' : 'them'}.`
        : mixes.failed()
          ? 'Your mixes could not be read. They are tried again when you are back online.'
          : '',
  );
  $('noMixes').hidden = !mixes.loaded() || all.length > 0;
  put($('unsent'), unsent ? `${unsent} not sent` : '');
  const shown = JSON.stringify([all, chosen, editing, on]);
  const list = $('mixList');
  // Not under a finger or a cursor that is at work in it, unless something changed.
  if (list.dataset.shown === shown) return;
  list.dataset.shown = shown;
  const typed = editing && $('newName')?.value;
  const place = document.activeElement?.id;
  list.replaceChildren(
    ...all.map((mix) => {
      const ids = Object.keys(mix.sounds);
      const isOn = JSON.stringify(Object.entries(mix.sounds).sort()) === JSON.stringify(Object.entries(on).sort());
      return h(
        'li',
        {},
        button(mix.name, () => (take(mix, true), $('mixes').close()), { className: 'take', disabled: !ids.length, 'aria-pressed': isOn }),
        button('Edit', () => ((editing = editing === mix.id ? null : mix.id), drawMixes()), { 'aria-label': `Edit ${mix.name}`, 'aria-expanded': editing === mix.id, id: `edit-${mix.id}` }),
        editing === mix.id ? editor(mix, isOn, typed) : null,
      );
    }),
  );
  for (const [i, mix] of all.entries()) list.children[i].firstElementChild.append(h('span', { className: 'minis' }, ...Object.keys(mix.sounds).map(sticker)), h('small', {}, describe(mix)));
  if (place) $(place)?.focus();
}
const describe = (mix) => {
  const names = Object.entries(mix.sounds).map(([id, loud]) => `${SOUNDS[id].name} ${loud}`);
  if (mix.unknown) names.push(mix.unknown === 1 ? 'one sound Hush does not have' : `${mix.unknown} sounds Hush does not have`);
  return names.join(', ') || 'No sounds in it';
};
function editor(mix, isOn, typed) {
  const name = h('input', { id: 'newName', maxLength: 60, value: typed || mix.name, autocomplete: 'off', enterKeyHint: 'done' });
  const save = (sounds) => {
    editing = null;
    mixes.update(mix, name.value.trim() || mix.name, sounds);
  };
  return h(
    'form',
    { onsubmit: (e) => (e.preventDefault(), save(mix.sounds)) },
    h('label', { for: 'newName' }, 'Name'),
    h('div', { className: 'row' }, name, h('button', { type: 'submit' }, 'Save name')),
    isOn || !Object.keys(on).length ? null : button('Save the sounds on now in it', () => save(on)),
    button('Delete mix', () => remove(mix), { className: 'delete' }),
  );
}
function remove(mix) {
  editing = null;
  mixes.remove(mix);
  $('mixes').close();
  say(
    `Deleted “${mix.name}”.`,
    button('Undo', () => {
      // Made again, which works with no connection too.
      const id = mixes.create(mix.name, mix.sounds);
      if (chosen === mix.id) chosen = id;
      say(`“${mix.name}” is back.`);
    }),
  );
}

$('mixName').value = kept('hush.typed') ?? '';
$('mixName').oninput = () => {
  keep('hush.typed', $('mixName').value);
  put($('mixError'), '');
  $('twin').hidden = true;
};
/** Saves the sounds that are on, under a name of their own or in place of the mix `over`. */
function save(name, over) {
  if (over) mixes.update(over, name, on);
  chosen = over ? over.id : mixes.create(name, on);
  $('mixName').value = '';
  keep('hush.typed', '');
  changedMix();
  $('mixes').close();
  say(mixes.safe() ? `Saved “${name}” on this phone.` : `This phone has no room left to keep “${name}”. Leave Hush open until it is sent${navigator.onLine ? '' : ', once you are online'}.`);
}
const twinOf = (name) => mixes.all().find((m) => m.name.toLowerCase() === name.toLowerCase());
$('saveForm').onsubmit = (e) => {
  e.preventDefault();
  if (!Object.keys(on).length) return void put($('mixError'), 'Turn on a sound first.');
  const name = $('mixName').value.replace(/\s+/g, ' ').trim() || nameOf(on);
  const twin = twinOf(name);
  $('twin').hidden = !twin;
  put($('mixError'), twin ? `You have a mix called “${twin.name}”.` : '');
  if (!twin) return save(name);
  $('replace').onclick = () => save(twin.name, twin);
  $('keepBoth').onclick = () => {
    let n = 2;
    while (twinOf(`${name.slice(0, 55)} ${n}`)) n++;
    save(`${name.slice(0, 55)} ${n}`);
  };
};

// ---- the phone test ----

const TEST = 'hush.test';
let test = kept(TEST); // { from, before: what was heard by then, begun, said }
const drawTest = () => put($('testSays'), test ? (test.said ?? testWords()) : '');
function testWords() {
  const past = (Date.now() - test.from) / 60_000;
  const heard = Math.max(0, player.heard() - test.before) / 60;
  const of = `Played for ${unit(Math.round(heard * 10) / 10, 'minute')} of ${unit(Math.round(past * 10) / 10, 'minute')}`;
  return past < 0.5 ? 'Started. Lock your phone now.' : `${of}${past < 9.9 ? ' so far' : ''}.${past - heard > 0.2 ? ' Your phone stopped it for a while.' : ''}`;
}
/** What it found stays as it is, and the timer the person had set counts again. */
function endTest() {
  test.said = testWords();
  keep(TEST, test);
  player.timer(minutes);
}
$('test').addEventListener('close', () => test && !test.said && endTest());
$('startTest').onclick = () => {
  if (!Object.keys(on).length) on = { rain: LOUD };
  hand ??= Object.keys(on)[0];
  player.timer(null); // for the test only: `minutes` stays
  changedMix();
  player.play();
  test = { from: Date.now(), before: player.over() ? 0 : player.heard() };
  keep(TEST, test);
  drawTest();
};

// ---- buttons ----

function setTimer(next) {
  minutes = next;
  remember();
  player.timer(next);
}
let lit = false;
/** Asks the phone to keep its screen on, once each time that begins, and says so where it will not. */
async function keepAwake(want) {
  if (want === lit) return;
  lit = want;
  if (!want) return void handroll.wakeLock.release();
  put($('awakeSays'), '');
  if (await handroll.wakeLock.request()) return;
  awake = false;
  put($('awakeSays'), 'Your phone would not keep its screen on. Battery saving can be why.');
  remember();
  draw();
}
$('awake').onclick = () => {
  awake = !awake;
  put($('awakeSays'), awake && !playing() ? 'It is kept on while a sound plays.' : '');
  remember();
  draw();
};
$('times').append(...TIMES.map((time) => button(time ? short(time) : 'No timer', () => setTimer(time), { value: String(time) })));
$('play').onclick = () => (playing() ? player.stop() : player.play());
$('loud').oninput = () => louder(hand, Number($('loud').value));
$('openLevels').onclick = () => (open('levels'), drawLevels());
$('openMixes').onclick = () => {
  $('mixName').placeholder = nameOf(on) || 'Rainy attic';
  put($('mixError'), '');
  $('twin').hidden = true;
  editing = null;
  drawMixes();
  open('mixes');
};
$('openTimer').onclick = () => open('timer');
$('openTest').onclick = () => {
  open('test');
  drawTest();
};
// An open sheet is a step the phone's Back takes back: it closes the sheet, and only then leaves the app.
const sheets = [...document.querySelectorAll('dialog')];
const isOpen = () => sheets.some((box) => box.open);
function open(id) {
  for (const box of sheets) box.close();
  $(id).showModal();
  if (!history.state?.sheet) history.pushState({ sheet: true }, '');
}
addEventListener('popstate', () => {
  if (!history.state?.sheet) for (const box of sheets) box.close();
});
if (history.state?.sheet) history.back(); // closed with a sheet open
for (const box of sheets) {
  box.querySelector('[data-close]').onclick = () => box.close();
  box.addEventListener('close', () => !isOpen() && history.state?.sheet && history.back());
  let outside = false;
  box.addEventListener('pointerdown', (e) => (outside = e.target === box));
  box.addEventListener('click', (e) => outside && e.target === box && box.close());
}

// Left alone, the screen goes nearly dark by itself. The touch that finds it so only wakes it, whatever it lands on.
let idle;
let waking = false;
const asleep = () => document.body.classList.contains('asleep');
function wake() {
  document.body.classList.remove('asleep');
  clearTimeout(idle);
  idle = setTimeout(() => playing() && document.body.classList.add('asleep'), 40_000);
}
for (const type of ['pointerdown', 'touchstart', 'pointerup', 'click', 'keydown', 'keyup'])
  addEventListener(
    type,
    (e) => {
      // A touch is let go of with its click, or with the next one; a key as it comes up.
      if (type === 'pointerdown' || type === 'keydown') waking = asleep() || (waking && e.repeat === true);
      if (waking) {
        e.stopImmediatePropagation();
        e.preventDefault();
      }
      if (type === 'pointerdown' || type === 'keydown') wake();
    },
    { capture: true, passive: false },
  );
document.addEventListener('visibilitychange', wake);
wake();

handroll.on('auth-required', () => {
  notice('signin', 'This phone is signed out. The sounds still play, and your mixes are kept here until you sign in.', h('a', { href: '/install' }, 'Sign in'));
});

// One window of the app tells of last night: a second one beside it would call the first one closed.
const first = () => {
  const cut = storage && cutShort(storage);
  if (!cut) return;
  if (test && !test.said && test.from <= cut.last) {
    test.said = `Hush was closed. The sound was last on at ${clock.format(cut.last)}, ${lasting((cut.last - test.from) / 60_000)} after the start.`;
    keep(TEST, test);
  }
  player.state.note = { kind: 'closed', at: cut.last };
  draw();
};
if (navigator.locks) navigator.locks.request('hush', { ifAvailable: true }, (lock) => lock && (first(), new Promise(() => {}))).catch(() => {});
else first();

if (Object.keys(on).length) {
  player.set({ ...on }, title());
  player.timer(minutes);
}
draw();
drawMixes();
mixes.load();
