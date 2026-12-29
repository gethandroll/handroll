// The rules that keep a served library path's bytes fixed. A library's id is its folder under client/lib,
// `<name>@<version>` or `<name>@<version>-<build>`. Its `served/` holds every file served under that id, as committed,
// and its `lock.json` the sha-256 of each. A browser keeps those files without asking again, so they may never change:
// a library that must change them takes a new id. These functions only compare; scripts/build-libraries.mjs and
// scripts/bundle-library.mjs read and write the folders and stop on what they find.

/** An id's parts, or nothing when the folder's name is not an id. The version is the package's exact version. */
export function parseId(id) {
  const m = /^([a-z0-9-]+)@(\d+\.\d+\.\d+)(?:-(\d+))?$/.exec(id);
  return m ? { name: m[1], version: m[2], build: m[3] ? Number(m[3]) : 1 } : undefined;
}

/** The order of two ids of a library: by major, minor, patch, then build, each as a number, so 4.10.0 is after 4.3.0-2. */
export function compareIds(a, b) {
  const parts = (id) => {
    const { version, build } = parseId(id);
    return [...version.split('.').map(Number), build];
  };
  const [x, y] = [parts(a), parts(b)];
  const differs = x.findIndex((part, i) => part !== y[i]);
  return differs < 0 ? 0 : x[differs] - y[differs];
}

/**
 * Every id a text names, in order, as many times as it does. A name with a version inside a package's name, as in
 * `chart.js@4.6.3`, is not one; the name of a scoped package's part, as in `@dimforge/rapier3d-compat@0.21.0`, reads as one.
 */
export const idsIn = (text) => [...text.matchAll(/(?<![a-z0-9.@-])[a-z0-9-]+@\d+\.\d+\.\d+(?:-\d+)?(?![\w-])/g)].map((m) => m[0]);

/** Each library's newest id, by its name. */
export function newestIds(ids) {
  const newest = new Map();
  for (const id of ids) {
    const { name } = parseId(id);
    if (!newest.has(name) || compareIds(id, newest.get(name)) > 0) newest.set(name, id);
  }
  return newest;
}

/** The package a path inside node_modules belongs to: `three/src/x.js` is `three`, `@scope/name/x.js` is `@scope/name`. */
export const packageOf = (path) =>
  path
    .split('/')
    .slice(0, path.startsWith('@') ? 2 : 1)
    .join('/');

/**
 * Where the lists that name the served libraries disagree with them, one sentence each that names the file to mend,
 * none when all agree. A first-party module (a library.json with no package) needs no package, ignore, guide row or case.
 * - `libraries`: each served id's library.json.
 * - `withdrawn`: client/lib/withdrawn.json, a withdrawn id to the id that replaces it.
 * - `retiring`: client/lib/retiring.json, a served id with a known problem to `{ to, risk, until }`.
 * - `installed`: package.json's dependencies and devDependencies, a package to its version.
 * - `ignored`: the packages Dependabot's npm updates ignore.
 * - `guide`: the text of client/guide/browser.md.
 * - `cases`: the file of the browser test's cases, and the id of each.
 * - `texts`: a path to its text, for each file that may name an id and must not name a withdrawn or retiring one.
 */
export function listProblems({ libraries, withdrawn, retiring, installed, ignored, guide, cases, texts }) {
  const found = [];
  const ids = Object.keys(libraries);
  const newest = newestIds(ids);
  const packaged = (id) => Boolean(libraries[id].package);
  // A package a newer version replaced is no longer installed, so only the newest id of each library can be made again.
  for (const id of newest.values()) {
    if (!packaged(id)) continue;
    const name = libraries[id].package;
    const { version } = parseId(id);
    if (installed[name] !== version)
      found.push(
        `package.json ${name in installed ? `installs ${name} at ${installed[name]}` : `does not install ${name}`}, and the newest id ${id} is made from it: \`pnpm add -D --save-exact ${name}@${version}\``,
      );
  }
  // Each served id is made from these packages, so a bump of one would leave its packages.json naming another.
  const served = new Map();
  for (const id of ids)
    for (const name of [libraries[id].package, ...Object.values(libraries[id].copy ?? {}).map(packageOf)]) if (name && !served.has(name)) served.set(name, id);
  for (const [name, id] of served)
    if (!ignored.includes(name)) found.push(`.github/dependabot.yml does not ignore ${name}, which ${id} is made from: add it to the npm ignore list`);
  const named = new Set(idsIn(guide));
  for (const id of newest.values())
    if (packaged(id) && !named.has(id)) found.push(`client/guide/browser.md lacks ${id}, the newest id of its library: name it in place of any older one`);
  // Only the names of served or withdrawn libraries are asked about: any other name with a version is not one of theirs.
  const names = new Set([...ids, ...Object.keys(withdrawn)].map((id) => parseId(id)?.name));
  for (const id of named) {
    const name = parseId(id)?.name;
    if (!names.has(name)) continue;
    if (!(id in libraries)) found.push(`client/guide/browser.md names ${id}, which is not served: name ${newest.get(name) ?? 'a served id'}`);
    else if (newest.get(name) !== id) found.push(`client/guide/browser.md names ${id}, and ${newest.get(name)} is newer: the guide names only the newest`);
  }
  // A page would hold two copies of a library its app and another library import at different ids.
  for (const id of ids)
    for (const needed of Object.values(libraries[id].needs ?? {})) {
      const needs = `client/lib/${id}/library.json needs ${needed}`;
      const latest = newest.get(parseId(needed)?.name);
      if (needed in withdrawn) found.push(`${needs}, which is withdrawn: withdraw ${id} too`);
      else if (!(needed in libraries)) found.push(`${needs}, which is not served`);
      else if (newest.get(parseId(id).name) === id && latest !== needed) found.push(`${needs}, and ${latest} is newer: add a new id made for ${latest}`);
      if (needed in retiring && !(id in retiring)) found.push(`${needs}, which is retiring: name ${id} in client/lib/retiring.json too`);
    }
  for (const id of ids) if (packaged(id) && !cases.ids.includes(id)) found.push(`${cases.path} has no case for ${id}: every served id runs in a browser`);
  for (const [path, text] of Object.entries(texts))
    for (const id of new Set(idsIn(text))) if (id in withdrawn) found.push(`${path} names ${id}, which is withdrawn: name ${withdrawn[id]} in its place`);
  return [...found, ...retiringProblems({ libraries, withdrawn, retiring, texts })];
}

/** The most characters one of the two sentences about a retiring id may hold: they are read on a phone. */
const SENTENCE_CHARS = 200;

/**
 * What is wrong with client/lib/retiring.json, one sentence each. Its two sentences are what an app's owner reads, who
 * knows no library by name, so neither may hold the name of one, a package's or a version. The names are looked for as
 * whole words, whatever their case, so a plain word that is a library's name (`chart`) is refused as well.
 */
function retiringProblems({ libraries, withdrawn, retiring, texts }) {
  const found = [];
  const file = 'client/lib/retiring.json';
  const names = new Set(Object.entries(libraries).flatMap(([id, library]) => [parseId(id)?.name, library.package].filter(Boolean)));
  const plain = (text) => ` ${text.toLowerCase().replace(/[^a-z0-9.@/-]+|[.](?= |$)/g, ' ')} `;
  for (const [id, entry] of Object.entries(retiring)) {
    if (id in withdrawn) found.push(`${file} names ${id}, which is withdrawn: an id is one or the other`);
    else if (!(id in libraries)) found.push(`${file} names ${id}, which is not served`);
    if (!(entry.to in libraries)) found.push(`${file} moves ${id} to ${entry.to}, which is not served`);
    else if (parseId(entry.to).name !== parseId(id)?.name || compareIds(entry.to, id) <= 0)
      found.push(`${file} moves ${id} to ${entry.to}, which is not a newer version of the same library`);
    else if (entry.to in retiring) found.push(`${file} moves ${id} to ${entry.to}, which is retiring itself`);
    for (const key of ['risk', 'until']) {
      const text = typeof entry[key] === 'string' ? entry[key].trim() : '';
      if (!text) found.push(`${file} has no \`${key}\` for ${id}: the owner reads it`);
      if (text.length > SENTENCE_CHARS) found.push(`${file}: \`${key}\` of ${id} is ${text.length} characters, over ${SENTENCE_CHARS}`);
      const said = [...names].filter((name) => plain(text).includes(` ${name} `));
      if (said.length || /\d+\.\d+|@/.test(text))
        found.push(`${file}: \`${key}\` of ${id} names ${said[0] ?? 'a version'}: say it for someone who knows no library`);
    }
  }
  for (const [path, text] of Object.entries(texts))
    for (const id of new Set(idsIn(text)))
      if (id in retiring) found.push(`${path} names ${id}, which has a known problem: name ${retiring[id].to} in its place`);
  return found;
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

/** The type each served file is sent with, by its extension. A file of any other kind is not served. */
export const TYPES = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
  '.gz': 'application/gzip',
};

/** The type of a served file's name, or nothing when the name has none. */
export const typeOf = (name) => TYPES[/\.[^.]*$/.exec(name)?.[0] ?? ''];

/**
 * What is wrong with an entry of a library's `served/`, or nothing. A folder is named with a trailing slash: every file is
 * served directly under its id, so nothing below `served/` may be a folder.
 */
export function servedFileProblem(id, name) {
  return /^[\w.-]+$/.test(name) && !name.startsWith('.') && typeOf(name) ? undefined : `${id}: "${name}" is not a file of a served type, directly in served/`;
}

/**
 * A library's `packages.json`, from the `<name>@<version>` of each package in its served files and of each package in
 * the tree installed under them. Each list is sorted and names a package once; one that is served is not also installed.
 */
export function packageLists(served, tree) {
  const named = new Set(served);
  return { served: [...named].sort(), installed: [...new Set(tree.filter((name) => !named.has(name)))].sort() };
}

/** The most bytes one served file may hold: what a Worker's static asset may. */
export const FILE_BYTES = 25 * 1024 * 1024;

/**
 * What is wrong, one sentence each, none when all is right.
 * - `folders`: the id of every folder under client/lib.
 * - `served`: id to the files in its `served/`, each `{ path, size, sha256 }`. An id with no `served/` is not in it.
 * - `locks`: id to its committed lock, `{ <path>: <sha-256> }`.
 * - `withdrawn`: id to the id to import instead.
 */
export function lockProblems({ folders, served, locks, withdrawn }) {
  const found = [];
  for (const id of folders) {
    if (!parseId(id)) found.push(`"${id}" is not an id: name@1.2.3 or name@1.2.3-2`);
    if (!(id in served) && !(id in withdrawn))
      found.push(
        `${id} has no served/ and is not withdrawn: run \`pnpm build:libraries --lock\` and commit what it writes, or name what replaces the id in client/lib/withdrawn.json`,
      );
  }
  for (const [id, files] of Object.entries(served)) {
    if (id in withdrawn) found.push(`${id} is withdrawn and still served: delete all but its lock.json`);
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
    for (const path of Object.keys(lock)) if (!files.some((file) => file.path === path)) found.push(`${id}/${path} is locked and missing from served/`);
  }
  for (const [id, instead] of Object.entries(withdrawn)) {
    if (!(id in locks)) found.push(`${id} is withdrawn and has no lock.json: a withdrawn id was served once`);
    if (!(instead in served)) found.push(`${id} is withdrawn for ${instead}, which is not served`);
  }
  return found;
}

/**
 * What a change does to the locks of the commit it is based on, one sentence each. `base` and `here` map an id to the
 * text of its lock.json, there and in the change; a lock the change has no longer is not in `here`. A lock is written
 * once: an id's bytes never change, and a withdrawn id keeps its lock so that no one serves other bytes under it.
 */
export function lockChanges(base, here) {
  const found = [];
  for (const [id, text] of Object.entries(base)) {
    const path = `client/lib/${id}/lock.json`;
    if (!(id in here)) found.push(`${path} is gone: a lock is kept for good, a withdrawn id's too`);
    else if (here[id] !== text) found.push(`${path} is changed: a lock is never edited, so give the library a new id`);
  }
  return found;
}

/**
 * What differs between an id's committed files and what its installed packages make of it, one sentence each. `made`
 * and `committed` are each `{ files: { <path>: <sha-256> }, packages }`, `packages` as in packages.json.
 */
export function rebuildProblems(id, made, committed) {
  const found = [];
  const dir = `client/lib/${id}`;
  const again = 'delete its served/, lock.json and packages.json and run `pnpm build:libraries --lock`';
  for (const [path, sha256] of Object.entries(committed.files)) {
    if (!(path in made.files)) found.push(`${dir}/served/${path} is not made from the installed package: ${again}`);
    else if (made.files[path] !== sha256) found.push(`${dir}/served/${path} is not what the installed package makes: ${again}`);
  }
  for (const path of Object.keys(made.files))
    if (!(path in committed.files)) found.push(`${dir}/served/ lacks ${path}, which the installed package makes: ${again}`);
  if (JSON.stringify(made.packages) !== JSON.stringify(committed.packages))
    found.push(`${dir}/packages.json is not what the installed packages are, ${JSON.stringify(made.packages)}: ${again}`);
  return found;
}

/**
 * A pattern for Playwright's `--grep` that selects the browser case of each id given, and every test of the spec of each
 * first-party module in `modules`, `<name>.spec.ts`, and no other test. Playwright matches it against the project, the
 * file and the test's title, joined by spaces, and a case's title is its id.
 */
export function casePattern(ids, modules = []) {
  const literal = (id) => id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return [
    ...(ids.length ? [` libraries\\.spec\\.ts (?:${ids.map(literal).join('|')})$`] : []),
    ...modules.map((id) => ` ${literal(parseId(id).name)}\\.spec\\.ts `),
  ].join('|');
}
