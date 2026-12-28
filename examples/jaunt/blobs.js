// Pictures and PDFs chosen on this phone and not sent yet, in the browser's own database: a page that closes keeps them.
let opening = null;
const memory = new Map(); // what a browser with no database, or a full one, leaves only in this page

function open() {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('jaunt', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('files');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return opening;
}
async function run(mode, does) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('files', mode);
    const request = does(transaction.objectStore('files'));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = transaction.onabort = () => reject(transaction.error);
  });
}

export const blobs = {
  /** Whether it is safe from a closed page. */
  async put(id, blob) {
    memory.set(id, blob);
    // Bytes, not the Blob: some browsers lose a Blob kept from a file the person picked.
    const kept = { type: blob.type, bytes: await blob.arrayBuffer() };
    return run('readwrite', (store) => store.put(kept, id)).then(
      () => true,
      () => false,
    );
  },
  async get(id) {
    if (memory.has(id)) return memory.get(id);
    const kept = await run('readonly', (store) => store.get(id)).catch(() => null);
    if (!kept) return null;
    memory.set(id, new Blob([kept.bytes], { type: kept.type }));
    return memory.get(id);
  },
  async drop(id) {
    memory.delete(id);
    await run('readwrite', (store) => store.delete(id)).catch(() => {});
  },
  keys: () => run('readonly', (store) => store.getAllKeys()).catch(() => [...memory.keys()]),
};
