// Reads the tables of an SQLite file, the kind Anki keeps its cards in. SQLite itself is most of a megabyte, and all that
// is needed here is to walk each table once from the first row to the last. The format is https://sqlite.org/fileformat.html.

const utf8 = new TextDecoder();

/** Gives `rows(table)`: every row of a table as an object by column. A file that is no database, or a cut-off one, throws. */
export function openDatabase(bytes) {
  if (bytes.length < 512 || utf8.decode(bytes.subarray(0, 15)) !== 'SQLite format 3') throw new Error('not a database');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const pageSize = view.getUint16(16) === 1 ? 65536 : view.getUint16(16);
  const usable = pageSize - bytes[20];
  const encoding = view.getUint32(56);
  const text = encoding === 2 ? new TextDecoder('utf-16le') : encoding === 3 ? new TextDecoder('utf-16be') : utf8;

  /** A number of up to nine bytes, seven bits in each but the last. Gives the number and where the next thing is. */
  function varint(at, from = bytes) {
    let value = 0;
    for (let i = 0; i < 8; i++) {
      const byte = from[at + i];
      value = value * 128 + (byte & 127);
      if (byte < 128) return [value, at + i + 1];
    }
    return [value * 256 + from[at + 8], at + 9];
  }

  /** What a cell holds: what fits in its page, then the pages it runs over to. */
  function payload(at, size, most) {
    if (size <= most) return bytes.subarray(at, at + size);
    const least = Math.floor(((usable - 12) * 32) / 255) - 23;
    const cut = least + ((size - least) % (usable - 4));
    let kept = cut <= most ? cut : least;
    const whole = new Uint8Array(size);
    whole.set(bytes.subarray(at, at + kept));
    let page = view.getUint32(at + kept);
    while (kept < size) {
      if (!page) throw new Error('the database is cut off');
      const start = (page - 1) * pageSize;
      const part = bytes.subarray(start + 4, start + 4 + Math.min(usable - 4, size - kept));
      whole.set(part, kept);
      kept += part.length;
      if (!part.length) throw new Error('the database is cut off');
      page = view.getUint32(start);
    }
    return whole;
  }

  function values(record) {
    const data = new DataView(record.buffer, record.byteOffset, record.byteLength);
    let [end, at] = varint(0, record);
    let body = end;
    const out = [];
    while (at < end) {
      let type;
      [type, at] = varint(at, record);
      if (type === 0) out.push(null);
      else if (type <= 6) {
        const size = [0, 1, 2, 3, 4, 6, 8][type];
        let n = data.getInt8(body);
        for (let i = 1; i < size; i++) n = n * 256 + record[body + i];
        out.push(n);
        body += size;
      } else if (type === 7) {
        out.push(data.getFloat64(body));
        body += 8;
      } else if (type < 12) out.push(type - 8);
      else {
        const size = (type - 12 - (type % 2)) / 2;
        const part = record.subarray(body, body + size);
        out.push(type % 2 ? text.decode(part) : part);
        body += size;
      }
    }
    return out;
  }

  /** Every row below a page, in order: `[rowid, values]`. A table without row ids keeps its rows in the inner pages too. */
  function* walk(page, depth = 0) {
    const base = (page - 1) * pageSize;
    if (depth > 20 || page < 1 || base + pageSize > bytes.length) throw new Error('the database is cut off');
    const head = page === 1 ? base + 100 : base;
    const kind = bytes[head];
    const count = view.getUint16(head + 3);
    const inner = kind === 2 || kind === 5;
    const most = Math.floor(((usable - 12) * 64) / 255) - 23;
    for (let i = 0; i < count; i++) {
      let at = base + view.getUint16(head + (inner ? 12 : 8) + i * 2);
      if (inner) {
        yield* walk(view.getUint32(at), depth + 1);
        at += 4;
      }
      if (kind === 5) continue;
      if (kind !== 2 && kind !== 10 && kind !== 13) throw new Error('the database is damaged');
      let size;
      let rowid = null;
      [size, at] = varint(at);
      if (kind === 13) [rowid, at] = varint(at);
      yield [rowid, values(payload(at, size, kind === 13 ? usable - 35 : most))];
    }
    if (inner) yield* walk(view.getUint32(head + 8), depth + 1);
  }

  const tables = new Map();
  for (const [, [type, name, , root, sql]] of walk(1)) if (type === 'table') tables.set(name, { root, columns: columnsOf(sql) });
  return {
    has: (table) => tables.has(table),
    *rows(table) {
      const { root, columns } = tables.get(table);
      for (const [rowid, row] of walk(root)) {
        const out = {};
        for (const [i, { name, id }] of columns.entries()) out[name] = id && row[i] === null ? rowid : (row[i] ?? null);
        yield out;
      }
    },
  };
}

/** The columns a CREATE TABLE names. `id` marks the one that stands for the row's number, which a row leaves empty. */
function columnsOf(sql) {
  const body = sql.replace(/--[^\n]*/g, '').replace(/^[^(]*\(/, '');
  const parts = [];
  let depth = 0;
  let part = '';
  for (const c of body) {
    if (c === ')' && depth-- === 0) break;
    if (c === '(') depth++;
    if (c === ',' && depth === 0) {
      parts.push(part);
      part = '';
    } else part += c;
  }
  return [...parts, part]
    .map((p) => p.trim())
    .filter((p) => p && !/^(primary|unique|check|foreign|constraint)\b/i.test(p))
    .map((p) => ({ name: /^["'`[]?(\w+)/.exec(p)[1].toLowerCase(), id: /\binteger\b.*\bprimary key\b/i.test(p) }));
}
