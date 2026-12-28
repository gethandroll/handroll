// Reads a file Anki exported (.apkg or .colpkg) into this app's cards, on the device: nothing is uploaded to be read.
//
// Such a file is a zip of an SQLite database and the pictures and sounds, which are numbered and named in a list. Newer
// files compress each part with Zstandard. A note holds fields, and each of its cards is a template the fields are put
// into, in HTML; here a card becomes its two sides in words, pictures and sounds, and its layout is left behind.
import { dayFrom, dayOf, isoOf } from './schedule.js';
import { openDatabase } from './sqlite.js';
import { filesIn, fromHtml } from './text.js';
import { decompress } from './zstd.js';

/** Why a file cannot be brought in, in words for the person. */
export class UnreadableFile extends Error {}

const utf8 = new TextDecoder();
const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml', bmp: 'image/bmp', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', m4a: 'audio/mp4', webm: 'audio/webm' };

// ---- zip ----

/** The parts of a zip by name, each read only when asked for, so a file of pictures is never held whole. */
export async function openZip(file) {
  const tail = new Uint8Array(await file.slice(Math.max(0, file.size - 65_557)).arrayBuffer());
  let end = tail.length - 22;
  const at = (view, i) => view.getUint32(i, true);
  const tailView = new DataView(tail.buffer);
  while (end >= 0 && at(tailView, end) !== 0x06054b50) end--;
  if (end < 0) throw new UnreadableFile('This is not a file from Anki, or it did not download whole.');
  const size = at(tailView, end + 12);
  const start = at(tailView, end + 16);
  const list = new Uint8Array(await file.slice(start, start + size).arrayBuffer());
  const view = new DataView(list.buffer);
  const parts = new Map();
  for (let i = 0; i + 46 <= list.length && at(view, i) === 0x02014b50; ) {
    const [nameSize, extra, comment] = [28, 30, 32].map((o) => view.getUint16(i + o, true));
    parts.set(utf8.decode(list.subarray(i + 46, i + 46 + nameSize)), { method: view.getUint16(i + 10, true), packed: at(view, i + 20), at: at(view, i + 42) });
    i += 46 + nameSize + extra + comment;
  }
  return {
    has: (name) => parts.has(name),
    async read(name) {
      const part = parts.get(name);
      const head = new DataView(await file.slice(part.at, part.at + 30).arrayBuffer());
      const from = part.at + 30 + head.getUint16(26, true) + head.getUint16(28, true);
      const body = file.slice(from, from + part.packed);
      if (part.method === 0) return new Uint8Array(await body.arrayBuffer());
      if (part.method !== 8) throw new UnreadableFile('This file is packed in a way Swot cannot open.');
      return new Uint8Array(await new Response(body.stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    },
  };
}

// ---- Protocol Buffers: the little of it that newer files use ----

/** The fields of a message: `[number, value]`, a value being a number or bytes. */
function* fields(bytes) {
  let at = 0;
  const varint = () => {
    let value = 0;
    for (let scale = 1; ; scale *= 128) {
      const byte = bytes[at++];
      if (byte === undefined) throw new Error('cut off');
      value += (byte & 127) * scale;
      if (byte < 128) return value;
    }
  };
  while (at < bytes.length) {
    const tag = varint();
    const kind = tag % 8;
    const number = Math.floor(tag / 8);
    if (kind === 0) yield [number, varint()];
    else if (kind === 2) {
      const size = varint();
      yield [number, bytes.subarray(at, at + size)];
      at += size;
    } else if (kind === 1 || kind === 5) at += kind === 1 ? 8 : 4;
    else throw new Error('cut off');
  }
}
const field = (bytes, number) => {
  for (const [n, value] of fields(bytes)) if (n === number) return value;
};
const textField = (bytes, number) => utf8.decode(field(bytes, number) ?? new Uint8Array());

// ---- templates ----

const CLOZE = /\{\{c(\d+)::((?:(?!\{\{c\d+::)[\s\S])*?)\}\}/;
/** A text with gaps, for the card of gap `n`: the gap open or, on the back, filled in and bold. Other gaps are filled in. */
function gaps(text, n, back) {
  let out = text;
  for (let m; (m = CLOZE.exec(out)); ) {
    const [answer, hint] = m[2].split('::');
    const mine = Number(m[1]) === n;
    out = out.replace(m[0], () => (!mine ? answer : back ? `<b>${answer}</b>` : `[${hint || '…'}]`));
  }
  return out;
}

/** A template with a note's fields put in. `values` are the fields by name. */
export function render(template, values, { gap = 0, back = false } = {}) {
  const blank = (html) => !html.replace(/<(?!img\b)[^<>]*>|&nbsp;/gi, '').trim();
  // Parts shown only when a field is filled ({{#Field}}) or empty ({{^Field}}), from the inside out.
  const SECTION = /\{\{([#^])\s*([^{}]+?)\s*\}\}((?:(?!\{\{[#^])[\s\S])*?)\{\{\/\s*\2\s*\}\}/;
  let out = template;
  for (let m; (m = SECTION.exec(out)); ) {
    const filled = /^c\d+$/.test(m[2]) ? m[2] === `c${gap}` : !blank(values[m[2]] ?? '');
    out = out.replace(m[0], () => (filled === (m[1] === '#') ? m[3] : ''));
  }
  return out.replace(/\{\{\s*([^{}]*?)\s*\}\}/g, (_, name) => {
    const [last, ...filters] = name.split(':').reverse();
    if (filters.some((f) => f.trim().startsWith('tts')) || (filters.includes('type') && !back)) return '';
    const value = values[last.trim()] ?? '';
    return filters.includes('cloze') ? gaps(value, gap, back) : value;
  });
}

// ---- the collection ----

/** What the note types and decks are called and hold, from a newer database's tables or an older one's JSON. */
function outline(db) {
  const kinds = new Map();
  const decks = new Map();
  if (db.has('notetypes')) {
    for (const row of db.rows('notetypes')) kinds.set(row.id, { gaps: field(row.config, 1) === 1, fields: [], cards: [] });
    // An export can leave behind fields and templates of a note type it does not bring.
    const each = (table, put) => {
      for (const row of db.rows(table)) if (kinds.has(row.ntid)) put(kinds.get(row.ntid), row);
    };
    each('fields', (kind, row) => (kind.fields[row.ord] = row.name));
    each('templates', (kind, row) => (kind.cards[row.ord] = { front: textField(row.config, 1), back: textField(row.config, 2) }));
    for (const row of db.rows('decks')) decks.set(row.id, row.name.split('\x1f'));
  } else {
    const [col] = db.rows('col');
    for (const m of Object.values(JSON.parse(col.models)))
      kinds.set(Number(m.id), {
        gaps: m.type === 1,
        fields: m.flds.sort((a, b) => a.ord - b.ord).map((f) => f.name),
        cards: m.tmpls.sort((a, b) => a.ord - b.ord).map((t) => ({ front: t.qfmt, back: t.afmt })),
      });
    for (const d of Object.values(JSON.parse(col.decks))) decks.set(Number(d.id), d.name.split('::'));
  }
  return { kinds, decks };
}

/**
 * How hard a card is on this app's scale of 1 to 10, for a file from before Anki kept that. It has the card's ease: how
 * many times longer each wait was than the one before. This is the difficulty at which the next Good does the same.
 */
function hardness(ease, wait) {
  const grows = Math.exp(1.8722) * wait ** -0.1666 * (Math.exp(0.796 * 0.1) - 1);
  return Math.min(10, Math.max(1, 11 - (Math.max(1.3, ease) - 1) / grows));
}

/** A note's id as it is, or a short one made from all of it: another program can write one of any length. */
function shortened(guid) {
  if (guid.length <= 100) return guid;
  let [a, b] = [2166136261, 5381];
  for (let i = 0; i < guid.length; i++) {
    a = Math.imul(a ^ guid.charCodeAt(i), 16777619);
    b = Math.imul(b, 33) ^ guid.charCodeAt(i);
  }
  return `${guid.slice(0, 60)}~${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
}

/** The dates a card brings, or undefined for one that was never asked. `epoch` is the day Anki counts from. */
function startOf(card, epoch, today) {
  if (card.type !== 2 && card.type !== 3) return undefined;
  let memory = {};
  try {
    memory = JSON.parse(card.data || '{}') ?? {};
  } catch {}
  const wait = Math.max(1, card.ivl);
  const when = card.odid ? card.odue : card.due;
  // One being learned again after a miss is due by the minute: that is today.
  const due = card.type === 3 || when > 1e6 ? today : epoch + when;
  // A file can hold any number: one far beyond a life is no date.
  const near = (day) => Math.min(today + 36_500, Math.max(today - 36_500, Math.round(day) || today));
  const last = memory.lrt ? dayOf(memory.lrt * 1000) : due - wait;
  const round = (n) => Math.round(n * 1000) / 1000;
  return {
    due: isoOf(near(due)),
    last: isoOf(near(Math.min(last, today))),
    stability: round(Math.min(36_500, Math.max(0.01, Number(memory.s) || wait))),
    difficulty: round(Math.min(10, Math.max(1, Number(memory.d) || hardness(card.factor / 1000 || 2.5, wait)))),
    ...(card.lapses > 0 && { lapses: Math.min(card.lapses, 9999) }),
  };
}

/**
 * Everything in a file: `{cards, decks, dated, pictures, sounds, left, media}`. A card is `{key, deck, front, back,
 * start, paused}`; `key` is the same each time the same card is exported. Its pictures and sounds are marked by name,
 * and `media(name)` gives the file, or null when it is not there. `left` counts cards that are not brought, by why.
 */
export async function readAnki(file, { now = Date.now(), progress = async () => {} } = {}) {
  const zip = await openZip(file);
  const newest = zip.has('collection.anki21b');
  const name = ['collection.anki21b', 'collection.anki21', 'collection.anki2'].find((n) => zip.has(n));
  if (!name) throw new UnreadableFile('There are no Anki cards in this file.');
  await progress(0);
  let db;
  let shape;
  try {
    const raw = await zip.read(name);
    db = openDatabase(newest ? decompress(raw) : raw);
    shape = outline(db);
  } catch (error) {
    if (error instanceof UnreadableFile) throw error;
    throw new UnreadableFile('This file is damaged or from a version of Anki that Swot does not know. In Anki, export it again with “Support older Anki versions” on.', { cause: error });
  }

  const names = new Map();
  if (zip.has('media')) {
    const raw = await zip.read('media');
    if (newest) {
      let i = 0;
      for (const [n, entry] of fields(raw.length ? decompress(raw) : raw)) if (n === 1) names.set(textField(entry, 1).normalize('NFC'), String(i++));
    } else for (const [number, called] of Object.entries(JSON.parse(utf8.decode(raw) || '{}'))) names.set(called.normalize('NFC'), number);
  }
  const typeOf = (called) => TYPES[called.split('.').pop().toLowerCase()];
  /** A file as it stands in a side until it has been uploaded: by its name. */
  const mark = (called, kind) => {
    let known = called.normalize('NFC');
    if (!names.has(known))
      try {
        known = decodeURIComponent(known);
      } catch {}
    if (!names.has(known)) return '';
    return typeOf(known)?.startsWith(kind === 'sound' ? 'audio/' : 'image/') ? `[${kind}:${encodeURIComponent(known)}]` : '';
  };

  const today = dayOf(now);
  const [col] = db.rows('col');
  const epoch = dayOf(col.crt * 1000 + 3_600_000);
  const notes = new Map();
  for (const note of db.rows('notes')) notes.set(note.id, { guid: note.guid, kind: note.mid, fields: note.flds.split('\x1f') });
  const cards = [];
  const left = { drawn: 0, blank: 0 };
  let read = 0;
  for (const card of db.rows('cards')) {
    if (++read % 400 === 0) await progress(read);
    const note = notes.get(card.nid);
    const kind = shape.kinds.get(note?.kind);
    const template = kind?.cards[kind.gaps ? 0 : card.ord];
    if (!template) {
      left.blank++;
      continue;
    }
    const values = Object.fromEntries(kind.fields.map((f, i) => [f, note.fields[i] ?? '']));
    if (kind.gaps && note.fields.some((f) => f.includes('::image-occlusion:'))) {
      left.drawn++;
      continue;
    }
    const gap = kind.gaps ? card.ord + 1 : 0;
    const front = fromHtml(render(template.front, values, { gap }), mark);
    let back = fromHtml(render(template.back, { ...values, FrontSide: '' }, { gap, back: true }), mark);
    // A back that repeats the question, by its fields and not by {{FrontSide}}, is shown under the question already.
    if (back.startsWith(front) && back.length > front.length) back = back.slice(front.length).trim() || back;
    if (!front || !back) {
      left.blank++;
      continue;
    }
    const path = shape.decks.get(card.odid || card.did) ?? ['Anki'];
    const start = startOf(card, epoch, today);
    cards.push({ key: `${shortened(note.guid)}:${card.ord}`, deck: path.join(' · ').slice(0, 80), path, order: card.type === 0 ? card.due : -1, front, back, ...(start && { start }), ...(card.queue === -1 && { paused: true }) });
  }
  // A shared deck of many small ones is brought in by its top names, or the first screen would be a long list of decks.
  if (new Set(cards.map((c) => c.deck)).size > 12) for (const card of cards) card.deck = card.path[0].slice(0, 80);
  cards.sort((a, b) => a.order - b.order || (a.key < b.key ? -1 : 1));
  const files = new Map(cards.flatMap((c) => filesIn(c.front, c.back)).map((f) => [f.id, f.kind]));
  const count = (kind) => [...files.values()].filter((k) => k === kind).length;
  return {
    cards: cards.map(({ path: _, order: __, ...card }) => card),
    decks: [...new Set(cards.map((c) => c.deck))],
    dated: cards.filter((c) => c.start).length,
    due: cards.filter((c) => c.start && dayFrom(c.start.due) <= today).length,
    pictures: count('picture'),
    sounds: count('sound'),
    left,
    async media(id) {
      const called = decodeURIComponent(id);
      if (!zip.has(names.get(called))) return null;
      const raw = await zip.read(names.get(called));
      return new Blob([newest ? decompress(raw) : raw], { type: typeOf(called) });
    },
  };
}
