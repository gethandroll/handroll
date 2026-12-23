// Which served libraries an installed app keeps on the device. An app imports a library by its path,
// /_handroll/lib/<id>/index.js, so the ids it uses are found in the text of its own files.

/** How a file names a library. The Worker finds the same ids by it (src/core/libraries.ts). */
export const NAMED = /\/_handroll\/lib\/([a-z0-9-]+@\d+\.\d+\.\d+(?:-\d+)?)\//g;

/**
 * The files to keep for an app: every file of each library whose id one of the app's files names and the index holds.
 * `texts` is the text of the app's pages and scripts; `index` maps an id to its files, each `{ url, revision }`.
 */
export function named(texts, index) {
  const ids = new Set();
  for (const text of texts) for (const [, id] of text.matchAll(NAMED)) if (Object.hasOwn(index, id)) ids.add(id);
  return [...ids].flatMap((id) => index[id]);
}

/** The kept URLs that are no longer wanted: `cached` is the URLs held, `wanted` what `named` gave. */
export function stale(cached, wanted) {
  const keep = new Set(wanted.map((file) => file.url));
  return cached.filter((url) => !keep.has(url));
}
