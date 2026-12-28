// The runs that are kept: one record for each person and road, their quickest. A record holds the driver's hands, so the
// time in it is a claim that this phone checks by driving the run again.
import { handroll } from '/_handroll/client.js';
import { RULES, timeOf } from './car.js';

const { me: whoIsHere } = handroll;

export function load(key, fallback) {
  try {
    const text = localStorage.getItem(`tornanti.${key}`);
    return text === null ? fallback : JSON.parse(text);
  } catch {
    return fallback;
  }
}
export function save(key, value) {
  try {
    localStorage.setItem(`tornanti.${key}`, JSON.stringify(value));
  } catch {
    /* storage refused, as in private browsing: it lasts until the app closes */
  }
}

let me = null; // null is the owner
let people = [];
let runs = []; // the records, as the server last told them
let sending = []; // your runs on their way there, which count as yours until they are refused
const checked = new Map(); // a run's road, time and hands, and whether they agree
/** Runs of yours that are not known to be saved, by road, kept over a reload: the next save takes them along. */
const unsaved = load('unsaved', {});
export const store = { ready: false, failed: false };

/** An agent can write records too, so a run is one only when it has the shape of one. */
const isRun = ({ data }) => typeof data?.road === 'string' && Number.isInteger(data.ms) && data.ms > 0 && typeof data.hands === 'string';

export async function read() {
  try {
    const who = await whoIsHere();
    const all = [];
    let cursor;
    do {
      const page = await handroll.records.list({ kind: 'run', limit: 100, ...(cursor && { cursor }) });
      all.push(...page.records);
      cursor = page.cursor;
    } while (cursor);
    me = who.me?.id ?? null;
    people = who.people ?? [];
    runs = all.filter(isRun);
    store.ready = true;
    store.failed = false;
    await tidy();
  } catch {
    store.failed = !store.ready;
  }
}

/**
 * A save that was on its way when the page was closed can land after the same run was saved again. Of records of yours that are
 * the same to the letter the oldest stays, which every phone of yours picks alike.
 */
async function tidy() {
  const first = new Map();
  const oldest = [...runs].sort((a, b) => (a.created ?? 0) - (b.created ?? 0) || (a.id < b.id ? -1 : 1));
  for (const run of oldest) {
    if (by(run) !== me || run.pending) continue;
    const { road, ms, hands, rules } = run.data;
    const key = `${road} ${ms} ${rules} ${hands}`;
    if (!first.has(key)) {
      first.set(key, run);
      continue;
    }
    runs = runs.filter((r) => r !== run);
    await handroll.records.remove(run.id, run.version).catch(() => {}); // another phone was first, or the next opening does it
  }
}

// A run still waiting to be sent has no name on it yet: it is yours.
const by = (record) => (record.pending ? me : (record.created_by ?? null));
const quicker = (a, b) => a.data.ms - b.data.ms;
const onRoad = (id) => runs.filter((r) => r.data.road === id).sort(quicker);

/** Whether a run's hands really give its time on a road, by driving it again. `laid` is the road, `id` its name. */
export function holds(id, laid, { ms, hands }) {
  const key = `${id} ${ms} ${hands}`;
  if (!checked.has(key)) checked.set(key, timeOf(laid, hands) === ms);
  return checked.get(key);
}

const saved = (id, laid) => onRoad(id).find((r) => by(r) === me && r.data.rules === RULES && holds(id, laid, r.data));
/**
 * Your quickest run on a road, or undefined: one of these rules, whose hands give its time. Yours is checked like anyone's. It is
 * worked out from what is saved and what is on its way, so nothing need be put back when a save fails.
 */
export const mine = (id, laid) => [saved(id, laid), ...sending.filter((run) => run.data.road === id)].filter(Boolean).sort(quicker)[0];
export const anyRun = () => sending.length > 0 || runs.some((r) => by(r) === me);

/** The other people's quickest runs on a road, quickest first: {id, name, ms, hands, ok}. One that does not hold is shown only for who has no other. */
export function others(id, laid) {
  const best = new Map();
  for (const r of onRoad(id)) {
    if (by(r) === me || r.data.rules !== RULES) continue;
    const ok = holds(id, laid, r.data);
    if (!best.has(by(r)) || (ok && !best.get(by(r)).ok)) best.set(by(r), { r, ok });
  }
  return [...best].map(([person, { r, ok }]) => {
    const who = people.find((p) => p.id === person);
    return { id: `person-${person}`, name: who ? who.name + (who.left ? ' (left)' : '') : 'Someone who left', ms: r.data.ms, hands: r.data.hands, ok };
  });
}

function setUnsaved(id, run) {
  if (run) unsaved[id] = run;
  else delete unsaved[id];
  save('unsaved', unsaved);
}

let turn = Promise.resolve();
/** Keeps a run that beat your best, in the record of the best it beat. Answers {ok, words}: what to say of it. */
export function keep(id, laid, ms, hands) {
  // Known here before it is sent, so the next try races it; and written down, since the page may be closed before its turn.
  const run = { data: { road: id, ms, hands, rules: RULES } };
  if (!(waiting(id, laid)?.ms <= ms)) setUnsaved(id, run.data);
  sending = [...sending, run];
  // One after another: each save must see what the one before it left.
  const said = turn.then(() => send(id, laid, run.data)).finally(() => (sending = sending.filter((one) => one !== run)));
  turn = said.catch(() => {});
  return said;
}

/** The run of a road that is not known to be saved, if it holds. */
const waiting = (id, laid) => (unsaved[id]?.rules === RULES && holds(id, laid, unsaved[id]) ? unsaved[id] : null);
/** What `data` saved, or a quicker one, leaves of the runs to be saved: only one quicker still. */
const covered = (id, laid, ms) => waiting(id, laid)?.ms < ms || setUnsaved(id, null);

const KEPT = { ok: true, words: 'New best, kept.' };
const ELSEWHERE = { ok: true, words: 'Your best on another phone is quicker, so it stays.' };
async function send(id, laid, run) {
  // A quicker one that could not be saved before goes in its place.
  const other = waiting(id, laid);
  const data = other?.ms < run.ms ? other : run;
  /** What to say when what is saved is as quick already: it may be this very run, whose answer was lost on the way. */
  const beaten = (words) => {
    const best = saved(id, laid)?.data;
    if (!(best?.ms <= data.ms)) return null;
    covered(id, laid, best.ms);
    if (best.hands === data.hands) return KEPT;
    return best.ms < data.ms ? words : { ok: true, words: '' };
  };
  const known = saved(id, laid);
  const before = beaten({ ok: true, words: '' });
  if (before) return before;
  // With a record to write over, the server says when another phone wrote first. Without one, it has to be asked.
  if (!known) {
    await read();
    const found = beaten(ELSEWHERE);
    if (found) return found;
  }
  // One record a person and road: over your best, or over one of yours that does not count.
  let over = saved(id, laid) ?? onRoad(id).find((r) => by(r) === me);
  for (let again = false; ; again = true) {
    try {
      const { record, queued } = await (over ? handroll.records.update(over.id, data, over.version) : handroll.records.create('run', data));
      runs = [{ ...over, ...record, ...(me !== null && { created_by: me }) }, ...runs.filter((r) => r.id !== record.id)];
      covered(id, laid, data.ms);
      if (queued) return { ok: true, words: 'Kept on this phone. Handroll has not taken it yet; it is sent again by itself.' };
      return data.ms < run.ms ? { ok: true, words: 'A quicker run of yours is kept.' } : KEPT;
    } catch (error) {
      // Another phone of yours wrote first: the quicker of the two runs stays.
      const current = error.code === 'stale' && error.current && isRun(error.current) ? error.current : null;
      if (current) runs = [current, ...runs.filter((r) => r.id !== current.id)];
      const found = beaten(ELSEWHERE);
      if (found) return found;
      if (!current || again) return { ok: false, words: `Not kept: ${error.message || error} It stays on this phone and is tried again when you open the game.` };
      over = current;
    }
  }
}

/** Tries once more to keep what could not be saved: when the game opens. Answers what to say, or null when there was nothing. */
export async function keepUnsaved(laidOf) {
  let said = null;
  for (const [id, run] of Object.entries(unsaved)) {
    const laid = isRun({ data: run }) && run.rules === RULES ? await laidOf(id) : null;
    if (!laid || !holds(id, laid, run)) {
      setUnsaved(id, null);
      continue;
    }
    const { ok, words } = await keep(id, laid, run.ms, run.hands);
    if (words) said = { ok, words };
  }
  return said;
}

/**
 * A run that waited on this phone was refused when it was sent. Where it is quicker than what is saved now it is saved over
 * that, and not when a notice of it comes a second time, since by then nothing is quicker. `laidOf` lays a road by its id,
 * or gives null for one that is gone. Answers as `keep`, or null when there is nothing to say.
 */
export async function sendAgain(error, laidOf) {
  const data = error.request?.body?.data;
  if (!data || !isRun({ data }) || data.rules !== RULES) return { ok: false, words: `A time was not kept: ${error.message}` };
  await read();
  const laid = await laidOf(data.road);
  if (!laid) return { ok: false, words: `A time was not kept: ${error.message}` };
  if (!holds(data.road, laid, data)) return null;
  if (mine(data.road, laid)?.data.ms <= data.ms) return null;
  return keep(data.road, laid, data.ms, data.hands);
}
