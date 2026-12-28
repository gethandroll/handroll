// Journals in and out: reading a Day One export, and writing all of this one as a zip laid out the same way.
import { addDays, dayAt, isDay } from './rules.js';

// ---- zip ----

const decoder = new TextDecoder();
const encoder = new TextEncoder();
/** What a person can read as it is, unlike what the browser says of a broken file. */
export class Unreadable extends Error {}
const NOT_ZIP = 'This zip is damaged or not finished downloading. Export it again and choose the new file.';

/** The files in a zip, read from its list at the end, so a large one is never held in memory whole. */
export async function readZip(blob) {
  const tail = new DataView(await blob.slice(Math.max(0, blob.size - 65_557)).arrayBuffer());
  let end = tail.byteLength - 22;
  while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Unreadable(NOT_ZIP);
  const [count, size, at] = [tail.getUint16(end + 10, true), tail.getUint32(end + 12, true), tail.getUint32(end + 16, true)];
  if (at === 0xffffffff || count === 0xffff) throw new Unreadable('This zip is over 4 GB, more than can be read here. Export one journal or a few years at a time.');
  const list = new DataView(await blob.slice(at, at + size).arrayBuffer());
  const files = new Map();
  for (let p = 0, i = 0; i < count; i++) {
    if (p + 46 > list.byteLength || list.getUint32(p, true) !== 0x02014b50) throw new Unreadable(NOT_ZIP);
    const [name, extra, note] = [28, 30, 32].map((o) => list.getUint16(p + o, true));
    const path = decoder.decode(new Uint8Array(list.buffer, p + 46, name));
    files.set(path, { path, method: list.getUint16(p + 10, true), packed: list.getUint32(p + 20, true), size: list.getUint32(p + 24, true), at: list.getUint32(p + 42, true) });
    p += 46 + name + extra + note;
  }
  return files;
}

/** One file's bytes. */
export async function unzip(blob, file) {
  const head = new DataView(await blob.slice(file.at, file.at + 30).arrayBuffer());
  if (head.byteLength < 30 || head.getUint32(0, true) !== 0x04034b50) throw new Unreadable(NOT_ZIP);
  const from = file.at + 30 + head.getUint16(26, true) + head.getUint16(28, true);
  const packed = blob.slice(from, from + file.packed);
  if (file.method === 0) return new Uint8Array(await packed.arrayBuffer());
  if (file.method !== 8) throw new Unreadable('This zip is packed in a way that cannot be read here. Export it again from Day One itself.');
  try {
    return new Uint8Array(await new Response(packed.stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  } catch {
    throw new Unreadable(NOT_ZIP);
  }
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1;
  return n >>> 0;
});
const crc32 = (bytes) => {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

/** A zip of `[path, bytes]`, stored as they are: photos do not pack smaller. */
export function makeZip(files) {
  const parts = [];
  const list = [];
  let at = 0;
  for (const [path, bytes] of files) {
    const name = encoder.encode(path);
    const fields = new DataView(new ArrayBuffer(26));
    [20, 0x0800, 0, 0, 0x21].forEach((v, i) => fields.setUint16(i * 2, v, true)); // names in UTF-8, dated January 1, 1980
    fields.setUint32(10, crc32(bytes), true);
    fields.setUint32(14, bytes.length, true);
    fields.setUint32(18, bytes.length, true);
    fields.setUint16(22, name.length, true);
    const entry = new DataView(new ArrayBuffer(6));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    const rest = new DataView(new ArrayBuffer(14));
    rest.setUint32(10, at, true);
    parts.push(new Uint8Array([0x50, 0x4b, 3, 4]), fields.buffer, name, bytes);
    list.push(entry.buffer, fields.buffer, rest.buffer, name);
    at += 30 + name.length + bytes.length;
  }
  const size = list.reduce((n, p) => n + p.byteLength, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, at, true);
  return new Blob([...parts, ...list, end.buffer], { type: 'application/zip' });
}

// ---- Day One ----

const PICTURES = { jpeg: 'image/jpeg', jpg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', heic: 'image/heic', heif: 'image/heic' };

/** An entry's words without Day One's marks: its places for pictures, the backslash before a stop, headings and bold. */
export const plain = (text) =>
  (text ?? '')
    .replace(/!\[[^\]]*\]\(dayone-moment:[^)]*\)/g, '')
    .replace(/\\([\\`*_{}[\]()#+\-.!~|<>])/g, '$1')
    .replace(/^#{1,6} +/gm, '')
    .replace(/\*\*(\S(?:[^\n]*?\S)?)\*\*/g, '$1')
    .replace(/[\u200b\u2028\u2029\ufeff]/g, (c) => (c === '\u2028' || c === '\u2029' ? '\n' : ''))
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

const wrong = (what) => new Unreadable(`${what} In Day One, open Settings, then Import/Export, export as JSON, and choose the zip it makes.`);

/**
 * What a Day One export holds: `{journals: [{name, entries}], missing, other}`. Each entry has the date on the calendar of
 * the place it was written in, its words and its pictures. `other` counts what cannot come along and `marks` names the rest, `missing` the pictures
 * the file names but does not hold. Takes the zip, or the JSON alone.
 */
export async function readDayOne(blob, name = '') {
  const start = new Uint8Array(await blob.slice(0, 4).arrayBuffer());
  const zipped = start[0] === 0x50 && start[1] === 0x4b;
  const files = zipped ? await readZip(blob) : new Map();
  const own = (path) => !path.startsWith('__MACOSX/') && !path.split('/').at(-1).startsWith('.');
  const texts = zipped
    ? [...files.values()].filter((f) => /\.json$/i.test(f.path) && own(f.path)).map((f) => ({ name: f.path.split('/').at(-1).replace(/\.json$/i, ''), folder: f.path.slice(0, f.path.lastIndexOf('/') + 1), read: () => unzip(blob, f) }))
    : [{ name: name.replace(/\.[^.]*$/, ''), folder: '', read: async () => new Uint8Array(await blob.arrayBuffer()) }];
  const out = { journals: [], missing: 0, other: { video: 0, audio: 0, pdf: 0 }, marks: new Set(), undated: 0, unread: 0 };
  for (const journal of texts) {
    let data;
    try {
      data = JSON.parse(decoder.decode(await journal.read()));
    } catch (error) {
      if (zipped && !(error instanceof SyntaxError)) throw error;
      out.unread++;
      continue;
    }
    if (!Array.isArray(data?.entries)) {
      out.unread++;
      continue;
    }
    const entries = [];
    const list = (x) => (Array.isArray(x) ? x.filter((p) => p && typeof p === 'object') : []);
    for (const e of data.entries) {
      const at = Date.parse(e?.creationDate);
      const said = typeof e?.text === 'string' ? e.text : '';
      if (!Number.isFinite(at)) {
        out.undated++;
        continue;
      }
      const shown = [...said.matchAll(/dayone-moment:\/\/([0-9A-F]+)/gi)].map((m) => m[1]);
      const place = (p) => (shown.indexOf(p.identifier) + 1 || 1000) + (p.orderInEntry ?? 0) / 1000;
      const pictures = [];
      for (const p of list(e.photos).sort((a, b) => place(a) - place(b))) {
        const file = [p.type, 'jpeg', 'jpg', 'png', 'heic'].map((type) => files.get(`${journal.folder}photos/${p.md5}.${type}`)).find(Boolean);
        const type = PICTURES[file?.path.split('.').at(-1).toLowerCase()];
        if (file && type) pictures.push({ file, type });
        else out.missing++;
      }
      for (const [what, there] of Object.entries({ video: e.videos, audio: e.audios, pdf: e.pdfAttachments })) out.other[what] += list(there).length;
      for (const [what, there] of Object.entries({ stars: e.starred, tags: e.tags?.length, places: e.location, weather: e.weather })) if (there) out.marks.add(what);
      const zone = String(e.timeZone ?? '').replaceAll('\\', '');
      const text = plain(said);
      if (!text && !pictures.length) continue;
      const time = e.isAllDay ? '' : clock(at, zone);
      const uuid = String(e.uuid || `${journal.name}-${e.creationDate}`);
      entries.push({ uuid, key: `${uuid}~${print([at, e.text, list(e.photos).map((p) => p.md5)])}`, day: dayAt(at, zone), time, moment: at, zone, text, pictures });
    }
    out.journals.push({ name: journal.name || 'Journal', entries: entries.sort((a, b) => (a.day + a.time < b.day + b.time ? -1 : 1)) });
  }
  if (!out.journals.length) throw wrong('No Day One journal was found in this file.');
  if (!out.journals.some((j) => j.entries.length)) throw wrong('The journal in this file has nothing written in it.');
  return out;
}
function clock(at, timeZone) {
  try {
    return new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone });
  } catch {
    return new Date(at).toTimeString().slice(0, 5);
  }
}

/** Eleven letters that stand for a value: the same for the same one. Some files call several entries by one uuid, so a name needs what is in it too. */
function print(value) {
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (const c of new TextEncoder().encode(JSON.stringify(value))) {
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36).padStart(11, '0');
}
/** What the other journal called an entry, without what was added here. */
const called = (key) => key.replace(/~[0-9a-z]{11}(?=#\d+$|$)/, '');
/**
 * The pieces of a file's entries that are not here yet, by entry. `known` is `{key, moment}` of all that is. An entry is here
 * when one just like it is, or one of its name and moment, changed since in either place; each here stands for one in the file.
 */
export function lacking(entries, known) {
  const here = known.map(({ key, moment }) => ({ key, moment, uuid: called(key), own: moment === undefined }));
  const keys = new Set(here.map((k) => k.key));
  const free = here.reduce((m, k) => m.set(k.uuid, [...(m.get(k.uuid) ?? []), k]), new Map());
  const take = (e, fits) => {
    const list = free.get(e.uuid) ?? [];
    const i = list.findIndex(fits);
    if (i < 0) return false;
    list.splice(i, 1);
    return true;
  };
  const alike = new Set(entries.filter((e) => take(e, (k) => k.key === e.key)));
  const changed = new Set(entries.filter((e) => !alike.has(e) && take(e, (k) => k.own || k.moment === e.moment)));
  return new Map(entries.map((e) => [e, changed.has(e) ? [] : pieces(e).filter((p) => (p.key === e.key ? !alike.has(e) : !keys.has(p.key)))]));
}

const LONGEST = 60_000;
export const PHOTOS = 20; // on one record
/** An entry in pieces that fit a record: nearly always one. The others are named after it, so an import cut short goes on with the piece it lacks. */
export function pieces(e) {
  const out = [];
  let [at, shown] = [0, 0];
  do {
    let to = Math.min(e.text.length, at + LONGEST);
    if (to < e.text.length && /[\ud800-\udbff]/.test(e.text[to - 1])) to--; // not through the middle of an emoji
    out.push({ ...e, key: out.length ? `${e.key}#${out.length + 1}` : e.key, text: e.text.slice(at, to), pictures: e.pictures.slice(shown, shown + PHOTOS) });
    at = to;
    shown += PHOTOS;
  } while (at < e.text.length || shown < e.pictures.length);
  return out;
}
/**
 * Pieces in packs of about a month, one record each: an account writes 120 records a minute, so ten years of days one
 * by one would take half an hour to bring in and as long to take out.
 */
export function packs(all) {
  const out = [];
  let size = Infinity;
  let photos = 0;
  for (const e of all) {
    if (size + e.text.length > LONGEST || photos + e.pictures.length > PHOTOS || out.at(-1).length >= 60) {
      out.push([]);
      size = photos = 0;
    }
    out.at(-1).push(e);
    size += e.text.length + 100;
    photos += e.pictures.length;
  }
  return out;
}

// ---- everything out again ----

const hex = (id) => id.replaceAll('-', '').toUpperCase();
/** Everything as files for a zip: the words to read, the words for a program, and the photos. `photo(id)` gives `{bytes, type}` or null. */
export async function exported(entries, photo, words, progress = () => {}) {
  const files = [];
  const journals = new Map([['Hindsight', []]]); // each journal goes out under the name it came in with
  const lines = [];
  const lost = [];
  let done = 0;
  for (const e of entries) {
    const photos = [];
    for (const id of e.photos) {
      const got = await photo(id).catch(() => null);
      if (!got) {
        lost.push(e.day);
        continue;
      }
      const type = (Object.keys(PICTURES).find((k) => PICTURES[k] === got.type) ?? 'jpeg').toLowerCase();
      const name = hex(id).toLowerCase();
      files.push([`photos/${name}.${type}`, got.bytes]);
      photos.push({ identifier: hex(id), md5: name, type, orderInEntry: photos.length });
    }
    // A line has a day and no time: noon, in a zone that keeps the date.
    const name = (e.source ?? 'Hindsight').replace(/[\\/:*?"<>|]/g, '-');
    if (!journals.has(name)) journals.set(name, []);
    const timed = Math.abs(e.moment) <= 8.64e15; // a moment there is
    journals.get(name).push({
      uuid: called(e.key),
      creationDate: !timed ? `${e.day}T12:00:00Z` : new Date(e.moment).toISOString().replace('.000Z', 'Z'),
      timeZone: (timed && e.zone) || 'UTC',
      isAllDay: !e.time,
      text: [e.text, ...photos.map((p) => `![](dayone-moment://${p.identifier})`)].filter(Boolean).join('\n\n'),
      ...(photos.length && { photos }),
    });
    lines.push(`${words(e.day)}\n${[e.text, ...photos.map((p) => `[photos/${p.md5}.${p.type}]`)].filter(Boolean).join('\n')}\n`);
    progress(++done);
  }
  files.unshift(['Hindsight.txt', encoder.encode(lines.join('\n'))], ...[...journals].filter(([, list]) => list.length).map(([name, entries]) => [`${name}.json`, encoder.encode(JSON.stringify({ metadata: { version: '1.0' }, entries }, null, 1))]));
  return { files, lost };
}

// ---- the day a photo was taken ----

/** The date a camera wrote into a JPEG, or null. Pictures sent by a chat have none. */
export async function takenOn(blob) {
  const b = new DataView(await blob.slice(0, 262_144).arrayBuffer());
  try {
    if (b.getUint16(0) !== 0xffd8) return null;
    let p = 2;
    while (b.getUint16(p) !== 0xffe1 || b.getUint32(p + 4) !== 0x45786966) {
      if (b.getUint8(p) !== 0xff || b.getUint16(p) === 0xffda) return null;
      p += 2 + b.getUint16(p + 2);
    }
    const t = p + 10;
    const little = b.getUint16(t) === 0x4949;
    const short = (o) => b.getUint16(o, little);
    const long = (o) => b.getUint32(o, little);
    const tags = (at) => new Map(Array.from({ length: short(at) }, (_, i) => [short(at + 2 + i * 12), at + 2 + i * 12]));
    const first = tags(t + long(t + 4));
    const more = first.has(0x8769) ? tags(t + long(first.get(0x8769) + 8)) : new Map();
    const tag = more.get(0x9003) ?? more.get(0x9004) ?? first.get(0x0132);
    if (tag === undefined) return null;
    const at = t + long(tag + 8);
    const day = decoder.decode(new Uint8Array(b.buffer, at, 10)).replaceAll(':', '-');
    return isDay(day) && day > '1826-01-01' && day <= addDays(dayAt(Date.now()), 1) ? day : null;
  } catch {
    return null; // cut short, or not as the format says
  }
}
