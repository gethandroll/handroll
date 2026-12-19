// The rules that keep a served library path's bytes fixed. A library's id is its folder under client/lib,
// `<name>@<version>` or `<name>@<version>-<build>`, and its `lock.json` holds the sha-256 of every file served under
// that id. A browser keeps those files without asking again, so they may never change: a rebuild that must change them
// takes a new id. These functions only compare; scripts/build-libraries.mjs reads the folders and stops on what they find.

/** An id's parts, or nothing when the folder's name is not an id. The version is the package's exact version. */
export function parseId(id) {
  const m = /^([a-z0-9-]+)@(\d+\.\d+\.\d+)(?:-(\d+))?$/.exec(id);
  return m ? { name: m[1], version: m[2], build: m[3] ? Number(m[3]) : 1 } : undefined;
}

/** The names, among a package's files, that hold its licence. A package with none stops the build: its code is not served without its terms. */
export function licenceFiles(name, files) {
  const found = files.filter((file) => /^(licen[cs]e|copying|notice)/i.test(file)).sort();
  if (!found.length) throw new Error(`${name} has no licence file`);
  return found;
}

/** The LICENSES.txt text of a first-party module: its id's name and version, a blank line, then the platform's own licence. */
export function firstPartyLicences({ name, version }, licence) {
  return `${name} ${version}\n\n${licence.trim()}`;
}

/**
 * What is wrong with a first-party module's bundle, or nothing. `inputs` are the paths esbuild's metafile lists, relative
 * to the repository: a module is one file, so any other input is an import, and it would need a licence of its own.
 */
export function firstPartyProblem(id, inputs) {
  const imported = inputs.filter((path) => path !== `client/lib/${id}/index.js`);
  return imported.length ? `${id} is first-party and imports ${imported.join(', ')}: it may import nothing` : undefined;
}

/** The most bytes one served file may hold: what a Worker's static asset may. */
export const FILE_BYTES = 25 * 1024 * 1024;

/**
 * What is wrong, one sentence each, none when all is right.
 * - `built`: id to the files the build made, each `{ path, size, sha256 }`.
 * - `locks`: id to its committed lock, `{ <path>: <sha-256> }`. An id whose folder holds only a lock is in `locks` and not in `built`.
 * - `withdrawn`: id to the id to import instead.
 */
export function lockProblems({ built, locks, withdrawn }) {
  const found = [];
  for (const [id, files] of Object.entries(built)) {
    if (!parseId(id)) found.push(`"${id}" is not an id: name@1.2.3 or name@1.2.3-2`);
    if (id in withdrawn) found.push(`${id} is withdrawn and still built: delete its files and keep its lock.json`);
    for (const file of files) if (file.size > FILE_BYTES) found.push(`${id}/${file.path} is ${file.size} bytes, over the ${FILE_BYTES} a served file may hold`);
    const lock = locks[id];
    if (!lock) {
      found.push(`${id} has no lock.json: run \`pnpm build:libraries --lock\` and commit it`);
      continue;
    }
    for (const file of files) {
      if (!(file.path in lock)) found.push(`${id}/${file.path} is not in the lock: a served id's files never change, so give the library a new id`);
      else if (lock[file.path] !== file.sha256)
        found.push(`${id}/${file.path} differs from its lock: a served id's bytes never change, so give the library a new id`);
    }
    for (const path of Object.keys(lock)) if (!files.some((file) => file.path === path)) found.push(`${id}/${path} is locked and was not built`);
  }
  for (const id of Object.keys(locks))
    if (!(id in built) && !(id in withdrawn)) found.push(`${id} is locked and gone: name what replaces it in client/lib/withdrawn.json, or restore it`);
  for (const [id, instead] of Object.entries(withdrawn)) {
    if (!(id in locks)) found.push(`${id} is withdrawn and has no lock.json: a withdrawn id was served once`);
    if (!(instead in built)) found.push(`${id} is withdrawn for ${instead}, which is not built`);
  }
  return found;
}
