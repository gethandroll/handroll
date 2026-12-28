// What this phone keeps: a few tables, each a map from a key to a value. In the browser they are in IndexedDB, which
// holds pictures as they are and thousands of records without slowing the page, and which every open window shares.

export const TABLES = ['records', 'ops', 'notes', 'photos', 'thumbs', 'bin', 'facts'];

const asked = (request) =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

/** Tables that last. Rejects where the browser has none to give. */
export async function openKeep(name) {
  const opening = indexedDB.open(name, 1);
  opening.onupgradeneeded = () => TABLES.forEach((table) => opening.result.createObjectStore(table));
  const db = await asked(opening);
  return {
    lasting: true,
    get: (table, key) => asked(db.transaction(table).objectStore(table).get(key)),
    /** Every value of a table, by the order of the keys. */
    all: (table) => asked(db.transaction(table).objectStore(table).getAll()),
    keys: (table) => asked(db.transaction(table).objectStore(table).getAllKeys()),
    /** Writes `[table, key, value]` rows together, all or none; a value left out takes the row away. Resolves once kept. */
    write(rows) {
      if (!rows.length) return Promise.resolve();
      return new Promise((resolve, reject) => {
        const tx = db.transaction([...new Set(rows.map(([table]) => table))], 'readwrite');
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
        for (const [table, key, value] of rows) {
          if (value === undefined) tx.objectStore(table).delete(key);
          else tx.objectStore(table).put(value, key);
        }
      });
    },
  };
}

/** The same with nothing behind it, for a browser that keeps nothing: it lasts as long as the page. */
export function memoryKeep() {
  const tables = Object.fromEntries(TABLES.map((table) => [table, new Map()]));
  const keys = (table) => [...tables[table].keys()].sort();
  return {
    lasting: false,
    get: async (table, key) => tables[table].get(key),
    all: async (table) => keys(table).map((key) => tables[table].get(key)),
    keys: async (table) => keys(table),
    async write(rows) {
      for (const [table, key, value] of rows) {
        if (value === undefined) tables[table].delete(key);
        else tables[table].set(key, value);
      }
    },
  };
}
